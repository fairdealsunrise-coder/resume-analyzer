"""
Centralized configuration — all settings loaded from environment variables
with sensible defaults for local development.

On Vercel (serverless), the filesystem is read-only except /tmp.
We detect the VERCEL environment variable and adjust paths automatically.
"""

import os
from dotenv import load_dotenv

load_dotenv()

# ── Runtime detection ───────────────────────────────────────────────────────
IS_VERCEL: bool = bool(os.getenv("VERCEL"))

# ── Ollama / LLM ───────────────────────────────────────────────────────────
OLLAMA_HOST: str = os.getenv("OLLAMA_HOST", "http://localhost:11434")
OLLAMA_MODEL: str = os.getenv("OLLAMA_MODEL", "llama3")
OLLAMA_API_KEY: str = os.getenv("OLLAMA_API_KEY", "")

# ── CORS ────────────────────────────────────────────────────────────────────
# Comma-separated list of allowed origins.
# Leave unset (or "*") to allow all origins (fine for local dev; restrict for production).
_raw_cors = os.getenv("CORS_ORIGINS", "*")
CORS_ORIGINS: list[str] = [o.strip() for o in _raw_cors.split(",") if o.strip()]

# ── File Uploads ────────────────────────────────────────────────────────────
# NOTE: .doc (legacy Word) is intentionally excluded — python-docx only supports
# .docx. Accepting .doc would silently produce empty text.
UPLOAD_DIR: str = "/tmp/uploads" if IS_VERCEL else os.getenv("UPLOAD_DIR", "uploads")
MAX_UPLOAD_FILES: int = int(os.getenv("MAX_UPLOAD_FILES", "20"))
ALLOWED_EXTENSIONS: frozenset[str] = frozenset({".pdf", ".docx"})

# ── Logging ─────────────────────────────────────────────────────────────────
LOG_LEVEL: str = os.getenv("LOG_LEVEL", "INFO")

# ── LLM Limits ──────────────────────────────────────────────────────────────
MAX_JD_CHARS: int = int(os.getenv("MAX_JD_CHARS", "1500"))
MAX_RESUME_CHARS: int = int(os.getenv("MAX_RESUME_CHARS", "3000"))
