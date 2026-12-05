import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import type {
  AgentProgressState,
  AgentRole,
  ConsolidatedReport,
  DuplicateGroup,
  InspectionFinding,
  InspectionSettings,
  RepositoryInfo,
  Severity,
} from '../../src/types/inspection.ts';
import type { FetchedRepoFile } from '../services/github.ts';
import {
  AGENT_FINDINGS_SCHEMA,
  TEAM_LEADER_REPORT_SCHEMA,
  getGeminiClient,
  mapThinkingLevel,
  resolveFreeTierModel,
} from '../llm/gemini.ts';
import { runGitleaksScan } from '../scanners/gitleaks.ts';
import { runSemgrepScan } from '../scanners/semgrep.ts';

export type ProgressCallback = (event: {
  type: 'agent_update' | 'log';
  agent?: AgentRole;
  state?: Partial<AgentProgressState>;
  message?: string;
}) => void;

interface RawFindingPayload {
  summary?: string;
  findings?: Array<{
    title: string;
    severity: string;
    category: string;
    filePath: string;
    lineStart: number;
    lineEnd: number;
    snippet: string;
    description: string;
    recommendation: string;
    confidence: string;
  }>;
}

const InspectionGraphState = Annotation.Root({
  repoInfo: Annotation<RepositoryInfo>(),
  branch: Annotation<string>(),
  files: Annotation<FetchedRepoFile[]>(),
  allTreePaths: Annotation<string[]>(),
  settings: Annotation<InspectionSettings>(),
  codeFindings: Annotation<InspectionFinding[]>({
    reducer: (prev, next) => next ?? prev,
    default: () => [],
  }),
  securityFindings: Annotation<InspectionFinding[]>({
    reducer: (prev, next) => next ?? prev,
    default: () => [],
  }),
  testingFindings: Annotation<InspectionFinding[]>({
    reducer: (prev, next) => next ?? prev,
    default: () => [],
  }),
  codeSummary: Annotation<string>({
    reducer: (_, next) => next,
    default: () => '',
  }),
  securitySummary: Annotation<string>({
    reducer: (_, next) => next,
    default: () => '',
  }),
  testingSummary: Annotation<string>({
    reducer: (_, next) => next,
    default: () => '',
  }),
  gitleaksMode: Annotation<'cli' | 'unavailable_fallback_prescan' | 'disabled'>({
    reducer: (_, next) => next,
    default: () => 'disabled',
  }),
  semgrepMode: Annotation<'cli' | 'unavailable_fallback_prescan' | 'disabled'>({
    reducer: (_, next) => next,
    default: () => 'disabled',
  }),
  finalFindings: Annotation<InspectionFinding[]>({
    reducer: (_, next) => next,
    default: () => [],
  }),
  consolidatedReport: Annotation<ConsolidatedReport | undefined>({
    reducer: (_, next) => next,
    default: () => undefined,
  }),
});

function normalizeSeverity(val: string): Severity {
  const lower = (val || '').toLowerCase();
  if (lower === 'critical') return 'Critical';
  if (lower === 'high') return 'High';
  if (lower === 'medium') return 'Medium';
  return 'Low';
}

function normalizeConfidence(val: string): 'Verified' | 'High' | 'Moderate' {
  const lower = (val || '').toLowerCase();
  if (lower === 'verified') return 'Verified';
  if (lower === 'high') return 'High';
  return 'Moderate';
}

function redactSensitiveText(value: string): string {
  const patterns: RegExp[] = [
    /\bAKIA[0-9A-Z]{16}\b/g,
    /\b(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{22,})\b/g,
    /\bsk_live_[0-9a-zA-Z]{16,}\b/g,
    /\bAIza[0-9A-Za-z_-]{20,}\b/g,
    /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
    /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g,
    /(["']?(?:api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|password|passwd|secret|private[_-]?key)["']?\s*[:=]\s*["']?)[^\s"',;]+/gi,
    /((?:postgres|postgresql|mysql|mongodb(?:\+srv)?):\/\/)[^:\s/@]+:[^@\s/]+@/gi,
  ];
  return patterns.reduce((text, pattern) => text.replace(pattern, (match, prefix) =>
    typeof prefix === 'string' ? prefix + '[REDACTED]' : '[REDACTED]'
  ), value);
}
function buildFilesContext(files: FetchedRepoFile[], maxTotalChars = 48000): string {
  let acc = '';
  for (const file of files) {
    const header = `\n=== FILE: ${file.path} (${file.lineCount} lines) ===\n`;
    const safeContent = /^\\.env(?:\\.|$)/i.test(file.path)
      ? '[Environment file content withheld from AI context; local scanners still inspect the original file.]'
      : redactSensitiveText(file.numberedContent);
    const block = header + safeContent + '\n';
    if (acc.length + block.length > maxTotalChars) break;
    acc += block;
  }
  return acc;
}

function validateAndBindEvidence(
  rawFindings: RawFindingPayload['findings'],
  files: FetchedRepoFile[],
  agent: AgentRole,
  sourceTool: InspectionFinding['sourceTool'],
  branch: string
): InspectionFinding[] {
  if (!Array.isArray(rawFindings)) return [];
  const fileMap = new Map(files.map((f) => [f.path, f]));
  const results: InspectionFinding[] = [];

  for (let i = 0; i < rawFindings.length; i++) {
    const item = rawFindings[i];
    if (!item || !item.title || !item.filePath) continue;

    // Bind strictly to an actual inspected file so evidence is never fabricated
    const matchedFile =
      fileMap.get(item.filePath) ??
      files.find((f) => f.path.endsWith(item.filePath) || item.filePath.endsWith(f.path));
    if (!matchedFile) continue;

    const lines = matchedFile.content.split('\n');
    const safeStart = Math.max(1, Math.min(Number(item.lineStart) || 1, lines.length));
    const safeEnd = Math.max(safeStart, Math.min(Number(item.lineEnd) || safeStart, lines.length));
    const realSnippet = lines
      .slice(safeStart - 1, Math.min(lines.length, Math.max(safeStart, safeEnd)))
      .slice(0, 5)
       .map((l, idx) => `${safeStart + idx}: ${redactSensitiveText(l)}`)
      .join('\n');

    results.push({
      id: `${agent}-${i}-${Date.now().toString(36)}`,
      title: item.title.trim(),
      severity: normalizeSeverity(item.severity),
      category: item.category || 'General',
      agent,
      sourceTool,
      description: item.description.trim(),
      recommendation: item.recommendation.trim(),
      confidence: normalizeConfidence(item.confidence),
      evidence: {
        filePath: matchedFile.path,
        lineStart: safeStart,
        lineEnd: safeEnd,
        snippet: realSnippet || item.snippet,
        commitOrBranch: branch,
      },
    });
  }
  return results;
}

function deduplicateFindings(allFindings: InspectionFinding[]): {
  deduplicated: InspectionFinding[];
  groups: DuplicateGroup[];
} {
  const severityWeight: Record<Severity, number> = {
    Critical: 4,
    High: 3,
    Medium: 2,
    Low: 1,
  };

  // Sort highest severity & verified confidence first so canonical entry wins
  const sorted = [...allFindings].sort((a, b) => {
    const sevDiff = severityWeight[b.severity] - severityWeight[a.severity];
    if (sevDiff !== 0) return sevDiff;
    if (a.sourceTool === 'gitleaks_cli' || a.sourceTool === 'semgrep_cli') return -1;
    if (b.sourceTool === 'gitleaks_cli' || b.sourceTool === 'semgrep_cli') return 1;
    return 0;
  });

  const kept: InspectionFinding[] = [];
  const groups: DuplicateGroup[] = [];

  for (const candidate of sorted) {
    const candTokens = new Set(
      candidate.title
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 3)
    );

    const match = kept.find((existing) => {
      if (existing.evidence.filePath !== candidate.evidence.filePath) return false;
      const lineOverlap =
        Math.abs(existing.evidence.lineStart - candidate.evidence.lineStart) <= 6 ||
        (candidate.evidence.lineStart >= existing.evidence.lineStart &&
          candidate.evidence.lineStart <= existing.evidence.lineEnd);
      if (!lineOverlap) return false;

      const existTokens = new Set(
        existing.title
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length > 3)
      );
      let overlapCount = 0;
      for (const tok of candTokens) {
        if (existTokens.has(tok)) overlapCount++;
      }
      const sameCategory =
        existing.category.toLowerCase() === candidate.category.toLowerCase();
      return overlapCount >= 2 || sameCategory || Math.abs(existing.evidence.lineStart - candidate.evidence.lineStart) <= 2;
    });

    if (match) {
      match.deduplicatedFrom = [...(match.deduplicatedFrom ?? []), candidate.id];
      const existingGroup = groups.find((g) => g.keptFindingId === match.id);
      if (existingGroup) {
        existingGroup.mergedCount += 1;
        if (!existingGroup.mergedAgents.includes(candidate.agent)) {
          existingGroup.mergedAgents.push(candidate.agent);
        }
      } else {
        groups.push({
          keptFindingId: match.id,
          keptTitle: match.title,
          mergedCount: 1,
          mergedAgents: [match.agent, candidate.agent].filter((v, i, arr) => arr.indexOf(v) === i),
          filePath: match.evidence.filePath,
          reason: `Overlapping line range (${match.evidence.lineStart}–${match.evidence.lineEnd}) and shared failure surface in ${match.evidence.filePath}.`,
        });
      }
    } else {
      kept.push({ ...candidate });
    }
  }

  return { deduplicated: kept, groups };
}

export async function executeLangGraphInspection(params: {
  repoInfo: RepositoryInfo;
  branch: string;
  files: FetchedRepoFile[];
  allTreePaths: string[];
  settings: InspectionSettings;
  onProgress: ProgressCallback;
}) {
  const { repoInfo, branch, files, allTreePaths, settings, onProgress } = params;
  const ai = getGeminiClient();
  const model = resolveFreeTierModel(settings.model);
  const thinkingLevel = mapThinkingLevel(settings.thinkingLevel, model);
  const filesContext = buildFilesContext(files);

  const workflow = new StateGraph(InspectionGraphState)
    .addNode('code_inspector', async (state) => {
      const startedAt = new Date().toISOString();
      onProgress({
        type: 'agent_update',
        agent: 'code_inspector',
        state: { status: 'running', startedAt },
        message: `Code Inspector analyzing ${state.files.length} files in ${state.repoInfo.fullName}...`,
      });

      const prompt = [
        `Repository: ${state.repoInfo.fullName} (branch: ${state.branch}, primary language: ${state.repoInfo.language ?? 'Unknown'})`,
        `Inspect ONLY the supplied numbered source files below for bugs, race conditions, improper error handling, resource leaks, maintainability bottlenecks, and anti-patterns.`,
        `Rules:`,
        `- Cite ONLY exact filePath values and exact 1-indexed lineStart/lineEnd from the numbered lines below.`,
        `- Do NOT fabricate issues if a file is clean. Return between 0 and 6 concrete, high-signal findings.`,
        filesContext,
      ].join('\n\n');

      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction:
            'You are the Code Inspector agent in Sentiment AI. Identify real bugs, architectural flaws, unhandled async errors, and maintainability issues strictly grounded in the provided repository files.',
          responseMimeType: 'application/json',
          responseSchema: AGENT_FINDINGS_SCHEMA,
          ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
        },
      });

      const parsed = JSON.parse(response.text || '{}') as RawFindingPayload;
      const findings = validateAndBindEvidence(
        parsed.findings,
        state.files,
        'code_inspector',
        'llm_code_inspector',
        state.branch
      );

      onProgress({
        type: 'agent_update',
        agent: 'code_inspector',
        state: {
          status: 'completed',
          completedAt: new Date().toISOString(),
          filesAnalyzed: state.files.length,
          findingsCount: findings.length,
          summary: parsed.summary || `Completed quality review across ${state.files.length} files.`,
        },
      });

      return {
        codeFindings: findings,
        codeSummary: parsed.summary || `Code quality review completed (${findings.length} findings).`,
      };
    })
    .addNode('security_inspector', async (state) => {
      const startedAt = new Date().toISOString();
      onProgress({
        type: 'agent_update',
        agent: 'security_inspector',
        state: { status: 'running', startedAt },
        message: `Security Inspector running credential & static analysis adapters...`,
      });

      let gitleaksMode: 'cli' | 'unavailable_fallback_prescan' | 'disabled' = 'disabled';
      let semgrepMode: 'cli' | 'unavailable_fallback_prescan' | 'disabled' = 'disabled';
      const scannerFindings: InspectionFinding[] = [];

      if (state.settings.enableGitleaksAdapter) {
        const gl = await runGitleaksScan(state.files, state.branch);
        gitleaksMode = gl.mode;
        scannerFindings.push(...gl.findings);
        onProgress({ type: 'log', message: `Gitleaks adapter: ${gl.notes}` });
      }

      if (state.settings.enableSemgrepAdapter) {
        const sg = await runSemgrepScan(state.files, state.branch);
        semgrepMode = sg.mode;
        scannerFindings.push(...sg.findings);
        onProgress({ type: 'log', message: `Semgrep adapter: ${sg.notes}` });
      }

      const prompt = [
        `Repository: ${state.repoInfo.fullName} (branch: ${state.branch})`,
        `Pre-scan findings already flagged by static adapters: ${scannerFindings.length}`,
        `Analyze the supplied numbered files for security vulnerabilities: authentication/authorization bypasses, injection sinks, SSRF, path traversal, insecure cryptography, CORS/cookie misconfigurations, or exposed secrets.`,
        `Cite ONLY exact filePath values and exact 1-indexed lineStart/lineEnd from the files below. Return 0 to 6 concrete findings.`,
        filesContext,
      ].join('\n\n');

      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction:
            'You are the Security Inspector agent in Sentiment AI. Audit code strictly for real vulnerabilities, credential exposure, and insecure trust boundaries.',
          responseMimeType: 'application/json',
          responseSchema: AGENT_FINDINGS_SCHEMA,
          ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
        },
      });

      const parsed = JSON.parse(response.text || '{}') as RawFindingPayload;
      const llmSecFindings = validateAndBindEvidence(
        parsed.findings,
        state.files,
        'security_inspector',
        'llm_security_inspector',
        state.branch
      );

      const combinedSecurity = [...scannerFindings, ...llmSecFindings];

      onProgress({
        type: 'agent_update',
        agent: 'security_inspector',
        state: {
          status: 'completed',
          completedAt: new Date().toISOString(),
          filesAnalyzed: state.files.length,
          findingsCount: combinedSecurity.length,
          summary: parsed.summary || `Completed security audit (${combinedSecurity.length} findings).`,
        },
      });

      return {
        securityFindings: combinedSecurity,
        securitySummary: parsed.summary || `Security audit completed (${combinedSecurity.length} findings).`,
        gitleaksMode,
        semgrepMode,
      };
    })
    .addNode('testing_inspector', async (state) => {
      const startedAt = new Date().toISOString();
      if (!state.settings.enableTestingInspector) {
        onProgress({
          type: 'agent_update',
          agent: 'testing_inspector',
          state: {
            status: 'completed',
            startedAt,
            completedAt: new Date().toISOString(),
            filesAnalyzed: 0,
            findingsCount: 0,
            summary: 'Testing Inspector disabled in inspection settings.',
          },
        });
        return {
          testingFindings: [],
          testingSummary: 'Testing Inspector skipped by configuration.',
        };
      }

      onProgress({
        type: 'agent_update',
        agent: 'testing_inspector',
        state: { status: 'running', startedAt },
        message: `Testing Inspector auditing test coverage and edge-case failure points...`,
      });

      const testFileList = state.allTreePaths
        .filter((p) => /\.(test|spec)\.|__tests__|tests\//i.test(p))
        .slice(0, 40);

      const prompt = [
        `Repository: ${state.repoInfo.fullName} (branch: ${state.branch})`,
        `Total inspectable files in tree: ${state.allTreePaths.length}. Detected test files in tree (${testFileList.length}): ${testFileList.join(', ') || 'None detected in repository tree'}`,
        `Analyze the supplied numbered source files for missing test coverage on critical branches, fragile assertions, untested error paths, and potential runtime failure points.`,
        `Do NOT claim to have executed tests. Evaluate testability, missing tests, and failure modes strictly from the code and tree structure.`,
        filesContext,
      ].join('\n\n');

      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction:
            'You are the Testing Inspector agent in Sentiment AI. Identify untested critical code paths, missing boundary tests, and failure-prone runtime assumptions without claiming test execution.',
          responseMimeType: 'application/json',
          responseSchema: AGENT_FINDINGS_SCHEMA,
          ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
        },
      });

      const parsed = JSON.parse(response.text || '{}') as RawFindingPayload;
      const findings = validateAndBindEvidence(
        parsed.findings,
        state.files,
        'testing_inspector',
        'llm_testing_inspector',
        state.branch
      );

      onProgress({
        type: 'agent_update',
        agent: 'testing_inspector',
        state: {
          status: 'completed',
          completedAt: new Date().toISOString(),
          filesAnalyzed: state.files.length,
          findingsCount: findings.length,
          summary: parsed.summary || `Completed testability audit (${findings.length} findings).`,
        },
      });

      return {
        testingFindings: findings,
        testingSummary: parsed.summary || `Testing audit completed (${findings.length} findings).`,
      };
    })
    .addNode('team_leader', async (state) => {
      const startedAt = new Date().toISOString();
      onProgress({
        type: 'agent_update',
        agent: 'team_leader',
        state: { status: 'running', startedAt },
        message: 'Team Leader deduplicating cross-agent findings and synthesizing consolidated report...',
      });

      const rawCombined = [
        ...state.securityFindings,
        ...state.codeFindings,
        ...state.testingFindings,
      ];

      const { deduplicated, groups } = deduplicateFindings(rawCombined);

      const severityCounts: Record<Severity, number> = {
        Critical: 0,
        High: 0,
        Medium: 0,
        Low: 0,
      };
      for (const f of deduplicated) {
        severityCounts[f.severity] += 1;
      }

      const findingsDigest = deduplicated
        .map(
          (f, idx) =>
            `${idx + 1}. [${f.severity}] (${f.agent}/${f.sourceTool}) ${f.title} @ ${f.evidence.filePath}:${f.evidence.lineStart} — ${f.description}`
        )
        .join('\n');

      const leaderPrompt = [
        `Repository: ${state.repoInfo.fullName} (${state.branch})`,
        `Files inspected: ${state.files.length} of ${state.allTreePaths.length} inspectable repository files.`,
        `Scanner modes: Gitleaks=${state.gitleaksMode}, Semgrep=${state.semgrepMode}`,
        `Agent summaries:`,
        `- Code Inspector: ${state.codeSummary}`,
        `- Security Inspector: ${state.securitySummary}`,
        `- Testing Inspector: ${state.testingSummary}`,
        `Deduplication: ${rawCombined.length} raw findings consolidated into ${deduplicated.length} unique findings (${groups.length} duplicate groups merged).`,
        `Deduplicated findings:\n${findingsDigest || 'No issues detected in inspected files.'}`,
        `Synthesize an engineering-grade consolidated report and prioritized remediation roadmap.`,
      ].join('\n\n');

      const response = await ai.models.generateContent({
        model,
        contents: leaderPrompt,
        config: {
          systemInstruction:
            'You are the Team Leader agent in Sentiment AI. Coordinate findings from Code, Security, and Testing inspectors into an accurate, prioritized remediation report. Never invent issues not present in the findings list.',
          responseMimeType: 'application/json',
          responseSchema: TEAM_LEADER_REPORT_SCHEMA,
          ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
        },
      });

      const parsed = JSON.parse(response.text || '{}') as {
        executiveSummary?: string;
        overallPosture?: ConsolidatedReport['overallPosture'];
        securityAssessment?: string;
        codeQualityAssessment?: string;
        coverageAssessment?: string;
        prioritizedActions?: ConsolidatedReport['prioritizedActions'];
      };

      const validPostures = new Set([
        'Critical Action Required',
        'Elevated Risk',
        'Moderate Risk',
        'Sound Baseline',
      ]);
      const posture = validPostures.has(parsed.overallPosture || '')
        ? parsed.overallPosture!
        : severityCounts.Critical > 0
          ? 'Critical Action Required'
          : severityCounts.High > 0
            ? 'Elevated Risk'
            : severityCounts.Medium > 0
              ? 'Moderate Risk'
              : 'Sound Baseline';

      const report: ConsolidatedReport = {
        executiveSummary:
          parsed.executiveSummary ||
          `Inspected ${state.files.length} prioritized files in ${state.repoInfo.fullName}. Consolidated ${rawCombined.length} agent observations into ${deduplicated.length} unique findings.`,
        overallPosture: posture,
        severityCounts,
        prioritizedActions: Array.isArray(parsed.prioritizedActions) ? parsed.prioritizedActions : [],
        securityAssessment: parsed.securityAssessment || state.securitySummary,
        codeQualityAssessment: parsed.codeQualityAssessment || state.codeSummary,
        coverageAssessment: parsed.coverageAssessment || state.testingSummary,
        deduplicationSummary: {
          rawFindingsCount: rawCombined.length,
          deduplicatedCount: deduplicated.length,
          duplicatesRemoved: rawCombined.length - deduplicated.length,
          groups,
        },
      };

      onProgress({
        type: 'agent_update',
        agent: 'team_leader',
        state: {
          status: 'completed',
          completedAt: new Date().toISOString(),
          filesAnalyzed: state.files.length,
          findingsCount: deduplicated.length,
          summary: `Consolidated ${rawCombined.length} raw observations into ${deduplicated.length} unique findings.`,
        },
      });

      return {
        finalFindings: deduplicated,
        consolidatedReport: report,
      };
    })
    .addEdge(START, 'code_inspector')
    .addEdge(START, 'security_inspector')
    .addEdge(START, 'testing_inspector')
    .addEdge('code_inspector', 'team_leader')
    .addEdge('security_inspector', 'team_leader')
    .addEdge('testing_inspector', 'team_leader')
    .addEdge('team_leader', END);

  const compiled = workflow.compile();
  const finalState = await compiled.invoke({
    repoInfo,
    branch,
    files,
    allTreePaths,
    settings,
  });

  return {
    findings: finalState.finalFindings,
    report: finalState.consolidatedReport!,
    gitleaksMode: finalState.gitleaksMode,
    semgrepMode: finalState.semgrepMode,
    agentSummaries: {
      code_inspector: finalState.codeSummary,
      security_inspector: finalState.securitySummary,
      testing_inspector: finalState.testingSummary,
    },
  };
}
