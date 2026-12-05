import { Code2, Shield, FlaskConical, GitMerge, Loader2, CheckCircle2, AlertCircle, Clock, ArrowUpRight } from 'lucide-react';
import type { AgentExecutionStatus, AgentRole, InspectionRecord } from '../types/inspection';
import { formatOriginLabel, formatRelativeDate } from './SeverityText';

interface InspectionWorkspaceViewProps {
  inspection: InspectionRecord | null;
  liveLogs: string[];
  isRunning: boolean;
  runError: string | null;
  onNavigate: (tab: 'repositories' | 'findings' | 'report') => void;
}

const AGENT_ORDER: { role: AgentRole; Icon: typeof Code2 }[] = [
  { role: 'code_inspector', Icon: Code2 },
  { role: 'security_inspector', Icon: Shield },
  { role: 'testing_inspector', Icon: FlaskConical },
  { role: 'team_leader', Icon: GitMerge },
];

function StatusBadgeText({ status }: { status: AgentExecutionStatus }) {
  if (status === 'running') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#1FE074]">
        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
        <span>Executing</span>
      </span>
    );
  }
  if (status === 'completed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#1FE074]">
        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Completed</span>
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-mono text-rose-400">
        <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Failed</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#666D7A]">
      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
      <span>{status === 'queued' ? 'Queued' : 'Idle'}</span>
    </span>
  );
}

export function InspectionWorkspaceView({
  inspection,
  liveLogs,
  isRunning,
  runError,
  onNavigate,
}: InspectionWorkspaceViewProps) {
  if (!inspection) {
    return (
      <div className="border border-[#232730] bg-[#111317] rounded-md p-10 text-center space-y-4">
        <h1 className="font-display text-xl font-semibold text-[#F1F3F5]">
          Inspection Workspace
        </h1>
        <p className="text-sm text-[#9BA1AD] max-w-md mx-auto">
          Select a repository to launch the four LangGraph inspection agents and stream execution progress.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('repositories')}
          className="px-4 py-2 text-xs font-semibold bg-[#1FE074] text-[#07120B] rounded-md hover:bg-[#19C464] transition-colors cursor-pointer"
        >
          Connect GitHub Repository
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#232730]">
        <div>
          <p className="text-xs font-mono text-[#9BA1AD] mb-1">
            LangGraph Orchestration · {formatOriginLabel(inspection.origin)}
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F1F3F5]">
            {inspection.repository.fullName}
          </h1>
          <p className="text-xs font-mono text-[#666D7A] mt-1 tabular-nums">
            Branch: {inspection.branch} · Model: {inspection.meta.llmModel} · Files: {inspection.meta.filesAnalyzedCount}
          </p>
        </div>

        {inspection.status === 'completed' && !isRunning && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('findings')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#16191F] text-[#F1F3F5] border border-[#232730] rounded-md hover:border-[#363C4A] transition-colors cursor-pointer"
            >
              <span>Explore Findings ({inspection.findings.length})</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('report')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#1FE074] text-[#07120B] rounded-md hover:bg-[#19C464] transition-colors cursor-pointer"
            >
              <span>View Consolidated Report</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {runError && (
        <div className="p-4 border border-rose-500/40 bg-rose-500/10 rounded-md flex items-start gap-3 text-xs text-rose-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold">Inspection Execution Error</p>
            <p>{runError}</p>
          </div>
        </div>
      )}

      {inspection.meta.treeTruncated && (
        <div role="status" className="border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-amber-200">
          GitHub marked this recursive repository tree as truncated. The inspection may not cover every repository file, so a clean result must not be interpreted as a complete repository-wide pass.
        </div>
      )}

      {/* Four Agents Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-[#232730] border border-[#232730] rounded-md overflow-hidden">
        {AGENT_ORDER.map(({ role, Icon }) => {
          const agent = inspection.agents[role];
          return (
            <div key={role} className="bg-[#111317] p-6 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 text-[#9BA1AD]" aria-hidden="true" />
                    <h2 className="font-display text-base font-semibold text-[#F1F3F5]">
                      {agent.label}
                    </h2>
                  </div>
                  <StatusBadgeText status={agent.status} />
                </div>

                <p className="text-xs font-mono text-[#666D7A]">{agent.focus}</p>

                <p className="text-sm text-[#9BA1AD] leading-relaxed">
                  {agent.summary ||
                    (agent.status === 'running'
                      ? 'Analyzing repository source context...'
                      : 'Awaiting execution slot in LangGraph pipeline.')}
                </p>
              </div>

              <div className="pt-3 border-t border-[#232730] flex items-center justify-between text-xs font-mono text-[#666D7A] tabular-nums">
                <span>Files: {agent.filesAnalyzed}</span>
                <span>Findings: {agent.findingsCount}</span>
                <span>{formatRelativeDate(agent.completedAt || agent.startedAt)}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Scanner Adapters & Live Execution Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 border border-[#232730] bg-[#111317] rounded-md overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#232730] flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-[#F1F3F5]">
              Execution Trace
            </h2>
            <span className="text-xs font-mono text-[#666D7A]">
              {isRunning ? 'Streaming SSE' : 'Completed'}
            </span>
          </div>
          <div className="p-5 font-mono text-xs space-y-2 max-h-[280px] overflow-y-auto bg-[#0A0B0D]">
            {liveLogs.length > 0 ? (
              liveLogs.map((line, i) => (
                <div key={i} className="text-[#9BA1AD] flex gap-3">
                  <span className="text-[#666D7A] tabular-nums shrink-0">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="break-all">{line}</span>
                </div>
              ))
            ) : (
              <div className="text-[#666D7A]">
                {inspection.origin === 'demo_dataset'
                  ? 'Loaded persisted reference Demo Dataset trace. Start a new repository inspection to stream live LangGraph execution.'
                  : `Inspection completed in ${inspection.durationMs ? (inspection.durationMs / 1000).toFixed(1) : '—'}s across ${inspection.inspectedFiles.length} files.`}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 border border-[#232730] bg-[#111317] rounded-md overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#232730] flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-[#F1F3F5]">
              Inspected Scope &amp; Scanners
            </h2>
            <span className="text-xs font-mono text-[#666D7A] tabular-nums">
              {inspection.inspectedFiles.length} files
            </span>
          </div>
          <div className="p-5 space-y-4">
            <div className="space-y-1.5 text-xs font-mono">
              <div className="flex justify-between">
                <span className="text-[#9BA1AD]">Gitleaks Adapter</span>
                <span className="text-[#F1F3F5]">
                  {inspection.meta.gitleaksMode === 'cli'
                    ? 'CLI Executed'
                    : inspection.meta.gitleaksMode === 'unavailable_fallback_prescan'
                      ? 'Local Pattern Pre-Scan'
                      : 'Disabled'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9BA1AD]">Semgrep Adapter</span>
                <span className="text-[#F1F3F5]">
                  {inspection.meta.semgrepMode === 'cli'
                    ? 'CLI Executed'
                    : inspection.meta.semgrepMode === 'unavailable_fallback_prescan'
                      ? 'Local Pattern Pre-Scan'
                      : 'Disabled'}
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-[#232730] max-h-[160px] overflow-y-auto space-y-1">
              {inspection.inspectedFiles.map((filePath) => (
                <div key={filePath} className="font-mono text-xs text-[#9BA1AD] truncate">
                  {filePath}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
