import { describe, expect, it } from 'vitest';
import { CLIENTS } from '../shared/clients';
import { summarizeLatency } from '../src/lib/latency';
import { buildSessionContext, extractSessionMemory } from '../worker/memory';
import type { Env } from '../worker/types';

describe('summarizeLatency', () => {
  it('returns null when there are no samples', () => {
    expect(summarizeLatency([])).toBeNull();
  });

  it('omits aggregate stats when fewer than 2 voice-to-voice samples exist', () => {
    const res = summarizeLatency([{ turnIndex: 1, voiceToVoiceMs: 850, source: 'browser' }]);
    expect(res).not.toBeNull();
    expect(res?.sampleCount).toBe(1);
    expect(res?.avgVoiceToVoiceMs).toBeNull();
    expect(res?.medianVoiceToVoiceMs).toBeNull();
    expect(res?.p90VoiceToVoiceMs).toBeNull();
  });

  it('computes accurate avg, median, and p90 when >= 2 samples exist', () => {
    const res = summarizeLatency([
      { turnIndex: 1, voiceToVoiceMs: 600, source: 'vapi' },
      { turnIndex: 2, voiceToVoiceMs: 800, source: 'vapi' },
      { turnIndex: 3, voiceToVoiceMs: 1000, source: 'vapi' },
      { turnIndex: 4, voiceToVoiceMs: 1200, source: 'vapi' },
    ]);
    expect(res?.avgVoiceToVoiceMs).toBe(900);
    expect(res?.medianVoiceToVoiceMs).toBe(900);
    expect(res?.p90VoiceToVoiceMs).toBe(1200);
  });
});

describe('extractSessionMemory (offline fallback)', () => {
  it('extracts grounded memories without inventing therapist suggestions', async () => {
    const env = { DB: {} as D1Database, ASSETS: {} as Fetcher } as Env;
    const transcript = [
      {
        speaker: 'therapist' as const,
        content: 'What has been going on with your studies recently?',
        turnIndex: 0,
      },
      {
        speaker: 'client' as const,
        content: "I sit down to read and just lose focus. I'm not sure why.",
        turnIndex: 1,
      },
    ];

    const result = await extractSessionMemory(env, transcript, CLIENTS.maya, 1);
    expect(result.memories.length).toBeGreaterThan(0);
    const hasFabricatedSuggestion = result.memories.some(
      (m) => m.memoryType === 'therapist_suggestion'
    );
    expect(hasFabricatedSuggestion).toBe(false);
  });

  it('captures explicit therapist suggestions when actually spoken', async () => {
    const env = { DB: {} as D1Database, ASSETS: {} as Fetcher } as Env;
    const transcript = [
      {
        speaker: 'therapist' as const,
        content: 'Could you try noticing when the academic pressure feels strongest this week?',
        turnIndex: 0,
      },
      {
        speaker: 'client' as const,
        content: "Okay, I'll try paying attention to that before my seminar.",
        turnIndex: 1,
      },
    ];

    const result = await extractSessionMemory(env, transcript, CLIENTS.maya, 1);
    expect(result.memories.some((m) => m.memoryType === 'therapist_suggestion')).toBe(true);
    expect(result.memories.some((m) => m.memoryType === 'client_intention')).toBe(true);
  });
});

describe('buildSessionContext', () => {
  it('queries strictly by workspace_id and client_id and separates background from memory', async () => {
    const boundCalls: Array<{ sql: string; args: unknown[] }> = [];
    const mockDb = {
      prepare: (sql: string) => ({
        bind: (...args: unknown[]) => {
          boundCalls.push({ sql, args });
          return {
            all: async () => {
              if (sql.includes('session_summaries')) {
                return {
                  results: [
                    {
                      id: 'sum-1',
                      session_id: 'sess-1',
                      summary_text: 'Meghna discussed losing focus on seminar readings.',
                      topics_json: '["Academic motivation"]',
                      unresolved_json: '[]',
                      agreed_actions_json: '[]',
                      developments_json: '[]',
                      created_at: '2026-11-28T00:00:00Z',
                      session_number: 1,
                    },
                  ],
                };
              }
              return {
                results: [
                  {
                    id: 'mem-1',
                    source_session_id: 'sess-1',
                    source_session_number: 1,
                    memory_type: 'client_fact',
                    content: 'Struggles to focus on seminar PDFs after ten minutes.',
                    confidence: 'explicit',
                    is_resolved: 0,
                    created_at: '2026-11-28T00:00:00Z',
                  },
                ],
              };
            },
          };
        },
      }),
    } as unknown as D1Database;

    const ctx = await buildSessionContext(mockDb, 'ws-123', CLIENTS.maya, 2);

    expect(boundCalls.length).toBe(2);
    expect(boundCalls[0].args).toEqual(['ws-123', 'maya']);
    expect(boundCalls[1].args).toEqual(['ws-123', 'maya']);
    expect(ctx.loadedMemoryIds).toEqual(['mem-1']);
    expect(ctx.loadedSummaryIds).toEqual(['sum-1']);
    expect(ctx.systemPrompt).toContain('A. CHARACTER BACKGROUND');
    expect(ctx.systemPrompt).toContain('B. ACTUAL SESSION MEMORY');
    expect(ctx.systemPrompt).toContain('Session 1 | client_fact | explicit');
  });
});
