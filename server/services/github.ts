import type { RepositoryFileNode, RepositoryInfo } from '../../src/types/inspection.ts';

export interface FetchedRepoFile {
  path: string;
  size: number;
  content: string;
  lineCount: number;
  numberedContent: string;
}

const GITHUB_API_BASE = 'https://api.github.com';
const VALID_SEGMENT = /^[a-zA-Z0-9._-]+$/;

const IGNORED_PATH_PATTERNS = [
  /^node_modules\//,
  /^\.git\//,
  /^dist\//,
  /^build\//,
  /^\.next\//,
  /^coverage\//,
  /^vendor\//,
  /^__pycache__\//,
  /package-lock\.json$/,
  /yarn\.lock$/,
  /pnpm-lock\.yaml$/,
  /bun\.lockb?$/,
  /\.(png|jpg|jpeg|gif|webp|ico|svg|woff|woff2|ttf|eot|mp4|mp3|pdf|zip|tar|gz|lock)$/i,
];

const INSPECTABLE_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs',
  '.py', '.go', '.rs', '.java', '.rb', '.php', '.cs',
  '.sql', '.sh', '.bash', '.yml', '.yaml', '.json', '.toml',
  '.env', '.dockerfile', '.md',
]);

export function parseRepoInput(input: string): { owner: string; repo: string } {
  const trimmed = input.trim().replace(/\.git$/, '').replace(/\/+$/, '');
  let owner = '';
  let repo = '';

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error('Invalid repository URL format.');
    }
    if (parsed.hostname !== 'github.com' && parsed.hostname !== 'www.github.com') {
      throw new Error('Only github.com repository URLs are supported.');
    }
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length !== 2) {
      throw new Error('GitHub URL must include owner and repository name.');
    }
    owner = parts[0];
    repo = parts[1];
  } else {
    const parts = trimmed.split('/').filter(Boolean);
    if (parts.length !== 2) {
      throw new Error('Enter a repository as "owner/repo" or a full github.com URL.');
    }
    owner = parts[0];
    repo = parts[1];
  }

  if (!VALID_SEGMENT.test(owner) || !VALID_SEGMENT.test(repo)) {
    throw new Error('Repository owner and name may only contain letters, numbers, dots, underscores, or hyphens.');
  }

  return { owner, repo };
}

function getGitHubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Sentiment-AI-Inspector/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function parseRateLimit(headers: Headers): number | undefined {
  const remaining = headers.get('x-ratelimit-remaining');
  if (remaining !== null && !Number.isNaN(Number(remaining))) {
    return Number(remaining);
  }
  return undefined;
}

export async function fetchRepositoryInfo(
  owner: string,
  repo: string
): Promise<{ info: RepositoryInfo; rateLimitRemaining?: number }> {
  const url = `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const res = await fetch(url, { headers: getGitHubHeaders() });
  const rateLimitRemaining = parseRateLimit(res.headers);

  if (res.status === 404) {
    throw new Error(
      `Repository "${owner}/${repo}" was not found or is private. Connect a read-only GITHUB_TOKEN on the server to access private repositories.`
    );
  }
  if (res.status === 403 && rateLimitRemaining === 0) {
    throw new Error('GitHub API rate limit exceeded. Configure a server-side GITHUB_TOKEN or retry later.');
  }
  if (!res.ok) {
    throw new Error(`GitHub API error (${res.status}) while loading ${owner}/${repo}.`);
  }

  const data = (await res.json()) as Record<string, unknown>;
  const ownerObj = (data.owner ?? {}) as Record<string, unknown>;
  const licenseObj = (data.license ?? null) as Record<string, unknown> | null;

  return {
    rateLimitRemaining,
    info: {
      owner: String(ownerObj.login ?? owner),
      name: String(data.name ?? repo),
      fullName: String(data.full_name ?? `${owner}/${repo}`),
      description: typeof data.description === 'string' ? data.description : null,
      defaultBranch: String(data.default_branch ?? 'main'),
      language: typeof data.language === 'string' ? data.language : null,
      stars: Number(data.stargazers_count ?? 0),
      forks: Number(data.forks_count ?? 0),
      openIssues: Number(data.open_issues_count ?? 0),
      isPrivate: Boolean(data.private),
      htmlUrl: String(data.html_url ?? `https://github.com/${owner}/${repo}`),
      pushedAt: String(data.pushed_at ?? new Date().toISOString()),
      sizeKb: Number(data.size ?? 0),
      visibility: String(data.visibility ?? (data.private ? 'private' : 'public')),
      license: licenseObj && typeof licenseObj.spdx_id === 'string' ? licenseObj.spdx_id : null,
    },
  };
}

function scoreFilePriority(filePath: string): number {
  const lower = filePath.toLowerCase();
  let score = 0;

  if (lower.includes('auth') || lower.includes('security') || lower.includes('token') || lower.includes('crypto')) score += 45;
  if (lower.includes('server') || lower.includes('api/') || lower.includes('routes') || lower.includes('middleware')) score += 40;
  if (lower.includes('db') || lower.includes('sql') || lower.includes('query') || lower.includes('schema')) score += 35;
  if (lower.includes('.test.') || lower.includes('.spec.') || lower.includes('__tests__') || lower.startsWith('tests/')) score += 28;
  if (lower === 'package.json' || lower === 'tsconfig.json' || lower === 'dockerfile' || lower.includes('.env')) score += 30;
  if (lower.startsWith('src/') || lower.startsWith('app/') || lower.startsWith('lib/')) score += 20;
  if (lower.endsWith('.ts') || lower.endsWith('.tsx') || lower.endsWith('.js') || lower.endsWith('.py') || lower.endsWith('.go')) score += 15;
  if (lower.endsWith('.md')) score -= 10;

  // Prefer shallower paths slightly
  const depth = filePath.split('/').length;
  score -= Math.min(depth * 2, 12);
  return score;
}

export function isInspectablePath(filePath: string): boolean {
  if (IGNORED_PATH_PATTERNS.some((re) => re.test(filePath))) {
    return false;
  }
  const base = filePath.split('/').pop()?.toLowerCase() ?? '';
  if (base === 'dockerfile' || base === 'makefile' || base.startsWith('.env')) {
    return true;
  }
  const dotIdx = base.lastIndexOf('.');
  if (dotIdx === -1) return false;
  const ext = base.slice(dotIdx);
  return INSPECTABLE_EXTENSIONS.has(ext);
}

export async function fetchRepositoryTree(
  owner: string,
  repo: string,
  branch: string
): Promise<{ files: RepositoryFileNode[]; totalTreeCount: number; truncated: boolean; rateLimitRemaining?: number }> {
  const url = `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(branch)}?recursive=1`;
  const res = await fetch(url, { headers: getGitHubHeaders() });
  const rateLimitRemaining = parseRateLimit(res.headers);

  if (!res.ok) {
    throw new Error(`Unable to fetch repository file tree (${res.status}) for ${owner}/${repo}@${branch}.`);
  }

  const data = (await res.json()) as {
    tree?: Array<{ path?: string; type?: string; size?: number; sha?: string }>;
    truncated?: boolean;
  };
  const rawTree = Array.isArray(data.tree) ? data.tree : [];

  const blobs: RepositoryFileNode[] = rawTree
    .filter((entry) => entry.type === 'blob' && typeof entry.path === 'string' && isInspectablePath(entry.path))
    .map((entry) => ({
      path: entry.path!,
      size: Number(entry.size ?? 0),
      sha: String(entry.sha ?? ''),
    }))
    .sort((a, b) => scoreFilePriority(b.path) - scoreFilePriority(a.path));

  return {
    files: blobs,
    totalTreeCount: rawTree.length,
    truncated: Boolean(data.truncated),
    rateLimitRemaining,
  };
}

export async function fetchFileContents(
  owner: string,
  repo: string,
  branch: string,
  paths: string[],
  maxFiles = 14
): Promise<{ files: FetchedRepoFile[]; rateLimitRemaining?: number }> {
  const targetPaths = paths.slice(0, maxFiles);
  let latestRateLimit: number | undefined;
  const results: FetchedRepoFile[] = [];

  const concurrency = 4;
  for (let i = 0; i < targetPaths.length; i += concurrency) {
    const batch = targetPaths.slice(i, i + concurrency);
    const settled = await Promise.all(
      batch.map(async (filePath) => {
        const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
        const url = `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`;
        const res = await fetch(url, { headers: getGitHubHeaders() });
        const rl = parseRateLimit(res.headers);
        if (rl !== undefined) latestRateLimit = rl;
        if (!res.ok) return null;

        const data = (await res.json()) as { content?: string; encoding?: string; size?: number };
        if (typeof data.content !== 'string' || data.encoding !== 'base64') return null;

        const decoded = Buffer.from(data.content.replace(/\n/g, ''), 'base64').toString('utf8');
        // Skip likely binary content
        if (decoded.includes('\u0000')) return null;

        const maxChars = 14000;
        const truncated = decoded.length > maxChars ? `${decoded.slice(0, maxChars)}\n/* ... truncated at ${maxChars} chars ... */` : decoded;
        const lines = truncated.split('\n');
        const numberedContent = lines
          .map((line, idx) => `${String(idx + 1).padStart(4, ' ')} | ${line}`)
          .join('\n');

        return {
          path: filePath,
          size: Number(data.size ?? decoded.length),
          content: truncated,
          lineCount: lines.length,
          numberedContent,
        } satisfies FetchedRepoFile;
      })
    );

    for (const item of settled) {
      if (item) results.push(item);
    }
  }

  return { files: results, rateLimitRemaining: latestRateLimit };
}
