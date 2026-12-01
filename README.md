# OMNIRADAR — Universal Web Intelligence Platform

OMNIRADAR is a local-first, cloud-ready web intelligence, monitoring, data collection, and automation platform. It tracks publicly accessible websites, RSS/Atom feeds, and JSON endpoints through one shared engine:

`FETCH → EXTRACT → NORMALIZE → STORE → COMPARE → DETECT → NOTIFY → REPEAT`

Every module — Price Tracker, Job Monitor, News & Articles, Website Changes, Competitors, Research Monitor, Social & Community, Dataset Builder, and Custom Monitor — uses the same unified database, extraction rule builder, deduplication pipeline, and notification service.

---

## Core Capabilities

- **Zero Paid APIs Required**: Works immediately on your local Windows, macOS, or Linux machine using persistent local SQLite storage (`data/omniradar.db`) and local in-app notifications.
- **Visual Source & Extraction Rule Builder**: Enter any public URL, click **Test & Inspect URL**, inspect auto-detected RSS/Atom feeds, repeating containers, and price elements, and preview extracted records before activating monitoring.
- **Deduplication & Historical Tracking**: Normalizes URLs (stripping `utm_*` and tracking parameters), computes content hashes, preserves historical observations and price histories, and never creates duplicate rows for unchanged runs.
- **Meaningful Change Detection**: Tracks price drops/increases, percentage deltas, availability changes, and readable before-and-after content diffs, with configurable ignored CSS selectors.
- **Security by Design**: SSRF protection blocks localhost, loopback, private IPv4/IPv6 ranges, link-local metadata endpoints (`169.254.169.254`), DNS rebinding, and internal redirect hops. Enforces `robots.txt` and polite request throttling.
- **Configurable Alert Channels**: Local in-app notifications work out of the box. Free push alerts via `ntfy.sh`, Telegram Bot API, Discord Webhooks, Slack Webhooks, and SMTP Email are cleanly configurable via `.env`.
- **Dataset Exports & Validated Backups**: Export filtered/deduplicated CSV (with spreadsheet formula-injection protection), JSON, and Excel-compatible `.xls` files, plus download and restore validated SQLite `.db` backups.
- **Universal Server-Side AI Engine (Optional)**: Connect **Google Gemini**, **OpenAI / OpenAI-compatible** APIs (Groq, OpenRouter, Together, LM Studio), **Anthropic Claude**, or **100% free local Ollama** via `.env` for smart CSS selector suggestions, module-level insights synthesis, and AI executive briefs — while remaining 100% functional without any AI keys.

---

## Architecture & Folder Structure

```text
omniradar/
├── src/                        # React + TypeScript + Vite dashboard
│   ├── api/client.ts           # Typed REST API client
│   ├── components/             # Modular dashboard views & Visual Rule Builder
│   └── types/omniradar.ts      # Shared TypeScript domain interfaces
├── server/                     # Local Node/Express + SQLite full-stack runtime
│   ├── db/database.ts          # SQLite schema & WAL persistence (data/omniradar.db)
│   ├── engine/                 # Fetcher, Extractor, Normalizer, ChangeDetector, Collector, Scheduler, Notifications, Exporter
│   ├── routes/api.ts           # REST API endpoints (/api/*)
│   └── security/               # SSRF validator & robots.txt parser
├── backend/                    # Python FastAPI + SQLAlchemy + Alembic + APScheduler backend
│   ├── app/
│   │   ├── main.py             # FastAPI REST API + OpenAPI docs (/docs)
│   │   ├── worker.py           # Standalone APScheduler background worker
│   │   ├── db/models.py        # SQLAlchemy 2.0 models (SQLite & PostgreSQL compatible)
│   │   ├── engine/             # Async HTTPX fetcher, BeautifulSoup4/feedparser extractor, collector
│   │   └── security/ssrf.py    # Python SSRF & IP validation layer
│   ├── alembic/                # Database migrations
│   ├── tests/                  # Pytest automated test suite
│   └── requirements.txt        # Pinned Python dependencies
├── scripts/
│   ├── start_windows.ps1       # One-command Windows PowerShell launcher (Full-stack Node + SQLite)
│   ├── start_python_windows.ps1# Windows PowerShell launcher for Python FastAPI + Worker
│   └── start_local.sh          # macOS / Linux launcher
├── tests/                      # Vitest backend & React UI automated tests
├── .env.example                # Safe environment variable template
├── vercel.json                 # Vercel frontend deployment config
├── netlify.toml                # Netlify frontend deployment config
├── Dockerfile                  # Optional Python FastAPI container image
├── SECURITY.md                 # Security policy & responsible scraping rules
├── CONTRIBUTING.md             # Contributor & module extension guide
└── LICENSE                     # MIT License
```

---

## Quick Start on Windows (VS Code)

### Prerequisites
1. **Node.js 22+** (Download LTS from [nodejs.org](https://nodejs.org/))
2. **Python 3.11 or 3.12** (Optional if using the Python FastAPI backend; check "Add Python to PATH" during installation)
3. **VS Code** & **Git**

### Option 1: Instant Full-Stack Local Launch (Node.js + SQLite)
Open the project folder in VS Code, open the integrated PowerShell terminal (`Ctrl + ~`), and run:

```powershell
Copy-Item .env.example .env
npm install
npm run dev
```

Or run the included PowerShell script:

```powershell
.\scripts\start_windows.ps1
```

Open **http://localhost:3000** in your browser. Your SQLite database is automatically created at `data/omniradar.db` and persists across restarts.

> **Important Note on Local Background Monitoring**: Scheduled monitoring runs inside the backend server process, not in browser tabs. You can close your browser tab and monitoring will continue, but monitoring pauses if you close the terminal or shut down your computer.

---

### Option 2: Running the Python FastAPI Backend + Background Worker (Windows VS Code)

If you want to run the Python FastAPI backend (`uvicorn`), Alembic migrations, and standalone APScheduler worker (`worker.py`):

1. **Create and activate a Python virtual environment**:
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   ```
2. **Install Python dependencies**:
   ```powershell
   pip install -r backend\requirements.txt
   ```
3. **Initialize & migrate the SQLite database**:
   ```powershell
   cd backend
   alembic upgrade head
   ```
4. **Start the FastAPI API server** (with interactive Swagger OpenAPI docs at `http://127.0.0.1:8000/docs`):
   ```powershell
   uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
   ```
5. **Start the background scheduler worker** in a second VS Code terminal:
   ```powershell
   .\.venv\Scripts\Activate.ps1
   cd backend
   python -m app.worker
   ```
6. **Point the React frontend to FastAPI** by setting `VITE_API_BASE_URL=http://127.0.0.1:8000` in `.env` and running `npx vite --port=5173`.

Or run `.\scripts\start_python_windows.ps1` from the project root.

---

## Running Automated Tests & Production Builds

### Frontend & Engine Tests (Vitest + React Testing Library)
```bash
npm test
npm run lint
npm run build
```

### Python Backend Tests (Pytest)
```bash
cd backend
pytest -v
```

---

## Using OMNIRADAR

1. **Add & Test a Source**: Click **New Source**, paste any public `http://` or `https://` URL (or pick one of the safe public starter templates), and click **Test & Inspect URL**.
2. **Visual Rule Builder**: Click detected repeating containers or price selectors to map fields (`title`, `price`, `availability`, `summary`, `url`, `image`) and inspect the live preview table before saving.
3. **Configure Alerts & Schedule**: Choose an interval (`5m` minimum up to `Weekly`) and conditions (e.g., `Alert when price falls below $450` or keyword matches).
4. **Explore, Export & Back Up**: Use **Data Explorer** to search/filter discoveries, **Datasets** to export CSV/JSON/Excel files, and **Settings** to download or restore `.db` backups.

---

## Configuring Optional Notifications

Core in-app notifications require zero configuration. To enable external channels, copy `.env.example` to `.env` and fill in only the channels you want:

- **ntfy.sh (Free, no account needed)**: Set `NTFY_TOPIC_URL=https://ntfy.sh/your-unique-topic` (or enter it directly on the **Integrations** page).
- **Telegram**: Create a bot via `@BotFather` and set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`.
- **Discord**: Create a channel webhook and set `DISCORD_WEBHOOK_URL`.
- **Slack**: Set `SLACK_WEBHOOK_URL`.
- **Email (SMTP)**: Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, and `EMAIL_FROM`.

Use the **Test Delivery** button on the **Integrations** page to verify real delivery.

---

## Connecting Any AI API (Optional)

OMNIRADAR works completely out of the box locally without any AI keys. When you want **AI Suggest Rules** (in the Source Rule Builder), **AI Synthesize Insights** (inside any Module view), or **Generate AI Brief** (on Reports), add **one** of the configurations below to your `.env` file (keys are strictly read server-side and never exposed to browsers):

- **Google Gemini** (via official `@google/genai` SDK):
  ```env
  GEMINI_API_KEY=your_key_here
  AI_MODEL=gemini-4-hydrogen
  ```
- **Local Ollama** (100% offline & free on your laptop):
  ```env
  AI_PROVIDER=ollama
  AI_BASE_URL=http://127.0.0.1:11434/v1
  AI_MODEL=llama3.2
  ```
- **OpenAI / Groq / Together / OpenRouter / LM Studio**:
  ```env
  AI_PROVIDER=openai_compatible
  AI_API_KEY=your_key_here
  AI_BASE_URL=https://api.openai.com/v1
  AI_MODEL=gpt-4o-mini
  ```
- **Anthropic Claude**:
  ```env
  AI_PROVIDER=anthropic
  AI_API_KEY=your_key_here
  AI_MODEL=claude-3-5-sonnet-latest
  ```

---

## Cloud Deployment Architecture

Vercel and Netlify are designed for static SPAs and short-lived serverless functions — **not** persistent SQLite files or continuous background scraping loops. Use this split architecture in production:

| Layer | Local Development | Production Cloud |
| :--- | :--- | :--- |
| **React Dashboard** | Vite (`localhost:3000` / `5173`) | **Vercel** (`vercel.json`) or **Netlify** (`netlify.toml`) |
| **FastAPI Backend** | `uvicorn app.main:app` | **Render / Railway / Fly.io / Cloud Run / VPS** (`Dockerfile`) |
| **Background Worker** | `python -m app.worker` | Dedicated background worker service on Railway/Render/VM |
| **Database** | Local SQLite (`data/omniradar.db`) | Managed **PostgreSQL** or **Supabase Postgres** via `DATABASE_URL` |

### Deploying the Frontend to Vercel or Netlify
1. Connect your GitHub repository to Vercel or Netlify (`vercel.json` and `netlify.toml` are included).
2. Set the build environment variable `VITE_API_BASE_URL=https://your-fastapi-backend-domain.com`.
3. Set `FRONTEND_ORIGIN=https://your-frontend-domain.vercel.app` in your backend's environment variables.

---

## REST API Overview

Full OpenAPI/Swagger documentation is available at `/docs` when running the Python FastAPI server. Key endpoints include:

- `GET /api/health` — System health, database & scheduler status
- `GET /api/overview` — Dashboard KPIs, recent runs, changes, and source health
- `GET /api/sources`, `POST /api/sources`, `PATCH /api/sources/{id}`, `DELETE /api/sources/{id}`
- `POST /api/sources/test` — SSRF-safe live URL fetch & Visual Page Structure Inspector
- `POST /api/sources/{id}/collect` — Trigger an immediate collection run
- `GET /api/tasks`, `POST /api/tasks/{id}/pause`, `POST /api/tasks/{id}/resume`, `POST /api/tasks/{id}/run`
- `GET /api/items`, `GET /api/items/{id}/history`, `PATCH /api/items/{id}`
- `GET /api/price-tracker`, `GET /api/changes`, `GET /api/analytics`, `GET /api/reports/summary`
- `GET /api/ai/status`, `POST /api/ai/suggest-rules`, `POST /api/ai/analyze`, `POST /api/reports/ai-digest`
- `POST /api/exports/generate`, `GET /api/backups/download`, `POST /api/backups/restore`

---

## Troubleshooting

- **"URL blocked by SSRF protection"**: OMNIRADAR blocks `localhost`, `127.0.0.1`, private LAN IPs, and cloud metadata endpoints by design. Test only public `http://` or `https://` URLs.
- **"Blocked by robots.txt"**: The target domain disallows automated collection in its `robots.txt`. Check if the site provides an official RSS/Atom feed or public API instead.
- **"HTTP 403 returned by target"**: The website blocks automated requests. OMNIRADAR never bypasses CAPTCHAs or anti-bot walls; use an official feed or API.

---

## Security & Responsible Use

See [SECURITY.md](./SECURITY.md) and [CONTRIBUTING.md](./CONTRIBUTING.md). Licensed under the [MIT License](./LICENSE).
