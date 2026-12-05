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
- **AI Model Integration:** `@google/genai`; model access and quotas depend on the Google AI Studio project and selected model
- **Static & Secret Scanners:** Gitleaks (`server/scanners/gitleaks.ts`) & Semgrep (`server/scanners/semgrep.ts`)
- **Database:** Supabase PostgreSQL for production persistence; local JSON storage is development-only
- **Deployment:** Node.js server or Vercel (`vercel.json` + `api/index.ts`)

---

## Environment Variables

Copy `.env.example` to `.env` (all secrets remain strictly server-side; never expose them in `VITE_*` variables):

```bash
GEMINI_API_KEY="your-gemini-api-key"
SENTIMENT_AI_ACCESS_TOKEN="generate-a-long-random-secret" # Required; protects all workspace APIs
GITHUB_TOKEN=""                  # Optional read-only PAT for higher rate limits / private repos
SUPABASE_URL="your-supabase-project-url" # Required for production persistence
SUPABASE_SERVICE_ROLE_KEY="server-only-service-role-key" # Required for production persistence
GITLEAKS_BIN="gitleaks"          # Optional path to Gitleaks CLI binary
SEMGREP_BIN="semgrep"            # Optional path to Semgrep CLI binary
```

---

## Local Setup

```bash
npm install
npm run dev
```

The server listens on `http://localhost:3000`, serving both `/api/*` endpoints and the Vite React client. Configure `SENTIMENT_AI_ACCESS_TOKEN` before opening the workspace. Generate a strong value with `openssl rand -hex 32`; never expose it through a `VITE_*` variable or commit it.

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

1. Create a project at [supabase.com](https://supabase.com).
2. Open the **SQL Editor** and execute the latest `supabase/schema.sql` (including the `app_settings` table).
3. Add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to your server environment variables. Use the service-role key only on the server; never expose it to the browser.
4. Production and Vercel environments fail closed when Supabase persistence is not configured. Local JSON persistence is development-only. Supabase errors are surfaced instead of silently falling back to ephemeral storage.

---

## Deploying to Vercel

1. Push the repository to GitHub and import it into Vercel.
2. Before any deployment, add `SENTIMENT_AI_ACCESS_TOKEN`, `GEMINI_API_KEY`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` in **Project Settings > Environment Variables**. Add `GITHUB_TOKEN` only if private repository access is required.
3. Run the CI workflow and complete manual visual QA before enabling production traffic. Do not deploy until the production build, tests, Supabase schema migration, auth gate, and serverless execution limits have been verified. Vercel serverless functions have ephemeral local storage and do not automatically include Gitleaks/Semgrep binaries; scanner fallback status must remain explicit.
