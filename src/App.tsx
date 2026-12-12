import { useCallback, useEffect, useState } from 'react';
import { AnalysisDashboard } from './components/AnalysisDashboard';
import { LogInputPanel } from './components/LogInputPanel';
import { SampleLibraryView } from './components/SampleLibraryView';
import { TestResultsView } from './components/TestResultsView';
import { TokenMetricsView } from './components/TokenMetricsView';
import { TopBar } from './components/TopBar';
import type { ActiveTab, AnalyzeResponse, PreprocessedResult, SampleLog } from './types';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('analyzer');
  const [samples, setSamples] = useState<SampleLog[]>([]);
  const [samplesLoading, setSamplesLoading] = useState(true);

  const [rawLogs, setRawLogs] = useState('');
  const [filename, setFilename] = useState<string | null>(null);
  const [selectedSampleId, setSelectedSampleId] = useState('');

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isPreprocessing, setIsPreprocessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [analysisResult, setAnalysisResult] = useState<AnalyzeResponse | null>(null);
  const [previewPreprocessed, setPreviewPreprocessed] = useState<PreprocessedResult | null>(null);

  useEffect(() => {
    let active = true;
    const fetchSamples = async () => {
      try {
        const res = await fetch('/api/samples');
        if (!res.ok) return;
        const data = (await res.json()) as { samples?: SampleLog[] };
        if (active && Array.isArray(data.samples)) {
          setSamples(data.samples);
        }
      } catch {
        // Sample list failed quietly; user can still paste or upload logs
      } finally {
        if (active) setSamplesLoading(false);
      }
    };
    void fetchSamples();
    return () => {
      active = false;
    };
  }, []);

  const runAnalysis = useCallback(async (logsToAnalyze: string, fileLabel: string | null) => {
    if (!logsToAnalyze.trim()) {
      setErrorMessage(
        'No logs provided. Paste raw server logs or upload a .log / .txt file before analyzing.',
      );
      return;
    }

    setErrorMessage(null);
    setIsAnalyzing(true);
    setActiveTab('analyzer');

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          logs: logsToAnalyze,
          filename: fileLabel,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        if (data.preprocessed) {
          setPreviewPreprocessed(data.preprocessed as PreprocessedResult);
        }
        throw new Error(data.error || 'Incident analysis failed. Please try again.');
      }

      const typed = data as AnalyzeResponse;
      setAnalysisResult(typed);
      setPreviewPreprocessed(typed.preprocessed);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'An unexpected error occurred while analyzing logs.',
      );
    } finally {
      setIsAnalyzing(false);
    }
  }, []);

  const handlePreviewPreprocess = useCallback(async () => {
    if (!rawLogs.trim()) {
      setErrorMessage('Paste or upload server logs before running Python compression.');
      return;
    }
    setErrorMessage(null);
    setIsPreprocessing(true);
    try {
      const response = await fetch('/api/preprocess', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logs: rawLogs, filename }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Log preprocessing failed.');
      }
      setPreviewPreprocessed(data.preprocessed as PreprocessedResult);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Log preprocessing failed.');
    } finally {
      setIsPreprocessing(false);
    }
  }, [rawLogs, filename]);

  const handleSelectSampleById = useCallback(
    (sampleId: string) => {
      const found = samples.find((s) => s.id === sampleId);
      if (!found) return;
      setSelectedSampleId(found.id);
      setRawLogs(found.content);
      setFilename(found.filename);
      setErrorMessage(null);
      setPreviewPreprocessed(null);
      setActiveTab('analyzer');
    },
    [samples],
  );

  const handleLoadQuickSample = useCallback(() => {
    const defaultSample =
      samples.find((s) => s.id === 'checkout_db_cascade') ?? samples[0];
    if (defaultSample) {
      setSelectedSampleId(defaultSample.id);
      setRawLogs(defaultSample.content);
      setFilename(defaultSample.filename);
      setErrorMessage(null);
      setPreviewPreprocessed(null);
      setActiveTab('analyzer');
    }
  }, [samples]);

  const handleQuickAnalyzeDefault = useCallback(() => {
    const defaultSample =
      samples.find((s) => s.id === 'checkout_db_cascade') ?? samples[0];
    if (!defaultSample) return;
    setSelectedSampleId(defaultSample.id);
    setRawLogs(defaultSample.content);
    setFilename(defaultSample.filename);
    void runAnalysis(defaultSample.content, defaultSample.filename);
  }, [samples, runAnalysis]);

  const handleClear = () => {
    setRawLogs('');
    setFilename(null);
    setSelectedSampleId('');
    setErrorMessage(null);
    setAnalysisResult(null);
    setPreviewPreprocessed(null);
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onLoadQuickSample={handleLoadQuickSample}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6">
        {activeTab === 'analyzer' && (
          <div className="grid items-start gap-6 lg:grid-cols-12">
            {/* Left Column: Log Input */}
            <div className="lg:col-span-5 xl:col-span-4">
              <LogInputPanel
                rawLogs={rawLogs}
                filename={filename}
                samples={samples}
                selectedSampleId={selectedSampleId}
                isAnalyzing={isAnalyzing}
                isPreprocessing={isPreprocessing}
                errorMessage={errorMessage}
                previewPreprocessed={previewPreprocessed}
                onLogsChange={(val) => {
                  setRawLogs(val);
                  if (errorMessage) setErrorMessage(null);
                }}
                onFileLoaded={(content, loadedFilename) => {
                  setRawLogs(content);
                  setFilename(loadedFilename);
                  setSelectedSampleId('');
                  setErrorMessage(null);
                  setPreviewPreprocessed(null);
                }}
                onFileError={(msg) => setErrorMessage(msg)}
                onRemoveFile={() => setFilename(null)}
                onSelectSample={handleSelectSampleById}
                onAnalyze={() => void runAnalysis(rawLogs, filename)}
                onPreviewPreprocess={() => void handlePreviewPreprocess()}
                onClear={handleClear}
              />
            </div>

            {/* Right Column: Analysis Results Dashboard */}
            <div className="lg:col-span-7 xl:col-span-8">
              <AnalysisDashboard
                result={analysisResult}
                fallbackPreprocessed={previewPreprocessed}
                isAnalyzing={isAnalyzing}
                onQuickAnalyzeDefault={handleQuickAnalyzeDefault}
                onInspectTokens={() => setActiveTab('tokens')}
              />
            </div>
          </div>
        )}

        {activeTab === 'tokens' && (
          <TokenMetricsView
            rawLogs={rawLogs}
            preprocessed={analysisResult?.preprocessed ?? previewPreprocessed}
            onGoToAnalyzer={() => setActiveTab('analyzer')}
            onQuickAnalyzeDefault={handleQuickAnalyzeDefault}
          />
        )}

        {activeTab === 'samples' && (
          <SampleLibraryView
            samples={samples}
            isLoading={samplesLoading}
            onLoadSampleOnly={(sample) => {
              setSelectedSampleId(sample.id);
              setRawLogs(sample.content);
              setFilename(sample.filename);
              setErrorMessage(null);
              setPreviewPreprocessed(null);
              setActiveTab('analyzer');
            }}
            onLoadAndAnalyzeSample={(sample) => {
              setSelectedSampleId(sample.id);
              setRawLogs(sample.content);
              setFilename(sample.filename);
              void runAnalysis(sample.content, sample.filename);
            }}
          />
        )}

        {activeTab === 'tests' && <TestResultsView samples={samples} />}
      </main>

      <footer className="mt-10 border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 py-4 text-xs text-slate-500 sm:px-6">
          <span>Incident Log Analyzer for On-Call Engineers</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveTab('samples')}
              className="hover:text-slate-900"
            >
              Sample Incidents
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('tests')}
              className="hover:text-slate-900"
            >
              Verification Suite
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
