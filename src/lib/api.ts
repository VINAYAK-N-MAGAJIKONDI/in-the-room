import type {
  ClientMemoryItem,
  ClientProfile,
  ClientSummaryCard,
  LatencySummary,
  PublicAppConfig,
  SessionDetail,
  SessionMemoryLoad,
  SessionMode,
  SessionRecord,
  SessionSummary,
  TherapistProfile,
  TranscriptMessage,
} from '../../shared/types';
import { getWorkspaceId } from './workspace';

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-Workspace-Id', getWorkspaceId());
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function fetchAppConfig(): Promise<PublicAppConfig> {
  return apiFetch<PublicAppConfig>('/api/config');
}

export function signInWithGoogle(
  credential: string
): Promise<{ therapist: TherapistProfile; workspaceId: string }> {
  return apiFetch<{ therapist: TherapistProfile; workspaceId: string }>('/api/auth/google', {
    method: 'POST',
    body: JSON.stringify({ credential }),
  });
}

export function registerTherapist(payload: {
  name: string;
  email: string;
  password: string;
  trainingLevel?: string;
  focusArea?: string;
}): Promise<{ therapist: TherapistProfile; workspaceId: string }> {
  return apiFetch<{ therapist: TherapistProfile; workspaceId: string }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loginTherapist(payload: {
  email: string;
  password: string;
}): Promise<{ therapist: TherapistProfile; workspaceId: string }> {
  return apiFetch<{ therapist: TherapistProfile; workspaceId: string }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function signInWithProfile(payload: {
  name: string;
  email?: string;
  trainingLevel?: string;
  focusArea?: string;
}): Promise<{ therapist: TherapistProfile; workspaceId: string }> {
  return apiFetch<{ therapist: TherapistProfile; workspaceId: string }>('/api/auth/profile', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchClients(): Promise<{ clients: ClientSummaryCard[] }> {
  return apiFetch<{ clients: ClientSummaryCard[] }>('/api/clients');
}

export function fetchClientDetail(
  clientId: string
): Promise<{ client: ClientProfile; sessions: SessionRecord[] }> {
  return apiFetch<{ client: ClientProfile; sessions: SessionRecord[] }>(
    `/api/clients/${encodeURIComponent(clientId)}`
  );
}

export interface StartSessionResponse {
  session: SessionRecord;
  context: {
    systemPrompt: string;
    firstMessage: string;
    loadedMemoryCount: number;
    loadedSummaryCount: number;
    voice: { provider: string; voiceId: string };
  };
}

export function createSession(
  clientId: string,
  mode: SessionMode,
  therapistId?: string
): Promise<StartSessionResponse> {
  return apiFetch<StartSessionResponse>('/api/sessions', {
    method: 'POST',
    body: JSON.stringify({ clientId, mode, therapistId }),
  });
}

export function appendTranscriptMessage(
  sessionId: string,
  speaker: 'therapist' | 'client',
  content: string,
  turnIndex?: number
): Promise<{ message: TranscriptMessage }> {
  return apiFetch<{ message: TranscriptMessage }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({ speaker, content, turnIndex }),
    }
  );
}

export function requestDeepgramTts(
  sessionId: string,
  text: string
): Promise<{ audioBase64: string }> {
  return apiFetch<{ audioBase64: string }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/deepgram-tts`,
    {
      method: 'POST',
      body: JSON.stringify({ text }),
    }
  );
}

export async function sendDeepgramAudioTurn(
  sessionId: string,
  audioBlob: Blob
): Promise<{
  empty: boolean;
  therapistMessage?: TranscriptMessage;
  clientMessage?: TranscriptMessage;
  audioBase64?: string;
}> {
  const form = new FormData();
  form.append('audio', audioBlob, 'turn.webm');
  const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/deepgram-turn`, {
    method: 'POST',
    headers: { 'X-Workspace-Id': getWorkspaceId() },
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data;
}

export function endSession(
  sessionId: string,
  durationSeconds: number,
  latencyMetrics: LatencySummary | null
): Promise<{ ok: boolean }> {
  return apiFetch<{ ok: boolean }>(`/api/sessions/${encodeURIComponent(sessionId)}/end`, {
    method: 'POST',
    body: JSON.stringify({ durationSeconds, latencyMetrics }),
  });
}

export function processSessionMemory(
  sessionId: string
): Promise<{ status: string; memoryCount?: number; error?: string }> {
  return apiFetch<{ status: string; memoryCount?: number; error?: string }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/process-memory`,
    { method: 'POST' }
  );
}

export function fetchSessionDetail(sessionId: string): Promise<{ session: SessionDetail }> {
  return apiFetch<{ session: SessionDetail }>(`/api/sessions/${encodeURIComponent(sessionId)}`);
}

export function fetchInspectorData(clientId: string): Promise<{
  sessions: SessionRecord[];
  memories: ClientMemoryItem[];
  summaries: SessionSummary[];
  memoryLoads: SessionMemoryLoad[];
}> {
  return apiFetch(`/api/inspector/${encodeURIComponent(clientId)}`);
}

export function deleteWorkspaceData(): Promise<{ ok: boolean }> {
  return apiFetch<{ ok: boolean }>('/api/workspace', { method: 'DELETE' });
}
