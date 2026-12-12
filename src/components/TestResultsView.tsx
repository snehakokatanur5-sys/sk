import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Play, RefreshCw, XCircle } from 'lucide-react';
import type { AnalyzeResponse, SampleLog, VerificationReport } from '../types';
import { formatBytes } from '../utils/severity';

interface TestResultsViewProps {
  samples: SampleLog[];
}

export function TestResultsView({ samples }: TestResultsViewProps) {
  const [report, setReport] = useState<VerificationReport | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [liveChecking, setLiveChecking] = useState(false);
  const [liveResult, setLiveResult] = useState<{
    sampleTitle: string;
    expectedRootCause: string;
    detectedTitle: string;
    detectedTopCause: string;
    confidence: number;
    compressionPct: number;
    timelineCount: number;
    debuggingStepCount: number;
    matchedKeywords: boolean;
  } | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);

  const runSuite = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/run-tests', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to execute Python verification suite.');
      }
      setReport(data as VerificationReport);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run verification suite.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void runSuite();
  }, []);

  const runLiveAiVerification = async () => {
    const targetSample =
      samples.find((s) => s.id === 'checkout_db_cascade') ?? samples[0];
    if (!targetSample) return;

    setLiveChecking(true);
    setLiveError(null);
    setLiveResult(null);

    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          logs: targetSample.content,
          filename: targetSample.filename,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Live Gemini verification failed.');
      }
      const typed = data as AnalyzeResponse;
      const topCause = typed.analysis.likely_root_causes[0];
      const combinedText = `${typed.analysis.incident_summary} ${topCause?.title ?? ''} ${
        topCause?.hypothesis_explanation ?? ''
      }`.toLowerCase();
      const matchedKeywords =
        combinedText.includes('pool') ||
        combinedText.includes('max_connections') ||
        combinedText.includes('database') ||
        combinedText.includes('db timeout');

      setLiveResult({
        sampleTitle: targetSample.title,
        expectedRootCause: targetSample.expected_root_cause,
        detectedTitle: typed.analysis.incident_title,
        detectedTopCause: topCause ? topCause.title : 'None returned',
        confidence: topCause ? topCause.confidence_percent : 0,
        compressionPct: typed.preprocessed.optimization.compression_percentage,
        timelineCount: typed.analysis.incident_timeline.length,
        debuggingStepCount: typed.analysis.debugging_steps.length,
        matchedKeywords,
      });
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : 'Live Gemini verification failed.');
    } finally {
      setLiveChecking(false);
    }
  };

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950">
            Automated Verification &amp; Test Results
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">
            Live execution results from <code className="font-mono text-xs text-slate-800">backend/test_analyzer.py</code>{' '}
            verifying duplicate detection, grouping counts, timestamps, chronological ordering, Python traceback parsing,
            and measured token compression across all four sample incidents.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={runSuite}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Re-Run Python Suite</span>
          </button>

          <button
            type="button"
            onClick={runLiveAiVerification}
            disabled={liveChecking || samples.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-blue-700 disabled:bg-blue-400"
          >
            {liveChecking ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Verifying with Gemini...</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                <span>Verify Live Gemini Root Cause</span>
              </>
            )}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Live End-to-End Gemini Verification Result */}
      {liveError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>{liveError}</span>
        </div>
      )}

      {liveResult && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              {liveResult.matchedKeywords ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <XCircle className="h-4 w-4 text-red-600" />
              )}
              <h2 className="font-display text-sm font-semibold text-slate-900">
                End-to-End Gemini Verification: {liveResult.sampleTitle}
              </h2>
            </div>
            <span
              className={`font-mono text-xs font-semibold ${
                liveResult.matchedKeywords ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {liveResult.matchedKeywords ? 'ROOT CAUSE MATCHED' : 'MISMATCH'}
            </span>
          </div>

          <div className="mt-4 grid gap-4 text-xs md:grid-cols-2">
            <div>
              <div className="font-semibold text-slate-800">Expected Planted Root Cause</div>
              <p className="mt-1 leading-relaxed text-slate-600">{liveResult.expectedRootCause}</p>
            </div>
            <div>
              <div className="font-semibold text-slate-800">Gemini Top Ranked Root Cause</div>
              <p className="mt-1 font-medium text-slate-900">
                {liveResult.detectedTopCause}{' '}
                <span className="font-mono text-blue-700 tabular-nums">
                  ({liveResult.confidence}% confidence)
                </span>
              </p>
              <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                Compression: {liveResult.compressionPct}% · Timeline Events: {liveResult.timelineCount} ·
                Debugging Steps: {liveResult.debuggingStepCount}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Summary KPIs */}
      {report && (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium text-slate-500">Total Checks</div>
              <div className="mt-2 font-mono text-2xl font-bold text-slate-950 tabular-nums">
                {report.summary.total}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium text-slate-500">Passed</div>
              <div className="mt-2 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
                {report.summary.passed}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium text-slate-500">Failed</div>
              <div
                className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
                  report.summary.failed > 0 ? 'text-red-700' : 'text-slate-950'
                }`}
              >
                {report.summary.failed}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium text-slate-500">Pass Rate</div>
              <div className="mt-2 font-mono text-2xl font-bold text-slate-950 tabular-nums">
                {report.summary.pass_rate}%
              </div>
            </div>
          </div>

          {/* Per-Test Results Table */}
          <div className="rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Python Unit &amp; Pipeline Verification Cases
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <th className="px-4 py-2.5 font-medium">Test Case</th>
                    <th className="px-4 py-2.5 font-medium">Category</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium">Measured Result</th>
                    <th className="px-4 py-2.5 text-right font-medium">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.tests.map((test, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                        {test.name}
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                        {test.category}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`font-mono font-semibold ${
                            test.status === 'passed' ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {test.status === 'passed' ? 'PASS' : 'FAIL'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{test.actual}</td>
                      <td className="px-4 py-3 text-right font-mono text-slate-500 whitespace-nowrap tabular-nums">
                        {test.duration_ms.toFixed(2)} ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Sample Compression Benchmark Table */}
          <div className="rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Sample Log Token Compression Benchmarks
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Real measured reductions computed directly from the files in <code className="font-mono">sample_logs/</code>.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <th className="px-4 py-2.5 font-medium">Incident Sample</th>
                    <th className="px-4 py-2.5 font-medium">Planted Root Cause</th>
                    <th className="px-4 py-2.5 text-right font-medium">Entries</th>
                    <th className="px-4 py-2.5 text-right font-medium">Raw Size</th>
                    <th className="px-4 py-2.5 text-right font-medium">Compressed</th>
                    <th className="px-4 py-2.5 text-right font-medium">Reduction</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.benchmarks.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                        {b.name}
                      </td>
                      <td className="max-w-sm px-4 py-3 text-slate-600">{b.planted_root_cause}</td>
                      <td className="px-4 py-3 text-right font-mono text-slate-800 whitespace-nowrap tabular-nums">
                        {b.original_entry_count} → {b.processed_entry_count}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-600 whitespace-nowrap tabular-nums">
                        {formatBytes(b.original_bytes)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-800 whitespace-nowrap tabular-nums">
                        {formatBytes(b.compressed_bytes)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700 whitespace-nowrap tabular-nums">
                        {b.compression_percentage}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
