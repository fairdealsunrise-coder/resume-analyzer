"""
In-memory job store — thread-safe state for async resume processing jobs.

Each job entry holds:
  status     : "processing" | "completed" | "completed_with_errors" | "failed"
  processed  : number of resumes finished so far
  total      : total resumes in the job
  candidates : list of candidate dicts (appended as each resume finishes)
  created_at : Unix timestamp (float) when the job was created

Note: state is process-scoped and lost on restart.
      Call cleanup() periodically to evict stale entries.
"""

import copy
import threading
import time as _time

_lock = threading.RLock()
_jobs: dict[int, dict] = {}


def create(job_id: int, total: int) -> None:
    """Initialise a new job entry in the store."""
    with _lock:
        _jobs[job_id] = {
            "status": "processing",
            "processed": 0,
            "total": total,
            "candidates": [],
            "created_at": _time.time(),
        }


def add_candidate(job_id: int, candidate: dict) -> None:
    """Append one processed candidate result and increment the processed counter."""
    with _lock:
        job = _jobs.get(job_id)
        if job:
            job["candidates"].append(candidate)
            job["processed"] += 1


def finish(job_id: int, status: str) -> None:
    """Mark the job as finished and sort candidates by score descending."""
    with _lock:
        job = _jobs.get(job_id)
        if job:
            job["status"] = status
            job["candidates"].sort(key=lambda c: c.get("score", 0), reverse=True)


def get(job_id: int) -> dict | None:
    """Return a deep copy of the job state, or None if the job does not exist."""
    with _lock:
        job = _jobs.get(job_id)
        if job is None:
            return None
        # Exclude internal fields from the API response
        result = {k: v for k, v in job.items() if k != "created_at"}
        return copy.deepcopy(result)


def cleanup(max_age_seconds: int = 3600) -> int:
    """
    Remove jobs older than *max_age_seconds*.

    Returns the number of entries evicted.
    Safe to call from any thread.
    """
    cutoff = _time.time() - max_age_seconds
    with _lock:
        stale = [
            jid for jid, job in _jobs.items()
            if job.get("created_at", 0) < cutoff
        ]
        for jid in stale:
            del _jobs[jid]
    return len(stale)
