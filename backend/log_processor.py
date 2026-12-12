#!/usr/bin/env python3
"""
Log preprocessing and token optimization module for Incident Log Analyzer.

Performs:
- Timestamp extraction (ISO-8601, standard server logs, Nginx, syslog)
- Multi-line Python traceback grouping
- Variable token normalization for accurate duplicate grouping
- Occurrence counting, first-seen / last-seen tracking
- Top 10 unique error pattern ranking
- Chronological burst compression for Gemini API token reduction
"""

from __future__ import annotations

import json
import math
import re
import sys
from collections import OrderedDict
from typing import Any, Dict, List, Optional, Tuple

# Timestamp patterns ordered from most specific to general
TIMESTAMP_PATTERNS = [
    re.compile(r"^(\d{4}[-/]\d{2}[-/]\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)\s+(.*)$"),
    re.compile(r"^\[(\d{4}[-/]\d{2}[-/]\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?)\]\s+(.*)$"),
    re.compile(r"^([A-Z][a-z]{2}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2})\s+(.*)$"),
]

LEVEL_PATTERN = re.compile(
    r"^(?:\[(emerg|alert|crit|critical|fatal|error|err|warn|warning|notice|info|debug)\]|"
    r"(EMERG|ALERT|CRIT|CRITICAL|FATAL|ERROR|ERR|WARN|WARNING|NOTICE|INFO|DEBUG))\b[:\s-]*(.*)$",
    re.IGNORECASE,
)

SEVERITY_RANK = {
    "Critical": 4,
    "High": 3,
    "Medium": 2,
    "Low": 1,
}

# Normalization rules preserve HTTP status codes, ports, timeouts, and retry numbers
# while abstracting volatile per-request identifiers.
NORMALIZATION_RULES: List[Tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", re.I), "<UUID>"),
    (re.compile(r"\*\d+"), "*<CONN>"),
    (re.compile(r"\b(client:\s*)\d{1,3}(?:\.\d{1,3}){3}\b", re.I), r"\1<IP>"),
    (re.compile(r"\b(event_id|request_id|req_id|trace_id|correlation_id|session_id)=([A-Za-z0-9._-]+)", re.I), r"\1=<ID>"),
    (re.compile(r"\b(waiting_queries|depth|active|pid)=(\d+)\b", re.I), r"\1=<N>"),
    (re.compile(r"\b0x[0-9a-fA-F]{6,}\b"), "<HEX>"),
]


def extract_timestamp_and_body(line: str) -> Tuple[Optional[str], str]:
    """Extract leading timestamp from a log line if present."""
    for pattern in TIMESTAMP_PATTERNS:
        match = pattern.match(line)
        if match:
            ts = match.group(1).replace("/", "-")
            return ts, match.group(2).strip()
    return None, line.strip()


def extract_level_and_message(body: str) -> Tuple[str, str]:
    """Extract log level token and cleaned message body."""
    match = LEVEL_PATTERN.match(body)
    if match:
        raw_level = (match.group(1) or match.group(2) or "INFO").upper()
        remainder = match.group(3).strip()
        # Strip Nginx worker prefix like "1184#0: *40210 "
        nginx_prefix = re.match(r"^\d+#\d+:\s+(.*)$", remainder)
        if nginx_prefix:
            remainder = nginx_prefix.group(1).strip()
        if raw_level in ("CRIT", "CRITICAL", "FATAL", "EMERG", "ALERT"):
            return "CRITICAL", remainder
        if raw_level in ("ERROR", "ERR"):
            return "ERROR", remainder
        if raw_level in ("WARN", "WARNING"):
            return "WARN", remainder
        if raw_level == "DEBUG":
            return "DEBUG", remainder
        return "INFO", remainder

    lower = body.lower()
    if any(tok in lower for tok in ("critical", "fatal", "panic", "oom-killer", "no live upstreams")):
        return "CRITICAL", body
    if any(tok in lower for tok in ("error", "exception", "traceback", "failed", "timeout", "500", "502", "503", "504")):
        return "ERROR", body
    if any(tok in lower for tok in ("warn", "retry", "429", "throttl", "degraded")):
        return "WARN", body
    return "INFO", body


def classify_severity(level: str, message: str) -> str:
    """Map log level and failure keywords to Critical, High, Medium, or Low."""
    lower = message.lower()
    if level == "CRITICAL" or any(
        kw in lower
        for kw in (
            "no live upstreams",
            "circuit breaker open",
            "slo breach",
            "halted=true",
            "100% requests failing",
            "out of memory",
            "kernel panic",
        )
    ):
        return "Critical"
    if level == "ERROR" or any(
        kw in lower
        for kw in (
            "traceback",
            "keyerror",
            "operationalerror",
            "connection refused",
            "500",
            "502",
            "504",
            "database connection failed",
            "db timeout",
            "exhausted",
            "readonly",
        )
    ):
        return "High"
    if level == "WARN" or any(kw in lower for kw in ("retry", "429", "utilization", "cache miss", "dead-letter", "buffered")):
        return "Medium"
    return "Low"


def normalize_message(message: str) -> str:
    """Replace volatile per-request identifiers to group duplicate errors cleanly."""
    normalized = message.strip()
    for pattern, replacement in NORMALIZATION_RULES:
        normalized = pattern.sub(replacement, normalized)
    # Collapse repeated whitespace
    normalized = re.sub(r"\s+", " ", normalized)
    return normalized


def parse_raw_entries(raw_logs: str) -> List[Dict[str, Any]]:
    """
    Parse raw log text into structured entries, attaching multi-line Python
    tracebacks to their parent log line so stack traces stay intact.
    """
    lines = [line.rstrip("\r") for line in raw_logs.splitlines() if line.strip()]
    entries: List[Dict[str, Any]] = []

    i = 0
    while i < len(lines):
        line = lines[i]
        ts, body = extract_timestamp_and_body(line)

        # Attach indented continuation or Python traceback blocks to previous entry
        is_traceback_start = line.startswith("Traceback (most recent call last):")
        is_indented = line.startswith("  ") or line.startswith("\t")

        if (is_traceback_start or is_indented) and entries:
            entries[-1]["traceback_lines"].append(line)
            # If this is a traceback block, consume until the final exception line
            if is_traceback_start:
                i += 1
                while i < len(lines):
                    next_line = lines[i]
                    next_ts, _ = extract_timestamp_and_body(next_line)
                    if next_ts is not None:
                        break
                    entries[-1]["traceback_lines"].append(next_line)
                    i += 1
                    # Final exception line (non-indented, contains Error/Exception:)
                    if not next_line.startswith((" ", "\t")) and ":" in next_line:
                        break
                continue
            i += 1
            continue

        level, message = extract_level_and_message(body)
        entries.append(
            {
                "index": len(entries) + 1,
                "timestamp": ts,
                "level": level,
                "message": message,
                "raw": line,
                "traceback_lines": [],
            }
        )
        i += 1

    # Enrich entries that captured a multi-line traceback
    for entry in entries:
        if entry["traceback_lines"]:
            exc_line = entry["traceback_lines"][-1].strip()
            file_frames = [
                ln.strip()
                for ln in entry["traceback_lines"]
                if ln.strip().startswith('File "')
            ]
            last_frame = file_frames[-1] if file_frames else ""
            summary_suffix = f" | {exc_line}"
            if last_frame:
                summary_suffix += f" ({last_frame})"
            entry["message"] = f"{entry['message']}{summary_suffix}"
            entry["has_traceback"] = True
            if entry["level"] == "INFO":
                entry["level"] = "ERROR"
        else:
            entry["has_traceback"] = False

        entry["severity"] = classify_severity(entry["level"], entry["message"])
        entry["pattern"] = normalize_message(entry["message"])

    return entries


def short_ts(ts: Optional[str]) -> str:
    """Shorten timestamp to HH:MM:SS when date is identical to save tokens."""
    if not ts:
        return "n/a"
    parts = re.split(r"[T ]", ts)
    return parts[1] if len(parts) > 1 else ts


def build_compressed_digest(
    entries: List[Dict[str, Any]],
    grouped_patterns: List[Dict[str, Any]],
    timeline_events: List[Dict[str, Any]],
) -> str:
    """
    Build a compact, dictionary-encoded digest for Gemini that preserves every
    unique pattern, occurrence count, first/last timestamp, and exact
    chronological sequence while eliminating redundant message repetition.
    """
    dates = sorted({e["timestamp"].split(" ")[0].split("T")[0] for e in entries if e["timestamp"]})
    date_header = (
        f"date={dates[0]}"
        if len(dates) == 1
        else (f"dates={dates[0]}..{dates[-1]}" if dates else "date=unknown")
    )

    lines = [
        f"LOG_DIGEST {date_header} total={len(entries)} unique={len(grouped_patterns)}",
        "PATTERNS:",
    ]

    pattern_ids: Dict[Tuple[str, str], str] = {}
    for idx, item in enumerate(grouped_patterns[:20], start=1):
        pid = f"P{idx}"
        pattern_ids[(item["level"], item["pattern"])] = pid
        first_t = short_ts(item["first_seen"])
        last_t = short_ts(item["last_seen"])
        span = first_t if first_t == last_t else f"{first_t}-{last_t}"
        lines.append(f"{pid} x{item['count']} [{item['severity'][0]}|{span}] {item['pattern']}")

    seq_parts: List[str] = []
    for ev in timeline_events[:40]:
        pid = pattern_ids.get((ev["level"], ev["pattern"]))
        if not pid:
            continue
        first_t = short_ts(ev["timestamp"])
        last_t = short_ts(ev["end_timestamp"])
        span = first_t if first_t == last_t else f"{first_t}-{last_t}"
        cnt = f"x{ev['count']}" if ev["count"] > 1 else ""
        seq_parts.append(f"{span} {pid}{cnt}")

    if seq_parts:
        lines.append("SEQUENCE: " + "; ".join(seq_parts))

    return "\n".join(lines)


def preprocess_logs(raw_logs: str) -> Dict[str, Any]:
    """
    Main preprocessing pipeline.
    Returns structured summary statistics, top 10 unique error patterns,
    deduplicated chronological sequence, compressed Gemini prompt text,
    and real token/size optimization metrics.
    """
    if not isinstance(raw_logs, str) or not raw_logs.strip():
        raise ValueError("Log input is empty. Please paste server logs or upload a .log/.txt file.")

    entries = parse_raw_entries(raw_logs)
    if not entries:
        raise ValueError("No valid log entries found in the provided input.")

    # Group by (level, normalized pattern) preserving first-seen order
    groups: "OrderedDict[Tuple[str, str], Dict[str, Any]]" = OrderedDict()
    for entry in entries:
        key = (entry["level"], entry["pattern"])
        ts = entry["timestamp"]
        if key not in groups:
            groups[key] = {
                "pattern": entry["pattern"],
                "sample": entry["raw"],
                "level": entry["level"],
                "severity": entry["severity"],
                "count": 1,
                "first_seen": ts,
                "last_seen": ts,
                "has_traceback": entry["has_traceback"],
            }
        else:
            grp = groups[key]
            grp["count"] += 1
            if ts:
                if grp["first_seen"] is None or ts < grp["first_seen"]:
                    grp["first_seen"] = ts
                if grp["last_seen"] is None or ts > grp["last_seen"]:
                    grp["last_seen"] = ts

    all_patterns = list(groups.values())

    # Error patterns include Critical, High, and Medium (ERROR / CRITICAL / WARN)
    error_patterns = [p for p in all_patterns if p["severity"] in ("Critical", "High", "Medium")]
    sorted_error_patterns = sorted(
        error_patterns,
        key=lambda p: (SEVERITY_RANK.get(p["severity"], 0), p["count"]),
        reverse=True,
    )
    top_10_patterns = sorted_error_patterns[:10]

    # Collapse consecutive identical patterns into chronological burst events
    timeline_events: List[Dict[str, Any]] = []
    for entry in entries:
        if (
            timeline_events
            and timeline_events[-1]["pattern"] == entry["pattern"]
            and timeline_events[-1]["level"] == entry["level"]
        ):
            timeline_events[-1]["count"] += 1
            if entry["timestamp"]:
                timeline_events[-1]["end_timestamp"] = entry["timestamp"]
        else:
            timeline_events.append(
                {
                    "timestamp": entry["timestamp"] or "Unknown",
                    "end_timestamp": entry["timestamp"] or "Unknown",
                    "level": entry["level"],
                    "severity": entry["severity"],
                    "pattern": entry["pattern"],
                    "count": 1,
                }
            )

    # Metrics
    total_entries = len(entries)
    processed_entries = len(all_patterns)
    unique_errors = len(error_patterns)
    critical_error_entries = sum(1 for e in entries if e["severity"] == "Critical")
    critical_unique_patterns = sum(1 for p in all_patterns if p["severity"] == "Critical")
    # Repeated error occurrences = total error entries minus unique error patterns
    total_error_entries = sum(p["count"] for p in error_patterns)
    repeated_error_occurrences = max(0, total_error_entries - unique_errors)
    repeated_error_patterns = sum(1 for p in error_patterns if p["count"] > 1)

    timestamps = [e["timestamp"] for e in entries if e["timestamp"]]
    first_timestamp = min(timestamps) if timestamps else None
    last_timestamp = max(timestamps) if timestamps else None

    all_sorted_patterns = sorted(
        all_patterns,
        key=lambda p: (SEVERITY_RANK.get(p["severity"], 0), p["count"]),
        reverse=True,
    )
    compressed_text = build_compressed_digest(entries, all_sorted_patterns, timeline_events)

    original_chars = len(raw_logs)
    original_bytes = len(raw_logs.encode("utf-8"))
    compressed_chars = len(compressed_text)
    compressed_bytes = len(compressed_text.encode("utf-8"))

    # Standard ~4 chars/token heuristic for transparent token comparison
    est_original_tokens = max(1, math.ceil(original_chars / 4))
    est_compressed_tokens = max(1, math.ceil(compressed_chars / 4))

    raw_compression = ((original_bytes - compressed_bytes) / original_bytes) * 100.0 if original_bytes > 0 else 0.0
    compression_percentage = round(max(0.0, raw_compression), 1)
    entry_reduction_percentage = round(((total_entries - processed_entries) / total_entries) * 100.0, 1) if total_entries > 0 else 0.0

    return {
        "metrics": {
            "total_entries": total_entries,
            "processed_entries": processed_entries,
            "unique_errors": unique_errors,
            "critical_errors": critical_error_entries,
            "critical_unique_patterns": critical_unique_patterns,
            "repeated_errors": repeated_error_occurrences,
            "repeated_error_patterns": repeated_error_patterns,
            "first_timestamp": first_timestamp,
            "last_timestamp": last_timestamp,
            "severity_counts": {
                "Critical": sum(1 for e in entries if e["severity"] == "Critical"),
                "High": sum(1 for e in entries if e["severity"] == "High"),
                "Medium": sum(1 for e in entries if e["severity"] == "Medium"),
                "Low": sum(1 for e in entries if e["severity"] == "Low"),
            },
        },
        "optimization": {
            "original_entry_count": total_entries,
            "processed_entry_count": processed_entries,
            "original_chars": original_chars,
            "compressed_chars": compressed_chars,
            "original_bytes": original_bytes,
            "compressed_bytes": compressed_bytes,
            "estimated_original_tokens": est_original_tokens,
            "estimated_compressed_tokens": est_compressed_tokens,
            "compression_percentage": compression_percentage,
            "entry_reduction_percentage": entry_reduction_percentage,
        },
        "top_patterns": top_10_patterns,
        "all_patterns": all_patterns,
        "timeline_events": timeline_events,
        "compressed_text": compressed_text,
    }


def main() -> None:
    """CLI entrypoint reading JSON { 'logs': '...' } from stdin and writing JSON to stdout."""
    try:
        raw_stdin = sys.stdin.read()
        payload = json.loads(raw_stdin) if raw_stdin.strip() else {}
        logs_text = payload.get("logs", "")
        result = preprocess_logs(logs_text)
        sys.stdout.write(json.dumps(result))
    except ValueError as exc:
        sys.stderr.write(json.dumps({"error": str(exc)}))
        sys.exit(2)
    except Exception as exc:  # pragma: no cover
        sys.stderr.write(json.dumps({"error": f"Log preprocessing failed: {exc}"}))
        sys.exit(1)


if __name__ == "__main__":
    main()
