import type { InspectionRecord } from '../../src/types/inspection.ts';

export function createDemoSeedInspection(): InspectionRecord {
  const createdAt = '2026-12-03T18:42:00.000Z';
  const completedAt = '2026-12-03T18:42:19.000Z';

  return {
    id: 'demo-ref-acme-gateway-01',
    origin: 'demo_dataset',
    repository: {
      owner: 'acme-infra',
      name: 'edge-auth-gateway',
      fullName: 'acme-infra/edge-auth-gateway',
      description: 'Reference demo repository snapshot illustrating multi-agent deduplication and evidence binding.',
      defaultBranch: 'main',
      language: 'TypeScript',
      stars: 412,
      forks: 38,
      openIssues: 9,
      isPrivate: false,
      htmlUrl: 'https://github.com/acme-infra/edge-auth-gateway',
      pushedAt: '2026-12-03T17:15:00.000Z',
      sizeKb: 1284,
      visibility: 'public',
      license: 'Apache-2.0',
    },
    branch: 'main',
    status: 'completed',
    createdAt,
    completedAt,
    durationMs: 19400,
    inspectedFiles: [
      'src/auth/jwtVerifier.ts',
      'src/routes/webhooks.ts',
      'src/db/sessionRepo.ts',
      'src/middleware/cors.ts',
      'src/server.ts',
      'tests/jwtVerifier.test.ts',
    ],
    agents: {
      code_inspector: {
        role: 'code_inspector',
        label: 'Code Inspector',
        focus: 'Code quality, bugs, maintainability and bad practices',
        status: 'completed',
        startedAt: '2026-12-03T18:42:01.000Z',
        completedAt: '2026-12-03T18:42:10.000Z',
        filesAnalyzed: 6,
        findingsCount: 3,
        summary: 'Identified unclosed database connection fallback and missing request body validation in webhook handlers.',
      },
      security_inspector: {
        role: 'security_inspector',
        label: 'Security Inspector',
        focus: 'Exposed credentials, vulnerable patterns, Gitleaks and Semgrep',
        status: 'completed',
        startedAt: '2026-12-03T18:42:01.000Z',
        completedAt: '2026-12-03T18:42:13.000Z',
        filesAnalyzed: 6,
        findingsCount: 4,
        summary: 'Flagged hardcoded JWT fallback secret, SQL template interpolation in session lookup, and permissive wildcard CORS.',
      },
      testing_inspector: {
        role: 'testing_inspector',
        label: 'Testing Inspector',
        focus: 'Test coverage, missing tests and potential failure points',
        status: 'completed',
        startedAt: '2026-12-03T18:42:01.000Z',
        completedAt: '2026-12-03T18:42:12.000Z',
        filesAnalyzed: 6,
        findingsCount: 2,
        summary: 'Webhook signature rejection paths and expired-token clock skew boundaries lack unit test coverage.',
      },
      team_leader: {
        role: 'team_leader',
        label: 'Team Leader',
        focus: 'Agent coordination, deduplication and consolidated report',
        status: 'completed',
        startedAt: '2026-12-03T18:42:13.000Z',
        completedAt: '2026-12-03T18:42:19.000Z',
        filesAnalyzed: 6,
        findingsCount: 7,
        summary: 'Consolidated 9 raw agent observations into 7 unique findings after merging 2 duplicate overlaps.',
      },
    },
    findings: [
      {
        id: 'demo-f-1',
        title: 'Hardcoded fallback secret used in JWT verification',
        severity: 'Critical',
        category: 'Secret Exposure',
        agent: 'security_inspector',
        sourceTool: 'local_pattern_prescan',
        ruleId: 'prescan-jwt-hardcoded-secret',
        description:
          'When JWT_SIGNING_KEY is unset, verifySessionToken falls back to a literal string constant committed in source, enabling token forgery if deployed without environment configuration.',
        recommendation:
          'Throw a startup configuration error when process.env.JWT_SIGNING_KEY is absent and remove the literal fallback.',
        confidence: 'Verified',
        deduplicatedFrom: ['code-inspector-dup-jwt-1'],
        evidence: {
          filePath: 'src/auth/jwtVerifier.ts',
          lineStart: 14,
          lineEnd: 17,
          snippet:
            "14: const signingKey = process.env.JWT_SIGNING_KEY || 'dev-fallback-9941-secret';\n15: export function verifySessionToken(token: string) {\n16:   return jwt.verify(token, signingKey);\n17: }",
          commitOrBranch: 'main',
        },
      },
      {
        id: 'demo-f-2',
        title: 'Interpolated SQL query in session lookup by email',
        severity: 'High',
        category: 'SQL Injection',
        agent: 'security_inspector',
        sourceTool: 'local_pattern_prescan',
        ruleId: 'prescan-sql-template-interp',
        description:
          'User-supplied email strings are interpolated directly inside a template literal SQL query rather than bound as a positional parameter.',
        recommendation:
          'Rewrite the query using parameterized placeholders ($1) and pass [email] as the parameter array.',
        confidence: 'High',
        deduplicatedFrom: ['code-inspector-dup-sql-2'],
        evidence: {
          filePath: 'src/db/sessionRepo.ts',
          lineStart: 31,
          lineEnd: 34,
          snippet:
            "31: export async function findActiveSession(email: string) {\n32:   return db.query(`SELECT id, role FROM sessions WHERE email = '${email}' AND revoked = false`);\n33: }",
          commitOrBranch: 'main',
        },
      },
      {
        id: 'demo-f-3',
        title: 'Webhook signature comparison uses non-constant-time equality',
        severity: 'High',
        category: 'Cryptographic Timing',
        agent: 'security_inspector',
        sourceTool: 'llm_security_inspector',
        description:
          'HMAC digest validation compares strings using `===` instead of `crypto.timingSafeEqual`, exposing the verification endpoint to timing side-channel attacks.',
        recommendation:
          'Decode both digests into equal-length Buffers and validate using crypto.timingSafeEqual.',
        confidence: 'High',
        evidence: {
          filePath: 'src/routes/webhooks.ts',
          lineStart: 22,
          lineEnd: 26,
          snippet:
            '22: const expected = createHmac("sha256", secret).update(rawBody).digest("hex");\n23: if (signatureHeader !== expected) {\n24:   return res.status(401).json({ error: "Invalid signature" });\n25: }',
          commitOrBranch: 'main',
        },
      },
      {
        id: 'demo-f-4',
        title: 'Unhandled promise rejection when Redis cache client disconnects',
        severity: 'Medium',
        category: 'Error Handling',
        agent: 'code_inspector',
        sourceTool: 'llm_code_inspector',
        description:
          'refreshTokenCache invokes cache.set without awaiting or attaching a catch handler, which can terminate the Node process under transient network errors.',
        recommendation:
          'Await cache.set inside a try/catch block and log structured cache degradation without crashing the request lifecycle.',
        confidence: 'High',
        evidence: {
          filePath: 'src/auth/jwtVerifier.ts',
          lineStart: 42,
          lineEnd: 46,
          snippet:
            '42: export function refreshTokenCache(jti: string, ttl: number) {\n43:   cache.set(`jti:${jti}`, "1", { EX: ttl });\n44:   return true;\n45: }',
          commitOrBranch: 'main',
        },
      },
      {
        id: 'demo-f-5',
        title: 'Wildcard CORS header paired with credentialed routes',
        severity: 'Medium',
        category: 'Access Control',
        agent: 'security_inspector',
        sourceTool: 'local_pattern_prescan',
        description:
          'The CORS middleware emits Access-Control-Allow-Origin: * globally across gateway routes.',
        recommendation:
          'Restrict origins to an explicit allowlist from environment configuration for authenticated gateway routes.',
        confidence: 'Moderate',
        evidence: {
          filePath: 'src/middleware/cors.ts',
          lineStart: 8,
          lineEnd: 11,
          snippet:
            "8: res.setHeader('Access-Control-Allow-Origin', '*');\n9: res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE');",
          commitOrBranch: 'main',
        },
      },
      {
        id: 'demo-f-6',
        title: 'Missing negative tests for webhook signature verification failures',
        severity: 'Medium',
        category: 'Missing Test Coverage',
        agent: 'testing_inspector',
        sourceTool: 'llm_testing_inspector',
        description:
          'While tests/jwtVerifier.test.ts covers valid token decoding, src/routes/webhooks.ts has zero test assertions for missing headers, malformed hex digests, or replay timestamps.',
        recommendation:
          'Add unit and supertest integration cases covering malformed signature headers, stale timestamps, and body tampering.',
        confidence: 'High',
        evidence: {
          filePath: 'src/routes/webhooks.ts',
          lineStart: 18,
          lineEnd: 27,
          snippet:
            '18: export async function handleProviderWebhook(req: Request, res: Response) {\n19:   const signatureHeader = req.header("x-signature") ?? "";\n20:   const rawBody = JSON.stringify(req.body);',
          commitOrBranch: 'main',
        },
      },
      {
        id: 'demo-f-7',
        title: 'Redundant synchronous JSON serialization on every healthcheck probe',
        severity: 'Low',
        category: 'Maintainability',
        agent: 'code_inspector',
        sourceTool: 'llm_code_inspector',
        description:
          'The /health endpoint re-computes process uptime formatting and builds nested payload objects per request rather than returning a lightweight static status response.',
        recommendation:
          'Simplify the healthcheck payload to minimal status metadata to keep probe overhead predictable.',
        confidence: 'Moderate',
        evidence: {
          filePath: 'src/server.ts',
          lineStart: 51,
          lineEnd: 56,
          snippet:
            '51: app.get("/health", (_req, res) => {\n52:   res.json({ ok: true, uptime: Math.floor(process.uptime()) });\n53: });',
          commitOrBranch: 'main',
        },
      },
    ],
    report: {
      executiveSummary:
        'Reference Demo Dataset: Inspection of acme-infra/edge-auth-gateway identified 1 Critical and 2 High severity issues across authentication and session persistence. Immediate remediation should remove the hardcoded JWT fallback secret in src/auth/jwtVerifier.ts and parameterize the SQL query in src/db/sessionRepo.ts before production traffic is routed through the gateway.',
      overallPosture: 'Critical Action Required',
      severityCounts: {
        Critical: 1,
        High: 2,
        Medium: 3,
        Low: 1,
      },
      securityAssessment:
        'Credential fallback logic and SQL string interpolation create high-impact exploit paths if environment secrets are misconfigured or unvalidated inputs reach session lookups.',
      codeQualityAssessment:
        'Core TypeScript structure is modular, though unawaited cache mutations in jwtVerifier.ts introduce latent runtime failure risk.',
      coverageAssessment:
        'Token verification has baseline tests, but webhook signature validation and error branches remain untested.',
      prioritizedActions: [
        {
          priority: 1,
          title: 'Enforce mandatory JWT_SIGNING_KEY and eliminate literal fallback',
          rationale: 'Prevents cryptographic verification bypass when environment variables are absent.',
          targetFiles: ['src/auth/jwtVerifier.ts'],
          effort: 'Immediate',
        },
        {
          priority: 2,
          title: 'Parameterize session lookup query in sessionRepo.ts',
          rationale: 'Eliminates SQL injection surface on email-based session queries.',
          targetFiles: ['src/db/sessionRepo.ts'],
          effort: 'Immediate',
        },
        {
          priority: 3,
          title: 'Adopt timingSafeEqual and add webhook failure-path tests',
          rationale: 'Closes timing side-channels and establishes regression coverage for webhook verification.',
          targetFiles: ['src/routes/webhooks.ts', 'tests/jwtVerifier.test.ts'],
          effort: 'Short-Term',
        },
      ],
      deduplicationSummary: {
        rawFindingsCount: 9,
        deduplicatedCount: 7,
        duplicatesRemoved: 2,
        groups: [
          {
            keptFindingId: 'demo-f-1',
            keptTitle: 'Hardcoded fallback secret used in JWT verification',
            mergedCount: 1,
            mergedAgents: ['security_inspector', 'code_inspector'],
            filePath: 'src/auth/jwtVerifier.ts',
            reason: 'Overlapping line range (14–17) flagged by both Security Inspector and Code Inspector.',
          },
          {
            keptFindingId: 'demo-f-2',
            keptTitle: 'Interpolated SQL query in session lookup by email',
            mergedCount: 1,
            mergedAgents: ['security_inspector', 'code_inspector'],
            filePath: 'src/db/sessionRepo.ts',
            reason: 'Overlapping line range (31–34) and shared SQL injection surface in src/db/sessionRepo.ts.',
          },
        ],
      },
    },
    meta: {
      gitleaksMode: 'unavailable_fallback_prescan',
      semgrepMode: 'unavailable_fallback_prescan',
      llmModel: 'gemini-4-hydrogen',
      llmProvider: 'google_gemini',
      persistenceMode: 'local_file_store',
      filesFetchedCount: 6,
      filesAnalyzedCount: 6,
      totalTreeCount: 42,
    },
  };
}
