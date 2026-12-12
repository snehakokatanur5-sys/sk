import { FileText, Play } from 'lucide-react';
import type { SampleLog } from '../types';

interface SampleLibraryViewProps {
  samples: SampleLog[];
  isLoading: boolean;
  onLoadSampleOnly: (sample: SampleLog) => void;
  onLoadAndAnalyzeSample: (sample: SampleLog) => void;
}

export function SampleLibraryView({
  samples,
  isLoading,
  onLoadSampleOnly,
  onLoadAndAnalyzeSample,
}: SampleLibraryViewProps) {
  return (
    <section className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950">
          Sample Production Incident Logs
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">
          Each sample file in <code className="font-mono text-xs text-slate-800">sample_logs/</code> contains
          realistic production error bursts and a documented planted root cause so you can benchmark deduplication,
          timeline accuracy, and Gemini root-cause identification.
        </p>
      </div>

      {isLoading ? (
        <div className="grid gap-5 md:grid-cols-2">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-64 animate-pulse rounded-lg border border-slate-200 bg-white p-5"
            />
          ))}
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {samples.map((sample) => (
            <article
              key={sample.id}
              className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white"
            >
              <div className="p-5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-medium text-blue-700">{sample.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{sample.filename}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{sample.line_count} lines</span>
                </div>

                <h2 className="mt-2 font-display text-base font-bold text-slate-950">
                  {sample.title}
                </h2>

                <div className="mt-3 text-xs leading-relaxed text-slate-600">
                  <span className="font-semibold text-slate-800">Planted Expected Root Cause: </span>
                  {sample.expected_root_cause}
                </div>

                <pre className="mt-4 max-h-40 overflow-auto rounded-md border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-200">
                  {sample.content}
                </pre>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-5 py-3">
                <button
                  type="button"
                  onClick={() => onLoadSampleOnly(sample)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-100"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Load in Editor</span>
                </button>
                <button
                  type="button"
                  onClick={() => onLoadAndAnalyzeSample(sample)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-blue-700"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Load &amp; Analyze</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
