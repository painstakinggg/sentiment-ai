# Sentiment AI — Autonomous GitHub Code Review & Security Intelligence

Sentiment AI is a full-stack autonomous GitHub repository inspection and security intelligence platform. It connects read-only to GitHub repositories and orchestrates four specialized AI and static-analysis agents through a **LangGraph** state graph.

> **Important:** Sentiment AI is a code review and security intelligence system—not a natural-language sentiment analysis tool.

---

## Multi-Agent Architecture (LangGraph)

Sentiment AI coordinates four specialized nodes in `server/agents/graph.ts`:

1. **Code Inspector (`code_inspector`)** — Analyzes source files for bugs, race conditions, unhandled async rejections, maintainability bottlenecks, and engineering anti-patterns.
2. **Security Inspector (`security_inspector`)** — Executes Gitleaks and Semgrep adapters alongside security-focused LLM auditing to detect exposed secrets, injection sinks, insecure trust boundaries, and weak cryptography.
3. **Testing Inspector (`testing_inspector`)** — Audits test suite presence in the repository tree, edge-case coverage gaps, and fragile failure points without fabricating test execution.
4. **Team Leader (`team_leader`)** — Collects findings across all inspectors, performs cross-agent deduplication on overlapping file/line ranges, and synthesizes a consolidated remediation report.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **Backend:** Node.js + Express (`server.ts`) with Server-Sent Events (SSE) progress streaming
- **Agent Orchestration:** `@langchain/langgraph` & `@langchain/core`
- **AI Model Integration:** `@google/genai` (free-tier compatible `gemini-4-hydrogen` and `gemini-3.1-flash-lite`)
- **Static & Secret Scanners:** Gitleaks (`server/scanners/gitleaks.ts`) & Semgrep (`server/scanners/semgrep.ts`)
- **Database:** Supabase PostgreSQL (`supabase/schema.sql`) with transparent local file fallback (`.sentiment-data/inspections.json`)
- **Deployment:** Node.js server or Vercel (`vercel.json` + `api/index.ts`)

---

## Environment Variables

Copy `.env.example` to `.env` (all secrets remain strictly server-side; never expose them in `VITE_*` variables):

```bash
GEMINI_API_KEY="your-gemini-api-key"
GITHUB_TOKEN=""                  # Optional read-only PAT for higher rate limits / private repos
SUPABASE_URL=""                  # Optional Supabase project URL
SUPABASE_SERVICE_ROLE_KEY=""     # Optional Supabase service role key
GITLEAKS_BIN="gitleaks"          # Optional path to Gitleaks CLI binary
SEMGREP_BIN="semgrep"            # Optional path to Semgrep CLI binary
```

---

## Local Setup

```bash
npm install
npm run dev
```

The server listens on `http://localhost:3000`, serving both `/api/*` endpoints and the Vite React client.

---

## GitHub Integration (Read-Only)

Sentiment AI reads repositories exclusively via GitHub's REST API (`GET /repos/:owner/:repo`, `GET /repos/:owner/:repo/git/trees/:branch?recursive=1`, and `GET /repos/:owner/:repo/contents/:path`):

- **Public repositories:** Work immediately without authentication (subject to GitHub's 60 requests/hour unauthenticated rate limit).
- **Private repositories & higher limits:** Create a fine-grained read-only GitHub Personal Access Token with `Contents: Read-only` and `Metadata: Read-only` permissions, and set `GITHUB_TOKEN` in your server environment.

---

## Gitleaks & Semgrep Integration

- **When `gitleaks` or `semgrep` binaries are installed** in the server `PATH` (or configured via `GITLEAKS_BIN` / `SEMGREP_BIN`), Sentiment AI stages fetched repository files into an isolated temporary directory, invokes the CLI in JSON mode (`execFile` with `shell: false`), and binds matched rules to exact file paths and line numbers.
- **When CLI binaries are unavailable** (such as lightweight serverless runtimes), the adapters transparently report `unavailable_fallback_prescan` and execute a deterministic local regex pre-scan labeled `local_pattern_prescan` so findings are never misrepresented as full CLI execution.

---

## Supabase Free-Tier Setup

1. Create a free project at [supabase.com](https://supabase.com).
2. Open the **SQL Editor** and execute `supabase/schema.sql`.
3. Add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to your server environment variables.
4. When absent, Sentiment AI automatically persists inspection history locally in `.sentiment-data/inspections.json`.

---

## Deploying to Vercel

1. Push the repository to GitHub and import it into Vercel.
2. Add `GEMINI_API_KEY` (and optional `GITHUB_TOKEN`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`) in **Project Settings > Environment Variables**.
3. Deploy using the included `vercel.json` configuration (`npm run build`, `/api/*` routed to `api/index.ts`). Note: Vercel serverless functions have read-only filesystems and do not bundle `gitleaks`/`semgrep` binaries; connect Supabase for persistent history across invocations.
