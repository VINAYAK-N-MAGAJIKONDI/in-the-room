import { describe, expect, it } from 'vitest';
import { CLIENTS } from '../shared/clients';
import {
  COMPETENCY_FRAMEWORK,
  aggregateTherapistPerformance,
  type EvaluatedSessionInput,
} from '../shared/competencies';
import type { TherapistProfile } from '../shared/types';
import {
  AI_GATEWAY_CHAT_MODEL,
  GatewayConfigError,
  streamTextSessionReply,
} from '../worker/aiGateway';
import {
  canAccessSessionRecord,
  canAccessTherapistRecord,
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../worker/auth';
import { TEXT_MAX_DURATION_SECONDS, VOICE_MAX_DURATION_SECONDS } from '../worker/index';
import type { Env } from '../worker/types';

const mockEnv = {
  DB: {} as D1Database,
  ASSETS: {} as Fetcher,
  SESSION_SECRET: 'test-secret-for-unit-tests-only',
} as Env;

describe('Authentication & Signed Session Tokens', () => {
  it('hashes and verifies passwords with PBKDF2', async () => {
    const hash = await hashPassword('SecurePass123!');
    expect(await verifyPassword('SecurePass123!', hash)).toBe(true);
    expect(await verifyPassword('WrongPass123!', hash)).toBe(false);
  });

  it('signs and verifies HMAC tokens and rejects tampered tokens', async () => {
    const token = await signSessionToken('user-1', 'supervisor', mockEnv, 3600);
    const payload = await verifySessionToken(token, mockEnv);
    expect(payload?.sub).toBe('user-1');
    expect(payload?.role).toBe('supervisor');

    const tampered = `${token.slice(0, -4)}xxxx`;
    expect(await verifySessionToken(tampered, mockEnv)).toBeNull();
  });

  it('rejects expired session tokens', async () => {
    const token = await signSessionToken('user-1', 'therapist', mockEnv, -10);
    expect(await verifySessionToken(token, mockEnv)).toBeNull();
  });
});

describe('Role-Based Access Control & Therapist Isolation', () => {
  const admin: TherapistProfile = {
    id: 'admin-1',
    email: 'admin@cairn.org',
    name: 'Admin',
    role: 'admin',
    status: 'active',
    pictureUrl: null,
    trainingLevel: null,
    focusArea: null,
    authProvider: 'profile',
  };
  const supervisor: TherapistProfile = {
    ...admin,
    id: 'sup-1',
    role: 'supervisor',
  };
  const therapistA: TherapistProfile = {
    ...admin,
    id: 'ther-a',
    role: 'therapist',
  };
  const therapistB: TherapistProfile = {
    ...admin,
    id: 'ther-b',
    role: 'therapist',
  };

  function makeAssignmentDb(assignedTherapistId: string): D1Database {
    return {
      prepare: () => ({
        bind: (supId: string, therId: string) => ({
          first: async () =>
            supId === 'sup-1' && therId === assignedTherapistId ? { id: 'assign-1' } : null,
        }),
      }),
    } as unknown as D1Database;
  }

  it('enforces supervisor-to-therapist assignment and therapist isolation', async () => {
    const db = makeAssignmentDb('ther-a');

    // Admin has access to all
    expect(await canAccessTherapistRecord(db, admin, 'ther-b')).toBe(true);
    // Supervisor only accesses assigned therapist A, not B
    expect(await canAccessTherapistRecord(db, supervisor, 'ther-a')).toBe(true);
    expect(await canAccessTherapistRecord(db, supervisor, 'ther-b')).toBe(false);
    // Therapist A cannot access Therapist B
    expect(await canAccessTherapistRecord(db, therapistA, 'ther-a')).toBe(true);
    expect(await canAccessTherapistRecord(db, therapistA, 'ther-b')).toBe(false);
    expect(await canAccessTherapistRecord(db, therapistB, 'ther-a')).toBe(false);
  });

  it('enforces session ownership and supervisor assignment on session records', async () => {
    const db = makeAssignmentDb('ther-a');
    const sessionA = { workspace_id: 'ther-a', therapist_id: 'ther-a' };
    const sessionB = { workspace_id: 'ther-b', therapist_id: 'ther-b' };

    expect(await canAccessSessionRecord(db, supervisor, sessionA)).toBe(true);
    expect(await canAccessSessionRecord(db, supervisor, sessionB)).toBe(false);
    expect(await canAccessSessionRecord(db, therapistA, sessionB)).toBe(false);
    expect(await canAccessSessionRecord(db, admin, sessionB)).toBe(true);
  });
});

describe('12-Competency Performance Aggregation', () => {
  it('returns provisional score with baseline damping when < 5 sessions exist', () => {
    const singleSession: EvaluatedSessionInput[] = [
      {
        sessionId: 's-1',
        modality: 'voice',
        overallScore: 90,
        createdAt: '2026-12-01T10:00:00Z',
        competencies: COMPETENCY_FRAMEWORK.map((c) => ({ key: c.key, score: 90 })),
      },
    ];
    const agg = aggregateTherapistPerformance(singleSession);
    expect(agg.isProvisional).toBe(true);
    expect(agg.evaluatedSessionCount).toBe(1);
    expect(agg.rawWeightedScore).toBe(90);
    // 65 * 0.8 + 90 * 0.2 = 70
    expect(agg.overallScore).toBe(70);
    expect(agg.voiceScore).toBe(90);
    expect(agg.textScore).toBeNull();
  });

  it('produces established score and modality breakdown across >= 5 sessions', () => {
    const sessions: EvaluatedSessionInput[] = [0, 1, 2, 3, 4].map((i) => ({
      sessionId: `s-${i}`,
      modality: i % 2 === 0 ? 'voice' : 'text',
      overallScore: 60 + i * 8,
      createdAt: `2026-12-0${i + 1}T10:00:00Z`,
      competencies: COMPETENCY_FRAMEWORK.map((c) => ({ key: c.key, score: 60 + i * 8 })),
    }));
    const agg = aggregateTherapistPerformance(sessions);
    expect(agg.isProvisional).toBe(false);
    expect(agg.evaluatedSessionCount).toBe(5);
    expect(agg.overallScore).toBe(agg.rawWeightedScore);
    expect(agg.voiceScore).not.toBeNull();
    expect(agg.textScore).not.toBeNull();
    expect(agg.competencies[0].trend).toBe('improving');
  });
});

describe('Vercel AI Gateway & Session Limits', () => {
  it('locks text chat model to nvidia/nemotron-3.5-lightning-free and errors clearly when key missing', () => {
    expect(AI_GATEWAY_CHAT_MODEL).toBe('nvidia/nemotron-3.5-lightning-free');
    expect(() =>
      streamTextSessionReply(undefined, 'system', [{ speaker: 'therapist', content: 'Hi' }])
    ).toThrow(GatewayConfigError);
  });

  it('enforces hard 60-minute limit on voice sessions', () => {
    expect(VOICE_MAX_DURATION_SECONDS).toBe(3600);
    expect(TEXT_MAX_DURATION_SECONDS).toBe(5400);
  });

  it('enforces 4 voice-only personas and 2 text-only personas (Tara and Rohan)', () => {
    expect(Object.keys(CLIENTS)).toEqual(['anonymous', 'maya', 'kabir', 'liam', 'tara', 'rohan']);
    expect(CLIENTS.anonymous.preferredModality).toBe('voice');
    expect(CLIENTS.maya.preferredModality).toBe('voice');
    expect(CLIENTS.kabir.preferredModality).toBe('voice');
    expect(CLIENTS.liam.preferredModality).toBe('voice');
    expect(CLIENTS.tara.preferredModality).toBe('text');
    expect(CLIENTS.rohan.preferredModality).toBe('text');
  });
});
