"""
FastAPI application entry point.
Stateless version for Vercel serverless functions.
"""

import asyncio
import logging
import os
import shutil
import threading
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import (
    UPLOAD_DIR, MAX_UPLOAD_FILES,
    ALLOWED_EXTENSIONS, LOG_LEVEL, IS_VERCEL,
    CORS_ORIGINS,
)
from app.job_service import process_job
from app import job_store


# ── Logging ────────────────────────────────────────────────────────────────
logging.basicConfig(level=getattr(logging, LOG_LEVEL, logging.INFO))
logger = logging.getLogger(__name__)


# ── Periodic job-store cleanup ────────────────────────────────────────────
async def _cleanup_jobs_periodically() -> None:
    """Background task: evict job entries older than 1 hour, runs hourly."""
    while True:
        await asyncio.sleep(3_600)          # sleep first — nothing to clean on startup
        removed = job_store.cleanup(max_age_seconds=3_600)
        if removed:
            logger.info("Evicted %d expired job(s) from store", removed)


# ── Lifespan (must be defined before app) ──────────────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    cleanup_task = asyncio.create_task(_cleanup_jobs_periodically())
    yield
    cleanup_task.cancel()
    logger.info("Shutting down.")


# ── App creation ───────────────────────────────────────────────────────────
app = FastAPI(
    title="HR Resume Analyzer API",
    version="1.0.0",
    lifespan=lifespan,
)


# ── Global error handler ───────────────────────────────────────────────────
@app.exception_handler(Exception)
async def catch_all(request, exc):
    logger.exception("Unhandled exception")
    return JSONResponse(
        status_code=500,
        content={"error": "internal server error", "detail": str(exc)},
    )


# ── CORS ───────────────────────────────────────────────────────────────────
# allow_credentials must be False when allow_origins contains "*".
# For production, set CORS_ORIGINS in .env to your frontend URL(s).
_use_wildcard = "*" in CORS_ORIGINS
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=not _use_wildcard,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Background worker ──────────────────────────────────────────────────────
def _run_job(job_id: int, jd: str, file_paths: list[str]) -> None:
    """Run in a daemon thread: process resumes and update the job store."""
    try:
        process_job(jd, file_paths, job_id)
    except Exception:
        logger.exception("Unhandled error in background job %d", job_id)
        job_store.finish(job_id, "failed")


# ── Routes ─────────────────────────────────────────────────────────────────
@app.get("/")
def health_check():
    return {"message": "HR Resume Analyzer API", "status": "running"}


@app.post("/start-job")
async def start_job(
    jd: str = Form(...),
    files: list[UploadFile] = File(...),
):
    if not jd.strip():
        raise HTTPException(status_code=400, detail="Job description cannot be empty")

    if not files:
        raise HTTPException(status_code=400, detail="At least one file must be uploaded")

    if len(files) > MAX_UPLOAD_FILES:
        raise HTTPException(
            status_code=400,
            detail=f"Maximum {MAX_UPLOAD_FILES} files allowed per job",
        )

    for f in files:
        if not f.filename:
            raise HTTPException(status_code=400, detail="All files must have names")
        ext = os.path.splitext(f.filename)[1].lower()
        if ext not in ALLOWED_EXTENSIONS:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"'{f.filename}' is not supported. "
                    f"Allowed formats: {', '.join(sorted(ALLOWED_EXTENSIONS))}. "
                    "Note: legacy .doc files are not supported — please convert to .docx."
                ),
            )

    if IS_VERCEL:
        os.makedirs(UPLOAD_DIR, exist_ok=True)

    # Millisecond timestamp — reduces collision probability 1000× vs. second precision.
    job_id = int(time.time() * 1_000)
    file_paths: list[str] = []

    try:
        for f in files:
            path = os.path.join(UPLOAD_DIR, f"{job_id}_{f.filename}")
            with open(path, "wb") as buf:
                shutil.copyfileobj(f.file, buf)
            file_paths.append(path)
            logger.info("Saved file: %s -> %s", f.filename, path)
    except Exception:
        for saved in file_paths:
            if os.path.exists(saved):
                os.remove(saved)
        logger.exception("Failed to save uploaded files")
        raise HTTPException(status_code=500, detail="Failed to save uploaded files")

    # Register job in the store before starting the thread so the
    # /job-status endpoint can immediately return a valid response.
    job_store.create(job_id, len(files))

    thread = threading.Thread(
        target=_run_job,
        args=(job_id, jd, file_paths),
        daemon=True,
    )
    thread.start()
    logger.info("Started background thread for job %d (%d files)", job_id, len(files))

    return {
        "job_id": job_id,
        "message": "Processing started",
        "total_files": len(files),
    }


@app.get("/job-status/{job_id}")
async def get_job_status(job_id: int):
    """Poll the processing status and partial results for a previously started job."""
    job = job_store.get(job_id)
    if job is None:
        raise HTTPException(
            status_code=404,
            detail=f"Job {job_id} not found. Jobs are stored in memory and are lost on server restart.",
        )
    return job
