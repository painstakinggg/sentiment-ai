import { useMemo, useState } from 'react';
import { Search, FileCode2, GitMerge } from 'lucide-react';
import type { AgentRole, InspectionFinding, InspectionRecord, Severity } from '../types/inspection';
import { SeverityIndicator, formatAgentName, formatOriginLabel, formatSourceTool } from './SeverityText';

interface FindingsExplorerViewProps {
  inspection: InspectionRecord | null;
  onNavigate: (tab: 'repositories' | 'report') => void;
}

const SEVERITIES: Array<'All' | Severity> = ['All', 'Critical', 'High', 'Medium', 'Low'];
const AGENTS: Array<{ id: 'all' | AgentRole; label: string }> = [
  { id: 'all', label: 'All Agents' },
  { id: 'security_inspector', label: 'Security Inspector' },
  { id: 'code_inspector', label: 'Code Inspector' },
  { id: 'testing_inspector', label: 'Testing Inspector' },
];

export function FindingsExplorerView({ inspection, onNavigate }: FindingsExplorerViewProps) {
  const [severityFilter, setSeverityFilter] = useState<'All' | Severity>('All');
  const [agentFilter, setAgentFilter] = useState<'all' | AgentRole>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const findings = inspection?.findings ?? [];

  const counts = useMemo(() => {
    const map: Record<'All' | Severity, number> = {
      All: findings.length,
      Critical: 0,
      High: 0,
      Medium: 0,
      Low: 0,
    };
    for (const f of findings) {
      map[f.severity] += 1;
    }
    return map;
  }, [findings]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return findings.filter((f) => {
      if (severityFilter !== 'All' && f.severity !== severityFilter) return false;
      if (agentFilter !== 'all' && f.agent !== agentFilter) return false;
      if (q) {
        const hay = `${f.title} ${f.evidence.filePath} ${f.category} ${f.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [findings, severityFilter, agentFilter, searchQuery]);

  const activeFinding: InspectionFinding | null =
    filtered.find((f) => f.id === selectedId) ?? filtered[0] ?? null;

  if (!inspection) {
    return (
      <div className="border border-[#232730] bg-[#111317] rounded-md p-10 text-center space-y-4">
        <h1 className="font-display text-xl font-semibold text-[#F1F3F5]">Findings Explorer</h1>
        <p className="text-sm text-[#9BA1AD]">
          Select an inspection from History or connect a GitHub repository to explore findings.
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#232730]">
        <div>
          <p className="text-xs font-mono text-[#9BA1AD] mb-1">
            {inspection.repository.fullName} · {formatOriginLabel(inspection.origin)}
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F1F3F5]">
            Findings Explorer
          </h1>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('report')}
          className="px-4 py-2 text-xs font-medium bg-[#16191F] text-[#F1F3F5] border border-[#232730] rounded-md hover:border-[#363C4A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Open Consolidated Report
        </button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#111317] border border-[#232730] rounded-md">
          {SEVERITIES.map((sev) => {
            const active = severityFilter === sev;
            return (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap tabular-nums cursor-pointer ${
                  active
                    ? 'bg-[#1FE074] text-[#07120B] font-semibold'
                    : 'text-[#9BA1AD] hover:text-[#F1F3F5]'
                }`}
              >
                {sev} ({counts[sev]})
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <select
            aria-label="Filter by inspector agent"
            value={agentFilter}
            onChange={(e) => setAgentFilter(e.target.value as 'all' | AgentRole)}
            className="h-9 px-3 bg-[#111317] border border-[#232730] rounded-md text-xs text-[#F1F3F5] focus:outline-none focus:border-[#1FE074]"
          >
            {AGENTS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-[#666D7A] absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search file path or issue..."
              className="h-9 w-full sm:w-64 pl-8 pr-3 bg-[#111317] border border-[#232730] rounded-md text-xs font-mono text-[#F1F3F5] placeholder:text-[#666D7A] focus:outline-none focus:border-[#1FE074]"
            />
          </div>
        </div>
      </div>

      {/* Master-Detail Split */}
      {filtered.length === 0 ? (
        <div className="border border-[#232730] bg-[#111317] rounded-md p-10 text-center">
          <p className="text-sm text-[#9BA1AD]">
            {findings.length === 0
              ? 'No issues were flagged across the inspected repository files.'
              : 'No findings match your active severity, agent, or search filters.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Findings List */}
          <div className="lg:col-span-5 border border-[#232730] bg-[#111317] rounded-md divide-y divide-[#232730] max-h-[640px] overflow-y-auto">
            {filtered.map((finding) => {
              const isSelected = activeFinding?.id === finding.id;
              return (
                <button
                  key={finding.id}
                  type="button"
                  onClick={() => setSelectedId(finding.id)}
                  className={`w-full text-left p-4 transition-colors cursor-pointer ${
                    isSelected ? 'bg-[#16191F]' : 'hover:bg-[#16191F]/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <SeverityIndicator severity={finding.severity} />
                    <span className="font-mono text-[11px] text-[#666D7A]">
                      {formatAgentName(finding.agent)}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-[#F1F3F5] leading-snug">
                    {finding.title}
                  </p>
                  <p className="mt-1.5 font-mono text-xs text-[#9BA1AD] truncate tabular-nums">
                    {finding.evidence.filePath}:{finding.evidence.lineStart}
                    {finding.evidence.lineEnd > finding.evidence.lineStart
                      ? `–${finding.evidence.lineEnd}`
                      : ''}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Evidence Detail Inspector */}
          {activeFinding && (
            <div className="lg:col-span-7 border border-[#232730] bg-[#111317] rounded-md p-6 space-y-6">
              <div className="space-y-3 pb-5 border-b border-[#232730]">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#9BA1AD]">
                  <SeverityIndicator severity={activeFinding.severity} />
                  <span aria-hidden="true">·</span>
                  <span>{activeFinding.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatAgentName(activeFinding.agent)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatSourceTool(activeFinding.sourceTool)}</span>
                  <span aria-hidden="true">·</span>
                  <span>Confidence: {activeFinding.confidence}</span>
                </div>

                <h2 className="font-display text-xl font-semibold text-[#F1F3F5]">
                  {activeFinding.title}
                </h2>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-mono text-[#666D7A]">Technical Analysis</h3>
                <p className="text-sm text-[#9BA1AD] leading-relaxed">
                  {activeFinding.description}
                </p>
              </div>

              {/* Code Evidence */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="inline-flex items-center gap-1.5 text-[#F1F3F5]">
                    <FileCode2 className="w-3.5 h-3.5 text-[#1FE074]" aria-hidden="true" />
                    <span>{activeFinding.evidence.filePath}</span>
                  </span>
                  <span className="text-[#666D7A] tabular-nums">
                    Lines {activeFinding.evidence.lineStart}–{activeFinding.evidence.lineEnd}
                    {activeFinding.evidence.commitOrBranch
                      ? ` · ${activeFinding.evidence.commitOrBranch}`
                      : ''}
                  </span>
                </div>
                <pre className="p-4 bg-[#0A0B0D] border border-[#232730] rounded-md overflow-x-auto font-mono text-xs text-[#F1F3F5] leading-relaxed">
                  <code>{activeFinding.evidence.snippet}</code>
                </pre>
              </div>

              {activeFinding.deduplicatedFrom && activeFinding.deduplicatedFrom.length > 0 && (
                <div className="p-3.5 bg-[#0A0B0D] border border-[#232730] rounded-md flex items-start gap-2.5 text-xs text-[#9BA1AD]">
                  <GitMerge className="w-4 h-4 text-[#1FE074] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Team Leader consolidated {activeFinding.deduplicatedFrom.length} overlapping
                    duplicate observation(s) from parallel inspectors into this canonical finding.
                  </span>
                </div>
              )}

              <div className="pt-4 border-t border-[#232730] space-y-2">
                <h3 className="text-xs font-mono text-[#1FE074]">Recommended Remediation</h3>
                <p className="text-sm text-[#F1F3F5] leading-relaxed">
                  {activeFinding.recommendation}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
