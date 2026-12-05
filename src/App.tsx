import { useEffect, useState, type FormEvent } from 'react';
import {
  LayoutDashboard,
  FolderGit2,
  Activity,
  ShieldAlert,
  FileText,
  Settings,
  ArrowLeft,
  Menu,
  X,
} from 'lucide-react';
import type {
  AgentRole,
  InspectionRecord,
  InspectionSettings,
  IntegrationStatus,
} from './types/inspection';
import { LandingView } from './components/LandingView';
import { DashboardView } from './components/DashboardView';
import { RepositoriesView } from './components/RepositoriesView';
import { InspectionWorkspaceView } from './components/InspectionWorkspaceView';
import { FindingsExplorerView } from './components/FindingsExplorerView';
import { ReportView } from './components/ReportView';
import { SettingsView } from './components/SettingsView';
import { formatOriginLabel } from './components/SeverityText';

type AppTab = 'dashboard' | 'repositories' | 'inspection' | 'findings' | 'report' | 'settings';

const NAV_ITEMS: { id: AppTab; label: string; Icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { id: 'repositories', label: 'Repositories', Icon: FolderGit2 },
  { id: 'inspection', label: 'Inspection', Icon: Activity },
  { id: 'findings', label: 'Findings', Icon: ShieldAlert },
  { id: 'report', label: 'Report', Icon: FileText },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

const DEFAULT_SETTINGS: InspectionSettings = {
  model: 'gemini-4-hydrogen',
  thinkingLevel: 'MEDIUM',
  maxFilesToInspect: 12,
  enableGitleaksAdapter: true,
  enableSemgrepAdapter: true,
  enableTestingInspector: true,
};

async function verifyAccessToken(token: string): Promise<boolean> {
  const response = await fetch('/api/auth/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  return response.ok;
}

function apiFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  const token = sessionStorage.getItem('sentiment-ai-access-token') || '';
  const headers = new Headers(init.headers);
  headers.set('Authorization', 'Bearer ' + token);
  return fetch(input, { ...init, headers });
}

export default function App() {
  const [authenticated, setAuthenticated] = useState(false);
  const [authInput, setAuthInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [authChecking, setAuthChecking] = useState(true);
  const [surface, setSurface] = useState<'landing' | 'workspace'>('landing');
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [inspections, setInspections] = useState<InspectionRecord[]>([]);
  const [activeInspectionId, setActiveInspectionId] = useState<string | null>(null);
  const [liveInspection, setLiveInspection] = useState<InspectionRecord | null>(null);
  const [liveLogs, setLiveLogs] = useState<string[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);

  const [settings, setSettings] = useState<InspectionSettings>(DEFAULT_SETTINGS);
  const [integrations, setIntegrations] = useState<IntegrationStatus | null>(null);

  useEffect(() => {
    let active = true;
    async function checkAccess() {
      const token = sessionStorage.getItem('sentiment-ai-access-token') || '';
      try {
        if (token && await verifyAccessToken(token)) {
          if (active) setAuthenticated(true);
        } else if (token) {
          sessionStorage.removeItem('sentiment-ai-access-token');
        }
      } catch {
        if (active) setAuthError('Unable to verify the saved access token. Check the server connection.');
      } finally {
        if (active) setAuthChecking(false);
      }
    }
    checkAccess();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    async function bootstrap() {
      try {
        const [inspRes, setRes, intRes] = await Promise.all([
          apiFetch('/api/inspections'),
          apiFetch('/api/settings'),
          apiFetch('/api/integrations/status'),
        ]);
        if (inspRes.ok) {
          const data = (await inspRes.json()) as { inspections: InspectionRecord[] };
          setInspections(data.inspections);
          if (data.inspections.length > 0) {
            setActiveInspectionId(data.inspections[0].id);
          }
        }
        if (setRes.ok) {
          setSettings((await setRes.json()) as InspectionSettings);
        }
        if (intRes.ok) {
          setIntegrations((await intRes.json()) as IntegrationStatus);
        }
      } catch {
        // Keep defaults if offline during initial boot
      }
    }
    bootstrap();
  }, [authenticated]);

  const activeInspection: InspectionRecord | null =
    liveInspection && liveInspection.id === activeInspectionId
      ? liveInspection
      : inspections.find((item) => item.id === activeInspectionId) ?? inspections[0] ?? null;

  async function handleDeleteInspection(id: string) {
    const res = await apiFetch(`/api/inspections/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      setInspections((prev) => {
        const remaining = prev.filter((item) => item.id !== id);
        if (activeInspectionId === id) {
          setActiveInspectionId(remaining[0]?.id ?? null);
        }
        return remaining;
      });
    }
  }

  async function handleSaveSettings(next: InspectionSettings) {
    const res = await apiFetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
    if (res.ok) {
      const updated = (await res.json()) as InspectionSettings;
      setSettings(updated);
    }
  }

  async function handleStartInspection(params: {
    repo: string;
    branch: string;
    selectedPaths: string[];
  }) {
    setIsRunning(true);
    setRunError(null);
    setLiveLogs([]);
    setActiveTab('inspection');

    try {
      const response = await apiFetch('/api/inspections/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });

      if (!response.ok || !response.body) {
        throw new Error('Failed to start inspection stream.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          const lines = frame.split('\n');
          let eventName = 'message';
          let dataLine = '';
          for (const line of lines) {
            if (line.startsWith('event: ')) eventName = line.slice(7).trim();
            if (line.startsWith('data: ')) dataLine += line.slice(6);
          }
          if (!dataLine) continue;

          const payload = JSON.parse(dataLine) as Record<string, unknown>;

          if (eventName === 'init') {
            const initRec = payload.inspection as InspectionRecord;
            setLiveInspection(initRec);
            setActiveInspectionId(initRec.id);
          } else if (eventName === 'agent_update') {
            const agent = payload.agent as AgentRole;
            const state = payload.state as InspectionRecord['agents'][AgentRole];
            setLiveInspection((prev) =>
              prev
                ? {
                    ...prev,
                    agents: {
                      ...prev.agents,
                      [agent]: state,
                    },
                  }
                : prev
            );
          } else if (eventName === 'log') {
            const msg = String(payload.message ?? '');
            if (msg) setLiveLogs((prev) => [...prev, msg]);
          } else if (eventName === 'complete') {
            const completed = payload.inspection as InspectionRecord;
            setLiveInspection(completed);
            setActiveInspectionId(completed.id);
            setInspections((prev) => [
              completed,
              ...prev.filter((item) => item.id !== completed.id),
            ]);
          } else if (eventName === 'error_event') {
            setRunError(String(payload.error ?? 'Inspection error.'));
          }
        }
      }
    } catch (err: unknown) {
      setRunError(err instanceof Error ? err.message : 'Inspection stream failed.');
    } finally {
      setIsRunning(false);
    }
  }

  async function handleAccessSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthChecking(true);
    setAuthError('');
    try {
      if (await verifyAccessToken(authInput)) {
        sessionStorage.setItem('sentiment-ai-access-token', authInput);
        setAuthenticated(true);
      } else {
        setAuthError('Access token was rejected. Check the server secret and try again.');
      }
    } catch {
      setAuthError('Unable to verify access. Check the server connection.');
    } finally {
      setAuthChecking(false);
    }
  }

  if (authChecking) {
    return <div className="min-h-screen bg-[#0A0B0D] text-[#9BA1AD] grid place-items-center text-sm font-mono">Verifying secure workspace…</div>;
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen bg-[#0A0B0D] text-[#F1F3F5] grid place-items-center px-5">
        <form onSubmit={handleAccessSubmit} className="w-full max-w-sm border border-[#232730] bg-[#111317] p-7 space-y-5">
          <div className="space-y-2">
            <p className="text-[11px] font-mono tracking-widest text-[#1FE074] uppercase">Protected Workspace</p>
            <h1 className="font-display text-2xl font-semibold">Sentiment AI</h1>
            <p className="text-sm leading-relaxed text-[#9BA1AD]">Enter the private access token configured by the workspace owner.</p>
          </div>
          <label className="block space-y-2">
            <span className="text-xs font-mono text-[#9BA1AD]">Access token</span>
            <input type="password" autoComplete="current-password" value={authInput} onChange={(event) => setAuthInput(event.target.value)} required className="w-full h-11 px-3 bg-[#0A0B0D] border border-[#363C4A] text-sm outline-none focus:border-[#1FE074]" />
          </label>
          {authError && <p role="alert" className="text-xs text-rose-400">{authError}</p>}
          <button type="submit" disabled={authChecking} className="w-full h-11 bg-[#1FE074] text-[#07120B] text-sm font-semibold disabled:opacity-60">Unlock workspace</button>
          <p className="text-[11px] text-[#666D7A]">Your token is kept only in this browser session.</p>
        </form>
      </div>
    );
  }

  if (surface === 'landing') {
    return (
      <LandingView
        onOpenWorkspace={(tab = 'dashboard') => {
          setActiveTab(tab);
          setSurface('workspace');
        }}
      />
    );
  }

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? 'Workspace';

  return (
    <div className="min-h-screen bg-[#0A0B0D] text-[#F1F3F5] flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/70 z-40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar (240px) */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-[240px] shrink-0 bg-[#111317] border-r border-[#232730] flex flex-col justify-between transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div>
          <div className="h-16 px-5 border-b border-[#232730] flex items-center justify-between">
            <button
              type="button"
              onClick={() => setSurface('landing')}
              className="font-display text-base font-bold tracking-tight text-[#F1F3F5] whitespace-nowrap cursor-pointer"
            >
              Sentiment AI
            </button>
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden text-[#9BA1AD] hover:text-[#F1F3F5]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setActiveTab(id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#16191F] text-[#1FE074] border border-[#232730]'
                      : 'text-[#9BA1AD] hover:text-[#F1F3F5] hover:bg-[#16191F]/50 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Active Inspection Switcher */}
          {inspections.length > 0 && (
            <div className="px-4 pt-5 mt-4 border-t border-[#232730]">
              <label
                htmlFor="active-inspection-select"
                className="block text-[11px] font-mono text-[#666D7A] mb-2"
              >
                Active Context
              </label>
              <select
                id="active-inspection-select"
                value={activeInspection?.id ?? ''}
                onChange={(e) => setActiveInspectionId(e.target.value)}
                className="w-full h-9 px-2.5 bg-[#0A0B0D] border border-[#232730] rounded text-xs font-mono text-[#F1F3F5] focus:outline-none focus:border-[#1FE074]"
              >
                {inspections.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.repository.fullName} ({item.origin === 'demo_dataset' ? 'Demo' : 'Live'})
                  </option>
                ))}
              </select>
              {activeInspection && (
                <p className="mt-2 text-[11px] font-mono text-[#9BA1AD] truncate">
                  {formatOriginLabel(activeInspection.origin)}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-[#232730]">
          <button
            type="button"
            onClick={() => setSurface('landing')}
            className="w-full flex items-center gap-2 text-xs text-[#9BA1AD] hover:text-[#F1F3F5] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Overview</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Contextual Workspace Header */}
        <header className="h-16 px-6 border-b border-[#232730] bg-[#0A0B0D] flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden text-[#9BA1AD] hover:text-[#F1F3F5]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs font-mono text-[#666D7A] truncate">
              <span className="text-[#9BA1AD]">Sentiment AI</span>
              <span aria-hidden="true">/</span>
              <span className="text-[#F1F3F5]">{activeNavLabel}</span>
              {activeInspection && (
                <>
                  <span aria-hidden="true" className="hidden sm:inline">/</span>
                  <span className="hidden sm:inline text-[#9BA1AD] truncate">
                    {activeInspection.repository.fullName}
                  </span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('repositories')}
            className="px-3.5 py-2 text-xs font-semibold bg-[#1FE074] text-[#07120B] rounded-md hover:bg-[#19C464] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            New Inspection
          </button>
        </header>

        <main className="flex-1 max-w-[1200px] w-full mx-auto px-6 py-8">
          {activeTab === 'dashboard' && (
            <DashboardView
              inspections={inspections}
              activeInspection={activeInspection}
              onSelectInspection={(id) => setActiveInspectionId(id)}
              onDeleteInspection={handleDeleteInspection}
              onNavigate={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'repositories' && (
            <RepositoriesView
              settings={settings}
              githubTokenConfigured={Boolean(integrations?.githubTokenConfigured)}
              isRunningInspection={isRunning}
              onStartInspection={handleStartInspection}
            />
          )}

          {activeTab === 'inspection' && (
            <InspectionWorkspaceView
              inspection={activeInspection}
              liveLogs={liveLogs}
              isRunning={isRunning}
              runError={runError}
              onNavigate={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'findings' && (
            <FindingsExplorerView
              inspection={activeInspection}
              onNavigate={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'report' && (
            <ReportView
              inspection={activeInspection}
              onNavigate={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              integrations={integrations}
              onSaveSettings={handleSaveSettings}
            />
          )}
        </main>
      </div>
    </div>
  );
}
