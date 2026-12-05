import { ArrowUpRight, Trash2, GitBranch, FolderGit2 } from 'lucide-react';
import type { InspectionRecord, Severity } from '../types/inspection';
import { SeverityIndicator, formatOriginLabel, formatRelativeDate } from './SeverityText';

interface DashboardViewProps {
  inspections: InspectionRecord[];
  activeInspection: InspectionRecord | null;
  onSelectInspection: (id: string) => void;
  onDeleteInspection: (id: string) => void;
  onNavigate: (tab: 'repositories' | 'findings' | 'report' | 'inspection') => void;
}

const SEVERITIES: Severity[] = ['Critical', 'High', 'Medium', 'Low'];

export function DashboardView({
  inspections,
  activeInspection,
  onSelectInspection,
  onDeleteInspection,
  onNavigate,
}: DashboardViewProps) {
  const liveCount = inspections.filter((i) => i.origin === 'live_github').length;
  const totalFindings = inspections.reduce((sum, i) => sum + i.findings.length, 0);
  const duplicatesRemoved = inspections.reduce(
    (sum, i) => sum + (i.report?.deduplicationSummary.duplicatesRemoved ?? 0),
    0
  );

  const activeCounts: Record<Severity, number> = activeInspection?.report?.severityCounts ?? {
    Critical: activeInspection?.findings.filter((f) => f.severity === 'Critical').length ?? 0,
    High: activeInspection?.findings.filter((f) => f.severity === 'High').length ?? 0,
    Medium: activeInspection?.findings.filter((f) => f.severity === 'Medium').length ?? 0,
    Low: activeInspection?.findings.filter((f) => f.severity === 'Low').length ?? 0,
  };
  const maxSev = Math.max(1, ...Object.values(activeCounts));

  return (
    <div className="space-y-8">
      {/* Header & Origin Transparency */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#232730]">
        <div>
          <p className="text-xs font-mono text-[#9BA1AD] mb-1">Security &amp; Quality Overview</p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F1F3F5]">
            Repository Inspection Dashboard
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('repositories')}
            className="px-4 py-2 text-xs font-semibold bg-[#1FE074] text-[#07120B] rounded-md hover:bg-[#19C464] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Connect Repository
          </button>
        </div>
      </div>

      {/* 4-column Key Metrics Strip (Single-Elevation Hairline Grid) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#232730] bg-[#111317] rounded-md divide-y lg:divide-y-0 lg:divide-x divide-[#232730]">
        <div className="p-5">
          <p className="text-xs text-[#9BA1AD]">Stored Inspections</p>
          <p className="mt-2 font-mono text-2xl font-medium text-[#F1F3F5] tabular-nums">
            {inspections.length}
          </p>
          <p className="mt-1 text-xs text-[#666D7A] tabular-nums">
            {liveCount} Live GitHub · {inspections.length - liveCount} Demo
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#9BA1AD]">Total Findings Tracked</p>
          <p className="mt-2 font-mono text-2xl font-medium text-[#F1F3F5] tabular-nums">
            {totalFindings}
          </p>
          <p className="mt-1 text-xs text-[#666D7A]">Evidence-bound observations</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#9BA1AD]">Duplicates Eliminated</p>
          <p className="mt-2 font-mono text-2xl font-medium text-[#1FE074] tabular-nums">
            {duplicatesRemoved}
          </p>
          <p className="mt-1 text-xs text-[#666D7A]">Merged by Team Leader</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#9BA1AD]">Active Posture</p>
          <p className="mt-2 text-base font-semibold text-[#F1F3F5] truncate">
            {activeInspection?.report?.overallPosture ?? 'No Selection'}
          </p>
          <p className="mt-1 text-xs font-mono text-[#666D7A] truncate">
            {activeInspection ? formatOriginLabel(activeInspection.origin) : 'Select a run'}
          </p>
        </div>
      </div>

      {/* Active Inspection Summary + Severity Breakdown */}
      {activeInspection ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 border border-[#232730] bg-[#111317] rounded-md p-6 flex flex-col justify-between gap-6">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 text-xs font-mono text-[#9BA1AD]">
                  <FolderGit2 className="w-3.5 h-3.5 text-[#1FE074]" aria-hidden="true" />
                  <span className="text-[#F1F3F5] font-medium">
                    {activeInspection.repository.fullName}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{activeInspection.branch}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      activeInspection.origin === 'demo_dataset'
                        ? 'text-amber-400'
                        : 'text-[#1FE074]'
                    }
                  >
                    {formatOriginLabel(activeInspection.origin)}
                  </span>
                </div>
                <span className="font-mono text-xs text-[#666D7A] tabular-nums">
                  {formatRelativeDate(activeInspection.createdAt)}
                </span>
              </div>

              <h2 className="font-display text-lg font-semibold text-[#F1F3F5]">
                Consolidated Assessment
              </h2>
              <p className="mt-2 text-sm text-[#9BA1AD] leading-relaxed">
                {activeInspection.report?.executiveSummary ??
                  'Inspection in progress or awaiting Team Leader synthesis.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-4 border-t border-[#232730]">
              <button
                type="button"
                onClick={() => onNavigate('findings')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1FE074] hover:text-[#19C464] transition-colors cursor-pointer"
              >
                <span>Open Findings Explorer ({activeInspection.findings.length})</span>
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <span className="text-[#232730]" aria-hidden="true">|</span>
              <button
                type="button"
                onClick={() => onNavigate('report')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F1F3F5] hover:text-[#1FE074] transition-colors cursor-pointer"
              >
                <span>View Detailed Report</span>
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <span className="text-[#232730]" aria-hidden="true">|</span>
              <button
                type="button"
                onClick={() => onNavigate('inspection')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9BA1AD] hover:text-[#F1F3F5] transition-colors cursor-pointer"
              >
                <span>Agent Execution States</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 border border-[#232730] bg-[#111317] rounded-md p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-display text-base font-semibold text-[#F1F3F5]">
                Severity Distribution
              </h2>
              <span className="font-mono text-xs text-[#666D7A] tabular-nums">
                {activeInspection.meta.filesAnalyzedCount} files analyzed
              </span>
            </div>

            <div className="space-y-4">
              {SEVERITIES.map((sev) => {
                const count = activeCounts[sev];
                const pct = Math.round((count / maxSev) * 100);
                const barColor =
                  sev === 'Critical'
                    ? 'bg-rose-500'
                    : sev === 'High'
                      ? 'bg-orange-500'
                      : sev === 'Medium'
                        ? 'bg-amber-400'
                        : 'bg-slate-500';
                return (
                  <div key={sev} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <SeverityIndicator severity={sev} />
                      <span className="font-mono text-[#F1F3F5] tabular-nums">{count}</span>
                    </div>
                    <div className="h-1.5 w-full bg-[#1C2028] rounded-sm overflow-hidden">
                      <div
                        className={`h-full ${barColor} transition-all duration-300`}
                        style={{ width: `${count === 0 ? 0 : Math.max(pct, 6)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="border border-[#232730] bg-[#111317] rounded-md p-10 text-center">
          <p className="text-sm text-[#9BA1AD]">No inspection selected yet.</p>
          <button
            type="button"
            onClick={() => onNavigate('repositories')}
            className="mt-4 px-4 py-2 text-xs font-semibold bg-[#1FE074] text-[#07120B] rounded-md hover:bg-[#19C464] transition-colors cursor-pointer"
          >
            Run First GitHub Inspection
          </button>
        </div>
      )}

      {/* Inspection History Ledger */}
      <div className="border border-[#232730] bg-[#111317] rounded-md overflow-hidden">
        <div className="px-6 py-4 border-b border-[#232730] flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-[#F1F3F5]">
            Inspection History
          </h2>
          <span className="text-xs font-mono text-[#666D7A] tabular-nums">
            {inspections.length} records
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#232730] text-xs font-mono text-[#666D7A]">
                <th className="py-2.5 px-6 font-medium">Repository</th>
                <th className="py-2.5 px-4 font-medium">Origin</th>
                <th className="py-2.5 px-4 font-medium">Posture</th>
                <th className="py-2.5 px-4 font-medium text-right">Findings</th>
                <th className="py-2.5 px-4 font-medium text-right">Files</th>
                <th className="py-2.5 px-4 font-medium text-right">Duration</th>
                <th className="py-2.5 px-6 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#232730] text-sm">
              {inspections.map((item) => {
                const isSelected = activeInspection?.id === item.id;
                return (
                  <tr
                    key={item.id}
                    onClick={() => onSelectInspection(item.id)}
                    className={`h-11 cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#16191F]' : 'hover:bg-[#16191F]/60'
                    }`}
                  >
                    <td className="py-2.5 px-6">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-medium text-[#F1F3F5]">
                          {item.repository.fullName}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-mono text-[#666D7A]">
                          <GitBranch className="w-3 h-3" aria-hidden="true" />
                          {item.branch}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-xs font-mono">
                      <span
                        className={
                          item.origin === 'demo_dataset' ? 'text-amber-400' : 'text-[#1FE074]'
                        }
                      >
                        {formatOriginLabel(item.origin)}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#9BA1AD]">
                      {item.report?.overallPosture ?? item.status}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-[#F1F3F5] tabular-nums">
                      {item.findings.length}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-[#9BA1AD] tabular-nums">
                      {item.meta.filesAnalyzedCount}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-[#666D7A] tabular-nums">
                      {item.durationMs ? `${(item.durationMs / 1000).toFixed(1)}s` : '—'}
                    </td>
                    <td className="py-2.5 px-6 text-right">
                      <div
                        className="inline-flex items-center gap-3"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectInspection(item.id);
                            onNavigate('report');
                          }}
                          className="text-xs font-medium text-[#1FE074] hover:text-[#19C464] cursor-pointer"
                        >
                          Report
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete inspection for ${item.repository.fullName}`}
                          onClick={() => onDeleteInspection(item.id)}
                          className="text-[#666D7A] hover:text-rose-400 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
