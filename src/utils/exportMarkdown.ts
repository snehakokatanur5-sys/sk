import type { AnalyzeResponse } from '../types';

export function buildIncidentMarkdown(result: AnalyzeResponse): string {
  const { analysis, preprocessed, filename } = result;
  const { metrics, optimization } = preprocessed;

  const lines: string[] = [
    `# Incident Report: ${analysis.incident_title}`,
    '',
    `- **Overall Severity:** ${analysis.overall_severity}`,
    `- **Source:** ${filename || 'Pasted raw server logs'}`,
    `- **Log Window:** ${metrics.first_timestamp || 'Unknown'} to ${metrics.last_timestamp || 'Unknown'}`,
    `- **Metrics:** ${metrics.total_entries} total entries | ${metrics.unique_errors} unique errors | ${metrics.critical_errors} critical | ${metrics.repeated_errors} repeated error entries collapsed`,
    `- **Token Optimization:** ${optimization.compression_percentage}% payload reduction (${optimization.original_bytes} B -> ${optimization.compressed_bytes} B)`,
    '',
    '## Incident Summary',
    analysis.incident_summary,
    '',
    '## Confirmed Facts (Observed in Logs)',
    ...analysis.confirmed_facts.map((fact) => `- ${fact}`),
    '',
    '## Missing Information / Unconfirmed Gaps',
    ...analysis.missing_information.map((gap) => `- ${gap}`),
    '',
    '## Chronological Incident Timeline',
    ...analysis.incident_timeline.map(
      (item) =>
        `- \`${item.timestamp}\` **[${item.severity}]** ${item.event} (x${item.occurrences}) — ${
          item.is_confirmed_fact ? 'Confirmed' : 'Inferred'
        }`,
    ),
    '',
    '## Likely Root Causes (Ranked by Confidence)',
    ...analysis.likely_root_causes.map(
      (rc, idx) =>
        `### ${idx + 1}. ${rc.title} (${rc.confidence_percent}% confidence — ${rc.severity})\n` +
        `- **Component:** ${rc.component}\n` +
        `- **Confirmed Evidence:** ${rc.confirmed_evidence}\n` +
        `- **Hypothesis Rationale:** ${rc.hypothesis_explanation}\n`,
    ),
    '## Suggested Debugging Steps',
    ...analysis.debugging_steps.map(
      (step) =>
        `${step.step_number}. **${step.action}** — ${step.rationale}\n   \`${step.command_or_check}\``,
    ),
    '',
    '## Recommended Solutions',
    ...analysis.recommended_solutions.map(
      (sol) => `- **[${sol.timeframe}] ${sol.title}:** ${sol.description}`,
    ),
    '',
  ];

  return lines.join('\n');
}
