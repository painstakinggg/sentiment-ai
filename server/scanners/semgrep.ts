import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { InspectionFinding, Severity } from '../../src/types/inspection.ts';
import type { FetchedRepoFile } from '../services/github.ts';
import { redactSensitiveText } from '../security/redaction.ts';

const execFileAsync = promisify(execFile);

export interface SemgrepExecutionResult {
  mode: 'cli' | 'unavailable_fallback_prescan';
  cliAvailable: boolean;
  findings: InspectionFinding[];
  notes: string;
}

export async function isSemgrepAvailable(): Promise<boolean> {
  const bin = process.env.SEMGREP_BIN || 'semgrep';
  try {
    await execFileAsync(bin, ['--version'], { timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

interface StaticPatternRule {
  id: string;
  title: string;
  severity: Severity;
  category: string;
  regex: RegExp;
  description: string;
  recommendation: string;
}

const LOCAL_SAST_RULES: StaticPatternRule[] = [
  {
    id: 'prescan-eval-execution',
    title: 'Dynamic code evaluation via eval() or new Function()',
    severity: 'High',
    category: 'Code Injection',
    regex: /\b(eval|Function)\s*\(/,
    description: 'Dynamic code evaluation executes arbitrary strings as JavaScript, creating code-injection risk if user input reaches the sink.',
    recommendation: 'Replace dynamic evaluation with structured JSON parsing, static dispatch tables, or sandboxed expression evaluators.',
  },
  {
    id: 'prescan-shell-true',
    title: 'Command execution with shell interpolation or shell: true',
    severity: 'High',
    category: 'Command Injection',
    regex: /\b(exec|execSync)\s*\(|shell\s*:\s*true/,
    description: 'Invoking a system shell increases command-injection surface when arguments include external inputs.',
    recommendation: 'Prefer execFile / spawn with shell: false and pass arguments as a validated string array.',
  },
  {
    id: 'prescan-xss-raw-html',
    title: 'Unescaped HTML sink (dangerouslySetInnerHTML / innerHTML)',
    severity: 'High',
    category: 'Cross-Site Scripting',
    regex: /(dangerouslySetInnerHTML\s*=|\.innerHTML\s*=|document\.write\s*\()/,
    description: 'Writing unescaped HTML directly into the DOM can expose users to Cross-Site Scripting if content originates from external data.',
    recommendation: 'Use safe framework JSX bindings or sanitize HTML strictly with DOMPurify before rendering.',
  },
  {
    id: 'prescan-tls-disabled',
    title: 'TLS certificate verification disabled (rejectUnauthorized: false)',
    severity: 'High',
    category: 'Transport Security',
    regex: /rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]?0/,
    description: 'Disabling TLS certificate validation exposes outbound connections to man-in-the-middle interception.',
    recommendation: 'Remove rejectUnauthorized: false and configure trusted CA certificates explicitly if needed.',
  },
  {
    id: 'prescan-sql-template-interp',
    title: 'Potential SQL string interpolation in query call',
    severity: 'High',
    category: 'SQL Injection',
    regex: /\.(query|execute)\s*\(\s*`[^`]*\$\{/,
    description: 'Template literal interpolation inside a SQL query string can allow SQL injection when variables are derived from requests.',
    recommendation: 'Use parameterized queries ($1, ?) or ORM query builders with bound parameters.',
  },
  {
    id: 'prescan-cors-wildcard',
    title: 'Permissive wildcard CORS header configured',
    severity: 'Medium',
    category: 'Access Control',
    regex: /Access-Control-Allow-Origin['"]?\s*[,:]\s*['"]\*['"]/,
    description: 'Wildcard Access-Control-Allow-Origin permits any third-party origin to read responses.',
    recommendation: 'Restrict CORS origins to an explicit allowlist on authenticated or sensitive endpoints.',
  },
];

function extractSnippet(lines: string[], lineIndex: number): string {
  const start = Math.max(0, lineIndex - 1);
  const end = Math.min(lines.length, lineIndex + 2);
  return lines
    .slice(start, end)
    .map((l, idx) => `${start + idx + 1}: ${redactSensitiveText(l)}`)
    .join('\n');
}

function runLocalSastPrescan(files: FetchedRepoFile[], branch: string): InspectionFinding[] {
  const findings: InspectionFinding[] = [];
  for (const file of files) {
    if (file.path.endsWith('.md') || file.path.endsWith('.json')) continue;
    const lines = file.content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      for (const rule of LOCAL_SAST_RULES) {
        if (rule.regex.test(line)) {
          findings.push({
            id: `semgrep-prescan-${file.path}-${i + 1}-${rule.id}`,
            title: rule.title,
            severity: rule.severity,
            category: rule.category,
            agent: 'security_inspector',
            sourceTool: 'local_pattern_prescan',
            ruleId: rule.id,
            description: `${rule.description} (Flagged by local SAST pattern pre-scan; Semgrep CLI binary is not installed in this container.)`,
            recommendation: rule.recommendation,
            confidence: 'Moderate',
            evidence: {
              filePath: file.path,
              lineStart: i + 1,
              lineEnd: i + 1,
              snippet: extractSnippet(lines, i),
              commitOrBranch: branch,
            },
          });
        }
      }
    }
  }
  return findings;
}

function mapSemgrepSeverity(sev?: string): Severity {
  const upper = (sev || '').toUpperCase();
  if (upper === 'ERROR' || upper === 'CRITICAL') return 'High';
  if (upper === 'WARNING') return 'Medium';
  return 'Low';
}

export async function runSemgrepScan(
  files: FetchedRepoFile[],
  branch: string
): Promise<SemgrepExecutionResult> {
  const bin = process.env.SEMGREP_BIN || 'semgrep';
  const cliAvailable = await isSemgrepAvailable();

  if (!cliAvailable) {
    return {
      mode: 'unavailable_fallback_prescan',
      cliAvailable: false,
      findings: runLocalSastPrescan(files, branch),
      notes: 'Semgrep CLI binary not found in runtime PATH. Executed local static pattern pre-scan; install Semgrep CLI in runner/CI for AST taint rules.',
    };
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sentiment-semgrep-'));
  try {
    for (const file of files) {
      const targetPath = path.resolve(tmpDir, file.path);
      if (!targetPath.startsWith(tmpDir + path.sep)) continue;
      await fs.mkdir(path.dirname(targetPath), { recursive: true });
      await fs.writeFile(targetPath, file.content, 'utf8');
    }

    const { stdout } = await execFileAsync(
      bin,
      ['--config', 'auto', '--json', '--quiet', tmpDir],
      { timeout: 25000, maxBuffer: 4 * 1024 * 1024 }
    );

    const parsed = JSON.parse(stdout || '{}') as {
      results?: Array<{
        check_id?: string;
        path?: string;
        start?: { line?: number };
        end?: { line?: number };
        extra?: { message?: string; severity?: string; lines?: string };
      }>;
    };

    const results = Array.isArray(parsed.results) ? parsed.results : [];
    const findings: InspectionFinding[] = results.map((item, idx) => {
      const relPath = item.path ? path.relative(tmpDir, path.resolve(item.path)) : 'unknown';
      const lineStart = Number(item.start?.line ?? 1);
      const lineEnd = Number(item.end?.line ?? lineStart);
      return {
        id: `semgrep-cli-${idx}-${item.check_id ?? 'rule'}`,
        title: item.check_id ? `Semgrep: ${item.check_id.split('.').pop()}` : 'Semgrep Static Analysis Match',
        severity: mapSemgrepSeverity(item.extra?.severity),
        category: 'Static Analysis',
        agent: 'security_inspector',
        sourceTool: 'semgrep_cli',
        ruleId: item.check_id,
        description: redactSensitiveText(item.extra?.message || `Semgrep rule ${item.check_id} matched in ${relPath}.`),
        recommendation: 'Review the flagged AST pattern and apply input validation or secure API alternatives.',
        confidence: 'Verified',
        evidence: {
          filePath: relPath,
          lineStart,
          lineEnd,
          snippet: redactSensitiveText(item.extra?.lines || `Lines ${lineStart}-${lineEnd}`),
          commitOrBranch: branch,
        },
      };
    });

    return {
      mode: 'cli',
      cliAvailable: true,
      findings,
      notes: `Semgrep CLI executed across ${files.length} staged files.`,
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
