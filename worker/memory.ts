import type { InternalClientConfig } from '../shared/clients';
import type { MemoryConfidence, MemoryType } from '../shared/types';
import { summarizeWithGemini } from './gemini';
import type { Env } from './types';

interface SummaryRow {
  id: string;
  session_id: string;
  summary_text: string;
  topics_json: string;
  unresolved_json: string;
  agreed_actions_json: string;
  developments_json: string;
  created_at: string;
  session_number: number;
}

interface MemoryRow {
  id: string;
  source_session_id: string;
  source_session_number: number;
  memory_type: MemoryType;
  content: string;
  confidence: MemoryConfidence;
  is_resolved: number;
  created_at: string;
}

export interface BuiltSessionContext {
  systemPrompt: string;
  firstMessage: string;
  loadedMemoryIds: string[];
  loadedSummaryIds: string[];
  contextPreview: string;
}

const VALID_MEMORY_TYPES: ReadonlySet<MemoryType> = new Set([
  'client_fact',
  'therapist_suggestion',
  'client_intention',
  'emotional_theme',
  'unresolved_topic',
  'between_session_development',
  'correction',
  'ai_observation',
]);

export async function buildSessionContext(
  db: D1Database,
  workspaceId: string,
  client: InternalClientConfig,
  sessionNumber: number
): Promise<BuiltSessionContext> {
  const summariesResult = await db
    .prepare(
      `SELECT ss.*, s.session_number
       FROM session_summaries ss
       JOIN sessions s ON s.id = ss.session_id
       WHERE ss.workspace_id = ? AND ss.client_id = ?
       ORDER BY s.session_number DESC
       LIMIT 3`
    )
    .bind(workspaceId, client.id)
    .all<SummaryRow>();

  const memoriesResult = await db
    .prepare(
      `SELECT *
       FROM client_memories
       WHERE workspace_id = ? AND client_id = ?
       ORDER BY
         CASE WHEN memory_type IN ('correction', 'unresolved_topic', 'client_intention', 'therapist_suggestion') THEN 0 ELSE 1 END,
         source_session_number DESC,
         created_at DESC
       LIMIT 24`
    )
    .bind(workspaceId, client.id)
    .all<MemoryRow>();

  const summaries = (summariesResult.results ?? []).slice().reverse();
  const memories = memoriesResult.results ?? [];

  const loadedSummaryIds = summaries.map((s) => s.id);
  const loadedMemoryIds = memories.map((m) => m.id);

  const memoryLines: string[] = [];

  if (summaries.length > 0) {
    memoryLines.push('PREVIOUS SESSION SUMMARIES (actual sessions that took place):');
    for (const s of summaries) {
      memoryLines.push(`- Session ${s.session_number}: ${s.summary_text}`);
    }
  }

  if (memories.length > 0) {
    memoryLines.push('');
    memoryLines.push('EXTRACTED SESSION MEMORIES (strictly grounded in past sessions):');
    for (const m of memories) {
      const tag = `Session ${m.source_session_number} | ${m.memory_type} | ${m.confidence}`;
      memoryLines.push(`- [${tag}] ${m.content}`);
    }
  }

  const memoryBlock =
    memoryLines.length > 0
      ? memoryLines.join('\n')
      : 'No previous sessions have taken place yet. This is Session 1 (first meeting).';

  const systemPrompt = `${client.simulationRules}

---
SESSION CONTEXT:
This is Session ${sessionNumber} with your therapist.

A. CHARACTER BACKGROUND (what you know about your own life before therapy, NOT things you have already told the therapist):
- Age: ${client.age}, Location: ${client.location}, Occupation: ${client.occupation}
- Presenting concern: ${client.presentingConcern}
- Background: ${client.background}

B. ACTUAL SESSION MEMORY (what actually happened in previous sessions with this therapist):
${memoryBlock}

C. STRICT MEMORY & CONTINUITY RULES:
1. Never confuse Section A (your private background) with Section B (what you actually discussed). Do not say "as I told you last time" about something unless it appears in Section B.
2. Never invent a therapist suggestion or advice that is not in Section B.
3. If the therapist asks about something from a previous session, respond naturally based on Section B. If they misremember, politely correct them.
4. Do not recite a mechanical recap of previous sessions. Bring up past threads naturally only when relevant.
5. You may mention a realistic small development since the last session if it fits your character, but frame it as something new that happened between sessions.`;

  const firstMessage =
    sessionNumber === 1 ? client.initialGreetingSession1 : client.initialGreetingReturn;

  return {
    systemPrompt,
    firstMessage,
    loadedMemoryIds,
    loadedSummaryIds,
    contextPreview: memoryBlock,
  };
}

export interface ExtractedMemoryPayload {
  summaryText: string;
  topics: string[];
  unresolved: string[];
  agreedActions: string[];
  developments: string[];
  memories: Array<{
    memoryType: MemoryType;
    content: string;
    confidence: MemoryConfidence;
  }>;
}

export async function extractSessionMemory(
  env: Env,
  transcript: Array<{ speaker: 'therapist' | 'client'; content: string; turnIndex: number }>,
  client: InternalClientConfig,
  sessionNumber: number
): Promise<ExtractedMemoryPayload> {
  if (transcript.length === 0) {
    return {
      summaryText: 'The session ended before any conversation took place.',
      topics: [],
      unresolved: [],
      agreedActions: [],
      developments: [],
      memories: [],
    };
  }

  if (env.GEMINI_API_KEY) {
    return summarizeWithGemini(env.GEMINI_API_KEY, transcript, client, sessionNumber);
  }

  if (!env.AI) {
    return extractStructuredFromTranscript(transcript, client.name, sessionNumber);
  }

  const formattedTranscript = transcript
    .map((m) => `${m.speaker === 'therapist' ? 'Therapist' : client.name}: ${m.content}`)
    .join('\n');

  const prompt = `You are a careful clinical-training memory extractor for a simulated therapy session.
Extract ONLY what actually occurred in the transcript below. Never invent therapist suggestions, client facts, or breakthroughs that did not happen.

Client: ${client.name} (Session ${sessionNumber})
Transcript:
${formattedTranscript}

Respond ONLY with a valid JSON object matching this exact schema (no markdown fences, no commentary):
{
  "summaryText": "2-3 concise sentences summarizing what was actually discussed.",
  "topics": ["short topic labels"],
  "unresolved": ["topics left open or uncertain"],
  "agreedActions": ["explicit intentions or steps the client agreed to try, or empty array if none"],
  "developments": ["any new events between sessions the client mentioned"],
  "memories": [
    {
      "memoryType": "client_fact | therapist_suggestion | client_intention | emotional_theme | unresolved_topic | between_session_development | correction | ai_observation",
      "content": "Concise factual statement grounded in the transcript.",
      "confidence": "explicit | inferred"
    }
  ]
}`;

  const result = (await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast' as keyof AiModels, {
    messages: [
      {
        role: 'system',
        content: 'You output strictly valid JSON and never invent facts outside the transcript.',
      },
      { role: 'user', content: prompt },
    ],
    temperature: 0.2,
    max_tokens: 900,
  })) as { response?: unknown };

  const rawVal = result?.response;
  if (!rawVal) {
    throw new Error('Workers AI returned an empty response during memory extraction.');
  }

  let parsed: Partial<ExtractedMemoryPayload>;
  if (typeof rawVal === 'object') {
    parsed = rawVal as Partial<ExtractedMemoryPayload>;
  } else {
    const rawText = String(rawVal).trim();
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('Workers AI did not return a JSON object during memory extraction.');
    }
    try {
      parsed = JSON.parse(jsonMatch[0]) as Partial<ExtractedMemoryPayload>;
    } catch {
      throw new Error('Workers AI returned invalid JSON during memory extraction.');
    }
  }

  const cleanMemories = (Array.isArray(parsed.memories) ? parsed.memories : [])
    .filter((m) => m && typeof m.content === 'string' && m.content.trim().length > 0)
    .map((m) => ({
      memoryType: VALID_MEMORY_TYPES.has(m.memoryType as MemoryType)
        ? (m.memoryType as MemoryType)
        : 'ai_observation',
      content: m.content.trim(),
      confidence: (m.confidence === 'explicit' ? 'explicit' : 'inferred') as MemoryConfidence,
    }));

  return {
    summaryText:
      typeof parsed.summaryText === 'string' && parsed.summaryText.trim()
        ? parsed.summaryText.trim()
        : `Session ${sessionNumber} conversation with ${client.name}.`,
    topics: toStringArray(parsed.topics),
    unresolved: toStringArray(parsed.unresolved),
    agreedActions: toStringArray(parsed.agreedActions),
    developments: toStringArray(parsed.developments),
    memories: cleanMemories,
  };
}

function toStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim());
}

function extractStructuredFromTranscript(
  transcript: Array<{ speaker: 'therapist' | 'client'; content: string; turnIndex: number }>,
  clientName: string,
  sessionNumber: number
): ExtractedMemoryPayload {
  const therapistTurns = transcript.filter((t) => t.speaker === 'therapist');
  const clientTurns = transcript.filter((t) => t.speaker === 'client');

  const memories: ExtractedMemoryPayload['memories'] = [];
  const topics: string[] = [];
  const unresolved: string[] = [];
  const agreedActions: string[] = [];

  for (const turn of clientTurns.slice(-5)) {
    const trimmed = turn.content.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (lower.includes('try') || lower.includes('will ') || lower.includes("i'll")) {
      memories.push({
        memoryType: 'client_intention',
        content: `${clientName} stated: "${trimmed.slice(0, 160)}"`,
        confidence: 'explicit',
      });
      agreedActions.push(trimmed.slice(0, 120));
    } else if (lower.includes('not sure') || lower.includes('hard to') || lower.includes('unclear')) {
      memories.push({
        memoryType: 'unresolved_topic',
        content: `${clientName} expressed uncertainty: "${trimmed.slice(0, 160)}"`,
        confidence: 'explicit',
      });
      unresolved.push(trimmed.slice(0, 100));
    } else {
      memories.push({
        memoryType: 'client_fact',
        content: `${clientName} shared: "${trimmed.slice(0, 160)}"`,
        confidence: 'explicit',
      });
    }
  }

  for (const turn of therapistTurns) {
    const lower = turn.content.toLowerCase();
    if (
      lower.includes('suggest') ||
      lower.includes('try ') ||
      lower.includes('notice when') ||
      lower.includes('reflect on') ||
      lower.includes('could you')
    ) {
      memories.push({
        memoryType: 'therapist_suggestion',
        content: `Therapist asked/suggested: "${turn.content.trim().slice(0, 160)}"`,
        confidence: 'explicit',
      });
    }
    if (lower.includes('family') || lower.includes('parents')) topics.push('Family expectations');
    if (lower.includes('stud') || lower.includes('academic') || lower.includes('motivat')) {
      topics.push('Academic motivation');
    }
    if (lower.includes('work') || lower.includes('team') || lower.includes('promot')) {
      topics.push('Work & leadership transition');
    }
    if (lower.includes('feel') || lower.includes('emotion')) topics.push('Emotional experience');
  }

  const uniqueTopics = Array.from(new Set(topics));
  const summaryText = `Session ${sessionNumber} with ${clientName} (${transcript.length} turns). ${
    uniqueTopics.length > 0
      ? `Areas touched on: ${uniqueTopics.join(', ')}.`
      : 'Initial conversation recorded in transcript.'
  }`;

  return {
    summaryText,
    topics: uniqueTopics,
    unresolved: Array.from(new Set(unresolved)),
    agreedActions: Array.from(new Set(agreedActions)),
    developments: [],
    memories: memories.slice(0, 8),
  };
}
