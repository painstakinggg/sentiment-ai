import { useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import type { InspectionSettings, IntegrationStatus } from '../types/inspection';

interface SettingsViewProps {
  settings: InspectionSettings;
  integrations: IntegrationStatus | null;
  onSaveSettings: (next: InspectionSettings) => Promise<void>;
}

export function SettingsView({ settings, integrations, onSaveSettings }: SettingsViewProps) {
  const [draft, setDraft] = useState<InspectionSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    try {
      await onSaveSettings(draft);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="pb-6 border-b border-[#232730]">
        <p className="text-xs font-mono text-[#9BA1AD] mb-1">Model &amp; Runtime Integrations</p>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#F1F3F5]">
          Inspection Settings &amp; Connectors
        </h1>
      </div>

      {/* Model & Pipeline Settings */}
      <form
        onSubmit={handleSave}
        className="border border-[#232730] bg-[#111317] rounded-md p-6 space-y-6"
      >
        <div className="flex items-center justify-between pb-4 border-b border-[#232730]">
          <div>
            <h2 className="font-display text-base font-semibold text-[#F1F3F5]">
              AI Model &amp; LangGraph Execution Parameters
            </h2>
            <p className="text-xs text-[#9BA1AD] mt-0.5">
              Uses free-tier-compatible server-side Gemini models configured via environment secrets.
            </p>
          </div>
          {savedNotice && (
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#1FE074]">
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Settings saved</span>
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div>
            <label htmlFor="model-select" className="block text-xs text-[#9BA1AD] mb-1.5">
              Active Inspection Model
            </label>
            <select
              id="model-select"
              value={draft.model}
              onChange={(e) => setDraft({ ...draft, model: e.target.value })}
              className="w-full h-10 px-3 bg-[#0A0B0D] border border-[#232730] rounded-md text-xs font-mono text-[#F1F3F5] focus:outline-none focus:border-[#1FE074]"
            >
              <option value="gemini-4-hydrogen">gemini-4-hydrogen (Free-Tier Compatible)</option>
              <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite (Free-Tier Fast)</option>
            </select>
          </div>

          <div>
            <label htmlFor="thinking-select" className="block text-xs text-[#9BA1AD] mb-1.5">
              Reasoning Depth
            </label>
            <select
              id="thinking-select"
              value={draft.thinkingLevel}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  thinkingLevel: e.target.value as InspectionSettings['thinkingLevel'],
                })
              }
              className="w-full h-10 px-3 bg-[#0A0B0D] border border-[#232730] rounded-md text-xs font-mono text-[#F1F3F5] focus:outline-none focus:border-[#1FE074]"
            >
              <option value="LOW">LOW (Fastest Triage)</option>
              <option value="MEDIUM">MEDIUM (Balanced)</option>
              <option value="HIGH">HIGH (Deep Code Audit)</option>
            </select>
          </div>

          <div>
            <label htmlFor="max-files-input" className="block text-xs text-[#9BA1AD] mb-1.5">
              Max Files Per Inspection (3–25)
            </label>
            <input
              id="max-files-input"
              type="number"
              min={3}
              max={25}
              value={draft.maxFilesToInspect}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  maxFilesToInspect: Math.max(3, Math.min(25, Number(e.target.value) || 12)),
                })
              }
              className="w-full h-10 px-3 bg-[#0A0B0D] border border-[#232730] rounded-md text-xs font-mono text-[#F1F3F5] tabular-nums focus:outline-none focus:border-[#1FE074]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          <label className="flex items-start gap-3 p-4 border border-[#232730] bg-[#0A0B0D] rounded-md cursor-pointer">
            <input
              type="checkbox"
              checked={draft.enableGitleaksAdapter}
              onChange={(e) => setDraft({ ...draft, enableGitleaksAdapter: e.target.checked })}
              className="mt-0.5 accent-[#1FE074]"
            />
            <div>
              <p className="text-xs font-semibold text-[#F1F3F5]">Gitleaks Secret Adapter</p>
              <p className="text-xs text-[#666D7A] mt-0.5">
                Runs Gitleaks CLI if installed, else local regex secret pre-scan.
              </p>
            </div>
          </label>

          <label className="flex items-start gap-3 p-4 border border-[#232730] bg-[#0A0B0D] rounded-md cursor-pointer">
            <input
              type="checkbox"
              checked={draft.enableSemgrepAdapter}
              onChange={(e) => setDraft({ ...draft, enableSemgrepAdapter: e.target.checked })}
              className="mt-0.5 accent-[#1FE074]"
            />
            <div>
              <p className="text-xs font-semibold text-[#F1F3F5]">Semgrep SAST Adapter</p>
              <p className="text-xs text-[#666D7A] mt-0.5">
                Runs Semgrep CLI if installed, else local pattern SAST pre-scan.
              </p>
            </div>
          </label>

          <label className="flex items-start gap-3 p-4 border border-[#232730] bg-[#0A0B0D] rounded-md cursor-pointer">
            <input
              type="checkbox"
              checked={draft.enableTestingInspector}
              onChange={(e) => setDraft({ ...draft, enableTestingInspector: e.target.checked })}
              className="mt-0.5 accent-[#1FE074]"
            />
            <div>
              <p className="text-xs font-semibold text-[#F1F3F5]">Testing Inspector Agent</p>
              <p className="text-xs text-[#666D7A] mt-0.5">
                Audits test coverage mapping and edge-case failure points.
              </p>
            </div>
          </label>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold bg-[#1FE074] text-[#07120B] rounded-md hover:bg-[#19C464] transition-colors cursor-pointer disabled:opacity-50"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Save Configuration</span>
          </button>
        </div>
      </form>

      {/* Server Integration Status Matrix (No Secret Inputs) */}
      <div className="border border-[#232730] bg-[#111317] rounded-md overflow-hidden">
        <div className="px-6 py-4 border-b border-[#232730]">
          <h2 className="font-display text-base font-semibold text-[#F1F3F5]">
            Server Integration Readiness
          </h2>
          <p className="text-xs text-[#9BA1AD] mt-0.5">
            All tokens and credentials remain strictly server-side in environment secrets and are never transmitted to the browser.
          </p>
        </div>

        <div className="divide-y divide-[#232730] text-sm">
          <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="font-medium text-[#F1F3F5]">Google Gemini (@google/genai)</p>
              <p className="text-xs text-[#666D7A]">Configured via GEMINI_API_KEY in Settings &gt; Secrets</p>
            </div>
            <span
              className={`font-mono text-xs ${
                integrations?.geminiConfigured ? 'text-[#1FE074]' : 'text-amber-400'
              }`}
            >
              {integrations?.geminiConfigured ? 'Configured on Server' : 'Awaiting GEMINI_API_KEY'}
            </span>
          </div>

          <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="font-medium text-[#F1F3F5]">GitHub Read-Only REST API</p>
              <p className="text-xs text-[#666D7A]">Optional GITHUB_TOKEN increases rate limit to 5,000 req/hr and enables private repos</p>
            </div>
            <span className="font-mono text-xs text-[#9BA1AD]">
              {integrations?.githubTokenConfigured
                ? 'Authenticated Token Active'
                : 'Public Read-Only Mode (60 req/hr)'}
            </span>
          </div>

          <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="font-medium text-[#F1F3F5]">Gitleaks CLI Binary</p>
              <p className="text-xs text-[#666D7A]">Secret detection adapter in server/scanners/gitleaks.ts</p>
            </div>
            <span
              className={`font-mono text-xs ${
                integrations?.gitleaksCliAvailable ? 'text-[#1FE074]' : 'text-amber-400'
              }`}
            >
              {integrations?.gitleaksCliAvailable
                ? 'CLI Binary Available'
                : 'Not Installed — Local Pattern Pre-Scan Active'}
            </span>
          </div>

          <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="font-medium text-[#F1F3F5]">Semgrep CLI Binary</p>
              <p className="text-xs text-[#666D7A]">Static analysis adapter in server/scanners/semgrep.ts</p>
            </div>
            <span
              className={`font-mono text-xs ${
                integrations?.semgrepCliAvailable ? 'text-[#1FE074]' : 'text-amber-400'
              }`}
            >
              {integrations?.semgrepCliAvailable
                ? 'CLI Binary Available'
                : 'Not Installed — Local Pattern Pre-Scan Active'}
            </span>
          </div>

          <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="font-medium text-[#F1F3F5]">Supabase PostgreSQL Persistence</p>
              <p className="text-xs text-[#666D7A]">Schema provided in supabase/schema.sql (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY)</p>
            </div>
            <span
              className={`font-mono text-xs ${
                integrations?.supabaseConfigured ? 'text-[#1FE074]' : 'text-[#9BA1AD]'
              }`}
            >
              {integrations?.supabaseConfigured
                ? 'Supabase Connected'
                : 'Local File Store Fallback (.sentiment-data)'}
            </span>
          </div>

          <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="font-medium text-[#F1F3F5]">Vercel Deployment Target</p>
              <p className="text-xs text-[#666D7A]">Configured with vercel.json and api/index.ts serverless adapter</p>
            </div>
            <span className="font-mono text-xs text-[#1FE074]">Ready</span>
          </div>
        </div>
      </div>
    </div>
  );
}
