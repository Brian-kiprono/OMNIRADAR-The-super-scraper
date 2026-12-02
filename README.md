# OMNIRADAR — Universal Web Intelligence Platform

OMNIRADAR is a free, MIT-licensed, open-source, local-first web intelligence, monitoring, data collection, and automation platform. Anyone can clone it, run it privately on their own laptop or desktop with zero paid APIs, or optionally connect AI models and messaging apps.

It tracks publicly accessible websites, store pages, job boards, RSS/Atom feeds, and open JSON endpoints through one unified engine:

`FETCH → EXTRACT → NORMALIZE → STORE → COMPARE → DETECT → NOTIFY → REPEAT`

Every workspace — **Price Drops**, **Job Openings**, **News & Blogs**, **Page Changes**, **Competitors**, **Research Papers**, **Discussions**, **Custom Watchers**, and **Download Data** — shares the same resilient SQLite database, visual page inspector, duplicate remover, and alert system.

---

## Core Capabilities

- **100% Free & Usable Offline/Locally with Zero Keys**: Install and run immediately on Windows, macOS, or Linux using local SQLite storage (`data/omniradar.db`) and in-app alerts.
- **Non-Technical, Visual Website Setup**: Paste any public website link and click **Check Link** to preview found titles, prices, images, and cleaner RSS feeds before saving — no coding or CSS knowledge required.
- **Zero-Duplicate History**: Cleans tracking parameters (`utm_*`), detects real price drops/increases and side-by-side text differences, and stores full historical timelines without duplicate rows.
- **Built-In Safety Guardrails**: Protects against SSRF/local network probing, enforces `robots.txt` rules, limits request rates politely, and avoids unsafe formula injection in CSV exports.
- **Resilient Refresh & Recovery**: Automatic network retry with backoff, per-request timeouts, non-blocking Refresh controls across every screen, and automatic error recovery boundaries.
- **Optional External Notifications**: Ready for free `ntfy.sh` push alerts, Telegram Bot API, Discord Webhooks, Slack Webhooks, and SMTP Email.
- **Optional Any-Provider AI Engine**: Connect **Google Gemini**, **100% free local Ollama**, **OpenAI**, **Groq**, **OpenRouter**, **Together AI**, or **Anthropic Claude** on the server side when you want AI rule suggestions, module summaries, or executive digests.

---

## Quick Start from GitHub (60 Seconds)

### Prerequisites
1. **Git** ([git-scm.com](https://git-scm.com/))
2. **Node.js 22+** ([nodejs.org](https://nodejs.org/))
3. *(Optional)* **Python 3.11 or 3.12** — only needed if you choose to run the alternative Python FastAPI backend (`backend/`) instead of the default Node.js + SQLite full-stack server.

### Clone & Run Locally (Windows, macOS, or Linux)

```bash
git clone https://github.com/<your-username>/omniradar.git
cd omniradar
cp .env.example .env
npm install
npm run dev
```

*(On Windows PowerShell, use `Copy-Item .env.example .env` instead of `cp .env.example .env`, or run `.\scripts\start_windows.ps1`. On macOS/Linux, you can also run `./scripts/start_local.sh`.)*

Open **http://localhost:3000** in your browser. Your local SQLite database is created automatically at `data/omniradar.db` and stays privately on your computer.

> **Background Monitoring Tip**: Scheduled checks run inside the backend server process, not inside your browser tab. You can close the browser tab and checks continue running; checks pause only when you stop the server or shut down your computer.

---

## How to Get Every Optional Secret Key & Token

**Important**: You do **NOT** need any API keys or secrets to install, run, watch websites, detect price drops, view page diffs, export CSV/JSON/Excel files, or use in-app alerts. Every key below is **100% optional** and goes into your local `.env` file (which is ignored by Git so your secrets never leak).

### 1. App Security Key (`SECRET_KEY`) — Optional
- **When you need it**: Never needed locally (OMNIRADAR automatically generates a secure random session key on startup if left empty). Only set a fixed value when deploying publicly in production.
- **How to generate one**: Run one of these commands in your terminal and paste the output into `.env`:
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  # OR
  openssl rand -hex 32
  ```

### 2. AI Assistant Keys (Pick Any ONE Provider — All Optional)

#### Option A: Google Gemini (`GEMINI_API_KEY`) — Recommended Cloud AI
1. Visit **[Google AI Studio API Keys](https://aistudio.google.com/apikey)** and sign in with your Google account.
2. Click **Create API key** and choose a project (or create a new one).
3. Copy the generated key and add it to `.env`:
   ```env
   GEMINI_API_KEY=your_copied_gemini_key
   AI_MODEL=gemini-4-hydrogen
   ```

#### Option B: Local Ollama — 100% Free, Offline, Zero API Key
1. Download and install **[Ollama](https://ollama.com/)** on your computer.
2. Open a terminal and pull a fast local model:
   ```bash
   ollama pull llama3.2
   ```
3. Add these lines to `.env`:
   ```env
   AI_PROVIDER=ollama
   AI_BASE_URL=http://127.0.0.1:11434/v1
   AI_MODEL=llama3.2
   ```

#### Option C: OpenAI / Groq / OpenRouter / Together / LM Studio (`AI_API_KEY`)
- **OpenAI**: Create a key at **[platform.openai.com/api-keys](https://platform.openai.com/api-keys)** (`AI_BASE_URL=https://api.openai.com/v1`, `AI_MODEL=gpt-4o-mini`).
- **Groq (very fast free tier)**: Create a key at **[console.groq.com/keys](https://console.groq.com/keys)** (`AI_BASE_URL=https://api.groq.com/openai/v1`, `AI_MODEL=llama-3.3-70b-versatile`).
- **OpenRouter**: Create a key at **[openrouter.ai/keys](https://openrouter.ai/keys)** (`AI_BASE_URL=https://openrouter.ai/api/v1`, `AI_MODEL=google/gemini-2.0-flash-001`).
- **Together AI**: Create a key at **[api.together.xyz/settings/api-keys](https://api.together.xyz/settings/api-keys)** (`AI_BASE_URL=https://api.together.xyz/v1`).
- Add to `.env`:
  ```env
  AI_PROVIDER=openai_compatible
  AI_API_KEY=your_provider_api_key
  AI_BASE_URL=https://api.openai.com/v1
  AI_MODEL=gpt-4o-mini
  ```

#### Option D: Anthropic Claude (`AI_API_KEY`)
1. Go to **[console.anthropic.com/settings/keys](https://console.anthropic.com/settings/keys)** and click **Create Key**.
2. Add to `.env`:
   ```env
   AI_PROVIDER=anthropic
   AI_API_KEY=your_anthropic_api_key
   AI_MODEL=claude-3-5-sonnet-latest
   ```

### 3. Notification & Alert Channels (All Optional)

#### ntfy.sh (`NTFY_TOPIC_URL`) — 100% Free Phone & Desktop Push Alerts, No Account Needed
1. Install the free **ntfy** app on iOS/Android or open **[ntfy.sh](https://ntfy.sh/)** in your browser.
2. Invent a hard-to-guess topic name (for example `omniradar-alerts-84f92b`) and subscribe to it in the ntfy app.
3. Paste `https://ntfy.sh/omniradar-alerts-84f92b` directly in OMNIRADAR's **Connections** page or set it in `.env`:
   ```env
   NTFY_TOPIC_URL=https://ntfy.sh/omniradar-alerts-84f92b
   ```

#### Telegram (`TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`)
1. Open Telegram, search for **`@BotFather`**, and send `/newbot`. Follow the prompts to get your **Bot Token**.
2. Open a chat with your brand-new bot and send it `"hi"`.
3. Get your numeric Chat ID either by messaging **`@userinfobot`** or opening `https://api.telegram.org/bot<YOUR_BOT_TOKEN>/getUpdates` in your browser and copying `"chat":{"id": 123456789}`.
4. Set both in `.env`:
   ```env
   TELEGRAM_BOT_TOKEN=123456789:ABCdefYourTokenHere
   TELEGRAM_CHAT_ID=123456789
   ```

#### Discord (`DISCORD_WEBHOOK_URL`)
1. Open your Discord server → click the **gear icon (Edit Channel)** next to the text channel where you want alerts.
2. Go to **Integrations → Webhooks → New Webhook → Copy Webhook URL**.
3. Set in `.env`:
   ```env
   DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/...
   ```

#### Slack (`SLACK_WEBHOOK_URL`)
1. Go to **[api.slack.com/apps](https://api.slack.com/apps)** → **Create New App → From scratch**.
2. Open **Incoming Webhooks**, toggle it **On**, click **Add New Webhook to Workspace**, pick a channel, and click **Allow**.
3. Copy the Webhook URL into `.env`:
   ```env
   SLACK_WEBHOOK_URL=https://hooks.slack.com/services/...
   ```

#### Email via SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `EMAIL_FROM`)
- **Gmail example**:
  1. Turn on **2-Step Verification** in your Google Account.
  2. Visit **[myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords)**, create an App Password named `OMNIRADAR`, and copy the 16-character password.
  3. Set in `.env`:
     ```env
     SMTP_HOST=smtp.gmail.com
     SMTP_PORT=587
     SMTP_USERNAME=you@gmail.com
     SMTP_PASSWORD=your_16_char_app_password
     EMAIL_FROM=you@gmail.com
     ```
- You can also use Outlook (`smtp.office365.com:587`), Brevo, Resend SMTP, or any standard SMTP relay.

### 4. Optional Cloud & Hosting Variables
Only needed when hosting OMNIRADAR in the cloud instead of on your laptop:
- `DATABASE_URL`: PostgreSQL connection string from **Supabase**, **Neon**, **Render**, or **Railway** (e.g. `postgresql+psycopg://user:pass@host:5432/omniradar`).
- `REDIS_URL`: Redis URL from **Upstash**, **Render**, or **Railway**.
- `VITE_API_BASE_URL` & `FRONTEND_ORIGIN` & `APP_URL`: Public URLs when hosting the React dashboard (Vercel/Netlify) separately from the Python FastAPI backend.

---

## Architecture & Folder Structure

```text
omniradar/
├── src/                        # React + TypeScript + Vite dashboard
│   ├── api/client.ts           # Resilient REST API client (retries, timeouts, friendly errors)
│   ├── components/             # ErrorBoundary, Home, Sources, Schedules, Modules & Rule Builder
│   └── types/omniradar.ts      # Shared TypeScript interfaces
├── server/                     # Default Node/Express + SQLite full-stack runtime
│   ├── db/database.ts          # SQLite schema & WAL persistence (data/omniradar.db)
│   ├── engine/                 # Fetcher, Extractor, Normalizer, ChangeDetector, Collector, Scheduler, Notifications, Exporter
│   ├── routes/api.ts           # REST API endpoints (/api/*) with async error wrappers
│   └── security/               # SSRF validator & robots.txt parser
├── backend/                    # Optional Python FastAPI + SQLAlchemy + Alembic + APScheduler backend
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
│   ├── start_windows.ps1       # One-command Windows PowerShell launcher (Node + SQLite)
│   ├── start_python_windows.ps1# Windows PowerShell launcher for Python FastAPI + Worker
│   └── start_local.sh          # macOS / Linux launcher
├── tests/                      # Vitest backend & React UI automated tests
├── .env.example                # Safe environment variable template (no real secrets)
├── vercel.json                 # Vercel frontend deployment config
├── netlify.toml                # Netlify frontend deployment config
├── Dockerfile                  # Optional Python FastAPI container image
├── SECURITY.md                 # Security policy & responsible scraping rules
├── CONTRIBUTING.md             # Contributor & module extension guide
└── LICENSE                     # MIT License
```

---

## Optional Python FastAPI Backend + Background Worker

If you prefer running the Python FastAPI backend (`uvicorn`), Alembic migrations, and APScheduler worker (`worker.py`):

1. **Create and activate a virtual environment**:
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   ```
2. **Install Python dependencies & migrate database**:
   ```powershell
   pip install -r backend\requirements.txt
   cd backend
   alembic upgrade head
   ```
3. **Start FastAPI & Worker**:
   ```powershell
   uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
   # In a second terminal:
   python -m app.worker
   ```
4. Set `VITE_API_BASE_URL=http://127.0.0.1:8000` in `.env` and start the frontend with `npx vite --port=5173`. Or run `.\scripts\start_python_windows.ps1`.

---

## Running Automated Tests & Production Builds

```bash
npm test
npm run lint
npm run build
```

For the Python backend:
```bash
cd backend
pytest -v
```

---

## Troubleshooting

- **"Could not reach the OMNIRADAR background service right now"**: Make sure your terminal running `npm run dev` (or `npm start`) is still open, then click **Refresh** or **Try Again**.
- **"Blocked by SSRF protection"**: OMNIRADAR blocks `localhost`, `127.0.0.1`, private LAN IPs, and cloud metadata endpoints by design. Test only public `http://` or `https://` URLs.
- **"Blocked by robots.txt" / HTTP 403**: The website disallows automated access. Try the website's official RSS/Atom feed or public JSON API instead.

---

## Open Source, Security & Contributing

OMNIRADAR is open-source under the **[MIT License](./LICENSE)** — anyone is welcome to fork, clone, self-host, or contribute. See [SECURITY.md](./SECURITY.md) and [CONTRIBUTING.md](./CONTRIBUTING.md) before opening a pull request.
