import { Download, ArrowUpRight } from 'lucide-react';
import type { InspectionRecord, Severity } from '../types/inspection';
import { SeverityIndicator, formatAgentName, formatOriginLabel, formatRelativeDate } from './SeverityText';

interface ReportViewProps {
  inspection: InspectionRecord | null;
  onNavigate: (tab: 'findings' | 'repositories') => void;
}

const SEVERITIES: Severity[] = ['Critical', 'High', 'Medium', 'Low'];

export function ReportView({ inspection, onNavigate }: ReportViewProps) {
  async function downloadReport(format: 'markdown' | 'json', inspectionId: string, repositoryName: string) {
    const response = await fetch('/api/inspections/' + encodeURIComponent(inspectionId) + '/export?format=' + format, {
      headers: { Authorization: 'Bearer ' + (sessionStorage.getItem('sentiment-ai-access-token') || '') },
    });
    if (!response.ok) throw new Error('Unable to export this inspection report.');
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'sentiment-ai-' + repositoryName + (format === 'json' ? '.json' : '.md');
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }
  if (!inspection || !inspection.report) {
    return (
      <div className="border border-[#232730] bg-[#111317] rounded-md p-10 text-center space-y-4">
        <h1 className="font-display text-xl font-semibold text-[#F1F3F5]">
          Consolidated Inspection Report
        </h1>
        <p className="text-sm text-[#9BA1AD]">
          No completed Team Leader report is available for the current selection.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('repositories')}
          className="px-4 py-2 text-xs font-semibold bg-[#1FE074] text-[#07120B] rounded-md hover:bg-[#19C464] transition-colors cursor-pointer"
        >
          Connect Repository
        </button>
      </div>
    );
  }

  const { report } = inspection;

  return (
    <div className="space-y-8">
      {/* Header + Export Actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[#232730]">
        <div>
          <p className="text-xs font-mono text-[#9BA1AD] mb-1">
            Team Leader Consolidated Report · {formatOriginLabel(inspection.origin)}
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F1F3F5]">
            {inspection.repository.fullName}
          </h1>
          <p className="text-xs font-mono text-[#666D7A] mt-1 tabular-nums">
            Branch: {inspection.branch} · Completed: {formatRelativeDate(inspection.completedAt)} · Model: {inspection.meta.llmModel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void downloadReport('markdown', inspection.id, inspection.repository.name)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#111317] text-[#F1F3F5] border border-[#232730] rounded-md hover:border-[#363C4A] transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export Markdown</span>
          </button>
          <button
            type="button"
            onClick={() => void downloadReport('json', inspection.id, inspection.repository.name)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#111317] text-[#F1F3F5] border border-[#232730] rounded-md hover:border-[#363C4A] transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('findings')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#1FE074] text-[#07120B] rounded-md hover:bg-[#19C464] transition-colors whitespace-nowrap cursor-pointer"
          >
            <span>Inspect Evidence ({inspection.findings.length})</span>
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Executive Posture & Summary */}
      <div className="border border-[#232730] bg-[#111317] rounded-md p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#232730]">
          <div>
            <p className="text-xs font-mono text-[#666D7A]">Overall Engineering Posture</p>
            <h2 className="font-display text-xl font-bold text-[#F1F3F5] mt-0.5">
              {report.overallPosture}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            {SEVERITIES.map((sev) => (
              <div key={sev} className="flex items-center gap-2 text-xs">
                <SeverityIndicator severity={sev} />
                <span className="font-mono font-medium text-[#F1F3F5] tabular-nums">
                  {report.severityCounts[sev]}
                </span>
              </div>
            ))}
          </div>
        </div>

        <p className="text-sm text-[#F1F3F5] leading-relaxed">{report.executiveSummary}</p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t border-[#232730]">
          <div>
            <p className="text-xs font-mono text-[#1FE074] mb-1.5">Security Assessment</p>
            <p className="text-xs text-[#9BA1AD] leading-relaxed">{report.securityAssessment}</p>
          </div>
          <div>
            <p className="text-xs font-mono text-[#1FE074] mb-1.5">Code Quality Assessment</p>
            <p className="text-xs text-[#9BA1AD] leading-relaxed">{report.codeQualityAssessment}</p>
          </div>
          <div>
            <p className="text-xs font-mono text-[#1FE074] mb-1.5">Test Coverage Assessment</p>
            <p className="text-xs text-[#9BA1AD] leading-relaxed">{report.coverageAssessment}</p>
          </div>
        </div>
      </div>

      {/* Prioritized Remediation Roadmap */}
      <div className="border border-[#232730] bg-[#111317] rounded-md overflow-hidden">
        <div className="px-6 py-4 border-b border-[#232730] flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-[#F1F3F5]">
            Prioritized Remediation Actions
          </h2>
          <span className="font-mono text-xs text-[#666D7A] tabular-nums">
            {report.prioritizedActions.length} actions
          </span>
        </div>

        {report.prioritizedActions.length === 0 ? (
          <div className="p-6 text-xs text-[#9BA1AD]">
            No remediation actions required for the inspected files.
          </div>
        ) : (
          <div className="divide-y divide-[#232730]">
            {report.prioritizedActions.map((action) => (
              <div key={action.priority} className="p-6 flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div className="space-y-2 max-w-3xl">
                  <div className="flex items-center gap-2.5 text-xs font-mono">
                    <span className="text-[#1FE074] tabular-nums">P{action.priority}</span>
                    <span aria-hidden="true" className="text-[#666D7A]">·</span>
                    <span className="text-[#9BA1AD]">{action.effort}</span>
                  </div>
                  <h3 className="font-display text-base font-semibold text-[#F1F3F5]">
                    {action.title}
                  </h3>
                  <p className="text-sm text-[#9BA1AD] leading-relaxed">{action.rationale}</p>
                </div>

                <div className="lg:text-right space-y-1 shrink-0">
                  <p className="text-[11px] font-mono text-[#666D7A]">Target Files</p>
                  {action.targetFiles.map((file) => (
                    <p key={file} className="font-mono text-xs text-[#F1F3F5]">
                      {file}
                    </p>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Cross-Agent Deduplication Ledger */}
      <div className="border border-[#232730] bg-[#111317] rounded-md overflow-hidden">
        <div className="px-6 py-4 border-b border-[#232730] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#F1F3F5]">
              Cross-Agent Deduplication Ledger
            </h2>
            <p className="text-xs text-[#9BA1AD] mt-0.5">
              Team Leader reconciles overlapping observations across Code, Security, and Testing agents.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
            <span className="text-[#9BA1AD]">
              Raw: <strong className="text-[#F1F3F5]">{report.deduplicationSummary.rawFindingsCount}</strong>
            </span>
            <span className="text-[#9BA1AD]">
              Unique: <strong className="text-[#F1F3F5]">{report.deduplicationSummary.deduplicatedCount}</strong>
            </span>
            <span className="text-[#1FE074]">
              Merged: <strong>{report.deduplicationSummary.duplicatesRemoved}</strong>
            </span>
          </div>
        </div>

        {report.deduplicationSummary.groups.length === 0 ? (
          <div className="p-6 text-xs text-[#9BA1AD]">
            All agent findings targeted distinct files or line ranges; zero duplicates needed merging.
          </div>
        ) : (
          <div className="divide-y divide-[#232730]">
            {report.deduplicationSummary.groups.map((grp) => (
              <div key={grp.keptFindingId} className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-sm font-medium text-[#F1F3F5]">{grp.keptTitle}</p>
                  <p className="text-xs text-[#9BA1AD]">{grp.reason}</p>
                </div>
                <div className="text-xs font-mono text-[#666D7A] md:text-right shrink-0">
                  <p className="text-[#F1F3F5]">{grp.filePath}</p>
                  <p>
                    {grp.mergedAgents.map(formatAgentName).join(' + ')}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
