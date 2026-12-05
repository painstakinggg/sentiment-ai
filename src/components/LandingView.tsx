import { ArrowRight, Code2, Shield, FlaskConical, GitMerge, Terminal } from 'lucide-react';
import { useState } from 'react';

interface LandingViewProps {
  onOpenWorkspace: (targetTab?: 'dashboard' | 'repositories' | 'report' | 'settings') => void;
}

const HERO_IMAGE = '/src/assets/images/forensic_architecture_grid_1796428413009.jpg';

const AGENTS = [
  {
    index: '01.',
    name: 'Code Inspector',
    scope: 'Code quality, bugs, maintainability and bad practices',
    detail:
      'Audits control flow, unhandled asynchronous rejections, resource leaks, and structural coupling across prioritized source modules with exact line-level citations.',
    icon: Code2,
  },
  {
    index: '02.',
    name: 'Security Inspector',
    scope: 'Credentials, vulnerable patterns, Gitleaks and Semgrep',
    detail:
      'Combines Gitleaks secret scanning and Semgrep static analysis adapters with semantic trust-boundary review to surface injection sinks, exposed tokens, and weak cryptography.',
    icon: Shield,
  },
  {
    index: '03.',
    name: 'Testing Inspector',
    scope: 'Test coverage, missing tests and failure points',
    detail:
      'Maps source modules against existing test trees to uncover untested error branches, missing boundary assertions, and fragile runtime assumptions without fabricating test runs.',
    icon: FlaskConical,
  },
  {
    index: '04.',
    name: 'Team Leader',
    scope: 'Orchestration, deduplication and consolidated report',
    detail:
      'Merges overlapping findings across inspectors via LangGraph state synthesis, tracks deduplication lineage, and outputs a prioritized remediation roadmap.',
    icon: GitMerge,
  },
];

export function LandingView({ onOpenWorkspace }: LandingViewProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-[#0A0B0D] text-[#F1F3F5] flex flex-col">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="border-b border-[#232730] bg-[#0A0B0D]/95 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-[#F1F3F5] whitespace-nowrap shrink-0"
          >
            Sentiment AI
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#9BA1AD]">
            <a href="#capabilities" className="hover:text-[#F1F3F5] transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#agents" className="hover:text-[#F1F3F5] transition-colors whitespace-nowrap shrink-0">
              Agents
            </a>
            <a href="#pipeline" className="hover:text-[#F1F3F5] transition-colors whitespace-nowrap shrink-0">
              Pipeline
            </a>
            <a href="#architecture" className="hover:text-[#F1F3F5] transition-colors whitespace-nowrap shrink-0">
              Architecture
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => onOpenWorkspace('repositories')}
              className="px-4 py-2 text-xs font-semibold bg-[#1FE074] text-[#07120B] rounded-md hover:bg-[#19C464] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Workspace
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Split */}
        <section className="max-w-[1280px] mx-auto px-6 pt-14 pb-16 lg:pt-20 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between gap-8">
              <div className="space-y-6">
                <p className="text-xs font-mono text-[#1FE074] tracking-wide">
                  Autonomous GitHub Code Review &amp; Security Intelligence
                </p>
                <h1 className="font-display text-[clamp(2.25rem,4vw,3.5rem)] font-bold leading-[1.08] tracking-tight text-[#F1F3F5] [text-wrap:balance]">
                  Forensic multi-agent inspection for every GitHub repository.
                </h1>
                <p className="text-base text-[#9BA1AD] leading-relaxed max-w-[60ch]">
                  Sentiment AI connects read-only to your GitHub codebase and coordinates four
                  specialized LangGraph agents to surface bugs, leaked credentials, static analysis
                  risks, and missing test coverage—with verified file paths and line-level evidence.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-2">
                <button
                  type="button"
                  onClick={() => onOpenWorkspace('repositories')}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold bg-[#1FE074] text-[#07120B] rounded-md hover:bg-[#19C464] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Connect Repository</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenWorkspace('dashboard')}
                  className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium text-[#F1F3F5] border border-[#232730] bg-[#111317] rounded-md hover:border-[#363C4A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>View Dashboard &amp; Reference Run</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[280px] lg:min-h-[380px] rounded-md overflow-hidden border border-[#232730] bg-[#111317]">
                {!imgFailed ? (
                  <img
                    src={HERO_IMAGE}
                    alt="Isometric graphite architectural layers with precision emerald inspection planes"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 bg-gradient-to-br from-[#111317] to-[#0A0B0D]">
                    <Terminal className="w-10 h-10 text-[#1FE074] mb-3" aria-hidden="true" />
                    <span className="text-sm font-medium text-[#F1F3F5]">LangGraph Inspection Graph</span>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#0A0B0D]/85 via-transparent to-transparent pointer-events-none" />
                <div className="absolute bottom-4 left-5 right-5 flex items-center justify-between text-xs font-mono text-[#9BA1AD]">
                  <span>Read-Only GitHub REST · LangGraph StateGraph</span>
                  <span className="text-[#1FE074]">4 Coordinated Agents</span>
                </div>
              </div>
            </div>
          </div>

          {/* Full-width 4-column forensic capability strip below hero split */}
          <div
            id="capabilities"
            className="mt-14 pt-8 border-t border-[#232730] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8"
          >
            <div>
              <p className="font-mono text-xs text-[#666D7A] mb-1.5">Access Model</p>
              <p className="text-sm font-semibold text-[#F1F3F5]">Read-Only GitHub API</p>
              <p className="text-xs text-[#9BA1AD] mt-1 leading-relaxed">
                Public repos work immediately; optional server-side token unlocks private trees.
              </p>
            </div>
            <div>
              <p className="font-mono text-xs text-[#666D7A] mb-1.5">Static &amp; Secret Scanners</p>
              <p className="text-sm font-semibold text-[#F1F3F5]">Gitleaks &amp; Semgrep</p>
              <p className="text-xs text-[#9BA1AD] mt-1 leading-relaxed">
                Invokes CLI binaries when present with transparent local pattern pre-scan fallback.
              </p>
            </div>
            <div>
              <p className="font-mono text-xs text-[#666D7A] mb-1.5">Consolidation</p>
              <p className="text-sm font-semibold text-[#F1F3F5]">Cross-Agent Deduplication</p>
              <p className="text-xs text-[#9BA1AD] mt-1 leading-relaxed">
                Merges overlapping line-range findings across agents into one verified ledger.
              </p>
            </div>
            <div>
              <p className="font-mono text-xs text-[#666D7A] mb-1.5">Free-Tier Stack</p>
              <p className="text-sm font-semibold text-[#F1F3F5]">Gemini · Supabase · Vercel</p>
              <p className="text-xs text-[#9BA1AD] mt-1 leading-relaxed">
                Server-side Gemini models with zero client-exposed secrets or paid tiers required.
              </p>
            </div>
          </div>
        </section>

        {/* Specialized Agents */}
        <section id="agents" className="border-t border-[#232730] bg-[#111317]/50">
          <div className="max-w-[1280px] mx-auto px-6 py-16">
            <div className="max-w-2xl mb-12">
              <h2 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-[#F1F3F5]">
                Four specialized inspectors, coordinated under one graph.
              </h2>
              <p className="text-sm text-[#9BA1AD] mt-2 leading-relaxed">
                Instead of a single monolithic prompt, Sentiment AI fans inspection context out to
                three domain auditors before converging into the Team Leader synthesis node.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-[#232730] border border-[#232730] rounded-md overflow-hidden">
              {AGENTS.map((agent) => {
                const Icon = agent.icon;
                return (
                  <div key={agent.index} className="bg-[#0A0B0D] p-7 flex flex-col justify-between gap-5">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs text-[#1FE074]">{agent.index}</span>
                        <Icon className="w-4 h-4 text-[#666D7A]" aria-hidden="true" />
                      </div>
                      <h3 className="font-display text-lg font-semibold text-[#F1F3F5]">
                        {agent.name}
                      </h3>
                      <p className="text-xs font-mono text-[#9BA1AD]">{agent.scope}</p>
                      <p className="text-sm text-[#9BA1AD] leading-relaxed">{agent.detail}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Execution Pipeline & Architecture */}
        <section id="pipeline" className="border-t border-[#232730]">
          <div className="max-w-[1280px] mx-auto px-6 py-16 grid grid-cols-1 lg:grid-cols-12 gap-12">
            <div className="lg:col-span-5 space-y-4">
              <h2 className="font-display text-2xl font-bold tracking-tight text-[#F1F3F5]">
                Evidence-bound execution without fabricated metrics.
              </h2>
              <p className="text-sm text-[#9BA1AD] leading-relaxed">
                Every finding returned by Sentiment AI is bound server-side to an actual file path
                and line slice fetched from GitHub. Demo datasets are explicitly labeled and separated
                from live inspections.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => onOpenWorkspace('report')}
                  className="inline-flex items-center gap-2 text-sm font-medium text-[#1FE074] hover:text-[#19C464] transition-colors cursor-pointer"
                >
                  <span>Inspect Reference Consolidated Report</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div id="architecture" className="lg:col-span-7 border border-[#232730] bg-[#111317] rounded-md divide-y divide-[#232730]">
              <div className="p-5 flex items-start justify-between gap-6">
                <div>
                  <p className="text-sm font-semibold text-[#F1F3F5]">01. GitHub Tree Prioritization</p>
                  <p className="text-xs text-[#9BA1AD] mt-1">
                    Fetches repository tree read-only, filters out build artifacts and binaries, and ranks auth, server, database, and test files first.
                  </p>
                </div>
                <span className="font-mono text-xs text-[#666D7A] whitespace-nowrap">REST v2022-11-28</span>
              </div>
              <div className="p-5 flex items-start justify-between gap-6">
                <div>
                  <p className="text-sm font-semibold text-[#F1F3F5]">02. Parallel LangGraph Fan-Out</p>
                  <p className="text-xs text-[#9BA1AD] mt-1">
                    Code, Security (with Gitleaks + Semgrep adapters), and Testing inspectors execute concurrently and stream node state via SSE.
                  </p>
                </div>
                <span className="font-mono text-xs text-[#666D7A] whitespace-nowrap">@langchain/langgraph</span>
              </div>
              <div className="p-5 flex items-start justify-between gap-6">
                <div>
                  <p className="text-sm font-semibold text-[#F1F3F5]">03. Team Leader Deduplication</p>
                  <p className="text-xs text-[#9BA1AD] mt-1">
                    Clusters overlapping file/line findings across agents, retains highest-confidence evidence, and synthesizes immediate vs. planned fixes.
                  </p>
                </div>
                <span className="font-mono text-xs text-[#666D7A] whitespace-nowrap">Supabase / Local JSON</span>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#232730] bg-[#0A0B0D]">
        <div className="max-w-[1280px] mx-auto px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#666D7A]">
          <div className="flex items-center gap-3">
            <span className="font-display font-semibold text-[#F1F3F5]">Sentiment AI</span>
            <span aria-hidden="true">·</span>
            <span>Autonomous GitHub Code Review &amp; Security Intelligence</span>
          </div>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => onOpenWorkspace('dashboard')}
              className="hover:text-[#F1F3F5] transition-colors cursor-pointer"
            >
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => onOpenWorkspace('repositories')}
              className="hover:text-[#F1F3F5] transition-colors cursor-pointer"
            >
              Connect Repository
            </button>
            <button
              type="button"
              onClick={() => onOpenWorkspace('settings')}
              className="hover:text-[#F1F3F5] transition-colors cursor-pointer"
            >
              Integrations
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
