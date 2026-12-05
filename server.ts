import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRateLimit, isPlainObject, resolveAccessPrincipal, validateInspectionInput, validateSettingsInput } from './server/security.ts';
import type {
  AgentProgressState,
  AgentRole,
  InspectionRecord,
  IntegrationStatus,
  InspectionSettings,
} from './src/types/inspection.ts';
import {
  fetchFileContents,
  fetchRepositoryInfo,
  fetchRepositoryTree,
  parseRepoInput,
} from './server/services/github.ts';
import { isGitleaksAvailable } from './server/scanners/gitleaks.ts';
import { isSemgrepAvailable } from './server/scanners/semgrep.ts';
import { isGeminiConfigured, resolveFreeTierModel } from './server/llm/gemini.ts';
import { executeLangGraphInspection } from './server/agents/graph.ts';
import {
  deleteInspection,
  getInspectionById,
  getSettings,
  isSupabaseConfigured,
  listInspections,
  saveInspection,
  updateSettings,
} from './server/db/store.ts';

function principalId(req: Request): string { return (req as Request & { principalId?: string }).principalId || 'invalid'; }

function asyncRoute(handler: (req: Request, res: Response) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => {
    void Promise.resolve(handler(req, res)).catch(next);
  };
}

export function createApp() {
  const app = express();
  app.set('trust proxy', process.env.VERCEL ? 1 : false);
  const apiRateLimit = createRateLimit(60_000, 10);
  const authRateLimit = createRateLimit(5 * 60_000, 10);

  app.use('/api', (req: Request, res: Response, next) => {
    if (req.path === '/health') return next();
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const scope = req.path === '/auth/verify' ? 'auth' : 'api';
    const limiter = scope === 'auth' ? authRateLimit : apiRateLimit;
    void limiter(scope + ':' + clientIp).then((result) => {
      if (!result.allowed) {
        res.setHeader('Retry-After', String(result.retryAfterSeconds));
        res.status(429).json({ error: 'Too many requests. Please retry after the indicated delay.' });
        return;
      }
      next();
    }).catch(() => {
      res.status(503).json({ error: 'Request protection is temporarily unavailable.' });
    });
  });

  app.use(express.json({ limit: '1mb', strict: true }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'sentiment-ai' });
  });

  app.post('/api/auth/verify', (req: Request, res: Response) => {
    if (!isPlainObject(req.body) || typeof req.body.token !== 'string' || req.body.token.length > 512) {
      res.status(400).json({ error: 'A valid access token is required.' });
      return;
    }
    let principal;
    try {
      principal = resolveAccessPrincipal(req.body.token);
    } catch {
      res.status(503).json({ error: 'Authentication is not configured correctly on the server.' });
      return;
    }
    if (!principal) {
      res.status(401).json({ error: 'Invalid access token.' });
      return;
    }
    res.json({ authenticated: true, principalId: principal.id });
  });

  app.use('/api', (req: Request, res: Response, next) => {
    if (req.path === '/health' || req.path === '/auth/verify') return next();
    const authorization = req.header('authorization') || '';
    const supplied = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    let principal;
    try {
      principal = resolveAccessPrincipal(supplied);
    } catch {
      res.status(503).json({ error: 'Authentication is not configured correctly on the server.' });
      return;
    }
    if (!principal) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    (req as Request & { principalId?: string }).principalId = principal.id;
    next();
  });

  app.get('/api/integrations/status', asyncRoute(async (_req: Request, res: Response) => {
    const [gitleaksCliAvailable, semgrepCliAvailable, settings] = await Promise.all([
      isGitleaksAvailable(),
      isSemgrepAvailable(),
      getSettings(principalId(_req)),
    ]);
    const supabaseConfigured = isSupabaseConfigured();

    const status: IntegrationStatus = {
      geminiConfigured: isGeminiConfigured(),
      githubTokenConfigured: Boolean(process.env.GITHUB_TOKEN?.trim()),
      supabaseConfigured,
      gitleaksCliAvailable,
      semgrepCliAvailable,
      vercelCompatible: Boolean(supabaseConfigured && (process.env.SENTIMENT_AI_ACCESS_TOKEN?.trim() || process.env.SENTIMENT_AI_ACCESS_TOKENS?.trim())),
      persistenceMode: supabaseConfigured ? 'supabase' : 'local_file_store',
      defaultModel: resolveFreeTierModel(settings.model),
      availableModels: [
        {
          id: 'gemini-4-hydrogen',
          label: 'Gemini 4 Hydrogen',
          tier: 'Free Tier Compatible',
          provider: 'Google GenAI (@google/genai)',
          available: isGeminiConfigured(),
          notes: 'Primary fast reasoning model for coordinated code, security, and report synthesis.',
        },
        {
          id: 'gemini-3.1-flash-lite',
          label: 'Gemini 3.1 Flash Lite',
          tier: 'Free Tier Compatible',
          provider: 'Google GenAI (@google/genai)',
          available: isGeminiConfigured(),
          notes: 'Ultra-low-latency model for rapid triage and high-throughput file inspection.',
        },
      ],
    };

    res.json(status);
  }));

  app.get('/api/settings', asyncRoute(async (_req: Request, res: Response) => {
    const settings = await getSettings(principalId(_req));
    res.json(settings);
  }));

  app.put('/api/settings', asyncRoute(async (req: Request, res: Response) => {
    const settingsInput = validateSettingsInput(req.body);
    if (!settingsInput) {
      res.status(400).json({ error: 'Invalid settings payload.' });
      return;
    }
    const updated = await updateSettings(settingsInput as Partial<InspectionSettings>, principalId(req));
    res.json(updated);
  }));

  app.get('/api/inspections', asyncRoute(async (_req: Request, res: Response) => {
    const records = await listInspections(principalId(_req));
    res.json({ inspections: records });
  }));

  app.get('/api/inspections/:id', asyncRoute(async (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    const record = await getInspectionById(id, principalId(req));
    if (!record) {
      res.status(404).json({ error: 'Inspection record not found.' });
      return;
    }
    res.json({ inspection: record });
  }));

  app.delete('/api/inspections/:id', asyncRoute(async (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    const deleted = await deleteInspection(id, principalId(req));
    if (!deleted) {
      res.status(404).json({ error: 'Inspection record not found.' });
      return;
    }
    res.json({ deleted: true });
  }));

  app.get('/api/inspections/:id/export', asyncRoute(async (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    const format = String(req.query.format || 'markdown');
    const record = await getInspectionById(id, principalId(req));
    if (!record) {
      res.status(404).json({ error: 'Inspection record not found.' });
      return;
    }

    if (format === 'json') {
      res.setHeader('Content-Disposition', `attachment; filename="sentiment-ai-${record.repository.name}.json"`);
      res.json(record);
      return;
    }

    const lines: string[] = [
      `# Sentiment AI Inspection Report — ${record.repository.fullName}`,
      ``,
      `- **Origin**: ${record.origin === 'demo_dataset' ? 'Demo Reference Dataset' : 'Live GitHub Inspection'}`,
      `- **Branch**: ${record.branch}`,
      `- **Overall Posture**: ${record.report?.overallPosture ?? 'Pending'}`,
      `- **Model**: ${record.meta.llmModel}`,
      `- **Files Inspected**: ${record.meta.filesAnalyzedCount} / ${record.meta.totalTreeCount}`,
      ``,
      `## Executive Summary`,
      record.report?.executiveSummary ?? 'No summary available.',
      ``,
      `## Findings (${record.findings.length})`,
    ];

    for (const f of record.findings) {
      lines.push(
        `### [${f.severity}] ${f.title}`,
        `- **File**: \`${f.evidence.filePath}:${f.evidence.lineStart}-${f.evidence.lineEnd}\``,
        `- **Agent / Tool**: ${f.agent} (${f.sourceTool})`,
        `- **Description**: ${f.description}`,
        `- **Recommendation**: ${f.recommendation}`,
        ``,
        '```',
        f.evidence.snippet,
        '```',
        ``
      );
    }

    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="sentiment-ai-${record.repository.name}.md"`);
    res.send(lines.join('\n'));
  }));

  app.post('/api/github/inspect-preview', async (req: Request, res: Response) => {
    try {
      if (!isPlainObject(req.body) || Object.keys(req.body).some((key) => !['repo', 'branch'].includes(key)) || typeof req.body.repo !== 'string' || req.body.repo.trim().length < 3 || req.body.repo.length > 255 ||
          (req.body.branch !== undefined && (typeof req.body.branch !== 'string' || req.body.branch.length > 255))) {
        res.status(400).json({ error: 'Invalid repository preview request.' });
        return;
      }
      const repoInput = req.body.repo;
      const requestedBranch = typeof req.body.branch === 'string' ? req.body.branch.trim() : '';
      const { owner, repo } = parseRepoInput(repoInput);

      const { info, rateLimitRemaining } = await fetchRepositoryInfo(owner, repo);
      const branch = requestedBranch || info.defaultBranch;
      const tree = await fetchRepositoryTree(owner, repo, branch);

      res.json({
        repository: info,
        branch,
        files: tree.files.slice(0, 120),
        totalInspectableCount: tree.files.length,
        totalTreeCount: tree.totalTreeCount,
        treeTruncated: tree.truncated,
        rateLimitRemaining: tree.rateLimitRemaining ?? rateLimitRemaining,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to connect to GitHub repository.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/inspections/run', async (req: Request, res: Response) => {
    const input = validateInspectionInput(req.body);
    if (!input) {
      res.status(400).json({ error: 'Invalid inspection request. Provide a repository, optional branch, and up to 100 selected file paths.' });
      return;
    }
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const emit = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const startedAtMs = Date.now();
    const inspectionId = `insp-${crypto.randomUUID()}`;
    let record: InspectionRecord | null = null;

    try {
      const repoInput = input.repo;
      const requestedBranch = input.branch;
      const selectedPaths = input.selectedPaths;

      const { owner, repo } = parseRepoInput(repoInput);
      const settings = await getSettings(principalId(req));

      emit('log', { message: `Connecting read-only to GitHub repository ${owner}/${repo}...` });
      const { info, rateLimitRemaining } = await fetchRepositoryInfo(owner, repo);
      const branch = requestedBranch || info.defaultBranch;

      emit('log', { message: `Indexing repository tree at branch "${branch}"...` });
      const tree = await fetchRepositoryTree(owner, repo, branch);

      const treeByPath = new Map(tree.files.map((file) => [file.path, file]));
      const requestedNodes = selectedPaths.length > 0
        ? selectedPaths.map((filePath) => treeByPath.get(filePath)).filter((file): file is NonNullable<typeof file> => Boolean(file))
        : tree.files;
      const pathsToFetch: string[] = [];
      let plannedBytes = 0;
      for (const file of requestedNodes) {
        if (pathsToFetch.length >= settings.maxFilesToInspect) break;
        if (file.size > 250_000 || plannedBytes + file.size > 1_500_000) continue;
        pathsToFetch.push(file.path);
        plannedBytes += file.size;
      }

      if (pathsToFetch.length === 0) {
        throw new Error('No inspectable source or configuration files were found in this repository.');
      }

      emit('log', { message: `Fetching ${pathsToFetch.length} prioritized files via read-only GitHub Contents API...` });
      const fetched = await fetchFileContents(owner, repo, branch, pathsToFetch, settings.maxFilesToInspect);

      const initialAgents: Record<AgentRole, AgentProgressState> = {
        code_inspector: {
          role: 'code_inspector',
          label: 'Code Inspector',
          focus: 'Code quality, bugs, maintainability and bad practices',
          status: 'queued',
          filesAnalyzed: 0,
          findingsCount: 0,
        },
        security_inspector: {
          role: 'security_inspector',
          label: 'Security Inspector',
          focus: 'Exposed credentials, vulnerable patterns, Gitleaks and Semgrep',
          status: 'queued',
          filesAnalyzed: 0,
          findingsCount: 0,
        },
        testing_inspector: {
          role: 'testing_inspector',
          label: 'Testing Inspector',
          focus: 'Test coverage, missing tests and potential failure points',
          status: 'queued',
          filesAnalyzed: 0,
          findingsCount: 0,
        },
        team_leader: {
          role: 'team_leader',
          label: 'Team Leader',
          focus: 'Agent coordination, deduplication and consolidated report',
          status: 'queued',
          filesAnalyzed: 0,
          findingsCount: 0,
        },
      };

      const inspectionRecord: InspectionRecord = {
        id: inspectionId,
        origin: 'live_github',
        repository: info,
        branch,
        status: 'running',
        createdAt: new Date().toISOString(),
        agents: initialAgents,
        findings: [],
        inspectedFiles: fetched.files.map((f) => f.path),
        meta: {
          gitleaksMode: settings.enableGitleaksAdapter ? 'unavailable_fallback_prescan' : 'disabled',
          semgrepMode: settings.enableSemgrepAdapter ? 'unavailable_fallback_prescan' : 'disabled',
          llmModel: resolveFreeTierModel(settings.model),
          llmProvider: 'google_gemini',
          persistenceMode: isSupabaseConfigured() ? 'supabase' : 'local_file_store',
          filesFetchedCount: fetched.files.length,
          filesAnalyzedCount: fetched.files.length,
          totalTreeCount: tree.totalTreeCount,
          treeTruncated: tree.truncated,
          rateLimitRemaining: fetched.rateLimitRemaining ?? tree.rateLimitRemaining ?? rateLimitRemaining,
        },
      };

      record = inspectionRecord;
      await saveInspection(inspectionRecord, principalId(req));
      emit('init', { inspection: inspectionRecord });

      const result = await executeLangGraphInspection({
        repoInfo: info,
        branch,
        files: fetched.files,
        allTreePaths: tree.files.map((f) => f.path),
        settings,
        onProgress: (ev) => {
          if (ev.type === 'agent_update' && ev.agent && ev.state) {
            inspectionRecord.agents[ev.agent] = { ...inspectionRecord.agents[ev.agent], ...ev.state };
            emit('agent_update', { agent: ev.agent, state: inspectionRecord.agents[ev.agent] });
          }
          if (ev.message) {
            emit('log', { message: ev.message });
          }
        },
      });

      inspectionRecord.status = 'completed';
      inspectionRecord.completedAt = new Date().toISOString();
      inspectionRecord.durationMs = Date.now() - startedAtMs;
      inspectionRecord.findings = result.findings;
      inspectionRecord.report = result.report;
      inspectionRecord.meta.gitleaksMode = result.gitleaksMode;
      inspectionRecord.meta.semgrepMode = result.semgrepMode;
      record = inspectionRecord;

      await saveInspection(inspectionRecord, principalId(req));
      emit('complete', { inspection: inspectionRecord });
      res.end();
    } catch (err: unknown) {
      const internalMessage = err instanceof Error ? err.message : 'Unknown inspection pipeline failure.';
      console.error('Inspection pipeline failed:', internalMessage);
      const message = 'Inspection could not be completed. Check server logs for the internal error.';
      if (record) {
        record.status = 'failed';
        record.errorMessage = message;
        record.completedAt = new Date().toISOString();
        record.durationMs = Date.now() - startedAtMs;
        for (const agent of Object.values(record.agents)) {
          if (agent.status === 'running' || agent.status === 'queued') {
            agent.status = 'failed';
            agent.error = message;
            agent.completedAt = record.completedAt;
          }
        }
        try {
          await saveInspection(record, principalId(req));
        } catch (persistError) {
          console.error('Failed to persist failed inspection:', persistError);
        }
      }
      emit('error_event', { error: message, inspectionId });
      res.end();
    }
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) {
      res.end();
      return;
    }
    const rawStatus = typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 500;
    const status = rawStatus === 413 ? 413 : rawStatus === 400 ? 400 : 500;
    const message = status === 413
      ? 'Request body is too large.'
      : status === 400
        ? 'Malformed request payload.'
        : 'An internal server error occurred.';
    res.status(status).json({ error: message });
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Sentiment AI server listening on http://0.0.0.0:${port}`);
  });
}

// Start server when executed directly (not when imported as a Vercel serverless handler)
if (!process.env.VERCEL && process.env.NODE_ENV !== 'test') {
  startServer();
}
