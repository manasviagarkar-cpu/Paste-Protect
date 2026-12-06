# Paste & Protect

**Know before you click.** Paste & Protect is a lightweight AI scam-detection web app tailored for Indian users. Paste any suspicious SMS, WhatsApp forward, email, job offer, or link to get a plain-language risk assessment, highlighted red flags, and concrete next steps.

---

## Features

- **Single-scan AI analysis**: Evaluates pasted messages, emails, and URLs in one request via the **Groq API** (`llama-3.3-70b-versatile`) — with Gemini fallback if configured — and automatic transient retry handling.
- **Calibrated Risk Gauge (0–100)**: Semicircular SVG meter and synced horizontal pointer track indicating **Likely Safe** (green), **Suspicious** (amber), or **High Risk** (red).
- **Interactive Phrase Highlighting**: Re-displays the original message with flagged substrings wrapped in `<mark>` tags; hovering, focusing, or tapping any highlight reveals why it was flagged.
- **Concrete Next Steps**: Provides message-specific guidance and always includes India's official reporting channels (`cybercrime.gov.in` and helpline `1930`).
- **Multilingual Simple Explanations**: One-click **Explain simply** toggle with **English**, **Hindi**, and **Telugu** support returned in the same scan response (no extra API call).
- **One-Click Sample Testing**: Built-in example chips (*Fake job offer*, *KBC lottery SMS*, *UPI refund scam*) for instant testing.
- **Built-in Safeguards**: Empty-input guard, 3,000-character limit with automatic trimming notice, and inline error recovery with a **Try again** action.

---

## Tech Stack

- **Frontend**: Plain HTML (`index.html`), vanilla CSS (`public/style.css`), and vanilla JavaScript (`public/app.js`) — zero frontend frameworks or client-side bundles.
- **Backend**: Minimal Express server (`server.ts`) and Vercel serverless handler (`api/analyze.ts`) sharing `lib/analyze.ts`, calling Groq (`llama-3.3-70b-versatile`) with structured JSON output.

---

## Project Structure

```text
.
├── api/
│   └── analyze.ts      # Vercel serverless handler for POST /api/analyze
├── lib/
│   └── analyze.ts      # Shared Groq/Gemini analysis logic & response validation
├── index.html          # Main single-page markup and inline SVG assets
├── public/
│   ├── style.css       # Design tokens, responsive layout, gauge & highlight styles
│   └── app.js          # Vanilla JS state, form handling, gauge updates, tooltips
├── server.ts           # Express server for local dev and Node production runs
├── vercel.json         # Vercel static build configuration
├── package.json        # Scripts and server dependencies
├── tsconfig.json       # TypeScript configuration for server checks
├── vite.config.ts      # Static build configuration
└── .env.example        # Environment variable template
```

---

## Getting Started

### Prerequisites

- **Node.js** v20+ (tested on Node v22)
- A **Groq API key** (`GROQ_API_KEY`)

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and add your Groq API key:

```env
GROQ_API_KEY="your-groq-api-key"
```

> **Note:** `GROQ_API_KEY` is read strictly on the server (`lib/analyze.ts`) and is never exposed to the browser. On Vercel, add `GROQ_API_KEY` under **Settings → Environment Variables** (Production) and redeploy.

### 3. Run in development

```bash
npm run dev
```

Open `http://localhost:3000` in your browser.

### 4. Build & run in production

```bash
npm run build
NODE_ENV=production npm start
```

### Type-check

```bash
npm run lint
```

---

## API Endpoint

### `POST /api/analyze`

Analyzes up to 3,000 characters of text and returns structured JSON.

**Request body:**

```json
{
  "text": "Dear Customer, Rs. 4,999 cashback refund from PhonePe is approved..."
}
```

**Response body:**

```json
{
  "risk_score": 98,
  "risk_label": "High Risk",
  "summary": "One-sentence plain-language verdict.",
  "flags": [
    {
      "text": "exact substring from input",
      "reason": "Short explanation of why this phrase is suspicious."
    }
  ],
  "reasons": [
    "Message-specific observation explaining the rating."
  ],
  "actions": [
    "Concrete next step tailored to the input."
  ],
  "simple_explanation": {
    "en": "Simple non-technical explanation in English.",
    "hi": "Simple explanation in Hindi.",
    "te": "Simple explanation in Telugu."
  }
}
```

---

## Disclaimer

AI-generated analysis is intended as an assistive safety check — always verify suspicious messages independently through official apps, websites, or helpline **1930** (`https://cybercrime.gov.in`) before acting.
