# FeedbackIQ

FeedbackIQ turns pasted customer reviews into a product dashboard: sentiment, recurring themes, the top three pain points, and concrete improvement recommendations. Analysis is performed by the Gemini API. The app does not store reviews and does not include a database or sign-in.

## Stack

- Frontend: React, TypeScript, Vite, Tailwind CSS, Recharts
- Backend: Python, FastAPI
- AI: Google Gemini via the official `google-genai` Python SDK

The Gemini API key lives only in `backend/.env`. The browser never receives it.

## Setup

Requires Python 3.11+ and Node.js 20+.

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
```

Edit `backend/.env` and set `GEMINI_API_KEY`. `GEMINI_MODEL` defaults to `gemini-3.8-flash`. Change it if your key uses a different model.

```powershell
cd frontend
npm install
```

## Run

Start the API from the `backend` folder:

```powershell
uvicorn app.main:app --reload --port 8000
```

Start the UI from the `frontend` folder:

```powershell
npm run dev
```

Open http://localhost:5173. Paste reviews separated by a blank line, or insert the sample reviews, then choose **Analyze reviews**.

The Vite dev server proxies `/api` and `/health` to `http://127.0.0.1:8000`. To point the UI at another API origin, set `VITE_API_BASE_URL`.

## API

`GET /health`

```json
{ "status": "ok", "gemini_configured": true }
```

`POST /api/analyze`

```json
{ "reviews": ["Search is fast and the shortcuts save me time.", "Mobile sync dropped my edits."] }
```

The response includes a summary, sentiment counts computed from the classified reviews, themes with counts, up to three pain points, recommendations, and a per-review breakdown. Limits: 1–40 reviews, 8–4,000 characters each, 30,000 characters combined.

Missing input returns `422`. A missing API key returns `503`. Gemini failures return `502`, rate limits return `429`, and timeouts return `504`.

## Layout

```
backend/app/main.py        HTTP routes
backend/app/analyzer.py    Gemini request and response shaping
backend/app/schemas.py     Request and response models
frontend/src/App.tsx       Review input
frontend/src/components/Dashboard.tsx
```

## Checks

From `backend`, with the virtualenv active:

```powershell
python -m unittest tests.test_api
```

From `frontend`:

```powershell
npm run build
```
