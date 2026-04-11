# Resume Analyzer

An AI-powered resume screening tool that evaluates candidates against job descriptions. Upload resumes, provide a job description, and get instant rankings with skill-match breakdowns.

Built with **FastAPI** (Python) on the backend and **Next.js 16** (TypeScript) on the frontend.

---

## Features

- **AI-Powered Scoring** — Uses an LLM (via Ollama) to evaluate resumes against job descriptions on a 0–100 scale
- **Keyword Fallback** — Automatic keyword-matching fallback when the LLM is unavailable
- **Batch Processing** — Upload up to 20 resumes at once with live per-file progress tracking
- **Smart Name Extraction** — Multi-strategy name detection from resume text, email addresses, and common patterns
- **Candidate Ranking** — Results sorted by score with Excellent / Strong / Partial / Weak classifications
- **Skill Match Breakdown** — Visual keyword overlap between the JD and each resume
- **Drag & Drop Upload** — Supports PDF and DOCX files
- **Dark Mode** — Toggle between light and dark themes; preference persisted to `localStorage`
- **Real-time Progress** — Background processing with polling so results stream in as each resume finishes

---

## Tech Stack

| Layer    | Technology                                    |
|----------|-----------------------------------------------|
| Backend  | Python 3.10+, FastAPI, Uvicorn                |
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS 4 |
| LLM      | Ollama (configurable model)                   |
| Parsing  | pypdf (PDF), python-docx (DOCX)               |

---

## Project Structure

```
resume-analyzer/
├── backend/
│   ├── app/
│   │   ├── __init__.py         # Package marker
│   │   ├── config.py           # Centralized environment-based configuration
│   │   ├── job_service.py      # Per-file resume processing logic
│   │   ├── job_store.py        # Thread-safe in-memory job state store
│   │   ├── llm_service.py      # LLM scoring + keyword fallback
│   │   ├── resume_parser.py    # PDF/DOCX text extraction + name detection
│   │   └── utils.py            # Timing decorator + performance logger
│   ├── main.py                 # FastAPI app, routes, middleware, lifespan
│   ├── .env.example            # Template for environment variables
│   └── requirements.txt        # Python dependencies
│
├── frontend/
│   ├── app/
│   │   ├── globals.css         # Design system (CSS variables, animations)
│   │   ├── layout.tsx          # Root layout with metadata
│   │   └── page.tsx            # Main UI — upload, live progress, results
│   ├── components/ui/          # shadcn/ui component library
│   ├── .env.example            # Template — copy to .env.local
│   ├── package.json
│   └── next.config.ts
│
└── .gitignore
```

---

## Getting Started

### Prerequisites

- **Python 3.10+**
- **Node.js 18+** and npm
- **Ollama** (optional — for AI scoring; falls back to keyword matching without it)

### 1. Clone the Repository

```bash
git clone https://github.com/iamdainwi/resume-analyzer.git
cd resume-analyzer
```

### 2. Backend Setup

```bash
cd backend

# Create and activate virtual environment
python3 -m venv .venv
source .venv/bin/activate        # macOS / Linux
# .venv\Scripts\activate         # Windows

# Install dependencies
pip install -r requirements.txt

# Configure environment
cp .env.example .env
# Edit .env to set OLLAMA_HOST, OLLAMA_MODEL, etc.

# Start the server
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

The API will be available at `http://127.0.0.1:8000`.

### 3. Frontend Setup

```bash
cd frontend

# Install dependencies
npm install

# Configure environment
cp .env.example .env.local
# Edit .env.local if needed (default points to http://127.0.0.1:8000)

# Start the dev server
npm run dev
```

The UI will be available at `http://localhost:3000`.

### 4. Ollama Setup (Optional)

For AI-powered scoring instead of basic keyword matching:

```bash
# Install Ollama (macOS)
brew install ollama

# Start the Ollama server
ollama serve

# Pull a model (update OLLAMA_MODEL in .env to match)
ollama pull llama3
```

Then set these in `backend/.env`:

```env
OLLAMA_HOST=http://localhost:11434
OLLAMA_MODEL=llama3
```

---

## API Endpoints

| Method | Endpoint              | Description                                  |
|--------|-----------------------|----------------------------------------------|
| GET    | `/`                   | Health check                                 |
| POST   | `/start-job`          | Upload resumes + JD, start async processing  |
| GET    | `/job-status/{id}`    | Poll job progress and stream partial results |

### POST `/start-job`

**Content-Type:** `multipart/form-data`

| Field   | Type     | Description                    |
|---------|----------|--------------------------------|
| `jd`    | string   | Job description text           |
| `files` | file[]   | Resume files (PDF, DOCX only)  |

**Response:**
```json
{
  "job_id": 1744474800,
  "message": "Processing started",
  "total_files": 3
}
```

### GET `/job-status/{id}`

Poll this endpoint every few seconds after starting a job. Results appear as each resume is finished.

**Response (in-progress):**
```json
{
  "status": "processing",
  "processed": 1,
  "total": 3,
  "candidates": [
    {
      "name": "Jane Smith",
      "email": "jane@example.com",
      "phone": "+1 555 123 4567",
      "github": "https://github.com/janesmith",
      "score": 87,
      "classification": "Excellent",
      "summary": "Strong match — 5+ years of relevant experience…",
      "matched_keywords": ["python", "fastapi", "docker"],
      "jd_keywords": ["python", "fastapi", "docker", "kubernetes"],
      "match_ratio": 0.75
    }
  ]
}
```

**`status` values:** `processing` | `completed` | `completed_with_errors` | `failed`

---

## Configuration

### Backend (`backend/.env`)

| Variable           | Default                    | Description                          |
|--------------------|----------------------------|--------------------------------------|
| `OLLAMA_HOST`      | `http://localhost:11434`   | Ollama server URL                    |
| `OLLAMA_MODEL`     | `llama3`                   | LLM model name                       |
| `OLLAMA_API_KEY`   | _(empty)_                  | API key for Ollama                   |
| `UPLOAD_DIR`       | `uploads`                  | Directory for temporary file uploads |
| `MAX_UPLOAD_FILES` | `20`                       | Max files per job                    |
| `LOG_LEVEL`        | `INFO`                     | Python logging level                 |
| `MAX_JD_CHARS`     | `1500`                     | Characters of JD sent to the LLM     |
| `MAX_RESUME_CHARS` | `3000`                     | Characters of resume sent to the LLM |

### Frontend (`frontend/.env.local`)

| Variable               | Default                  | Description        |
|------------------------|--------------------------|--------------------|
| `NEXT_PUBLIC_API_URL`  | `http://127.0.0.1:8000` | Backend API URL    |

---

## How It Works

```
User uploads resumes + JD
        │
        ▼
   POST /start-job  ──► Returns job_id immediately
        │
        ├── Save files to disk
        └── Start background thread
                │
                ▼
        For each resume file:
        ┌───────────────────────────┐
        │ 1. Extract text (PDF/DOCX)│
        │ 2. Extract name           │
        │    (multi-strategy)       │
        │ 3. Score via LLM          │
        │    (or keyword fallback)  │
        │ 4. Store in job_store     │
        │ 5. Frontend polls and     │
        │    renders partial result │
        └───────────────────────────┘
                │
                ▼
        Mark job as completed
        Sort candidates by score
        Clean up uploaded files

Frontend polls GET /job-status/{id} every 2 seconds,
updating the progress bar and rendering results live.
```

---

## Supported File Formats

| Format | Support |
|--------|---------|
| `.pdf` | ✅ Full support via `pypdf` |
| `.docx` | ✅ Full support via `python-docx` |
| `.doc` | ❌ Not supported — legacy Word format. Convert to `.docx` first. |

---

## License

This project is for educational and personal use.
