"""
Python Flask backend for Incident Log Analyzer for On-Call Engineers.

Endpoints:
- GET  /api/health      Health check
- GET  /api/samples     List built-in realistic sample log files with known root causes
- POST /api/preprocess  Run Python log deduplication & token compression only
- POST /api/analyze     Preprocess logs (JSON or .log/.txt file upload) and analyze with Gemini
- POST /api/run-tests   Execute the automated verification test suite against sample logs
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Dict, List

from dotenv import load_dotenv
from flask import Flask, jsonify, request
from flask_cors import CORS

from gemini_analyzer import analyze_incident_with_gemini
from log_processor import preprocess_logs
from test_analyzer import run_verification_suite

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent.parent
SAMPLE_LOGS_DIR = BASE_DIR / "sample_logs"
ALLOWED_EXTENSIONS = {".log", ".txt"}
MAX_LOG_BYTES = 5 * 1024 * 1024  # 5 MB

SAMPLE_METADATA: List[Dict[str, str]] = [
    {
        "id": "checkout_db_cascade",
        "filename": "checkout_db_cascade.log",
        "title": "Checkout 500 & PostgreSQL Timeout Cascade",
        "category": "Database Timeout",
        "expected_root_cause": "PostgreSQL connection pool exhaustion (max_connections=100) causing 30s DB timeouts, payments-api retries, and checkout HTTP 500 responses.",
    },
    {
        "id": "nginx_upstream_502",
        "filename": "nginx_upstream_502.log",
        "title": "Nginx 502 Bad Gateway & Upstream Refused",
        "category": "Nginx / Proxy",
        "expected_root_cause": "Backend upstream app-backend (10.0.12.44:8000) stopped accepting connections, causing Nginx connection refused (111), no live upstreams, and HTTP 502 bursts.",
    },
    {
        "id": "python_worker_traceback",
        "filename": "python_worker_traceback.log",
        "title": "Python Webhook Worker KeyError Traceback",
        "category": "Python Traceback",
        "expected_root_cause": "Release v2.14.0 webhook handler expects missing key 'stripe_customer_id' in webhook_handler.py line 67, filling the dead-letter queue and halting processing.",
    },
    {
        "id": "api_gateway_rate_limit",
        "filename": "api_gateway_rate_limit.log",
        "title": "Redis Failover & Carrier API 429/504 Outage",
        "category": "API Failures",
        "expected_root_cause": "Redis primary failover left clients writing to a read-only replica, causing a 98.2% cache miss stampede that exhausted upstream carrier-api rate limits (HTTP 429) and triggered 504 timeouts.",
    },
]

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_LOG_BYTES
allowed_origin = os.environ.get("ALLOWED_ORIGIN", "http://localhost:3000")
CORS(app, resources={r"/api/*": {"origins": allowed_origin}})


def is_allowed_filename(filename: str) -> bool:
    return Path(filename).suffix.lower() in ALLOWED_EXTENSIONS


def load_sample_logs() -> List[Dict[str, Any]]:
    samples: List[Dict[str, Any]] = []
    for meta in SAMPLE_METADATA:
        target = (SAMPLE_LOGS_DIR / meta["filename"]).resolve()
        if not str(target).startswith(str(SAMPLE_LOGS_DIR.resolve()) + os.sep):
            continue
        if target.is_file():
            content = target.read_text(encoding="utf-8")
            samples.append({**meta, "content": content, "line_count": len(content.splitlines())})
    return samples


@app.get("/api/health")
def health() -> Any:
    return jsonify({"status": "ok", "backend": "python-flask"})


@app.get("/api/samples")
def get_samples() -> Any:
    return jsonify({"samples": load_sample_logs()})


@app.post("/api/preprocess")
def preprocess_endpoint() -> Any:
    data = request.get_json(silent=True) or {}
    logs_text = data.get("logs", "")
    if not isinstance(logs_text, str) or not logs_text.strip():
        return jsonify({"error": "No logs provided. Paste raw server logs or upload a .log/.txt file."}), 400
    try:
        processed = preprocess_logs(logs_text)
        return jsonify({"preprocessed": processed})
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@app.post("/api/analyze")
def analyze_endpoint() -> Any:
    logs_text = ""
    filename = None

    if request.content_type and "multipart/form-data" in request.content_type:
        uploaded = request.files.get("file")
        if not uploaded or not uploaded.filename:
            return jsonify({"error": "No file uploaded. Please select a .log or .txt file."}), 400
        if not is_allowed_filename(uploaded.filename):
            return jsonify({"error": "Invalid file format. Only .log and .txt files are supported."}), 400
        filename = uploaded.filename
        try:
            logs_text = uploaded.read().decode("utf-8", errors="replace")
        except Exception:
            return jsonify({"error": "Could not decode uploaded file as UTF-8 text."}), 400
    else:
        data = request.get_json(silent=True) or {}
        logs_text = data.get("logs", "")
        filename = data.get("filename")
        if filename and not is_allowed_filename(str(filename)):
            return jsonify({"error": "Invalid file format. Only .log and .txt files are supported."}), 400

    if not isinstance(logs_text, str) or not logs_text.strip():
        return jsonify({"error": "No logs provided. Paste raw server logs or upload a .log/.txt file."}), 400

    if len(logs_text.encode("utf-8")) > MAX_LOG_BYTES:
        return jsonify({"error": "Log input exceeds the 5 MB limit."}), 413

    try:
        preprocessed = preprocess_logs(logs_text)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    try:
        analysis = analyze_incident_with_gemini(preprocessed)
    except RuntimeError as exc:
        return jsonify({"error": str(exc)}), 502

    return jsonify(
        {
            "filename": filename,
            "preprocessed": preprocessed,
            "analysis": analysis,
        }
    )


@app.post("/api/run-tests")
def run_tests_endpoint() -> Any:
    report = run_verification_suite()
    return jsonify(report)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    app.run(host="0.0.0.0", port=port, debug=False)
