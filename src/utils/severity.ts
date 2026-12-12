import type { Severity } from '../types';

export interface SeverityStyle {
  label: Severity;
  text: string;
  surface: string;
  border: string;
  bar: string;
  marker: string;
}

export const SEVERITY_STYLES: Record<Severity, SeverityStyle> = {
  Critical: {
    label: 'Critical',
    text: 'text-red-700',
    surface: 'bg-red-50',
    border: 'border-red-200',
    bar: 'bg-red-600',
    marker: 'bg-red-600',
  },
  High: {
    label: 'High',
    text: 'text-orange-700',
    surface: 'bg-orange-50',
    border: 'border-orange-200',
    bar: 'bg-orange-500',
    marker: 'bg-orange-500',
  },
  Medium: {
    label: 'Medium',
    text: 'text-amber-800',
    surface: 'bg-amber-50',
    border: 'border-amber-200',
    bar: 'bg-amber-500',
    marker: 'bg-amber-500',
  },
  Low: {
    label: 'Low',
    text: 'text-emerald-700',
    surface: 'bg-emerald-50',
    border: 'border-emerald-200',
    bar: 'bg-emerald-600',
    marker: 'bg-emerald-600',
  },
};

export function getSeverityStyle(severity: string): SeverityStyle {
  if (severity === 'Critical' || severity === 'High' || severity === 'Medium' || severity === 'Low') {
    return SEVERITY_STYLES[severity];
  }
  return SEVERITY_STYLES.Low;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
