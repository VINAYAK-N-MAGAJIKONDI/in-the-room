# Memory Design

## 1. Core Principle: Background vs. Actual Memory
In The Room separates two distinct layers of context:
1. **Character Background (Section A)**: Who the client is before therapy begins (age, occupation, personality, presenting concern).
2. **Actual Session Memory (Section B)**: What was *actually* said and agreed in completed sessions with this therapist.

This separation prevents the most common simulation failure: a client claiming "as we discussed last week" about a topic that only existed in its static character bio.

## 2. Storage Schema (Cloudflare D1)
- `workspaces`: Scopes all data to a browser workspace UUID (`X-Workspace-Id`).
- `sessions`: Tracks `session_number`, `mode`, `status`, `memory_status` (`pending | processing | completed | failed`), `memory_error`, duration, and measured latency.
- `transcript_messages`: Stores every actual `therapist` and `client` turn in order (`turn_index`).
- `session_summaries`: Stores concise post-session summaries, topics, unresolved threads, agreed actions, and between-session developments.
- `client_memories`: Stores atomic memory items, each tagged with:
  - `source_session_id` and `source_session_number`
  - `memory_type`: `client_fact | therapist_suggestion | client_intention | emotional_theme | unresolved_topic | between_session_development | correction | ai_observation`
  - `confidence`: `explicit` (directly stated) or `inferred` (interpretive observation)
- `session_memory_loads`: Audit log recording the exact `loaded_memory_ids` and `context_preview` injected when a new session starts.

## 3. Post-Session Extraction Pipeline
Memory extraction never runs during live voice turns:
1. When the therapist ends a session (`POST /api/sessions/:id/end`), the full transcript is already persisted in `transcript_messages`.
2. `POST /api/sessions/:id/process-memory` sets `memory_status = 'processing'`.
3. If `GEMINI_API_KEY` is configured, Gemini 2.5 Flash extracts structured JSON grounded strictly in the transcript. If `GEMINI_API_KEY` is not configured, a deterministic fallback extractor extracts explicit therapist questions/suggestions and client statements without fabricating facts.
4. On failure, `memory_status` is set to `'failed'` with the exact error message, and the **Session Review** screen exposes a **Retry Memory Extraction** button.

## 4. Pre-Session Retrieval & Isolation
Before Session *N* begins (`POST /api/sessions`):
- All queries filter strictly by `WHERE workspace_id = ? AND client_id = ?`. Meghna's memories can never leak into Aanya's context, and one browser workspace cannot read another's sessions.
- The Worker loads up to 3 recent `session_summaries` and up to 24 prioritized `client_memories` (prioritizing `correction`, `unresolved_topic`, `client_intention`, and `therapist_suggestion`).
- The injected prompt explicitly instructs the client not to invent therapist suggestions or recite a mechanical recap.

## 5. How to Test Memory Across Three Sessions
1. Open **Meghna** and start **Session 1**. Ask: *"What has been going on with your studies recently?"* Explore one specific detail (e.g., family expectations) and optionally suggest noticing when the pressure feels strongest. End the session and verify **Memory saved** in Session Review.
2. Return to **Meghna** and start **Session 2**. Ask: *"Last time we spoke about expectations from your family. Has anything come up since then?"* Verify she references what you actually discussed—and does not invent suggestions you never made. End Session 2.
3. Start **Session 3** and open the **Developer Memory Inspector** to verify memories from both Session 1 and Session 2 are loaded with their `sourceSessionNumber` tags.

## 6. Known Limitations
- Guest workspace isolation relies on a client-stored UUID (`X-Workspace-Id`); clearing browser storage starts a fresh workspace.
- Without `GEMINI_API_KEY`, the offline fallback extractor uses rule-based transcript extraction rather than semantic summarization.
