export type Severity = 'Critical' | 'High' | 'Medium' | 'Low';

export type ActiveTab = 'analyzer' | 'tokens' | 'samples' | 'tests';

export interface PreprocessedPattern {
  pattern: string;
  sample: string;
  level: string;
  severity: Severity;
  count: number;
  first_seen: string | null;
  last_seen: string | null;
  has_traceback: boolean;
}

export interface TimelineBurstEvent {
  timestamp: string;
  end_timestamp: string;
  level: string;
  severity: Severity;
  pattern: string;
  count: number;
}

export interface OptimizationStats {
  original_entry_count: number;
  processed_entry_count: number;
  original_chars: number;
  compressed_chars: number;
  original_bytes: number;
  compressed_bytes: number;
  estimated_original_tokens: number;
  estimated_compressed_tokens: number;
  compression_percentage: number;
  entry_reduction_percentage: number;
}

export interface PreprocessedMetrics {
  total_entries: number;
  processed_entries: number;
  unique_errors: number;
  critical_errors: number;
  critical_unique_patterns: number;
  repeated_errors: number;
  repeated_error_patterns: number;
  first_timestamp: string | null;
  last_timestamp: string | null;
  severity_counts: Record<Severity, number>;
}

export interface PreprocessedResult {
  metrics: PreprocessedMetrics;
  optimization: OptimizationStats;
  top_patterns: PreprocessedPattern[];
  all_patterns: PreprocessedPattern[];
  timeline_events: TimelineBurstEvent[];
  compressed_text: string;
}

export interface AnalysisTimelineItem {
  timestamp: string;
  severity: Severity;
  event: string;
  occurrences: number;
  is_confirmed_fact: boolean;
}

export interface RootCauseHypothesis {
  title: string;
  confidence_percent: number;
  severity: Severity;
  component: string;
  confirmed_evidence: string;
  hypothesis_explanation: string;
}

export interface DebuggingStep {
  step_number: number;
  action: string;
  rationale: string;
  command_or_check: string;
}

export interface RecommendedSolution {
  title: string;
  timeframe: 'Immediate Mitigation' | 'Long-Term Prevention';
  description: string;
}

export interface IncidentAnalysis {
  incident_title: string;
  overall_severity: Severity;
  incident_summary: string;
  confirmed_facts: string[];
  missing_information: string[];
  incident_timeline: AnalysisTimelineItem[];
  likely_root_causes: RootCauseHypothesis[];
  debugging_steps: DebuggingStep[];
  recommended_solutions: RecommendedSolution[];
}

export interface AnalyzeResponse {
  filename: string | null;
  preprocessed: PreprocessedResult;
  analysis: IncidentAnalysis;
}

export interface SampleLog {
  id: string;
  filename: string;
  title: string;
  category: string;
  expected_root_cause: string;
  content: string;
  line_count: number;
}

export interface VerificationTest {
  name: string;
  category: string;
  status: 'passed' | 'failed';
  expected: string;
  actual: string;
  duration_ms: number;
}

export interface SampleBenchmark extends OptimizationStats {
  id: string;
  name: string;
  planted_root_cause: string;
  unique_errors: number;
  critical_errors: number;
}

export interface VerificationReport {
  summary: {
    total: number;
    passed: number;
    failed: number;
    pass_rate: number;
  };
  tests: VerificationTest[];
  benchmarks: SampleBenchmark[];
}
