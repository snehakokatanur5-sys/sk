"""
Gemini API incident analysis module for the Python Flask backend.
Uses the modern google-genai SDK with strict structured JSON output and
fact-vs-hypothesis separation.
"""

from __future__ import annotations

import json
import os
import time
from typing import Any, Dict

from google import genai
from google.genai import types

MODEL_NAME = "gemini-4-hydrogen"

SYSTEM_INSTRUCTION = """You are a senior Site Reliability Engineer (SRE) assisting an on-call engineer during a live production incident.
Analyze the preprocessed, deduplicated server log digest carefully.

CRITICAL ACCURACY RULES:
1. NEVER invent, fabricate, or assume log lines, timestamps, IP addresses, service names, or metrics that do not appear in the provided digest.
2. Clearly distinguish between:
   - confirmed_facts: statements directly observed in the log digest (cite timestamps and counts).
   - hypotheses / unconfirmed_gaps: plausible root causes or missing telemetry that would need verification.
3. Rank likely_root_causes from highest to lowest confidence_percent (integer 1-100).
4. Assign overall_severity and item severities strictly from: "Critical", "High", "Medium", "Low".
5. Order incident_timeline strictly in chronological order based on observed timestamps.
6. Provide actionable, beginner-friendly debugging_steps (include concrete CLI/SQL/diagnostic commands where appropriate) and practical recommended_solutions (both immediate mitigation and long-term prevention).
Return valid JSON matching the requested schema."""


RESPONSE_SCHEMA = types.Schema(
    type=types.Type.OBJECT,
    properties={
        "incident_title": types.Schema(type=types.Type.STRING),
        "overall_severity": types.Schema(type=types.Type.STRING, enum=["Critical", "High", "Medium", "Low"]),
        "incident_summary": types.Schema(type=types.Type.STRING),
        "confirmed_facts": types.Schema(type=types.Type.ARRAY, items=types.Schema(type=types.Type.STRING)),
        "missing_information": types.Schema(type=types.Type.ARRAY, items=types.Schema(type=types.Type.STRING)),
        "incident_timeline": types.Schema(
            type=types.Type.ARRAY,
            items=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "timestamp": types.Schema(type=types.Type.STRING),
                    "severity": types.Schema(type=types.Type.STRING, enum=["Critical", "High", "Medium", "Low"]),
                    "event": types.Schema(type=types.Type.STRING),
                    "occurrences": types.Schema(type=types.Type.INTEGER),
                    "is_confirmed_fact": types.Schema(type=types.Type.BOOLEAN),
                },
                required=["timestamp", "severity", "event", "occurrences", "is_confirmed_fact"],
            ),
        ),
        "likely_root_causes": types.Schema(
            type=types.Type.ARRAY,
            items=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "title": types.Schema(type=types.Type.STRING),
                    "confidence_percent": types.Schema(type=types.Type.INTEGER),
                    "severity": types.Schema(type=types.Type.STRING, enum=["Critical", "High", "Medium", "Low"]),
                    "component": types.Schema(type=types.Type.STRING),
                    "confirmed_evidence": types.Schema(type=types.Type.STRING),
                    "hypothesis_explanation": types.Schema(type=types.Type.STRING),
                },
                required=[
                    "title",
                    "confidence_percent",
                    "severity",
                    "component",
                    "confirmed_evidence",
                    "hypothesis_explanation",
                ],
            ),
        ),
        "debugging_steps": types.Schema(
            type=types.Type.ARRAY,
            items=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "step_number": types.Schema(type=types.Type.INTEGER),
                    "action": types.Schema(type=types.Type.STRING),
                    "rationale": types.Schema(type=types.Type.STRING),
                    "command_or_check": types.Schema(type=types.Type.STRING),
                },
                required=["step_number", "action", "rationale", "command_or_check"],
            ),
        ),
        "recommended_solutions": types.Schema(
            type=types.Type.ARRAY,
            items=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "title": types.Schema(type=types.Type.STRING),
                    "timeframe": types.Schema(type=types.Type.STRING, enum=["Immediate Mitigation", "Long-Term Prevention"]),
                    "description": types.Schema(type=types.Type.STRING),
                },
                required=["title", "timeframe", "description"],
            ),
        ),
    },
    required=[
        "incident_title",
        "overall_severity",
        "incident_summary",
        "confirmed_facts",
        "missing_information",
        "incident_timeline",
        "likely_root_causes",
        "debugging_steps",
        "recommended_solutions",
    ],
)


def analyze_incident_with_gemini(preprocessed: Dict[str, Any]) -> Dict[str, Any]:
    """Call Gemini API using the compressed log digest and return parsed JSON analysis."""
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY environment variable is not configured on the server.")

    client = genai.Client(api_key=api_key)
    prompt = (
        "Analyze the following preprocessed production incident log digest and produce "
        "a complete on-call incident report. Do not invent any missing log lines.\n\n"
        f"{preprocessed['compressed_text']}"
    )

    last_error: Exception | None = None
    for attempt in range(3):
        try:
            response = client.models.generate_content(
                model=MODEL_NAME,
                contents=prompt,
                config=types.GenerateContentConfig(
                    system_instruction=SYSTEM_INSTRUCTION,
                    response_mime_type="application/json",
                    response_schema=RESPONSE_SCHEMA,
                ),
            )
            text = (response.text or "").strip()
            if not text:
                raise RuntimeError("Gemini returned an empty response.")
            parsed = json.loads(text)
            parsed["likely_root_causes"] = sorted(
                parsed.get("likely_root_causes", []),
                key=lambda item: item.get("confidence_percent", 0),
                reverse=True,
            )
            return parsed
        except Exception as exc:
            last_error = exc
            if attempt < 2:
                time.sleep(0.8 * (2**attempt))

    raise RuntimeError(f"Gemini analysis failed after retries: {last_error}")
