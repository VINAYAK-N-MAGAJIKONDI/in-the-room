# In The Room

**Voice AI Training Tool for Early-Career Therapists**

In The Room is a practice environment where trainee therapists conduct live, unscripted conversations with realistic AI clients across multiple sessions. Unlike single-turn chatbots, clients maintain persistent, source-attributed memory of what was actually discussed in earlier sessions.

## Features
- **Two Distinct AI Clients**:
  - **Meghna** (25, Pune, MA Sociology student) — Decline in academic motivation; thoughtful, slightly hesitant, self-critical.
  - **Aanya** (28, Bengaluru, UX Designer) — Post-promotion flatness; composed, direct, tends to intellectualise emotions.
- **Multi-Session Memory (D1)**: Persists full transcripts, session summaries, and source-attributed memories (`client_fact`, `therapist_suggestion`, `client_intention`, `unresolved_topic`, etc.) across browser refreshes and sessions.
- **Voice-First + Free Fallbacks**:
  - **Vapi Voice Mode** (when `VAPI_PUBLIC_KEY` is configured) with per-client voice overrides and barge-in.
  - **Free Demo Mode** using browser `SpeechRecognition` + `SpeechSynthesis` (no Vapi credits required).
  - **Text Fallback Mode** when microphone/speech recognition is unavailable.
- **Session Review & Developer Memory Inspector**: Review exact transcripts, memory extraction status (with retry on failure), and inspect which memories were loaded into each new session.

## Architecture
- **Frontend**: React, Vite, TypeScript, Tailwind CSS, `@vapi-ai/web`
- **Backend**: Cloudflare Workers + Hono (`worker/index.ts`)
- **Database**: Cloudflare D1 (`migrations/0001_init.sql`)
- **AI**: Vapi (real-time voice), Gemini 2.5 Flash (memory extraction & fallback turns), plus an offline demo fallback when no `GEMINI_API_KEY` is set.

## Local Setup
```bash
npm install
npm run db:migrate:local
```

Create `.dev.vars` (optional—works in Free Demo Mode even without keys):
```ini
GEMINI_API_KEY=your_gemini_api_key
VAPI_PUBLIC_KEY=your_vapi_public_key
VAPI_ASSISTANT_ID=your_optional_vapi_assistant_id
```

Run locally:
```bash
# Terminal 1: Cloudflare Worker + D1
npm run dev:worker

# Terminal 2: Vite frontend (proxies /api to :8787)
npm run dev
```

Run tests:
```bash
npm test
```

## Deploy to Cloudflare Workers
```bash
npm run db:migrate:remote
npx wrangler secret put GEMINI_API_KEY      # optional
npx wrangler secret put VAPI_PUBLIC_KEY     # optional
npx wrangler secret put VAPI_ASSISTANT_ID   # optional
npm run deploy
```

## Testing Three-Session Continuity
1. Open **Meghna** and start **Session 1** (Free Demo Mode or Vapi Voice Mode). Ask about her studies and explore one specific detail (e.g., family expectations). End the session.
2. Open **Session Review** and confirm **Memory saved**.
3. Return to **Meghna** and start **Session 2**. Ask: *"Last time we spoke about family expectations. Has anything come up since then?"*
4. End Session 2, start **Session 3**, and open **Memory Inspector** from the Practice Desk to verify memories from both Session 1 and Session 2 are loaded with their source session numbers.

## Documentation
- [Product Understanding](./docs/product-understanding.md)
- [Practice Use Cases](./docs/practice-use-cases.md)
- [Memory Design](./docs/memory-design.md)
- [Technical Architecture](./docs/technical-architecture.md)
