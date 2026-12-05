export type Severity = 'Critical' | 'High' | 'Medium' | 'Low';

export type AgentRole =
  | 'code_inspector'
  | 'security_inspector'
  | 'testing_inspector'
  | 'team_leader';

export type AgentExecutionStatus =
  | 'idle'
  | 'queued'
  | 'running'
  | 'completed'
  | 'failed';

export type DataOrigin = 'live_github' | 'demo_dataset';

export type ScannerOrigin =
  | 'llm_code_inspector'
  | 'llm_security_inspector'
  | 'llm_testing_inspector'
  | 'gitleaks_cli'
  | 'semgrep_cli'
  | 'local_pattern_prescan';

export interface RepositoryInfo {
  owner: string;
  name: string;
  fullName: string;
  description: string | null;
  defaultBranch: string;
  language: string | null;
  stars: number;
  forks: number;
  openIssues: number;
  isPrivate: boolean;
  htmlUrl: string;
  pushedAt: string;
  sizeKb: number;
  visibility: string;
  license?: string | null;
}

export interface RepositoryFileNode {
  path: string;
  size: number;
  sha: string;
  selectedForInspection?: boolean;
}

export interface AgentProgressState {
  role: AgentRole;
  label: string;
  focus: string;
  status: AgentExecutionStatus;
  startedAt?: string;
  completedAt?: string;
  filesAnalyzed: number;
  findingsCount: number;
  summary?: string;
  error?: string;
}

export interface FindingEvidence {
  filePath: string;
  lineStart: number;
  lineEnd: number;
  snippet: string;
  commitOrBranch?: string;
}

export interface InspectionFinding {
  id: string;
  title: string;
  severity: Severity;
  category: string;
  agent: AgentRole;
  sourceTool: ScannerOrigin;
  description: string;
  recommendation: string;
  evidence: FindingEvidence;
  confidence: 'Verified' | 'High' | 'Moderate';
  deduplicatedFrom?: string[];
  ruleId?: string;
}

export interface DuplicateGroup {
  keptFindingId: string;
  keptTitle: string;
  mergedCount: number;
  mergedAgents: AgentRole[];
  filePath: string;
  reason: string;
}

export interface ConsolidatedReport {
  executiveSummary: string;
  overallPosture: 'Critical Action Required' | 'Elevated Risk' | 'Moderate Risk' | 'Sound Baseline';
  severityCounts: Record<Severity, number>;
  prioritizedActions: {
    priority: number;
    title: string;
    rationale: string;
    targetFiles: string[];
    effort: 'Immediate' | 'Short-Term' | 'Planned';
  }[];
  coverageAssessment: string;
  securityAssessment: string;
  codeQualityAssessment: string;
  deduplicationSummary: {
    rawFindingsCount: number;
    deduplicatedCount: number;
    duplicatesRemoved: number;
    groups: DuplicateGroup[];
  };
}

export interface ScannerExecutionMeta {
  gitleaksMode: 'cli' | 'unavailable_fallback_prescan' | 'disabled';
  semgrepMode: 'cli' | 'unavailable_fallback_prescan' | 'disabled';
  llmModel: string;
  llmProvider: 'google_gemini';
  persistenceMode: 'supabase' | 'local_file_store';
  filesFetchedCount: number;
  filesAnalyzedCount: number;
  totalTreeCount: number;
  treeTruncated?: boolean;
  rateLimitRemaining?: number;
}

export interface InspectionRecord {
  id: string;
  origin: DataOrigin;
  repository: RepositoryInfo;
  branch: string;
  status: 'running' | 'completed' | 'failed';
  createdAt: string;
  completedAt?: string;
  durationMs?: number;
  agents: Record<AgentRole, AgentProgressState>;
  findings: InspectionFinding[];
  report?: ConsolidatedReport;
  meta: ScannerExecutionMeta;
  inspectedFiles: string[];
  errorMessage?: string;
}

export interface IntegrationStatus {
  geminiConfigured: boolean;
  githubTokenConfigured: boolean;
  supabaseConfigured: boolean;
  gitleaksCliAvailable: boolean;
  semgrepCliAvailable: boolean;
  vercelCompatible: boolean;
  persistenceMode: 'supabase' | 'local_file_store';
  defaultModel: string;
  availableModels: {
    id: string;
    label: string;
    tier: 'Free Tier Compatible' | 'Local / Self-Hosted';
    provider: string;
    available: boolean;
    notes: string;
  }[];
}

export interface InspectionSettings {
  model: string;
  thinkingLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  maxFilesToInspect: number;
  enableGitleaksAdapter: boolean;
  enableSemgrepAdapter: boolean;
  enableTestingInspector: boolean;
}
