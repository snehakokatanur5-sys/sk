import { type ChangeEvent, type DragEvent, useRef, useState } from 'react';
import { AlertCircle, FileText, Loader2, Play, Trash2, Upload, X } from 'lucide-react';
import type { PreprocessedResult, SampleLog } from '../types';
import { formatBytes } from '../utils/severity';

interface LogInputPanelProps {
  rawLogs: string;
  filename: string | null;
  samples: SampleLog[];
  selectedSampleId: string;
  isAnalyzing: boolean;
  isPreprocessing: boolean;
  errorMessage: string | null;
  previewPreprocessed: PreprocessedResult | null;
  onLogsChange: (value: string) => void;
  onFileLoaded: (content: string, filename: string) => void;
  onFileError: (message: string) => void;
  onRemoveFile: () => void;
  onSelectSample: (sampleId: string) => void;
  onAnalyze: () => void;
  onPreviewPreprocess: () => void;
  onClear: () => void;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;

export function LogInputPanel({
  rawLogs,
  filename,
  samples,
  selectedSampleId,
  isAnalyzing,
  isPreprocessing,
  errorMessage,
  previewPreprocessed,
  onLogsChange,
  onFileLoaded,
  onFileError,
  onRemoveFile,
  onSelectSample,
  onAnalyze,
  onPreviewPreprocess,
  onClear,
}: LogInputPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const lineCount = rawLogs.trim() ? rawLogs.split(/\r?\n/).filter((l) => l.trim()).length : 0;
  const byteSize = new Blob([rawLogs]).size;

  const validateAndReadFile = async (file: File) => {
    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith('.log') && !lowerName.endsWith('.txt')) {
      onFileError(
        `Unsupported file format "${file.name}". Please upload a plain-text .log or .txt file.`,
      );
      return;
    }
    if (file.size === 0) {
      onFileError(`The file "${file.name}" is empty. Upload a file containing server log entries.`);
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      onFileError(`"${file.name}" exceeds the 5 MB upload limit.`);
      return;
    }
    try {
      const content = await file.text();
      if (!content.trim()) {
        onFileError(`"${file.name}" does not contain any readable log entries.`);
        return;
      }
      onFileLoaded(content, file.name);
    } catch {
      onFileError(`Failed to read "${file.name}". Ensure it is a valid UTF-8 text file.`);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void validateAndReadFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void validateAndReadFile(file);
    }
  };

  return (
    <section
      aria-label="Log Input Workspace"
      className="flex flex-col rounded-lg border border-slate-200 bg-white"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Server Log Input
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Paste raw server logs or upload a .log / .txt file for Python preprocessing and AI triage.
          </p>
        </div>
        <div className="flex items-center gap-2 font-mono text-xs text-slate-500 tabular-nums">
          <span>{lineCount} lines</span>
          <span aria-hidden="true">·</span>
          <span>{formatBytes(byteSize)}</span>
        </div>
      </div>

      <div className="flex flex-col gap-4 p-5">
        {/* Sample Incident Selector */}
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="sample-selector"
            className="text-xs font-medium text-slate-700"
          >
            Load Realistic Sample Incident
          </label>
          <div className="flex gap-2">
            <select
              id="sample-selector"
              value={selectedSampleId}
              onChange={(e) => {
                if (e.target.value) {
                  onSelectSample(e.target.value);
                }
              }}
              className="h-10 min-w-0 flex-1 rounded-md border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 transition-colors focus:border-blue-600 focus:bg-white focus:outline-none"
            >
              <option value="">Choose a sample scenario...</option>
              {samples.map((sample) => (
                <option key={sample.id} value={sample.id}>
                  {sample.title} ({sample.category})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* File Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-md border border-dashed px-4 py-3.5 transition-colors ${
            isDragging
              ? 'border-blue-600 bg-blue-50/60'
              : 'border-slate-300 bg-slate-50/70 hover:border-slate-400'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".log,.txt,text/plain"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Upload .log or .txt file"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600">
                {filename ? <FileText className="h-4 w-4 text-blue-600" /> : <Upload className="h-4 w-4" />}
              </div>
              <div className="min-w-0">
                {filename ? (
                  <div className="flex items-center gap-2">
                    <span className="truncate font-mono text-xs font-medium text-slate-900">
                      {filename}
                    </span>
                    <button
                      type="button"
                      onClick={onRemoveFile}
                      aria-label="Remove attached file"
                      className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <p className="text-xs font-medium text-slate-700">
                    Drop a .log or .txt file here
                  </p>
                )}
                <p className="text-xs text-slate-500">
                  Plain-text server logs up to 5 MB
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              Browse File
            </button>
          </div>
        </div>

        {/* Raw Log Textarea */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="raw-logs-textarea" className="text-xs font-medium text-slate-700">
              Raw Application / Server Logs
            </label>
            <button
              type="button"
              onClick={onPreviewPreprocess}
              disabled={isPreprocessing || isAnalyzing || !rawLogs.trim()}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 disabled:cursor-not-allowed disabled:text-slate-400"
            >
              {isPreprocessing ? 'Compressing...' : 'Preview Python Compression'}
            </button>
          </div>
          <textarea
            id="raw-logs-textarea"
            value={rawLogs}
            onChange={(e) => onLogsChange(e.target.value)}
            rows={15}
            spellCheck={false}
            placeholder={`2026-12-02 10:14:03 ERROR db timeout after 30s\n2026-12-02 10:14:05 ERROR db timeout after 30s\n2026-12-02 10:14:09 WARN retry 3 of 3 payments-api\n2026-12-02 10:14:12 ERROR checkout 500 response\n2026-12-02 10:14:15 ERROR database connection failed`}
            className="log-editor w-full resize-y rounded-md border border-slate-200 bg-slate-950 p-3.5 text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
          />
        </div>

        {/* Inline Error Message */}
        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <p className="leading-relaxed">{errorMessage}</p>
          </div>
        )}

        {/* Primary Action Buttons */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={onAnalyze}
            disabled={isAnalyzing}
            className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-md bg-blue-600 px-5 text-sm font-semibold text-white whitespace-nowrap transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Analyzing Incident...</span>
              </>
            ) : (
              <>
                <Play className="h-4 w-4" />
                <span>Analyze Incident</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onClear}
            disabled={isAnalyzing}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-600"
          >
            <Trash2 className="h-4 w-4" />
            <span>Clear</span>
          </button>
        </div>

        {/* Compact Preprocessing Preview Strip (when Preview Compression clicked before AI run) */}
        {previewPreprocessed && (
          <div className="border-t border-slate-200 pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">
                Python Preprocessing Preview
              </span>
              <span className="font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                {previewPreprocessed.optimization.compression_percentage}% size reduction
              </span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-3 text-xs text-slate-600 sm:grid-cols-4">
              <div>
                <div className="text-slate-500">Entries</div>
                <div className="font-mono font-semibold text-slate-900 tabular-nums">
                  {previewPreprocessed.optimization.original_entry_count} →{' '}
                  {previewPreprocessed.optimization.processed_entry_count}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Payload Size</div>
                <div className="font-mono font-semibold text-slate-900 tabular-nums">
                  {formatBytes(previewPreprocessed.optimization.original_bytes)} →{' '}
                  {formatBytes(previewPreprocessed.optimization.compressed_bytes)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Unique Errors</div>
                <div className="font-mono font-semibold text-slate-900 tabular-nums">
                  {previewPreprocessed.metrics.unique_errors}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Repeated Collapsed</div>
                <div className="font-mono font-semibold text-slate-900 tabular-nums">
                  {previewPreprocessed.metrics.repeated_errors}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
