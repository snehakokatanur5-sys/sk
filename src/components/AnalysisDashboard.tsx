import { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Search,
  Terminal,
} from 'lucide-react';
import type { AnalyzeResponse, PreprocessedResult, Severity } from '../types';
import { buildIncidentMarkdown } from '../utils/exportMarkdown';
import { formatBytes, getSeverityStyle } from '../utils/severity';

interface AnalysisDashboardProps {
  result: AnalyzeResponse | null;
  fallbackPreprocessed: PreprocessedResult | null;
  isAnalyzing: boolean;
  onQuickAnalyzeDefault: () => void;
  onInspectTokens: () => void;
}

const SEVERITY_FILTERS: ('All' | Severity)[] = ['All', 'Critical', 'High', 'Medium', 'Low'];

export function AnalysisDashboard({
  result,
  fallbackPreprocessed,
  isAnalyzing,
  onQuickAnalyzeDefault,
  onInspectTokens,
}: AnalysisDashboardProps) {
  const [timelineExpanded, setTimelineExpanded] = useState(true);
  const [timelineFilter, setTimelineFilter] = useState<'All' | Severity>('All');
  const [patternQuery, setPatternQuery] = useState('');
  const [checkedSteps, setCheckedSteps] = useState<Record<number, boolean>>({});
  const [copiedCommandIdx, setCopiedCommandIdx] = useState<number | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);
  const [showDigestPreview, setShowDigestPreview] = useState(false);

  const preprocessed = result?.preprocessed ?? fallbackPreprocessed;
  const analysis = result?.analysis ?? null;

  const filteredTimeline = useMemo(() => {
    if (!analysis) return [];
    if (timelineFilter === 'All') return analysis.incident_timeline;
    return analysis.incident_timeline.filter((item) => item.severity === timelineFilter);
  }, [analysis, timelineFilter]);

  const filteredPatterns = useMemo(() => {
    if (!preprocessed) return [];
    const q = patternQuery.trim().toLowerCase();
    if (!q) return preprocessed.top_patterns;
    return preprocessed.top_patterns.filter(
      (p) =>
        p.pattern.toLowerCase().includes(q) ||
        p.severity.toLowerCase().includes(q) ||
        p.level.toLowerCase().includes(q),
    );
  }, [preprocessed, patternQuery]);

  const handleCopyCommand = async (cmd: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCommandIdx(idx);
      setTimeout(() => setCopiedCommandIdx(null), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  const handleCopyReport = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(buildIncidentMarkdown(result));
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleDownloadReport = () => {
    if (!result) return;
    const md = buildIncidentMarkdown(result);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `incident-report-${Date.now()}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  // Loading Skeleton State (geometry-matched)
  if (isAnalyzing) {
    return (
      <section
        aria-live="polite"
        aria-label="Analyzing incident logs"
        className="flex flex-col gap-5"
      >
        <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-5 py-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Running Python Deduplication &amp; Gemini Root-Cause Analysis
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Compressing repetitive bursts, extracting timestamps, and generating evidence-backed hypotheses...
              </p>
            </div>
            <div className="h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-24 animate-pulse rounded-lg border border-slate-200 bg-white p-4"
            >
              <div className="h-3 w-20 rounded bg-slate-200" />
              <div className="mt-4 h-7 w-14 rounded bg-slate-200" />
            </div>
          ))}
        </div>

        <div className="h-44 animate-pulse rounded-lg border border-slate-200 bg-white p-5">
          <div className="h-4 w-48 rounded bg-slate-200" />
          <div className="mt-4 space-y-2.5">
            <div className="h-3 w-full rounded bg-slate-100" />
            <div className="h-3 w-5/6 rounded bg-slate-100" />
            <div className="h-3 w-4/6 rounded bg-slate-100" />
          </div>
        </div>

        <div className="h-56 animate-pulse rounded-lg border border-slate-200 bg-white p-5">
          <div className="h-4 w-40 rounded bg-slate-200" />
          <div className="mt-4 space-y-3">
            <div className="h-10 w-full rounded bg-slate-100" />
            <div className="h-10 w-full rounded bg-slate-100" />
            <div className="h-10 w-full rounded bg-slate-100" />
          </div>
        </div>
      </section>
    );
  }

  // Empty State (no analysis and no fallback preprocessed data)
  if (!analysis && !preprocessed) {
    return (
      <section
        aria-label="Analysis Results Empty State"
        className="flex h-full flex-col justify-between rounded-lg border border-slate-200 bg-white p-8"
      >
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight text-slate-900">
            Ready to Triage Your Production Logs
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Paste raw application logs on the left or upload a <span className="font-mono text-slate-800">.log</span> /{' '}
            <span className="font-mono text-slate-800">.txt</span> file. The analyzer first runs Python deduplication to
            collapse repetitive noise and save tokens, then sends the structured digest to Gemini for an evidence-grounded
            incident report.
          </p>

          <div className="mt-8 grid gap-6 border-t border-slate-200 pt-6 sm:grid-cols-3">
            <div>
              <p className="font-display text-sm font-semibold text-slate-900">
                01. Python Preprocessing
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Deduplicates repeated errors, groups multi-line Python tracebacks, extracts first/last timestamps, and
                measures exact byte &amp; token reduction.
              </p>
            </div>
            <div>
              <p className="font-display text-sm font-semibold text-slate-900">
                02. Fact vs. Hypothesis
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Clearly separates confirmed log observations from ranked root-cause hypotheses so missing telemetry is
                never fabricated.
              </p>
            </div>
            <div>
              <p className="font-display text-sm font-semibold text-slate-900">
                03. Actionable Runbook
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Generates a collapsible chronological timeline, checkable debugging steps with diagnostic commands, and
                immediate vs. long-term fixes.
              </p>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onQuickAnalyzeDefault}
              className="rounded-md bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              Load &amp; Analyze Checkout Sample
            </button>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-slate-200 pt-4 text-xs text-slate-500">
          <span>Severity Legend:</span>
          <span className="font-medium text-red-700">Red — Critical</span>
          <span className="font-medium text-orange-700">Orange — High</span>
          <span className="font-medium text-amber-800">Yellow — Medium</span>
          <span className="font-medium text-emerald-700">Green — Low</span>
        </div>
      </section>
    );
  }

  const metrics = preprocessed!.metrics;
  const opt = preprocessed!.optimization;
  const overallStyle = analysis ? getSeverityStyle(analysis.overall_severity) : getSeverityStyle('High');
  const compressedRatioPct =
    opt.original_bytes > 0
      ? Math.min(100, Math.max(4, Math.round((opt.compressed_bytes / opt.original_bytes) * 100)))
      : 100;

  return (
    <section aria-label="Incident Analysis Dashboard" className="flex flex-col gap-5">
      {/* 1. Incident Header & Export Actions */}
      {analysis && (
        <div className="flex flex-wrap items-start justify-between gap-4 rounded-lg border border-slate-200 bg-white px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500">
              <span
                className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-semibold ${overallStyle.surface} ${overallStyle.border} ${overallStyle.text}`}
              >
                <span className={`h-2 w-2 rounded-xs ${overallStyle.marker}`} aria-hidden="true" />
                {analysis.overall_severity} Severity
              </span>
              {metrics.first_timestamp && metrics.last_timestamp && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {metrics.first_timestamp} to {metrics.last_timestamp}
                  </span>
                </>
              )}
              {result?.filename && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{result.filename}</span>
                </>
              )}
            </div>
            <h2 className="mt-2 font-display text-xl font-bold tracking-tight text-slate-950">
              {analysis.incident_title}
            </h2>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleCopyReport}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50"
            >
              {copiedReport ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Markdown</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownloadReport}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export .md</span>
            </button>
          </div>
        </div>
      )}

      {/* 2. 4-Column KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Total Log Entries</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
            {metrics.total_entries}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {metrics.processed_entries} unique patterns
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Total Unique Errors</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-orange-700 tabular-nums">
            {metrics.unique_errors}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Critical, High &amp; Medium
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Critical Errors</div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              metrics.critical_errors > 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {metrics.critical_errors}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {metrics.critical_unique_patterns} critical pattern
            {metrics.critical_unique_patterns === 1 ? '' : 's'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Repeated Errors</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
            {metrics.repeated_errors}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {metrics.repeated_error_patterns} burst pattern
            {metrics.repeated_error_patterns === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {/* 3. Token Optimization & Compression Comparison */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Token Optimization Summary
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Measured payload reduction achieved by Python preprocessing before calling Gemini.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-sm font-semibold text-emerald-700 tabular-nums">
              {opt.compression_percentage}% smaller
            </span>
            <button
              type="button"
              onClick={onInspectTokens}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
            >
              Open Full Diff
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 text-xs sm:grid-cols-4">
          <div>
            <div className="text-slate-500">Original Entries</div>
            <div className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
              {opt.original_entry_count}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Processed Patterns</div>
            <div className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
              {opt.processed_entry_count}{' '}
              <span className="text-xs font-normal text-slate-500">
                (-{opt.entry_reduction_percentage}%)
              </span>
            </div>
          </div>
          <div>
            <div className="text-slate-500">Original Input Size</div>
            <div className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
              {formatBytes(opt.original_bytes)}{' '}
              <span className="text-xs font-normal text-slate-500">
                (~{opt.estimated_original_tokens} tok)
              </span>
            </div>
          </div>
          <div>
            <div className="text-slate-500">Compressed Size</div>
            <div className="mt-1 font-mono text-base font-semibold text-emerald-700 tabular-nums">
              {formatBytes(opt.compressed_bytes)}{' '}
              <span className="text-xs font-normal text-slate-500">
                (~{opt.estimated_compressed_tokens} tok)
              </span>
            </div>
          </div>
        </div>

        <div className="mt-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Sent to Gemini ({compressedRatioPct}% of original payload)</span>
            <button
              type="button"
              onClick={() => setShowDigestPreview((v) => !v)}
              className="font-medium text-slate-700 hover:text-slate-950"
            >
              {showDigestPreview ? 'Hide Compressed Digest' : 'Inspect Compressed Digest'}
            </button>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-sm bg-slate-200">
            <div
              className="h-full bg-blue-600 transition-transform duration-200"
              style={{ width: `${compressedRatioPct}%` }}
            />
          </div>
          {showDigestPreview && (
            <pre className="mt-3 max-h-48 overflow-auto rounded-md border border-slate-200 bg-slate-950 p-3 font-mono text-xs leading-relaxed text-slate-200">
              {preprocessed!.compressed_text}
            </pre>
          )}
        </div>
      </div>

      {/* 4. Incident Summary & Fact-vs-Hypothesis Separation */}
      {analysis && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Incident Summary
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-slate-700">
            {analysis.incident_summary}
          </p>

          <div className="mt-5 grid gap-6 border-t border-slate-200 pt-5 md:grid-cols-2">
            <div>
              <h4 className="font-display text-xs font-semibold text-slate-900">
                Confirmed Facts (Directly Observed in Logs)
              </h4>
              <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-700">
                {analysis.confirmed_facts.map((fact, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-xs bg-emerald-600" aria-hidden="true" />
                    <span>{fact}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="border-t border-slate-100 pt-4 md:border-t-0 md:border-l md:border-slate-200 md:pt-0 md:pl-6">
              <h4 className="font-display text-xs font-semibold text-slate-900">
                Unconfirmed Gaps / Missing Log Telemetry
              </h4>
              <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-600">
                {analysis.missing_information.map((gap, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-xs bg-amber-500" aria-hidden="true" />
                    <span>{gap}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* 5. Collapsible Incident Timeline */}
      {analysis && (
        <div className="rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <button
              type="button"
              onClick={() => setTimelineExpanded((prev) => !prev)}
              aria-expanded={timelineExpanded}
              className="flex items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              {timelineExpanded ? (
                <ChevronUp className="h-4 w-4 text-slate-500" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-500" />
              )}
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Incident Timeline
              </h3>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                ({analysis.incident_timeline.length} events)
              </span>
            </button>

            {timelineExpanded && (
              <div
                role="group"
                aria-label="Filter timeline by severity"
                className="flex items-center gap-1 rounded-md bg-slate-100 p-0.5"
              >
                {SEVERITY_FILTERS.map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setTimelineFilter(sev)}
                    className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      timelineFilter === sev
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {sev}
                  </button>
                ))}
              </div>
            )}
          </div>

          {timelineExpanded && (
            <div className="border-t border-slate-200">
              {filteredTimeline.length === 0 ? (
                <p className="px-5 py-6 text-xs text-slate-500">
                  No timeline events match the {timelineFilter} severity filter.
                </p>
              ) : (
                <ol className="divide-y divide-slate-100">
                  {filteredTimeline.map((item, idx) => {
                    const sevStyle = getSeverityStyle(item.severity);
                    return (
                      <li
                        key={`${item.timestamp}-${idx}`}
                        className="flex flex-col gap-1.5 px-5 py-3 text-xs sm:flex-row sm:items-baseline sm:gap-4"
                      >
                        <span className="w-40 shrink-0 font-mono text-slate-500 tabular-nums">
                          {item.timestamp}
                        </span>
                        <span
                          className={`w-16 shrink-0 font-semibold ${sevStyle.text}`}
                        >
                          {item.severity}
                        </span>
                        <span className="min-w-0 flex-1 text-slate-800">
                          {item.event}
                        </span>
                        <span className="shrink-0 font-mono text-slate-500 tabular-nums">
                          ×{item.occurrences} · {item.is_confirmed_fact ? 'Confirmed' : 'Inferred'}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          )}
        </div>
      )}

      {/* 6. Likely Root Causes Ranked by Confidence */}
      {analysis && (
        <div className="rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Likely Root Causes (Ranked by Confidence)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Hypotheses ranked by alignment with observed evidence. Always verify against live infrastructure telemetry.
            </p>
          </div>

          <div className="divide-y divide-slate-200">
            {analysis.likely_root_causes.map((rc, idx) => {
              const sevStyle = getSeverityStyle(rc.severity);
              const pct = Math.min(100, Math.max(1, rc.confidence_percent));
              return (
                <article key={idx} className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-700 tabular-nums">
                          #{idx + 1}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-semibold ${sevStyle.text}`}>{rc.severity}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-slate-600">{rc.component}</span>
                      </div>
                      <h4 className="mt-1 font-display text-sm font-semibold text-slate-950">
                        {rc.title}
                      </h4>
                    </div>

                    <div className="w-32 shrink-0 text-right">
                      <div className="font-mono text-sm font-bold text-slate-950 tabular-nums">
                        {pct}% confidence
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-xs bg-slate-200">
                        <div
                          className={`h-full ${sevStyle.bar}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="mt-3.5 grid gap-4 text-xs leading-relaxed md:grid-cols-2">
                    <div>
                      <span className="font-semibold text-slate-800">Confirmed Evidence: </span>
                      <span className="text-slate-600">{rc.confirmed_evidence}</span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-800">Hypothesis Rationale: </span>
                      <span className="text-slate-600">{rc.hypothesis_explanation}</span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* 7. Suggested Debugging Steps & Recommended Solutions */}
      {analysis && (
        <div className="grid gap-5 lg:grid-cols-2">
          {/* Debugging Steps */}
          <div className="rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Suggested Debugging Steps
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Check off steps as you verify them on call.
              </p>
            </div>
            <ol className="divide-y divide-slate-100">
              {analysis.debugging_steps.map((step, idx) => {
                const isDone = Boolean(checkedSteps[idx]);
                return (
                  <li key={idx} className="p-4">
                    <div className="flex items-start gap-3">
                      <input
                        id={`debug-step-${idx}`}
                        type="checkbox"
                        checked={isDone}
                        onChange={() =>
                          setCheckedSteps((prev) => ({ ...prev, [idx]: !prev[idx] }))
                        }
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                      />
                      <div className="min-w-0 flex-1">
                        <label
                          htmlFor={`debug-step-${idx}`}
                          className={`block cursor-pointer text-xs font-semibold ${
                            isDone ? 'text-slate-400 line-through' : 'text-slate-900'
                          }`}
                        >
                          {step.step_number}. {step.action}
                        </label>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">
                          {step.rationale}
                        </p>
                        {step.command_or_check && (
                          <div className="mt-2 flex items-center justify-between gap-2 rounded border border-slate-200 bg-slate-950 px-3 py-2 font-mono text-[11px] text-slate-100">
                            <div className="flex min-w-0 items-center gap-2">
                              <Terminal className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                              <code className="truncate">{step.command_or_check}</code>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCopyCommand(step.command_or_check, idx)}
                              className="shrink-0 text-slate-400 hover:text-white"
                              aria-label="Copy diagnostic command"
                            >
                              {copiedCommandIdx === idx ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Recommended Solutions */}
          <div className="rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Recommended Solutions
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Immediate mitigation paired with long-term reliability hardening.
              </p>
            </div>
            <div className="divide-y divide-slate-100">
              {analysis.recommended_solutions.map((sol, idx) => (
                <div key={idx} className="p-4">
                  <div className="text-xs font-medium text-blue-700">
                    {sol.timeframe}
                  </div>
                  <h4 className="mt-1 font-display text-xs font-semibold text-slate-900">
                    {sol.title}
                  </h4>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {sol.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 8. Top 10 Unique Error Patterns Table */}
      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Top 10 Unique Error Patterns
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Deduplicated by Python preprocessing with occurrence counts and first/last timestamps.
            </p>
          </div>
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={patternQuery}
              onChange={(e) => setPatternQuery(e.target.value)}
              placeholder="Filter error patterns..."
              aria-label="Filter error patterns"
              className="h-8 w-full rounded-md border border-slate-200 bg-slate-50 pr-3 pl-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <th className="px-4 py-2.5 font-medium">Error Pattern</th>
                <th className="px-4 py-2.5 font-medium">Severity</th>
                <th className="px-4 py-2.5 text-right font-medium">Count</th>
                <th className="px-4 py-2.5 font-medium">First Seen</th>
                <th className="px-4 py-2.5 font-medium">Last Seen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPatterns.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    No unique error patterns match your filter.
                  </td>
                </tr>
              ) : (
                filteredPatterns.map((item, idx) => {
                  const sevStyle = getSeverityStyle(item.severity);
                  return (
                    <tr key={idx} className="hover:bg-slate-50/80">
                      <td className="max-w-md px-4 py-2.5 font-mono text-[11px] text-slate-800">
                        <span className="line-clamp-2 break-words">{item.pattern}</span>
                      </td>
                      <td className={`px-4 py-2.5 font-semibold whitespace-nowrap ${sevStyle.text}`}>
                        {item.severity}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {item.count}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                        {item.first_seen || 'n/a'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                        {item.last_seen || 'n/a'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
