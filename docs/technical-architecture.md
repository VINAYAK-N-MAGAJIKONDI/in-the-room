# Technical Architecture

## 1. Overview
**In The Room** is a single-deployment full-stack web application hosted on **Cloudflare Workers** with **Cloudflare Workers Static Assets** and **Cloudflare D1**.

- **Frontend**: React 19, Vite, TypeScript, Tailwind CSS v4, `@vapi-ai/web`
- **Backend**: Cloudflare Worker (`worker/index.ts`) using Hono
- **Database**: Cloudflare D1 (`in-the-room-db`, SQLite)
- **AI & Voice**:
  - **Primary Voice**: Vapi Web SDK (`@vapi-ai/web`) with per-call `assistantOverrides` (Deepgram `nova-3` transcription, `gemini-2.5-flash` LLM, distinct `vapi` TTS voices `Naina` for Meghna and `Hana` for Aanya).
  - **Free Demo Mode**: Browser `SpeechRecognition` + `SpeechSynthesis`, backed by Worker `/api/sessions/:id/respond` (Gemini 2.5 Flash when `GEMINI_API_KEY` is set, or an honest offline demo responder when no key is present).
  - **Text Fallback Mode**: Typed turns via `/api/sessions/:id/respond` when browser speech recognition is unavailable.

## 2. Voice & Latency Pipeline
In **Vapi Voice Mode**, live audio flows directly between the browser and Vapi's WebRTC pipeline—the Cloudflare Worker is **not** in the live audio path:
1. Pre-call: `POST /api/sessions` loads client profile + prior memories from D1 and builds a concise `systemPrompt`.
2. Live call: Browser microphone → Vapi STT → Endpointing (`450ms`) → LLM → Streaming TTS → Browser playback.
3. Final transcript turns are persisted asynchronously via `POST /api/sessions/:id/messages`.
4. Post-call: `POST /api/sessions/:id/end` and `POST /api/sessions/:id/process-memory` run after the call ends so memory extraction never adds latency to live turns.

## 3. Security Boundaries & Guest Workspace Isolation
- **No secrets in the browser**: `GEMINI_API_KEY` is stored as a Cloudflare Worker secret and never sent to the client. Only Vapi's public key (`VAPI_PUBLIC_KEY`) is exposed via `GET /api/config` as required by `@vapi-ai/web`.
- **Guest Workspace Isolation**: Each browser generates a random UUIDv4 stored in `localStorage` (`in_the_room_workspace_id`) and sends it in `X-Workspace-Id`. Every Worker endpoint validates the UUID format and scopes all D1 queries by `workspace_id`.
  - *Limitation*: This is lightweight demo isolation, not production authentication. Production would replace `X-Workspace-Id` with authenticated user/cohort sessions.
- **Data Deletion**: `DELETE /api/workspace` deletes all sessions, transcripts, summaries, memories, and memory loads for the active workspace.

## 4. Free-Tier Limits & Cost Considerations
- **Cloudflare Workers**: Free tier includes 100,000 Worker requests/day and unlimited static asset requests.
- **Cloudflare D1**: Free tier includes 5M rows read/day, 100k rows written/day, 500 MB per database.
- **Gemini API**: Free tier (`gemini-2.5-flash`) is subject to Google AI Studio RPM/RPD limits and Google's free-tier data review terms; exceeding limits returns `429` (surfaced cleanly in the UI with Retry).
- **Vapi**: Vapi is a usage-based paid service (typically ~$5 starter credits for new accounts, then ~$0.05/min hosting + provider pass-through costs). It is **not** permanently free. The application remains fully usable in Free Demo Mode and Text Fallback Mode without Vapi credentials.
