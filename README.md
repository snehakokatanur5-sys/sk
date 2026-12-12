# Incident Log Analyzer for On-Call Engineers

An AI-powered incident triage web application designed for on-call engineers. Paste raw server logs or upload `.log` / `.txt` files to automatically deduplicate repetitive errors in Python, measure real token/byte compression, reconstruct a chronological incident timeline, and generate an evidence-grounded Gemini root-cause report.

## Features

- **Log Input & File Upload**: Paste raw server logs or drag-and-drop `.log` / `.txt` files (up to 5 MB) with strict format and empty-input validation.
- **Python Log Preprocessing & Token Optimization (`backend/log_processor.py`)**:
  - Extracts timestamps across standard server logs, ISO-8601, Nginx, and syslog formats.
  - Groups multi-line Python tracebacks with their parent log entries.
  - Normalizes volatile request/connection IDs and client IPs to collapse duplicate error bursts accurately.
  - Tracks exact occurrence counts, first-seen / last-seen timestamps, and Top 10 unique error patterns.
  - Builds a dictionary-encoded compressed digest before calling Gemini, reporting measured entry, byte, and estimated token savings (44%–66% reduction on realistic sample incidents).
- **Gemini AI Incident Analysis**:
  - Generates an Incident Summary, Chronological Timeline (collapsible with severity filters), Ranked Likely Root Causes with confidence percentages, Severity classification (`Critical`, `High`, `Medium`, `Low`), interactive Debugging Steps with copyable diagnostic commands, and Recommended Solutions.
  - Explicitly separates **Confirmed Facts** observed in logs from **Unconfirmed Gaps / Hypotheses** and forbids fabricating missing log data.
- **Sample Log Library & Automated Test Suite**:
  - Includes 4 realistic `.log` files in `sample_logs/` with documented planted root causes (Database Timeout Cascade, Nginx 502 Upstream Refused, Python Webhook KeyError Traceback, Redis Failover & Carrier API 429/504).
  - Automated Python verification suite (`backend/test_analyzer.py`) plus live end-to-end Gemini root-cause verification inside the **Test Results** tab.

## Project Structure

```text
├── backend/
│   ├── app.py                # Standalone Python Flask API backend
│   ├── gemini_analyzer.py    # Python google-genai integration
│   ├── log_processor.py      # Python log deduplication & token compression engine
│   └── test_analyzer.py      # Automated verification suite against sample logs
├── sample_logs/
│   ├── checkout_db_cascade.log
│   ├── nginx_upstream_502.log
│   ├── python_worker_traceback.log
│   └── api_gateway_rate_limit.log
├── src/
│   ├── components/
│   │   ├── TopBar.tsx
│   │   ├── LogInputPanel.tsx
│   │   ├── AnalysisDashboard.tsx
│   │   ├── TokenMetricsView.tsx
│   │   ├── SampleLibraryView.tsx
│   │   └── TestResultsView.tsx
│   ├── utils/
│   │   ├── severity.ts
│   │   └── exportMarkdown.ts
│   ├── App.tsx
│   ├── index.css
│   └── types.ts
├── server.ts                 # Full-stack Node/Express server bridging Vite + Python preprocessor + Gemini API
├── requirements.txt          # Python Flask backend dependencies
├── package.json              # Frontend & Express dependencies
└── .env.example              # Environment variable template
```

## Setup & Installation

### 1. Environment Variables

Copy `.env.example` to `.env` and configure your server-side Gemini API key (never expose API keys in frontend code):

```bash
cp .env.example .env
# Edit .env and set GEMINI_API_KEY="your-key-here"
```

### 2. Run the Full-Stack App (React + Python Preprocessor + Express on Port 3000)

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser. The Express server executes `backend/log_processor.py` and `backend/test_analyzer.py` via Python 3 and calls Gemini server-side.

### 3. Run the Standalone Python Flask Backend (Optional Local Mode)

If you want to run the standalone Python Flask backend on port `5000`:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python3 backend/app.py
```

The Flask server exposes the identical REST API:

- `GET /api/health` — Health check
- `GET /api/samples` — List sample log files and expected root causes
- `POST /api/preprocess` — Run Python deduplication & token compression
- `POST /api/analyze` — Preprocess logs (JSON `{ "logs": "..." }` or multipart `.log`/`.txt` upload) and analyze with Gemini
- `POST /api/run-tests` — Execute the verification test suite and return JSON results

## Running Automated Tests

```bash
python3 backend/test_analyzer.py
```

You can also view and re-run the Python verification suite—and execute a live end-to-end Gemini root-cause verification—directly inside the **Test Results** tab of the web interface.
