import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { InspectionFinding } from '../../src/types/inspection.ts';
import type { FetchedRepoFile } from '../services/github.ts';
import { redactSensitiveText } from '../security/redaction.ts';

const execFileAsync = promisify(execFile);

export interface ScannerExecutionResult {
  mode: 'cli' | 'unavailable_fallback_prescan';
  cliAvailable: boolean;
  findings: InspectionFinding[];
  notes: string;
}

export async function isGitleaksAvailable(): Promise<boolean> {
  const bin = process.env.GITLEAKS_BIN || 'gitleaks';
  try {
    await execFileAsync(bin, ['version'], { timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

interface SecretRule {
  id: string;
  title: string;
  severity: 'Critical' | 'High' | 'Medium';
  regex: RegExp;
  description: string;
  recommendation: string;
}

const LOCAL_SECRET_RULES: SecretRule[] = [
  {
    id: 'prescan-aws-access-key',
    title: 'Potential AWS Access Key ID in source file',
    severity: 'Critical',
    regex: /\bAKIA[0-9A-Z]{16}\b/,
    description: 'Detected an AWS Access Key ID pattern committed directly in source code.',
    recommendation: 'Revoke and rotate the AWS key in IAM immediately, and inject credentials via environment variables or IAM roles.',
  },
  {
    id: 'prescan-github-pat',
    title: 'Potential GitHub Personal Access Token exposed',
    severity: 'Critical',
    regex: /\b(ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,82})\b/,
    description: 'Detected a GitHub token prefix committed in source or configuration.',
    recommendation: 'Revoke the token in GitHub Developer Settings and store tokens exclusively in server-side secret stores.',
  },
  {
    id: 'prescan-private-key-block',
    title: 'PEM Private Key material embedded in repository',
    severity: 'Critical',
    regex: /-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/,
    description: 'Detected a private cryptographic key header committed in a tracked file.',
    recommendation: 'Remove the key file from git history, rotate the keypair, and provision keys at runtime via secrets management.',
  },
  {
    id: 'prescan-stripe-secret',
    title: 'Potential Stripe live secret key pattern',
    severity: 'Critical',
    regex: /\bsk_live_[0-9a-zA-Z]{24,}\b/,
    description: 'Detected a Stripe live secret key literal in repository contents.',
    recommendation: 'Roll the Stripe key immediately in the Stripe Dashboard and reference process.env.STRIPE_SECRET_KEY on the server.',
  },
  {
    id: 'prescan-db-connection-creds',
    title: 'Database connection string with embedded credentials',
    severity: 'High',
    regex: /(postgres|postgresql|mysql|mongodb(\+srv)?):\/\/[^:\s'"]+:[^@\s'"]{4,}@[^/\s'"]+/i,
    description: 'Found a database URI containing inline username and password credentials.',
    recommendation: 'Move database connection URIs into environment variables and ensure example files use placeholder tokens only.',
  },
  {
    id: 'prescan-jwt-hardcoded-secret',
    title: 'Hardcoded signing secret literal near JWT/session configuration',
    severity: 'High',
    regex: /(jwt[_-]?secret|session[_-]?secret|signing[_-]?key)\s*[:=]\s*['"][A-Za-z0-9_\-!@#$%^&*]{8,}['"]/i,
    description: 'Detected a literal string assigned to a JWT or session signing secret.',
    recommendation: 'Read signing secrets from process.env with strict startup validation and never commit fallback literal secrets.',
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

function runLocalSecretPrescan(files: FetchedRepoFile[], branch: string): InspectionFinding[] {
  const findings: InspectionFinding[] = [];
  for (const file of files) {
    // Skip obvious test/example fixture markdown unless real key format
    const lines = file.content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      for (const rule of LOCAL_SECRET_RULES) {
        if (rule.regex.test(line)) {
          // Redact matched secret value in snippet so UI never leaks full raw tokens
          const rawLines = [...lines];
          rawLines[i] = line.replace(new RegExp(rule.regex.source, rule.regex.flags.includes('g') ? rule.regex.flags : rule.regex.flags + 'g'), '[REDACTED]');
          findings.push({
            id: `gitleaks-prescan-${file.path}-${i + 1}-${rule.id}`,
            title: rule.title,
            severity: rule.severity,
            category: 'Secret Exposure',
            agent: 'security_inspector',
            sourceTool: 'local_pattern_prescan',
            ruleId: rule.id,
            description: `${rule.description} (Detected by local pattern pre-scan; Gitleaks CLI binary is not installed in this container.)`,
            recommendation: rule.recommendation,
            confidence: 'High',
            evidence: {
              filePath: file.path,
              lineStart: i + 1,
              lineEnd: i + 1,
              snippet: extractSnippet(rawLines, i),
              commitOrBranch: branch,
            },
          });
        }
      }
    }
  }
  return findings;
}

export async function runGitleaksScan(
  files: FetchedRepoFile[],
  branch: string
): Promise<ScannerExecutionResult> {
  const bin = process.env.GITLEAKS_BIN || 'gitleaks';
  const cliAvailable = await isGitleaksAvailable();

  if (!cliAvailable) {
    return {
      mode: 'unavailable_fallback_prescan',
      cliAvailable: false,
      findings: runLocalSecretPrescan(files, branch),
      notes: 'Gitleaks CLI binary not found in runtime PATH. Executed local regex secret pre-scan; connect Gitleaks CLI in runner/CI for full entropy & git-history scanning.',
    };
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sentiment-gitleaks-'));
  try {
    for (const file of files) {
      const targetPath = path.resolve(tmpDir, file.path);
      if (!targetPath.startsWith(tmpDir + path.sep)) continue;
      await fs.mkdir(path.dirname(targetPath), { recursive: true });
      await fs.writeFile(targetPath, file.content, 'utf8');
    }

    const reportPath = path.join(tmpDir, 'gitleaks-report.json');
    try {
      await execFileAsync(
        bin,
        ['detect', '--no-git', '--source', tmpDir, '--report-format', 'json', '--report-path', reportPath],
        { timeout: 15000 }
      );
    } catch (err: unknown) {
      // Gitleaks exits with code 1 when leaks are found; still writes reportPath
      const exitCode = (err as { code?: number })?.code;
      if (exitCode !== 1) {
        throw err;
      }
    }

    const raw = await fs.readFile(reportPath, 'utf8').catch(() => '[]');
    const parsed = JSON.parse(raw) as Array<{
      Description?: string;
      StartLine?: number;
      EndLine?: number;
      File?: string;
      RuleID?: string;
      Match?: string;
    }>;

    const findings: InspectionFinding[] = parsed.map((item, idx) => {
      const relPath = item.File ? path.relative(tmpDir, path.resolve(tmpDir, item.File)) : 'unknown';
      const lineStart = Number(item.StartLine ?? 1);
      return {
        id: `gitleaks-cli-${idx}-${item.RuleID ?? 'secret'}`,
        title: item.Description || `Gitleaks: ${item.RuleID || 'Secret Detected'}`,
        severity: 'Critical',
        category: 'Secret Exposure',
        agent: 'security_inspector',
        sourceTool: 'gitleaks_cli',
        ruleId: item.RuleID,
        description: `Gitleaks CLI matched rule "${item.RuleID}" in ${relPath}.`,
        recommendation: 'Rotate the exposed credential immediately and move secrets to server-side environment configuration.',
        confidence: 'Verified',
        evidence: {
          filePath: relPath,
          lineStart,
          lineEnd: Number(item.EndLine ?? lineStart),
          snippet: item.Match ? `${lineStart}: [REDACTED]` : `Line ${lineStart}`,
          commitOrBranch: branch,
        },
      };
    });

    return {
      mode: 'cli',
      cliAvailable: true,
      findings,
      notes: `Gitleaks CLI executed across ${files.length} staged files.`,
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
