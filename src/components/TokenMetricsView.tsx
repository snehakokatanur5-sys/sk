import type { PreprocessedResult } from '../types';
import { formatBytes } from '../utils/severity';

interface TokenMetricsViewProps {
  rawLogs: string;
  preprocessed: PreprocessedResult | null;
  onGoToAnalyzer: () => void;
  onQuickAnalyzeDefault: () => void;
}

export function TokenMetricsView({
  rawLogs,
  preprocessed,
  onGoToAnalyzer,
  onQuickAnalyzeDefault,
}: TokenMetricsViewProps) {
  if (!preprocessed) {
    return (
      <section className="rounded-lg border border-slate-200 bg-white p-8">
        <h1 className="font-display text-xl font-bold text-slate-900">
          Token Optimization &amp; Preprocessing Diff
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-600">
          Run Python preprocessing or analyze an incident log first to inspect the exact raw-to-compressed
          payload diff, entry reduction, and measured token savings.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onQuickAnalyzeDefault}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
          >
            Analyze Checkout Sample Now
          </button>
          <button
            type="button"
            onClick={onGoToAnalyzer}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            Back to Analyzer
          </button>
        </div>
      </section>
    );
  }

  const opt = preprocessed.optimization;
  const savedBytes = Math.max(0, opt.original_bytes - opt.compressed_bytes);
  const savedTokens = Math.max(0, opt.estimated_original_tokens - opt.estimated_compressed_tokens);

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950">
            Token Optimization Breakdown
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Actual byte, entry, and estimated token reduction measured by{' '}
            <code className="font-mono text-xs text-slate-800">backend/log_processor.py</code> prior to
            calling the Gemini API.
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToAnalyzer}
          className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
        >
          Return to Analyzer
        </button>
      </div>

      {/* 4 Measured Metrics */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Measured Compression</div>
          <div className="mt-2 font-mono text-3xl font-bold text-emerald-700 tabular-nums">
            {opt.compression_percentage}%
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {formatBytes(savedBytes)} saved per request
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Log Entries Collapsed</div>
          <div className="mt-2 font-mono text-3xl font-bold text-slate-950 tabular-nums">
            {opt.original_entry_count} → {opt.processed_entry_count}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {opt.entry_reduction_percentage}% fewer entries
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Payload Size (UTF-8)</div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-950 tabular-nums">
            {formatBytes(opt.original_bytes)} → {formatBytes(opt.compressed_bytes)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {opt.original_chars.toLocaleString()} → {opt.compressed_chars.toLocaleString()} chars
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Est. Prompt Tokens</div>
          <div className="mt-2 font-mono text-2xl font-bold text-blue-700 tabular-nums">
            {opt.estimated_original_tokens} → {opt.estimated_compressed_tokens}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            ~{savedTokens} tokens saved (~4 chars/token)
          </div>
        </div>
      </div>

      {/* Side-by-Side Raw vs Compressed Viewer */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="flex flex-col rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Original Raw Log Input
            </h2>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {opt.original_entry_count} entries · {formatBytes(opt.original_bytes)}
            </span>
          </div>
          <pre className="max-h-[460px] flex-1 overflow-auto bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-200">
            {rawLogs || '(Raw log input cleared)'}
          </pre>
        </div>

        <div className="flex flex-col rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Compressed Digest Sent to Gemini
            </h2>
            <span className="font-mono text-xs font-semibold text-emerald-700 tabular-nums">
              {opt.processed_entry_count} patterns · {formatBytes(opt.compressed_bytes)}
            </span>
          </div>
          <pre className="max-h-[460px] flex-1 overflow-auto bg-slate-950 p-4 font-mono text-xs leading-relaxed text-emerald-200">
            {preprocessed.compressed_text}
          </pre>
        </div>
      </div>
    </section>
  );
}
