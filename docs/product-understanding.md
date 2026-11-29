# Product Understanding: In The Room

## 1. The Problem
Early-career and trainee therapists need a safe, repeatable way to practise conducting live therapeutic conversations. Existing training methods leave a significant gap between theory and real clinical work:

- **Case studies** teach formulation on paper, but do not reproduce the pacing, pauses, uncertainty, or interpersonal dynamics of a live conversation.
- **Peer roleplay** is logistically difficult to schedule and often breaks realism because classmates know the "goal" of the exercise.
- **Scripted simulations** are predictable. Real clients hesitate, deflect, change their minds, and reveal context gradually.
- **Single-turn or reset-per-session chatbots** miss the defining feature of therapy: **continuity over time**.

The core need is not simply a conversational partner—it is a realistic, repeatable environment in which trainees can practise **understanding another person across multiple sessions**.

## 2. Primary User
An early-career therapist, counselling psychology trainee, or clinical intern preparing for or supplementing supervised practice.

## 3. Why Continuity Across Sessions Matters
A real client does not reset after 50 minutes. When they return for Session 2 or Session 3:
- They remember what was actually discussed (and what was *not* discussed).
- They may have reflected on a question, avoided an agreed step, or experienced a new event between sessions.
- They may correct a therapist who misremembers something.
- Trust and openness evolve gradually based on how the therapist actually responded.

## 4. Intended Full Product Journey vs. MVP

### Intended Full Product
1. **Signup & Cohort Onboarding**: Trainee signs up via university or training institute; supervisor assigns practice cohorts.
2. **Client Library**: Diverse fictional clients across presenting concerns, communication styles, and cultural contexts.
3. **Practice Sessions**: Low-latency voice sessions with realistic pacing, interruptions, and longitudinal memory across 6–12+ sessions.
4. **Transcript & Reflection**: Trainee reviews full transcripts, marks moments of hesitation or missed cues, and writes clinical process notes.
5. **Supervisor Review**: Optional sharing of selected transcripts and trainee reflections with a human clinical supervisor for formative feedback (never automated "grading").

### What Is Included in This MVP
- Guest workspace isolation (no account required).
- Two distinct modular AI clients (**Meghna** and **Aanya**) with separate profiles, personalities, and voice configurations.
- Voice-first **Session Room** supporting **Vapi Voice Mode**, **Free Demo Mode** (browser Web Speech API), and **Text Fallback Mode**.
- Persistent **Cloudflare D1** storage for transcripts, session summaries, and source-attributed memories across multiple sessions.
- **Session Review** screen with full transcript, summary, memory extraction status, and retry recovery.
- **Developer Memory Inspector** to verify memory provenance, client isolation, and context injection.

### What Is Intentionally Excluded from This MVP
- Payment/subscription billing, organisation admin, supervisor accounts, clinical EHR integrations, and automated therapist competence scoring.

## 5. Key Assumptions & What to Validate with Therapists
- **Assumption 1**: Trainees value natural hesitation and non-disclosure over dramatic emotional breakthroughs.
- **Assumption 2**: Reviewing an exact transcript paired with extracted longitudinal threads helps trainees notice what they followed up on—and what they missed.
- **To validate with actual therapists**:
  1. Do Meghna and Aanya feel believable rather than overly articulate or "AI-like"?
  2. Is the pacing and endpointing in voice mode natural enough to allow therapeutic silence?
  3. Which memory categories (unresolved threads, client corrections, agreed intentions) matter most when preparing for Session 2 and 3?
