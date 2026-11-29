# In The Room

**Voice AI Practice Environment for Early-Career Therapists**

**Live App:** https://in-the-room.welness.workers.dev  
**Repository:** https://github.com/VINAYAK-N-MAGAJIKONDI/in-the-room

In The Room is a voice-first training environment where trainee therapists conduct live, unscripted conversations with realistic AI clients across multiple sessions. Clients remember what was actually discussed in earlier meetings, carry unresolved threads forward, and respond to how the therapist listens.

---

## Architecture Overview

```text
Browser (React + Vite + Tailwind)
  ├── Static Assets (HTML, CSS, JS, Portraits, Pre-recorded WAV Intros)
  │     └── Served from Cloudflare Workers Static Assets
  ├── REST API (/api/*) ──► Cloudflare Worker (Hono)
  │     ├── Auth (PBKDF2-SHA256 / Google ID Token) & Workspace Isolation
  │     ├── Cloudflare D1 (SQLite): therapists, sessions, transcripts, memories, scorecards
  │     └── Google Gemini API: post-session summary, structured memory & formative scorecard
  └── Live Voice WebSocket (/api/sessions/:id/deepgram-agent)
        └── Cloudflare Worker WebSocket Proxy ──► Deepgram Live Voice Agent V1
              ├── Listen: Deepgram Nova-3 STT
              ├── Think: Managed LLM (with character profile + D1 session memory)
              └── Speak: Deepgram Flux / Aura-2 TTS (24kHz PCM streaming + barge-in)
```

---

## Technologies & Hosting

| Layer | Technology | Where Hosted / Run |
| :--- | :--- | :--- |
| **Frontend UI** | React 19, TypeScript, Vite 6, Tailwind CSS v4, `lucide-react` | Cloudflare Workers Static Assets (`dist/`) |
| **PDF Export** | `jspdf` (dynamically code-split on demand) | Runs client-side in browser |
| **Backend API & WS Proxy** | Cloudflare Workers, Hono, WebSocketPair | Cloudflare Workers (`in-the-room.welness.workers.dev`) |
| **Relational Database** | Cloudflare D1 (serverless SQLite, 3 migrations) | Cloudflare D1 (`in-the-room-db`, APAC) |
| **Live Voice Pipeline** | Deepgram Live Voice Agent (`wss://agent.deepgram.com/v1/agent/converse`), Nova-3 STT, Flux & Aura-2 TTS | Deepgram Cloud (proxied via Cloudflare Worker) |
| **Post-Session Analysis** | Google Gemini API (`gemini-flash-lite-latest` + fallback chain) | Google AI API (called server-side from Worker) |
| **Pre-recorded Intros** | Static 24kHz WAV files generated with Deepgram TTS | Cloudflare Workers Static Assets (`public/audio/`) |
| **Authentication** | Email/Password (PBKDF2-SHA256) + optional Google Sign-In | Cloudflare Worker + D1 (`therapists` table) |
| **CI/CD & Source Control** | GitHub + GitHub Actions (`.github/workflows/deploy.yml`) | Auto-tests, migrates D1, and deploys on push to `main` |

---

## AI Practice Clients

1. **Anonymous** (`flux-meena-en`, Indian English) — Minimal intake profile; the therapist must explore through open conversation to uncover what is going on.
2. **Maya** (`flux-priya-en`, Indian English) — 36, Chennai, Violinist & Music Teacher; caregiver fatigue, loss of creative joy, and boundary guilt.
3. **Kabir** (`flux-naveen-en`, Indian English) — 29, Mumbai, Creative Strategist; gay man navigating family expectations vs. living openly.
4. **Liam** (`aura-2-orion-en`, Non-Indian English) — 34, Rishikesh (from London); corporate burnout and unexpected restlessness while travelling in India.

---

## Key Features
- **Therapist Onboarding & Isolated Accounts:** 3-step onboarding (Sign In / Create Account → Training Stage & Practice Focus → Orientation) with per-therapist session isolation in D1.
- **Pre-Recorded Client Intros:** Anyone can listen to each client's pre-recorded Deepgram voice introduction before signing in.
- **Live Voice Session Room:** Full-duplex 24kHz PCM voice streaming with instant barge-in, animated client portrait, and background transcription on mobile.
- **Multi-Session Persistent Memory:** Separates static character background from actual session memory (`client_fact`, `therapist_suggestion`, `client_intention`, `unresolved_topic`, etc.), each tagged with its source session.
- **Gemini Practice Scorecard & PDF Export:** Analyses client profile, therapist training context, and transcript to generate structured formative feedback, exportable as a formatted PDF.
- **Developer Memory Inspector:** Inspect stored sessions, extracted memories, source attribution, and exact context loaded into each new session.

---

## Local Development

```bash
npm install
npm run db:migrate:local
```

Create `.dev.vars`:
```ini
DEEPGRAM_API_KEY=your_deepgram_api_key
GEMINI_API_KEY=your_gemini_api_key
GOOGLE_CLIENT_ID=optional_google_oauth_client_id
```

Run locally:
```bash
# Terminal 1: Cloudflare Worker + D1
npm run dev:worker

# Terminal 2: Vite dev server (proxies /api to :8787)
npm run dev
```

Run unit tests:
```bash
npm test
```

---

## Deployment
Pushing to `main` automatically runs `.github/workflows/deploy.yml` (tests, typecheck, Vite build, remote D1 migrations, and `wrangler deploy`).

To deploy manually:
```bash
npm run db:migrate:remote
npx wrangler secret put DEEPGRAM_API_KEY
npx wrangler secret put GEMINI_API_KEY
npm run deploy
```

---

## Documentation
- [Product Understanding](./docs/product-understanding.md)
- [Practice Use Cases](./docs/practice-use-cases.md)
- [Memory Design](./docs/memory-design.md)
- [Technical Architecture](./docs/technical-architecture.md)
