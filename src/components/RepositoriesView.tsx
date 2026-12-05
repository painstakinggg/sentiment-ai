import { useState } from 'react';
import { Search, GitBranch, Star, Lock, Globe, Play, CheckSquare, Square, Loader2, AlertCircle } from 'lucide-react';
import type { InspectionSettings, RepositoryFileNode, RepositoryInfo } from '../types/inspection';

interface RepositoriesViewProps {
  settings: InspectionSettings;
  githubTokenConfigured: boolean;
  isRunningInspection: boolean;
  onStartInspection: (params: {
    repo: string;
    branch: string;
    selectedPaths: string[];
  }) => void;
}

interface PreviewResponse {
  repository: RepositoryInfo;
  branch: string;
  files: RepositoryFileNode[];
  totalInspectableCount: number;
  totalTreeCount: number;
  rateLimitRemaining?: number;
}

const QUICK_REPOS = [
  { repo: 'honojs/hono', label: 'Hono Web Framework (TypeScript)' },
  { repo: 'colinhacks/zod', label: 'Zod Schema Validation (TypeScript)' },
  { repo: 'expressjs/express', label: 'Express.js Core (JavaScript)' },
  { repo: 'vercel/ms', label: 'Vercel ms Utility (JavaScript)' },
];

export function RepositoriesView({
  settings,
  githubTokenConfigured,
  isRunningInspection,
  onStartInspection,
}: RepositoriesViewProps) {
  const [repoInput, setRepoInput] = useState('honojs/hono');
  const [branchInput, setBranchInput] = useState('');
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const [fileFilter, setFileFilter] = useState('');

  async function loadRepositoryPreview(targetRepo?: string) {
    const queryRepo = (targetRepo ?? repoInput).trim();
    if (!queryRepo) {
      setError('Enter a GitHub repository in owner/repo format or full URL.');
      return;
    }

    setLoadingPreview(true);
    setError(null);

    try {
      const res = await fetch('/api/github/inspect-preview', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + (sessionStorage.getItem('sentiment-ai-access-token') || ''),
        },
        body: JSON.stringify({
          repo: queryRepo,
          branch: targetRepo ? '' : branchInput.trim(),
        }),
      });

      const data = (await res.json()) as PreviewResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to inspect GitHub repository.');
      }

      setRepoInput(data.repository.fullName);
      setBranchInput(data.branch);
      setPreview(data);
      setSelectedPaths(
        data.files.slice(0, settings.maxFilesToInspect).map((f) => f.path)
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to fetch repository.');
      setPreview(null);
    } finally {
      setLoadingPreview(false);
    }
  }

  function toggleFile(filePath: string) {
    setSelectedPaths((prev) => {
      if (prev.includes(filePath)) {
        return prev.filter((p) => p !== filePath);
      }
      if (prev.length >= settings.maxFilesToInspect) {
        return prev;
      }
      return [...prev, filePath];
    });
  }

  const visibleFiles = (preview?.files ?? []).filter((f) =>
    fileFilter.trim()
      ? f.path.toLowerCase().includes(fileFilter.trim().toLowerCase())
      : true
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#232730]">
        <div>
          <p className="text-xs font-mono text-[#9BA1AD] mb-1">Read-Only GitHub Integration</p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F1F3F5]">
            Connect &amp; Select Repository
          </h1>
        </div>
        <div className="text-xs font-mono text-[#9BA1AD]">
          {githubTokenConfigured
            ? 'Server GITHUB_TOKEN configured (Private + 5,000 req/hr)'
            : 'Public Read-Only Mode (60 req/hr unauthenticated)'}
        </div>
      </div>

      {/* Repository Connection Form */}
      <div className="border border-[#232730] bg-[#111317] rounded-md p-6 space-y-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadRepositoryPreview();
          }}
          className="grid grid-cols-1 md:grid-cols-12 gap-3"
        >
          <div className="md:col-span-7">
            <label htmlFor="repo-input" className="block text-xs text-[#9BA1AD] mb-1.5">
              GitHub Repository (`owner/repo` or URL)
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-[#666D7A] absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="repo-input"
                type="text"
                value={repoInput}
                onChange={(e) => setRepoInput(e.target.value)}
                placeholder="owner/repo or https://github.com/owner/repo"
                className="w-full h-10 pl-9 pr-3 bg-[#0A0B0D] border border-[#232730] rounded-md text-sm font-mono text-[#F1F3F5] placeholder:text-[#666D7A] focus:outline-none focus:border-[#1FE074]"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="branch-input" className="block text-xs text-[#9BA1AD] mb-1.5">
              Branch (optional)
            </label>
            <input
              id="branch-input"
              type="text"
              value={branchInput}
              onChange={(e) => setBranchInput(e.target.value)}
              placeholder="Default branch"
              className="w-full h-10 px-3 bg-[#0A0B0D] border border-[#232730] rounded-md text-sm font-mono text-[#F1F3F5] placeholder:text-[#666D7A] focus:outline-none focus:border-[#1FE074]"
            />
          </div>

          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={loadingPreview}
              className="w-full h-10 px-4 text-xs font-semibold bg-[#16191F] text-[#F1F3F5] border border-[#2E3440] rounded-md hover:border-[#1FE074] transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              {loadingPreview ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Loading</span>
                </>
              ) : (
                <span>Load Tree</span>
              )}
            </button>
          </div>
        </form>

        {/* Quick-Connect Public Repositories */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#232730]">
          <span className="text-xs text-[#666D7A] mr-2">Public repositories:</span>
          {QUICK_REPOS.map((preset) => (
            <button
              key={preset.repo}
              type="button"
              onClick={() => {
                setRepoInput(preset.repo);
                setBranchInput('');
                loadRepositoryPreview(preset.repo);
              }}
              className="px-2.5 py-1 text-xs font-mono text-[#9BA1AD] bg-[#0A0B0D] border border-[#232730] rounded-md hover:text-[#F1F3F5] hover:border-[#363C4A] transition-colors whitespace-nowrap cursor-pointer"
            >
              {preset.repo}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-3.5 border border-rose-500/40 bg-rose-500/10 rounded-md flex items-start gap-2.5 text-xs text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Repository Metadata & Prioritized File Selection */}
      {preview && (
        <div className="border border-[#232730] bg-[#111317] rounded-md overflow-hidden">
          <div className="p-6 border-b border-[#232730] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-lg font-semibold text-[#F1F3F5]">
                  {preview.repository.fullName}
                </h2>
                <span className="inline-flex items-center gap-1 text-xs font-mono text-[#9BA1AD]">
                  {preview.repository.isPrivate ? (
                    <Lock className="w-3 h-3 text-amber-400" aria-hidden="true" />
                  ) : (
                    <Globe className="w-3 h-3 text-[#1FE074]" aria-hidden="true" />
                  )}
                  {preview.repository.visibility}
                </span>
                <span aria-hidden="true" className="text-[#666D7A]">·</span>
                <span className="inline-flex items-center gap-1 text-xs font-mono text-[#9BA1AD]">
                  <GitBranch className="w-3 h-3" aria-hidden="true" />
                  {preview.branch}
                </span>
                <span aria-hidden="true" className="text-[#666D7A]">·</span>
                <span className="inline-flex items-center gap-1 text-xs font-mono text-[#9BA1AD] tabular-nums">
                  <Star className="w-3 h-3" aria-hidden="true" />
                  {preview.repository.stars.toLocaleString()}
                </span>
              </div>
              <p className="text-xs text-[#9BA1AD] max-w-2xl">
                {preview.repository.description || 'No repository description provided.'}
              </p>
              <p className="text-xs font-mono text-[#666D7A] tabular-nums">
                {preview.repository.language ?? 'Mixed'} · {preview.totalInspectableCount} inspectable files ({preview.totalTreeCount} total tree entries)
                {preview.rateLimitRemaining !== undefined
                  ? ` · GitHub API remaining: ${preview.rateLimitRemaining}`
                  : ''}
              </p>
            </div>

            <button
              type="button"
              disabled={isRunningInspection || selectedPaths.length === 0}
              onClick={() =>
                onStartInspection({
                  repo: preview.repository.fullName,
                  branch: preview.branch,
                  selectedPaths,
                })
              }
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-[#1FE074] text-[#07120B] rounded-md hover:bg-[#19C464] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {isRunningInspection ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Inspection Running</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Run Inspection ({selectedPaths.length} files)</span>
                </>
              )}
            </button>
          </div>

          <div className="px-6 py-3 border-b border-[#232730] bg-[#0A0B0D]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-[#9BA1AD] tabular-nums">
              Selected <span className="font-mono text-[#F1F3F5]">{selectedPaths.length}</span> of{' '}
              <span className="font-mono text-[#F1F3F5]">{settings.maxFilesToInspect}</span> max files
              per run (ranked by security &amp; architecture priority)
            </div>
            <div className="flex items-center gap-3">
              <input
                type="text"
                value={fileFilter}
                onChange={(e) => setFileFilter(e.target.value)}
                placeholder="Filter file tree..."
                className="h-8 px-2.5 bg-[#0A0B0D] border border-[#232730] rounded text-xs font-mono text-[#F1F3F5] placeholder:text-[#666D7A] focus:outline-none focus:border-[#1FE074]"
              />
              <button
                type="button"
                onClick={() =>
                  setSelectedPaths(
                    preview.files.slice(0, settings.maxFilesToInspect).map((f) => f.path)
                  )
                }
                className="text-xs font-medium text-[#1FE074] hover:text-[#19C464] whitespace-nowrap cursor-pointer"
              >
                Auto-Select Top {settings.maxFilesToInspect}
              </button>
            </div>
          </div>

          <div className="max-h-[420px] overflow-y-auto divide-y divide-[#232730]">
            {visibleFiles.map((file) => {
              const checked = selectedPaths.includes(file.path);
              const disabled = !checked && selectedPaths.length >= settings.maxFilesToInspect;
              return (
                <button
                  key={file.path}
                  type="button"
                  disabled={disabled}
                  onClick={() => toggleFile(file.path)}
                  className="w-full px-6 py-2.5 flex items-center justify-between text-left hover:bg-[#16191F] transition-colors disabled:opacity-45 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {checked ? (
                      <CheckSquare className="w-4 h-4 text-[#1FE074] shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-[#666D7A] shrink-0" />
                    )}
                    <span className="font-mono text-xs text-[#F1F3F5] truncate">
                      {file.path}
                    </span>
                  </div>
                  <span className="font-mono text-xs text-[#666D7A] tabular-nums shrink-0 ml-4">
                    {(file.size / 1024).toFixed(1)} KB
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
