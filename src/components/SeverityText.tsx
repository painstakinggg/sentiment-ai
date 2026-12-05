import { ShieldAlert, AlertTriangle, Info, CheckCircle2 } from 'lucide-react';
import type { AgentRole, DataOrigin, ScannerOrigin, Severity } from '../types/inspection';

export function SeverityIndicator({ severity }: { severity: Severity }) {
  const styles: Record<Severity, { text: string; Icon: typeof ShieldAlert }> = {
    Critical: { text: 'text-rose-400', Icon: ShieldAlert },
    High: { text: 'text-orange-400', Icon: AlertTriangle },
    Medium: { text: 'text-amber-400', Icon: Info },
    Low: { text: 'text-slate-400', Icon: CheckCircle2 },
  };
  const { text, Icon } = styles[severity];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${text}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{severity}</span>
    </span>
  );
}

export function formatAgentName(role: AgentRole): string {
  switch (role) {
    case 'code_inspector':
      return 'Code Inspector';
    case 'security_inspector':
      return 'Security Inspector';
    case 'testing_inspector':
      return 'Testing Inspector';
    case 'team_leader':
      return 'Team Leader';
  }
}

export function formatSourceTool(tool: ScannerOrigin): string {
  switch (tool) {
    case 'gitleaks_cli':
      return 'Gitleaks CLI';
    case 'semgrep_cli':
      return 'Semgrep CLI';
    case 'local_pattern_prescan':
      return 'Local Pattern Pre-Scan';
    case 'llm_code_inspector':
      return 'AI Code Analysis';
    case 'llm_security_inspector':
      return 'AI Security Audit';
    case 'llm_testing_inspector':
      return 'AI Coverage Audit';
  }
}

export function formatOriginLabel(origin: DataOrigin): string {
  return origin === 'demo_dataset' ? 'Demo Dataset' : 'Live GitHub Inspection';
}

export function formatRelativeDate(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
