import type {
  AccountStatus,
  AdminSupervisorRow,
  AdminTherapistRow,
  AppNotification,
  AuditLogEntry,
  ClientMemoryItem,
  ClientProfile,
  ClientSummaryCard,
  LatencySummary,
  PerceptionAttempt,
  PerceptionExercise,
  PerceptionInterpretation,
  PublicAppConfig,
  SessionDetail,
  SessionMemoryLoad,
  SessionMode,
  SessionModality,
  SessionRecord,
  SessionSummary,
  TherapistPerformanceData,
  TherapistProfile,
  TranscriptMessage,
  UserRole,
} from '../../shared/types';
import { getWorkspaceId } from './workspace';

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-Workspace-Id', getWorkspaceId());
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...options,
    credentials: 'include',
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function fetchAppConfig(): Promise<PublicAppConfig & { hasAdminAccount?: boolean }> {
  return apiFetch<PublicAppConfig & { hasAdminAccount?: boolean }>('/api/config');
}

export function fetchCurrentUser(): Promise<{ user: TherapistProfile | null; workspaceId?: string }> {
  return apiFetch<{ user: TherapistProfile | null; workspaceId?: string }>('/api/auth/me');
}

export function logoutUser(): Promise<{ ok: boolean }> {
  return apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
}

export function bootstrapAdmin(payload: {
  name: string;
  email: string;
  password: string;
}): Promise<{ therapist: TherapistProfile; workspaceId: string }> {
  return apiFetch<{ therapist: TherapistProfile; workspaceId: string }>('/api/auth/bootstrap-admin', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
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

export function createSession(
  clientId: string,
  mode: SessionMode,
  therapistId?: string,
  objectives?: string[]
): Promise<{
  session: SessionRecord;
  context: {
    systemPrompt: string;
    firstMessage: string;
    loadedMemoryCount: number;
    loadedSummaryCount: number;
    voice: { provider: string; voiceId: string };
  };
}> {
  return apiFetch('/api/sessions', {
    method: 'POST',
    body: JSON.stringify({ clientId, mode, therapistId, objectives }),
  });
}

export function appendTranscriptMessage(
  sessionId: string,
  speaker: 'therapist' | 'client',
  content: string,
  turnIndex: number
): Promise<{ message: TranscriptMessage }> {
  return apiFetch(`/api/sessions/${encodeURIComponent(sessionId)}/messages`, {
    method: 'POST',
    body: JSON.stringify({ speaker, content, turnIndex }),
  });
}

/**
 * Streams a text-session message via Server-Sent Events (Vercel AI Gateway).
 */
export async function streamTextChat(
  sessionId: string,
  content: string,
  clientMessageId: string,
  callbacks: {
    onTherapistSaved?: (msg: TranscriptMessage) => void;
    onDelta?: (text: string) => void;
    onDone?: (clientMsg: TranscriptMessage) => void;
    onError?: (error: string) => void;
  },
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/chat`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Workspace-Id': getWorkspaceId(),
    },
    body: JSON.stringify({ content, clientMessageId }),
    signal,
  });

  if (!res.ok || !res.body) {
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData.error || `Chat request failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const jsonStr = trimmed.slice(5).trim();
      if (!jsonStr) continue;
      try {
        const evt = JSON.parse(jsonStr) as {
          type?: string;
          text?: string;
          error?: string;
          message?: TranscriptMessage;
          clientMessage?: TranscriptMessage;
        };
        if (evt.type === 'therapist_saved' && evt.message) {
          callbacks.onTherapistSaved?.(evt.message);
        } else if (evt.type === 'delta' && typeof evt.text === 'string') {
          callbacks.onDelta?.(evt.text);
        } else if (evt.type === 'done' && evt.clientMessage) {
          callbacks.onDone?.(evt.clientMessage);
        } else if (evt.type === 'error') {
          callbacks.onError?.(evt.error || 'Chat streaming error.');
        }
      } catch {
        // ignore malformed partial frames
      }
    }
  }
}

export function endSession(
  sessionId: string,
  durationSeconds: number,
  latencyMetrics: LatencySummary | null,
  terminatedReason?: string | null
): Promise<{ ok: boolean; endedAt: string; durationSeconds: number; lifecycleStatus?: string }> {
  return apiFetch(`/api/sessions/${encodeURIComponent(sessionId)}/end`, {
    method: 'POST',
    body: JSON.stringify({ durationSeconds, latencyMetrics, terminatedReason }),
  });
}

export function processSessionMemory(
  sessionId: string
): Promise<{ status: string; summaryId?: string; memoryCount?: number }> {
  return apiFetch(`/api/sessions/${encodeURIComponent(sessionId)}/process-memory`, {
    method: 'POST',
  });
}

export function fetchSessionDetail(sessionId: string): Promise<{ session: SessionDetail }> {
  return apiFetch(`/api/sessions/${encodeURIComponent(sessionId)}`);
}

export function fetchMySessions(): Promise<{
  sessions: Array<
    SessionRecord & {
      clientName: string;
      overallScore: number | null;
      acknowledgedAt: string | null;
    }
  >;
}> {
  return apiFetch('/api/therapists/me/sessions');
}

export function fetchMyPerformance(filters?: {
  modality?: string;
  clientId?: string;
  days?: number;
}): Promise<TherapistPerformanceData> {
  const params = new URLSearchParams();
  if (filters?.modality) params.set('modality', filters.modality);
  if (filters?.clientId) params.set('clientId', filters.clientId);
  if (filters?.days) params.set('days', String(filters.days));
  const qs = params.toString();
  return apiFetch(`/api/therapists/me/performance${qs ? `?${qs}` : ''}`);
}

export function acknowledgeReview(reviewId: string): Promise<{ ok: boolean; acknowledgedAt: string }> {
  return apiFetch(`/api/reviews/${encodeURIComponent(reviewId)}/acknowledge`, {
    method: 'POST',
  });
}

export function fetchNotifications(): Promise<{
  notifications: AppNotification[];
  unreadCount: number;
}> {
  return apiFetch('/api/notifications');
}

export function markNotificationsRead(id?: string): Promise<{ ok: boolean }> {
  return apiFetch('/api/notifications/read', {
    method: 'POST',
    body: JSON.stringify({ id }),
  });
}

// Message Perception Lab
export function fetchPerceptionExercises(): Promise<{
  modelId: string;
  exercises: PerceptionExercise[];
  attempts: PerceptionAttempt[];
}> {
  return apiFetch('/api/perception/exercises');
}

export function analyseMessagePerception(payload: {
  messageText: string;
  clientIds: string[];
  predictedInterpretation?: string;
  exerciseId?: string | null;
  saveAttempt?: boolean;
}): Promise<{
  modelId: string;
  disclaimer: string;
  interpretations: PerceptionInterpretation[];
  learningFeedback: string;
  attemptId: string | null;
}> {
  return apiFetch('/api/perception/analyse', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// Supervisor APIs
export interface SupervisorOverviewResponse {
  metrics: {
    assignedTherapists: number;
    teamCompletedSessions: number;
    awaitingReview: number;
    improvingCount: number;
    decliningCount: number;
  };
  therapists: Array<{
    therapist: TherapistProfile;
    overallScore: number | null;
    isProvisional: boolean;
    trend: 'improving' | 'declining' | 'steady' | 'insufficient_data';
    totalSessions: number;
    voiceSessions: number;
    textSessions: number;
    lastSessionAt: string | null;
    strongest: TherapistPerformanceData['summary']['strongest'];
    weakest: TherapistPerformanceData['summary']['weakest'];
    needsAttention: boolean;
  }>;
  recentSessions: Array<{
    id: string;
    therapistId: string;
    therapistName: string;
    clientId: string;
    clientName: string;
    sessionNumber: number;
    modality: SessionModality;
    startedAt: string;
    durationSeconds: number | null;
    supervisorReviewStatus: string;
    overallScore: number | null;
  }>;
  pendingFeedbackSessions: SupervisorOverviewResponse['recentSessions'];
}

export function fetchSupervisorOverview(): Promise<SupervisorOverviewResponse> {
  return apiFetch('/api/supervisor/overview');
}

export function fetchSupervisorTherapistDetail(therapistId: string): Promise<{
  performance: TherapistPerformanceData;
  sessions: Array<{
    id: string;
    clientId: string;
    clientName: string;
    sessionNumber: number;
    modality: SessionModality;
    status: string;
    lifecycleStatus: string;
    supervisorReviewStatus: string;
    startedAt: string;
    endedAt: string | null;
    durationSeconds: number | null;
    overallScore: number | null;
    acknowledgedAt: string | null;
  }>;
}> {
  return apiFetch(`/api/supervisor/therapists/${encodeURIComponent(therapistId)}`);
}

export function submitSupervisorReview(
  sessionId: string,
  payload: {
    status: 'in_progress' | 'completed';
    privateNotes?: string;
    overallFeedback: string;
    strengthsNotes?: string;
    improvementNotes?: string;
    recommendedScenario?: string;
    followUpAction?: string;
    competencyFeedback?: Array<{ competencyKey: string; note: string }>;
    highlightedExcerpts?: Array<{ turnIndex: number; quote: string; note: string }>;
  }
): Promise<{ ok: boolean; reviewId: string; status: string }> {
  return apiFetch(`/api/supervisor/sessions/${encodeURIComponent(sessionId)}/review`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// Admin APIs
export function fetchAdminOverview(): Promise<{
  metrics: {
    totalTherapists: number;
    totalSupervisors: number;
    activeUsers: number;
    totalSessions: number;
    voiceSessions: number;
    textSessions: number;
    completedSessions: number;
    avgDurationSeconds: number;
  };
  therapistsRequiringAttention: Array<{
    id: string;
    name: string;
    email: string | null;
    latestScore: number | null;
    completedCount: number;
    reason: string;
  }>;
  recentActivity: Array<{
    id: string;
    clientId: string;
    sessionNumber: number;
    modality: SessionModality;
    status: string;
    lifecycleStatus: string;
    startedAt: string;
    durationSeconds: number | null;
    therapistId: string | null;
    therapistName: string;
  }>;
}> {
  return apiFetch('/api/admin/overview');
}

export function fetchAdminUsers(): Promise<{
  therapists: AdminTherapistRow[];
  supervisors: AdminSupervisorRow[];
  admins: TherapistProfile[];
}> {
  return apiFetch('/api/admin/users');
}

export function createAdminUser(payload: {
  name: string;
  email: string;
  password?: string;
  role: UserRole;
  status?: AccountStatus;
  trainingLevel?: string;
  focusArea?: string;
  supervisorId?: string;
}): Promise<{ user: TherapistProfile }> {
  return apiFetch('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateAdminUser(
  userId: string,
  payload: {
    name?: string;
    role?: UserRole;
    status?: AccountStatus;
    trainingLevel?: string;
    focusArea?: string;
  }
): Promise<{ user: TherapistProfile }> {
  return apiFetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function assignSupervisor(
  therapistId: string,
  supervisorId: string | null
): Promise<{ ok: boolean }> {
  return apiFetch('/api/admin/assignments', {
    method: 'POST',
    body: JSON.stringify({ therapistId, supervisorId }),
  });
}

export function fetchAdminSessions(modality?: string): Promise<{
  sessions: Array<{
    id: string;
    clientId: string;
    therapistId: string;
    therapistName: string;
    sessionNumber: number;
    modality: SessionModality;
    status: string;
    lifecycleStatus: string;
    supervisorReviewStatus: string;
    startedAt: string;
    endedAt: string | null;
    durationSeconds: number | null;
    overallScore: number | null;
  }>;
}> {
  const qs = modality ? `?modality=${encodeURIComponent(modality)}` : '';
  return apiFetch(`/api/admin/sessions${qs}`);
}

export function fetchAdminClients(): Promise<{
  clients: Array<{
    id: string;
    name: string;
    age: number;
    location: string;
    occupation: string;
    preferredModality: string;
    difficultyLevel: string;
    isActive: boolean;
  }>;
}> {
  return apiFetch('/api/admin/clients');
}

export function updateAdminClient(
  clientId: string,
  payload: { difficultyLevel?: string; preferredModality?: string; isActive?: boolean }
): Promise<{ ok: boolean }> {
  return apiFetch(`/api/admin/clients/${encodeURIComponent(clientId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function fetchAuditLogs(): Promise<{ logs: AuditLogEntry[] }> {
  return apiFetch('/api/admin/audit-logs');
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
  return apiFetch('/api/workspace', { method: 'DELETE' });
}
