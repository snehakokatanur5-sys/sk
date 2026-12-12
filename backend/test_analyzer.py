#!/usr/bin/env python3
"""
Automated verification test suite for Incident Log Analyzer.

Validates:
- Duplicate error detection
- Error grouping and counting
- Timestamp extraction (first and last occurrence)
- Chronological timeline generation
- Multi-line Python traceback grouping
- Known planted root cause signal preservation
- Real token/byte compression reduction
- Empty/invalid input handling
"""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path
from typing import Any, Callable, Dict, List

from log_processor import preprocess_logs

BASE_DIR = Path(__file__).resolve().parent.parent
SAMPLE_LOGS_DIR = BASE_DIR / "sample_logs"


def _run_case(name: str, category: str, expected: str, fn: Callable[[], str]) -> Dict[str, Any]:
    started = time.perf_counter()
    try:
        actual = fn()
        duration_ms = round((time.perf_counter() - started) * 1000, 2)
        return {
            "name": name,
            "category": category,
            "status": "passed",
            "expected": expected,
            "actual": actual,
            "duration_ms": duration_ms,
        }
    except AssertionError as exc:
        duration_ms = round((time.perf_counter() - started) * 1000, 2)
        return {
            "name": name,
            "category": category,
            "status": "failed",
            "expected": expected,
            "actual": str(exc),
            "duration_ms": duration_ms,
        }
    except Exception as exc:
        duration_ms = round((time.perf_counter() - started) * 1000, 2)
        return {
            "name": name,
            "category": category,
            "status": "failed",
            "expected": expected,
            "actual": f"Unexpected exception: {exc}",
            "duration_ms": duration_ms,
        }


def run_verification_suite() -> Dict[str, Any]:
    checkout_text = (SAMPLE_LOGS_DIR / "checkout_db_cascade.log").read_text(encoding="utf-8")
    nginx_text = (SAMPLE_LOGS_DIR / "nginx_upstream_502.log").read_text(encoding="utf-8")
    python_text = (SAMPLE_LOGS_DIR / "python_worker_traceback.log").read_text(encoding="utf-8")
    api_text = (SAMPLE_LOGS_DIR / "api_gateway_rate_limit.log").read_text(encoding="utf-8")

    checkout = preprocess_logs(checkout_text)
    nginx = preprocess_logs(nginx_text)
    pyworker = preprocess_logs(python_text)
    apigw = preprocess_logs(api_text)

    def test_duplicate_detection() -> str:
        orig = checkout["optimization"]["original_entry_count"]
        proc = checkout["optimization"]["processed_entry_count"]
        repeated = checkout["metrics"]["repeated_errors"]
        assert orig > proc, f"Expected original ({orig}) > processed ({proc})"
        assert repeated >= 20, f"Expected >=20 repeated error entries, got {repeated}"
        return f"Reduced {orig} raw entries to {proc} unique patterns ({repeated} duplicate error entries collapsed)"

    def test_error_grouping_counts() -> str:
        by_pattern = {p["pattern"]: p for p in checkout["top_patterns"]}
        db_timeout = by_pattern.get("db timeout after 30s")
        checkout_500 = by_pattern.get("checkout 500 response")
        db_failed = by_pattern.get("database connection failed")
        assert db_timeout and db_timeout["count"] == 10, f"Expected 10 db timeouts, got {db_timeout}"
        assert checkout_500 and checkout_500["count"] == 10, f"Expected 10 checkout 500s, got {checkout_500}"
        assert db_failed and db_failed["count"] == 6, f"Expected 6 db connection failures, got {db_failed}"
        return "Grouped db timeout (x10), checkout 500 (x10), database connection failed (x6)"

    def test_timestamp_extraction() -> str:
        by_pattern = {p["pattern"]: p for p in checkout["top_patterns"]}
        db_timeout = by_pattern["db timeout after 30s"]
        assert db_timeout["first_seen"] == "2026-12-02 10:14:03", f"Wrong first_seen: {db_timeout['first_seen']}"
        assert db_timeout["last_seen"] == "2026-12-02 10:14:40", f"Wrong last_seen: {db_timeout['last_seen']}"
        return f"Extracted first_seen={db_timeout['first_seen']} and last_seen={db_timeout['last_seen']}"

    def test_timeline_chronology() -> str:
        events = checkout["timeline_events"]
        timestamps = [ev["timestamp"] for ev in events if ev["timestamp"] != "Unknown"]
        assert len(timestamps) >= 10, f"Expected >=10 timeline events, got {len(timestamps)}"
        assert timestamps == sorted(timestamps), "Timeline events are not in chronological order"
        return f"Generated {len(events)} chronological burst events from {timestamps[0]} to {timestamps[-1]}"

    def test_nginx_normalization() -> str:
        patterns = [p["pattern"] for p in nginx["top_patterns"]]
        refused = [p for p in nginx["top_patterns"] if "Connection refused" in p["pattern"]]
        no_live = [p for p in nginx["top_patterns"] if "no live upstreams" in p["pattern"]]
        assert refused and refused[0]["count"] >= 6, f"Expected grouped Nginx connection refused >=6, got {patterns}"
        assert no_live and no_live[0]["severity"] == "Critical", "Expected no live upstreams classified as Critical"
        return f"Normalized Nginx connection IDs/IPs: Connection refused x{refused[0]['count']}, no live upstreams x{no_live[0]['count']} (Critical)"

    def test_python_traceback_grouping() -> str:
        key_errors = [p for p in pyworker["top_patterns"] if "KeyError: 'stripe_customer_id'" in p["pattern"]]
        assert key_errors and key_errors[0]["count"] == 6, f"Expected 6 grouped KeyError tracebacks, got {key_errors}"
        assert "webhook_handler.py" in key_errors[0]["pattern"], "Missing traceback file frame in grouped pattern"
        return f"Grouped 6 multi-line Python tracebacks into 1 canonical pattern referencing webhook_handler.py"

    def test_api_rate_limit_signal() -> str:
        digest = apigw["compressed_text"]
        assert "READONLY" in digest, "Missing planted Redis READONLY root cause in digest"
        assert "429 Too Many Requests" in digest, "Missing HTTP 429 rate-limit signal in digest"
        assert "504 Gateway Timeout" in digest, "Missing HTTP 504 cascade signal in digest"
        return "Preserved Redis READONLY -> cache miss -> HTTP 429 -> 504 cascade in compressed digest"

    def test_token_compression() -> str:
        samples = [
            ("checkout", checkout["optimization"]),
            ("nginx", nginx["optimization"]),
            ("python_worker", pyworker["optimization"]),
            ("api_gateway", apigw["optimization"]),
        ]
        summary_parts = []
        for label, opt in samples:
            assert opt["compressed_bytes"] < opt["original_bytes"], f"{label} did not compress"
            assert opt["compression_percentage"] >= 20.0, f"{label} compression too low: {opt['compression_percentage']}%"
            summary_parts.append(f"{label}: {opt['compression_percentage']}%")
        return "Measured compression across all 4 samples -> " + ", ".join(summary_parts)

    def test_empty_input_validation() -> str:
        try:
            preprocess_logs("   \n  ")
        except ValueError as exc:
            return f"Rejected empty input with ValueError: '{exc}'"
        raise AssertionError("Empty log input should have raised ValueError")

    tests = [
        _run_case(
            "Duplicate Error Detection",
            "Deduplication",
            "Collapse repetitive error bursts into unique patterns",
            test_duplicate_detection,
        ),
        _run_case(
            "Error Grouping & Exact Counts",
            "Grouping",
            "Count db timeout (x10), checkout 500 (x10), and DB connection failed (x6)",
            test_error_grouping_counts,
        ),
        _run_case(
            "First & Last Timestamp Extraction",
            "Timestamps",
            "Track exact first_seen (10:14:03) and last_seen (10:14:40) for db timeout",
            test_timestamp_extraction,
        ),
        _run_case(
            "Chronological Timeline Ordering",
            "Timeline",
            "Produce strictly ascending chronological burst events",
            test_timeline_chronology,
        ),
        _run_case(
            "Nginx Upstream Pattern Normalization",
            "Nginx Logs",
            "Abstract volatile connection IDs & IPs to group Connection refused & Critical upstream loss",
            test_nginx_normalization,
        ),
        _run_case(
            "Multi-Line Python Traceback Grouping",
            "Python Tracebacks",
            "Attach stack frames to parent log entries and group 6 KeyError tracebacks",
            test_python_traceback_grouping,
        ),
        _run_case(
            "Planted Root Cause Preservation",
            "Signal Integrity",
            "Retain Redis READONLY -> 429 -> 504 root-cause chain after compression",
            test_api_rate_limit_signal,
        ),
        _run_case(
            "Measured Token & Byte Compression",
            "Token Optimization",
            "Achieve >=20% real payload size reduction across all 4 realistic sample logs",
            test_token_compression,
        ),
        _run_case(
            "Empty Input Validation",
            "Error Handling",
            "Reject whitespace-only or empty log submissions cleanly",
            test_empty_input_validation,
        ),
    ]

    passed = sum(1 for t in tests if t["status"] == "passed")
    failed = len(tests) - passed

    sample_benchmarks = [
        {
            "id": "checkout_db_cascade",
            "name": "Checkout & DB Timeout Cascade",
            "planted_root_cause": "PostgreSQL connection pool exhaustion (max_connections=100)",
            **checkout["optimization"],
            "unique_errors": checkout["metrics"]["unique_errors"],
            "critical_errors": checkout["metrics"]["critical_errors"],
        },
        {
            "id": "nginx_upstream_502",
            "name": "Nginx 502 Upstream Refused",
            "planted_root_cause": "Upstream app-backend:8000 refusing connections / no live upstreams",
            **nginx["optimization"],
            "unique_errors": nginx["metrics"]["unique_errors"],
            "critical_errors": nginx["metrics"]["critical_errors"],
        },
        {
            "id": "python_worker_traceback",
            "name": "Python Worker KeyError Traceback",
            "planted_root_cause": "Missing 'stripe_customer_id' key in webhook_handler.py after v2.14.0",
            **pyworker["optimization"],
            "unique_errors": pyworker["metrics"]["unique_errors"],
            "critical_errors": pyworker["metrics"]["critical_errors"],
        },
        {
            "id": "api_gateway_rate_limit",
            "name": "Redis Failover & Carrier API 429/504",
            "planted_root_cause": "Redis read-only replica failover causing cache stampede & HTTP 429 limits",
            **apigw["optimization"],
            "unique_errors": apigw["metrics"]["unique_errors"],
            "critical_errors": apigw["metrics"]["critical_errors"],
        },
    ]

    return {
        "summary": {
            "total": len(tests),
            "passed": passed,
            "failed": failed,
            "pass_rate": round((passed / len(tests)) * 100.0, 1) if tests else 0.0,
        },
        "tests": tests,
        "benchmarks": sample_benchmarks,
    }


def main() -> None:
    report = run_verification_suite()
    if "--json" in sys.argv:
        sys.stdout.write(json.dumps(report))
    else:
        summary = report["summary"]
        print(f"Incident Log Analyzer Verification Suite: {summary['passed']}/{summary['total']} passed ({summary['pass_rate']}%)")
        for t in report["tests"]:
            marker = "PASS" if t["status"] == "passed" else "FAIL"
            print(f"  [{marker}] {t['name']} ({t['duration_ms']}ms): {t['actual']}")
    sys.exit(0 if report["summary"]["failed"] == 0 else 1)


if __name__ == "__main__":
    main()
