import { Hono } from 'hono';
import { CLIENTS, CLIENT_LIST, getPublicClientProfile } from '../shared/clients';
import type {
  AiEvaluation,
  ClientMemoryItem,
  ClientSummaryCard,
  CompetencyScoreDetail,
  LatencySummary,
  SessionDetail,
  SessionLifecycleStatus,
  SessionMode,
  SessionModality,
  SessionRecord,
  SessionScorecard,
  SessionSummary,
  SupervisorFeedbackEntry,
  SupervisorReview,
  TherapistProfile,
  TranscriptMessage,
} from '../shared/types';
import {
  AI_GATEWAY_CHAT_MODEL,
  GatewayConfigError,
  streamTextSessionReply,
} from './aiGateway';
import {
  buildClearCookieHeader,
  buildSessionCookieHeader,
  canAccessSessionRecord,
  createNotification,
  deterministicUuidFromKey,
  hashPassword,
  mapUserRow,
  recordAuditLog,
  resolveAuthenticatedUser,
  signSessionToken,
  verifyPassword,
} from './auth';
import { synthesizeFluxWithDeepgram, transcribeWithDeepgram } from './deepgram';
import {
  generateStructuredEvaluation,
  getTherapistPerformanceData,
  saveEvaluationAndUpdatePerformance,
} from './evaluation';
import { generateClientReplyWithGemini, generateScorecardWithGemini } from './gemini';
import { buildSessionContext, extractSessionMemory } from './memory';
import { adminRoutes } from './routes/admin';
import { perceptionRoutes } from './routes/perception';
import { supervisorRoutes } from './routes/supervisor';
import type { Env } from './types';

export const VOICE_MAX_DURATION_SECONDS = 3600; // Hard 60-minute limit
export const TEXT_MAX_DURATION_SECONDS = 5400; // 90-minute default for text sessions

type AppVariables = {
  workspaceId: string;
  user: TherapistProfile | null;
};

const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function ensureClientsSeeded(db: D1Database): Promise<void> {
  const now = new Date().toISOString();
  for (const client of CLIENT_LIST) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO clients (
           id, name, age, location, occupation, presenting_concern, profile_json,
           communication_style, preferred_modality, difficulty_level, is_active, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
      )
      .bind(
        client.id,
        client.name,
        client.age,
        client.location,
        client.occupation,
        client.presentingConcern,
        JSON.stringify(getPublicClientProfile(client)),
        client.communicationStyle,
        client.preferredModality,
        client.difficultyLevel,
        now
      )
      .run();
  }
}

function isHttpsRequest(c: { req: { url: string; header: (name: string) => string | undefined } }): boolean {
  return c.req.url.startsWith('https://') || c.req.header('x-forwarded-proto') === 'https';
}

// Security headers & CORS
app.use('/api/*', async (c, next) => {
  const origin = c.req.header('Origin');
  const allowedOrigin = c.env.APP_ORIGIN?.trim();
  if (c.req.method === 'OPTIONS') {
    const res = new Response(null, { status: 204 });
    if (origin && (!allowedOrigin || origin === allowedOrigin)) {
      res.headers.set('Access-Control-Allow-Origin', origin);
      res.headers.set('Access-Control-Allow-Credentials', 'true');
      res.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Workspace-Id');
      res.headers.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    }
    return res;
  }

  await next();
  if (c.res.status !== 101) {
    c.res.headers.set('X-Content-Type-Options', 'nosniff');
    c.res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    c.res.headers.set('X-Frame-Options', 'DENY');
    if (origin && (!allowedOrigin || origin === allowedOrigin)) {
      c.res.headers.set('Access-Control-Allow-Origin', origin);
      c.res.headers.set('Access-Control-Allow-Credentials', 'true');
    }
  }
});

// Auth & workspace resolution middleware
app.use('/api/*', async (c, next) => {
  const user = await resolveAuthenticatedUser(c);
  c.set('user', user);

  const p = c.req.path;
  if (p === '/api/config' || p === '/api/health' || p.startsWith('/api/auth/')) {
    if (user) c.set('workspaceId', user.id);
    return next();
  }

  const headerWs = (
    c.req.header('X-Workspace-Id') ||
    c.req.query('workspaceId') ||
    ''
  ).trim();
  const workspaceId = user ? user.id : headerWs;

  if (!workspaceId || !UUID_RE.test(workspaceId)) {
    return c.json({ error: 'Valid session or X-Workspace-Id header (UUID) is required.' }, 401);
  }

  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO workspaces (id, created_at, last_seen_at)
     VALUES (?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET last_seen_at = excluded.last_seen_at`
  )
    .bind(workspaceId, now, now)
    .run();

  c.set('workspaceId', workspaceId);
  return next();
});

app.get('/api/health', (c) => {
  return c.json({ ok: true, timestamp: new Date().toISOString() });
});

app.get('/api/config', async (c) => {
  const adminRow = await c.env.DB.prepare(
    `SELECT id FROM therapists WHERE role = 'admin' LIMIT 1`
  ).first<{ id: string }>();

  return c.json({
    deepgramConfigured: Boolean(c.env.DEEPGRAM_API_KEY?.trim()),
    aiGatewayConfigured: Boolean(c.env.AI_GATEWAY_API_KEY?.trim()),
    chatModelId: AI_GATEWAY_CHAT_MODEL,
    googleClientId: c.env.GOOGLE_CLIENT_ID?.trim() || null,
    geminiConfigured: Boolean(c.env.GEMINI_API_KEY?.trim()),
    voiceMaxDurationSeconds: VOICE_MAX_DURATION_SECONDS,
    textMaxDurationSeconds: TEXT_MAX_DURATION_SECONDS,
    hasAdminAccount: Boolean(adminRow),
    voices: Object.fromEntries(
      CLIENT_LIST.map((cl) => [
        cl.id,
        { provider: cl.voice.vapiProvider, voiceId: cl.voice.vapiVoiceId },
      ])
    ),
  });
});

// ============================================================================
// AUTHENTICATION ENDPOINTS (Signed HttpOnly Cookie + Bearer Token)
// ============================================================================

app.get('/api/auth/me', (c) => {
  const user = c.get('user');
  if (!user) return c.json({ user: null }, 200);
  return c.json({ user, workspaceId: user.id });
});

app.post('/api/auth/logout', (c) => {
  c.header('Set-Cookie', buildClearCookieHeader(isHttpsRequest(c)));
  return c.json({ ok: true });
});

app.post('/api/auth/bootstrap-admin', async (c) => {
  const existingAdmin = await c.env.DB.prepare(
    `SELECT id FROM therapists WHERE role = 'admin' LIMIT 1`
  ).first<{ id: string }>();
  if (existingAdmin) {
    return c.json({ error: 'Platform administrator already exists. Please sign in.' }, 409);
  }

  const body = (await c.req.json().catch(() => ({}))) as {
    name?: string;
    email?: string;
    password?: string;
  };
  const name = body.name?.trim() || 'Platform Administrator';
  const email = (body.email?.trim() || c.env.ADMIN_EMAIL?.trim() || '').toLowerCase();
  const password = body.password || c.env.ADMIN_PASSWORD || '';

  if (!email || password.length < 8) {
    return c.json(
      { error: 'Valid admin email and password (min 8 characters) are required.' },
      400
    );
  }

  const userId = await deterministicUuidFromKey(`email:${email}`);
  const passwordHash = await hashPassword(password);
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO workspaces (id, created_at, last_seen_at) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING`
  )
    .bind(userId, now, now)
    .run();

  await c.env.DB.prepare(
    `INSERT INTO therapists (
       id, email, name, training_level, focus_area, auth_provider, password_hash,
       role, status, created_at, last_login_at, updated_at
     ) VALUES (?, ?, ?, 'Platform Administrator', 'Cohort & platform governance', 'password', ?, 'admin', 'active', ?, ?, ?)`
  )
    .bind(userId, email, name, passwordHash, now, now, now)
    .run();

  await recordAuditLog(c.env.DB, { id: userId, role: 'admin' }, 'auth.bootstrap_admin', 'user', userId, {
    email,
  });

  const row = await c.env.DB.prepare(`SELECT * FROM therapists WHERE id = ?`)
    .bind(userId)
    .first<Record<string, unknown>>();
  const user = mapUserRow(row!);
  const token = await signSessionToken(user.id, user.role, c.env);
  c.header('Set-Cookie', buildSessionCookieHeader(token, isHttpsRequest(c)));

  return c.json({ therapist: user, workspaceId: user.id, token }, 201);
});

app.post('/api/auth/google', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    credential?: string;
    trainingLevel?: string;
    focusArea?: string;
  };
  if (!body.credential) {
    return c.json({ error: 'Google ID token credential is required.' }, 400);
  }

  const verifyRes = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(body.credential)}`
  );
  if (!verifyRes.ok) {
    return c.json({ error: 'Invalid Google credential.' }, 401);
  }

  const payload = (await verifyRes.json()) as {
    sub?: string;
    email?: string;
    name?: string;
    picture?: string;
    aud?: string;
  };

  if (c.env.GOOGLE_CLIENT_ID && payload.aud !== c.env.GOOGLE_CLIENT_ID) {
    return c.json({ error: 'Google token audience mismatch.' }, 401);
  }
  if (!payload.sub || !payload.email) {
    return c.json({ error: 'Google token missing subject or email.' }, 401);
  }

  const therapistId = await deterministicUuidFromKey(`google:${payload.sub}`);
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO therapists (id, email, name, picture_url, training_level, focus_area, auth_provider, role, status, created_at, last_login_at)
     VALUES (?, ?, ?, ?, ?, ?, 'google', 'therapist', 'active', ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       picture_url = excluded.picture_url,
       last_login_at = excluded.last_login_at`
  )
    .bind(
      therapistId,
      payload.email,
      payload.name || payload.email.split('@')[0],
      payload.picture || null,
      body.trainingLevel || 'Early-career trainee',
      body.focusArea || 'General counselling practice',
      now,
      now
    )
    .run();

  const row = await c.env.DB.prepare(`SELECT * FROM therapists WHERE id = ?`)
    .bind(therapistId)
    .first<Record<string, unknown>>();
  const user = mapUserRow(row!);
  if (user.status === 'inactive') {
    return c.json({ error: 'This account has been deactivated. Contact your administrator.' }, 403);
  }

  const token = await signSessionToken(user.id, user.role, c.env);
  c.header('Set-Cookie', buildSessionCookieHeader(token, isHttpsRequest(c)));

  return c.json({ therapist: user, workspaceId: user.id, token });
});

app.post('/api/auth/register', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    name?: string;
    email?: string;
    password?: string;
    trainingLevel?: string;
    focusArea?: string;
  };

  const name = body.name?.trim();
  const email = body.email?.trim().toLowerCase();
  const password = body.password || '';

  if (
    !name ||
    name.length > 120 ||
    !email ||
    email.length > 254 ||
    password.length < 6 ||
    password.length > 128
  ) {
    return c.json(
      { error: 'Name, valid email, and a password between 6 and 128 characters are required.' },
      400
    );
  }

  const existing = await c.env.DB.prepare(`SELECT id FROM therapists WHERE email = ?`)
    .bind(email)
    .first<{ id: string }>();

  if (existing) {
    return c.json({ error: 'An account with this email already exists. Please sign in.' }, 409);
  }

  const therapistId = await deterministicUuidFromKey(`email:${email}`);
  const passwordHash = await hashPassword(password);
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO workspaces (id, created_at, last_seen_at) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING`
  )
    .bind(therapistId, now, now)
    .run();

  await c.env.DB.prepare(
    `INSERT INTO therapists (id, email, name, picture_url, training_level, focus_area, auth_provider, password_hash, role, status, created_at, last_login_at)
     VALUES (?, ?, ?, NULL, ?, ?, 'password', ?, 'therapist', 'active', ?, ?)`
  )
    .bind(
      therapistId,
      email,
      name,
      body.trainingLevel?.trim() || 'Early-career trainee',
      body.focusArea?.trim() || 'Active listening & continuity',
      passwordHash,
      now,
      now
    )
    .run();

  const row = await c.env.DB.prepare(`SELECT * FROM therapists WHERE id = ?`)
    .bind(therapistId)
    .first<Record<string, unknown>>();
  const user = mapUserRow(row!);
  const token = await signSessionToken(user.id, user.role, c.env);
  c.header('Set-Cookie', buildSessionCookieHeader(token, isHttpsRequest(c)));

  return c.json({ therapist: user, workspaceId: user.id, token });
});

app.post('/api/auth/login', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    email?: string;
    password?: string;
  };

  const email = body.email?.trim().toLowerCase();
  const password = body.password || '';

  if (!email || !password) {
    return c.json({ error: 'Email and password are required.' }, 400);
  }

  const row = await c.env.DB.prepare(`SELECT * FROM therapists WHERE email = ?`)
    .bind(email)
    .first<Record<string, unknown>>();

  if (!row || !row.password_hash) {
    return c.json({ error: 'Invalid email or password.' }, 401);
  }

  const valid = await verifyPassword(password, String(row.password_hash));
  if (!valid) {
    return c.json({ error: 'Invalid email or password.' }, 401);
  }

  const user = mapUserRow(row);
  if (user.status === 'inactive') {
    return c.json({ error: 'This account has been deactivated. Contact your administrator.' }, 403);
  }

  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE therapists SET last_login_at = ?, status = 'active' WHERE id = ?`
  )
    .bind(now, user.id)
    .run();

  const token = await signSessionToken(user.id, user.role, c.env);
  c.header('Set-Cookie', buildSessionCookieHeader(token, isHttpsRequest(c)));

  return c.json({ therapist: user, workspaceId: user.id, token });
});

// ============================================================================
// ROLE-SPECIFIC ROUTE GROUPS (Admin, Supervisor, Message Perception Lab)
// ============================================================================
app.route('/api/admin', adminRoutes);
app.route('/api/supervisor', supervisorRoutes);
app.route('/api/perception', perceptionRoutes);

// ============================================================================
// CLIENT PROFILES & THERAPIST PERFORMANCE / NOTIFICATIONS
// ============================================================================
app.get('/api/clients', async (c) => {
  const workspaceId = c.get('workspaceId');
  await ensureClientsSeeded(c.env.DB);

  const statsResult = await c.env.DB.prepare(
    `SELECT client_id, COUNT(*) as session_count, MAX(started_at) as last_session_date
     FROM sessions
     WHERE (workspace_id = ? OR therapist_id = ?) AND status = 'ended'
     GROUP BY client_id`
  )
    .bind(workspaceId, workspaceId)
    .all<{ client_id: string; session_count: number; last_session_date: string | null }>();

  const statsMap = new Map(
    (statsResult.results ?? []).map((row) => [
      row.client_id,
      { sessionCount: row.session_count, lastSessionDate: row.last_session_date },
    ])
  );

  const dbClients = await c.env.DB.prepare(
    `SELECT id, is_active, difficulty_level, preferred_modality FROM clients`
  ).all<{ id: string; is_active: number | null; difficulty_level: string | null; preferred_modality: string | null }>();
  const dbMap = new Map((dbClients.results ?? []).map((r) => [r.id, r]));

  const cards: ClientSummaryCard[] = CLIENT_LIST.filter(
    (cl) => dbMap.get(cl.id)?.is_active !== 0
  ).map((client) => {
    const stat = statsMap.get(client.id);
    const dbMeta = dbMap.get(client.id);
    const pub = getPublicClientProfile(client);
    return {
      ...pub,
      difficultyLevel:
        (dbMeta?.difficulty_level as ClientSummaryCard['difficultyLevel']) || pub.difficultyLevel,
      preferredModality:
        (dbMeta?.preferred_modality as ClientSummaryCard['preferredModality']) ||
        pub.preferredModality,
      sessionCount: stat?.sessionCount ?? 0,
      lastSessionDate: stat?.lastSessionDate ?? null,
    };
  });

  return c.json({ clients: cards });
});

app.get('/api/clients/:clientId', async (c) => {
  const workspaceId = c.get('workspaceId');
  const clientId = c.req.param('clientId');
  const client = CLIENTS[clientId];
  if (!client) {
    return c.json({ error: 'Client not found.' }, 404);
  }

  const sessionsResult = await c.env.DB.prepare(
    `SELECT * FROM sessions
     WHERE (workspace_id = ? OR therapist_id = ?) AND client_id = ?
     ORDER BY session_number DESC`
  )
    .bind(workspaceId, workspaceId, clientId)
    .all<Record<string, unknown>>();

  return c.json({
    client: getPublicClientProfile(client),
    sessions: (sessionsResult.results ?? []).map(mapSessionRow),
  });
});

app.get('/api/therapists/me/performance', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Authentication required.' }, 401);

  const modality = c.req.query('modality');
  const clientId = c.req.query('clientId');
  const days = c.req.query('days') ? Number(c.req.query('days')) : undefined;

  const data = await getTherapistPerformanceData(c.env.DB, user.id, {
    modality,
    clientId,
    days,
  });

  if (!data) return c.json({ error: 'Therapist profile not found.' }, 404);
  return c.json(data);
});

app.get('/api/therapists/me/sessions', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Authentication required.' }, 401);

  const rows = await c.env.DB.prepare(
    `SELECT s.*, e.overall_score, sr.status as review_status, sr.acknowledged_at
     FROM sessions s
     LEFT JOIN ai_evaluations e ON e.session_id = s.id
     LEFT JOIN supervisor_reviews sr ON sr.session_id = s.id
     WHERE s.therapist_id = ? OR s.workspace_id = ?
     ORDER BY s.started_at DESC
     LIMIT 60`
  )
    .bind(user.id, user.id)
    .all<Record<string, unknown>>();

  return c.json({
    sessions: (rows.results ?? []).map((r) => ({
      ...mapSessionRow(r),
      clientName: CLIENTS[String(r.client_id)]?.name || String(r.client_id),
      overallScore: r.overall_score !== null ? Number(r.overall_score) : null,
      acknowledgedAt: r.acknowledged_at ? String(r.acknowledged_at) : null,
    })),
  });
});

app.post('/api/reviews/:reviewId/acknowledge', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Authentication required.' }, 401);
  const reviewId = c.req.param('reviewId');

  const review = await c.env.DB.prepare(
    `SELECT id, therapist_id FROM supervisor_reviews WHERE id = ?`
  )
    .bind(reviewId)
    .first<{ id: string; therapist_id: string }>();

  if (!review) return c.json({ error: 'Review not found.' }, 404);
  if (review.therapist_id !== user.id && user.role !== 'admin') {
    return c.json({ error: 'Only the assigned therapist can acknowledge this feedback.' }, 403);
  }

  const now = new Date().toISOString();
  await c.env.DB.prepare(`UPDATE supervisor_reviews SET acknowledged_at = ? WHERE id = ?`)
    .bind(now, reviewId)
    .run();

  return c.json({ ok: true, acknowledgedAt: now });
});

app.get('/api/notifications', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ notifications: [], unreadCount: 0 });

  const rows = await c.env.DB.prepare(
    `SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30`
  )
    .bind(user.id)
    .all<Record<string, unknown>>();

  const notifications = (rows.results ?? []).map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    type: String(r.type),
    title: String(r.title),
    body: String(r.body),
    linkView: r.link_view ? String(r.link_view) : null,
    linkId: r.link_id ? String(r.link_id) : null,
    isRead: Number(r.is_read) === 1,
    createdAt: String(r.created_at),
  }));

  return c.json({
    notifications,
    unreadCount: notifications.filter((n) => !n.isRead).length,
  });
});

app.post('/api/notifications/read', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Authentication required.' }, 401);
  const body = (await c.req.json().catch(() => ({}))) as { id?: string };

  if (body.id) {
    await c.env.DB.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`)
      .bind(body.id, user.id)
      .run();
  } else {
    await c.env.DB.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`)
      .bind(user.id)
      .run();
  }
  return c.json({ ok: true });
});

// ============================================================================
// SHARED SESSION LIFECYCLE (Voice 60-min hard limit & Text via Vercel AI Gateway)
// ============================================================================

async function enforceSessionDeadline(
  db: D1Database,
  session: {
    id: string;
    status: string;
    started_at: string;
    hard_deadline_at: string | null;
    max_duration_seconds: number | null;
  }
): Promise<{ expired: boolean; remainingMs: number }> {
  if (session.status !== 'active') {
    return { expired: true, remainingMs: 0 };
  }

  const maxSec = Number(session.max_duration_seconds || VOICE_MAX_DURATION_SECONDS);
  const deadlineMs = session.hard_deadline_at
    ? Date.parse(session.hard_deadline_at)
    : Date.parse(session.started_at) + maxSec * 1000;
  const remainingMs = deadlineMs - Date.now();

  if (remainingMs <= 0) {
    const now = new Date().toISOString();
    await db
      .prepare(
        `UPDATE sessions
         SET status = 'ended',
             lifecycle_status = 'auto_terminated',
             terminated_reason = 'time_limit',
             ended_at = COALESCE(ended_at, ?),
             duration_seconds = COALESCE(duration_seconds, ?)
         WHERE id = ? AND status = 'active'`
      )
      .bind(now, maxSec, session.id)
      .run();
    return { expired: true, remainingMs: 0 };
  }

  return { expired: false, remainingMs };
}

app.post('/api/sessions', async (c) => {
  const user = c.get('user');
  const workspaceId = c.get('workspaceId');
  const body = (await c.req.json().catch(() => ({}))) as {
    clientId?: string;
    mode?: SessionMode;
    therapistId?: string;
    objectives?: string[];
  };

  const clientId = body.clientId;
  if (!clientId || !CLIENTS[clientId]) {
    return c.json({ error: 'Valid clientId is required.' }, 400);
  }

  const effectiveUserId = user?.id || body.therapistId || workspaceId;
  const therapistRow = await c.env.DB.prepare(`SELECT id FROM therapists WHERE id = ?`)
    .bind(effectiveUserId)
    .first<{ id: string }>();

  if (!therapistRow) {
    return c.json({ error: 'Please sign in before starting a practice session.' }, 401);
  }

  const client = CLIENTS[clientId];
  const mode: SessionMode = body.mode === 'text' ? 'text' : 'deepgram';
  const modality: SessionModality = mode === 'text' ? 'text' : 'voice';

  if (client.preferredModality === 'voice' && modality !== 'voice') {
    return c.json(
      { error: `${client.name} is a voice-only client. Start a voice session instead.` },
      400
    );
  }
  if (client.preferredModality === 'text' && modality !== 'text') {
    return c.json(
      { error: `${client.name} is a text-only client. Start a text session instead.` },
      400
    );
  }

  if (modality === 'text' && !c.env.AI_GATEWAY_API_KEY?.trim()) {
    return c.json(
      {
        error:
          'AI_GATEWAY_API_KEY is not configured. Text sessions require Vercel AI Gateway access.',
      },
      503
    );
  }

  await ensureClientsSeeded(c.env.DB);

  const countRow = await c.env.DB.prepare(
    `SELECT COALESCE(MAX(session_number), 0) as max_num
     FROM sessions
     WHERE (workspace_id = ? OR therapist_id = ?) AND client_id = ?`
  )
    .bind(workspaceId, effectiveUserId, clientId)
    .first<{ max_num: number }>();

  const sessionNumber = (countRow?.max_num ?? 0) + 1;
  const sessionId = crypto.randomUUID();
  const startedAtMs = Date.now();
  const now = new Date(startedAtMs).toISOString();
  const maxDurationSeconds =
    modality === 'voice' ? VOICE_MAX_DURATION_SECONDS : TEXT_MAX_DURATION_SECONDS;
  const hardDeadlineAt = new Date(startedAtMs + maxDurationSeconds * 1000).toISOString();

  await c.env.DB.prepare(
    `INSERT INTO sessions (
       id, workspace_id, client_id, session_number, mode, modality,
       status, lifecycle_status, max_duration_seconds, hard_deadline_at,
       supervisor_review_status, objectives_json, memory_status, started_at, therapist_id
     ) VALUES (?, ?, ?, ?, ?, ?, 'active', 'active', ?, ?, 'not_requested', ?, 'pending', ?, ?)`
  )
    .bind(
      sessionId,
      workspaceId,
      clientId,
      sessionNumber,
      mode,
      modality,
      maxDurationSeconds,
      hardDeadlineAt,
      JSON.stringify(body.objectives || []),
      now,
      effectiveUserId
    )
    .run();

  const context = await buildSessionContext(c.env.DB, workspaceId, client, sessionNumber);

  await c.env.DB.prepare(
    `INSERT INTO session_memory_loads (id, session_id, workspace_id, client_id, loaded_memory_ids_json, loaded_summary_ids_json, context_preview, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      crypto.randomUUID(),
      sessionId,
      workspaceId,
      clientId,
      JSON.stringify(context.loadedMemoryIds),
      JSON.stringify(context.loadedSummaryIds),
      context.contextPreview,
      now
    )
    .run();

  // Seed opening client greeting for text sessions
  if (modality === 'text') {
    const greetId = crypto.randomUUID();
    await c.env.DB.prepare(
      `INSERT INTO transcript_messages (id, session_id, workspace_id, client_id, speaker, content, turn_index, created_at)
       VALUES (?, ?, ?, ?, 'client', ?, 0, ?)`
    )
      .bind(greetId, sessionId, workspaceId, clientId, context.firstMessage, now)
      .run();

    await c.env.DB.prepare(
      `INSERT INTO session_messages (id, session_id, workspace_id, client_id, sender, content, turn_index, client_message_id, created_at)
       VALUES (?, ?, ?, ?, 'client', ?, 0, ?, ?)`
    )
      .bind(
        greetId,
        sessionId,
        workspaceId,
        clientId,
        context.firstMessage,
        `greeting-${sessionId}`,
        now
      )
      .run();
  }

  const session: SessionRecord = {
    id: sessionId,
    therapistId: effectiveUserId,
    clientId,
    sessionNumber,
    mode,
    modality,
    status: 'active',
    lifecycleStatus: 'active',
    terminatedReason: null,
    maxDurationSeconds,
    hardDeadlineAt,
    supervisorReviewStatus: 'not_requested',
    objectives: body.objectives || [],
    memoryStatus: 'pending',
    memoryError: null,
    startedAt: now,
    endedAt: null,
    durationSeconds: null,
    latencyMetrics: null,
  };

  return c.json({
    session,
    context: {
      systemPrompt: context.systemPrompt,
      firstMessage: context.firstMessage,
      loadedMemoryCount: context.loadedMemoryIds.length,
      loadedSummaryCount: context.loadedSummaryIds.length,
      voice: {
        provider: client.voice.vapiProvider,
        voiceId: client.voice.vapiVoiceId,
      },
    },
  });
});

app.post('/api/sessions/:sessionId/messages', async (c) => {
  const user = c.get('user');
  const workspaceId = c.get('workspaceId');
  const sessionId = c.req.param('sessionId');
  const body = (await c.req.json().catch(() => ({}))) as {
    speaker?: 'therapist' | 'client';
    content?: string;
    turnIndex?: number;
  };

  if ((body.speaker !== 'therapist' && body.speaker !== 'client') || !body.content?.trim()) {
    return c.json({ error: 'Valid speaker and non-empty content are required.' }, 400);
  }

  const session = await c.env.DB.prepare(`SELECT * FROM sessions WHERE id = ?`)
    .bind(sessionId)
    .first<{
      id: string;
      workspace_id: string;
      therapist_id: string | null;
      client_id: string;
      status: string;
      started_at: string;
      hard_deadline_at: string | null;
      max_duration_seconds: number | null;
    }>();

  if (!session) return c.json({ error: 'Session not found.' }, 404);
  if (user) {
    const allowed = await canAccessSessionRecord(c.env.DB, user, session);
    if (!allowed) return c.json({ error: 'Forbidden.' }, 403);
  } else if (session.workspace_id !== workspaceId) {
    return c.json({ error: 'Forbidden.' }, 403);
  }

  const deadline = await enforceSessionDeadline(c.env.DB, session);
  if (deadline.expired) {
    return c.json(
      { error: 'Session time limit reached.', code: 'SESSION_TIME_LIMIT' },
      403
    );
  }

  const maxTurn = await c.env.DB.prepare(
    `SELECT COALESCE(MAX(turn_index), -1) as max_turn FROM transcript_messages WHERE session_id = ?`
  )
    .bind(sessionId)
    .first<{ max_turn: number }>();

  const turnIndex =
    typeof body.turnIndex === 'number' ? body.turnIndex : (maxTurn?.max_turn ?? -1) + 1;
  const msgId = crypto.randomUUID();
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO transcript_messages (id, session_id, workspace_id, client_id, speaker, content, turn_index, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      msgId,
      sessionId,
      session.workspace_id,
      session.client_id,
      body.speaker,
      body.content.trim(),
      turnIndex,
      now
    )
    .run();

  return c.json({
    message: {
      id: msgId,
      sessionId,
      speaker: body.speaker,
      content: body.content.trim(),
      turnIndex,
      createdAt: now,
    },
  });
});

// ============================================================================
// TEXT-BASED AI CLIENT CHAT (Vercel AI Gateway: nvidia/nemotron-3.5-lightning-free)
// ============================================================================
app.post('/api/sessions/:sessionId/chat', async (c) => {
  const user = c.get('user');
  const workspaceId = c.get('workspaceId');
  const sessionId = c.req.param('sessionId');
  const body = (await c.req.json().catch(() => ({}))) as {
    content?: string;
    clientMessageId?: string;
  };

  const content = body.content?.trim();
  if (!content || content.length > 4000) {
    return c.json({ error: 'Message content (1-4000 chars) is required.' }, 400);
  }

  const session = await c.env.DB.prepare(`SELECT * FROM sessions WHERE id = ?`)
    .bind(sessionId)
    .first<{
      id: string;
      workspace_id: string;
      therapist_id: string | null;
      client_id: string;
      session_number: number;
      modality: string;
      status: string;
      started_at: string;
      hard_deadline_at: string | null;
      max_duration_seconds: number | null;
    }>();

  if (!session) return c.json({ error: 'Session not found.' }, 404);
  if (user) {
    const allowed = await canAccessSessionRecord(c.env.DB, user, session);
    if (!allowed) return c.json({ error: 'Forbidden.' }, 403);
  } else if (session.workspace_id !== workspaceId) {
    return c.json({ error: 'Forbidden.' }, 403);
  }

  if (session.modality !== 'text') {
    return c.json({ error: 'This endpoint is only for text-based sessions.' }, 400);
  }

  const deadline = await enforceSessionDeadline(c.env.DB, session);
  if (deadline.expired) {
    return c.json(
      { error: 'This session has ended or reached its time limit.', code: 'SESSION_TIME_LIMIT' },
      403
    );
  }

  const client = CLIENTS[session.client_id];
  if (!client) return c.json({ error: 'Client not found.' }, 404);

  // Deduplicate repeated submission via clientMessageId
  if (body.clientMessageId) {
    const dup = await c.env.DB.prepare(
      `SELECT id FROM session_messages WHERE session_id = ? AND client_message_id = ?`
    )
      .bind(sessionId, body.clientMessageId)
      .first<{ id: string }>();
    if (dup) {
      return c.json({ error: 'Duplicate message submission ignored.' }, 409);
    }
  }

  const maxTurnRow = await c.env.DB.prepare(
    `SELECT COALESCE(MAX(turn_index), -1) as max_turn FROM transcript_messages WHERE session_id = ?`
  )
    .bind(sessionId)
    .first<{ max_turn: number }>();

  const therapistTurnIndex = (maxTurnRow?.max_turn ?? -1) + 1;
  const therapistMsgId = crypto.randomUUID();
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO transcript_messages (id, session_id, workspace_id, client_id, speaker, content, turn_index, created_at)
     VALUES (?, ?, ?, ?, 'therapist', ?, ?, ?)`
  )
    .bind(
      therapistMsgId,
      sessionId,
      session.workspace_id,
      session.client_id,
      content,
      therapistTurnIndex,
      now
    )
    .run();

  await c.env.DB.prepare(
    `INSERT INTO session_messages (id, session_id, workspace_id, client_id, sender, content, turn_index, client_message_id, created_at)
     VALUES (?, ?, ?, ?, 'therapist', ?, ?, ?, ?)`
  )
    .bind(
      therapistMsgId,
      sessionId,
      session.workspace_id,
      session.client_id,
      content,
      therapistTurnIndex,
      body.clientMessageId || null,
      now
    )
    .run();

  const context = await buildSessionContext(
    c.env.DB,
    session.workspace_id,
    client,
    session.session_number
  );

  // Retrieve recent turns (last 24 turns to bound token consumption)
  const historyRows = await c.env.DB.prepare(
    `SELECT speaker, content FROM transcript_messages
     WHERE session_id = ?
     ORDER BY turn_index DESC
     LIMIT 24`
  )
    .bind(sessionId)
    .all<{ speaker: 'therapist' | 'client'; content: string }>();

  const recentHistory = (historyRows.results ?? []).slice().reverse();

  let streamResult: ReturnType<typeof streamTextSessionReply>;
  try {
    streamResult = streamTextSessionReply(
      c.env.AI_GATEWAY_API_KEY,
      context.systemPrompt,
      recentHistory,
      c.req.raw.signal
    );
  } catch (err) {
    if (err instanceof GatewayConfigError) {
      return c.json({ error: err.message, modelId: AI_GATEWAY_CHAT_MODEL }, err.status as 503);
    }
    return c.json({ error: 'Failed to connect to Vercel AI Gateway.' }, 502);
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (payload: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };

      sendEvent({
        type: 'therapist_saved',
        message: {
          id: therapistMsgId,
          sessionId,
          speaker: 'therapist',
          content,
          turnIndex: therapistTurnIndex,
          createdAt: now,
        },
      });

      let fullReply = '';
      try {
        for await (const delta of streamResult.textStream) {
          fullReply += delta;
          sendEvent({ type: 'delta', text: delta });
        }

        const trimmedReply = fullReply.trim();
        if (!trimmedReply) {
          sendEvent({
            type: 'error',
            error: `AI Gateway (${AI_GATEWAY_CHAT_MODEL}) returned an empty response.`,
          });
          controller.close();
          return;
        }

        const clientMsgId = crypto.randomUUID();
        const clientTurnIndex = therapistTurnIndex + 1;
        const replyAt = new Date().toISOString();

        await c.env.DB.prepare(
          `INSERT INTO transcript_messages (id, session_id, workspace_id, client_id, speaker, content, turn_index, created_at)
           VALUES (?, ?, ?, ?, 'client', ?, ?, ?)`
        )
          .bind(
            clientMsgId,
            sessionId,
            session.workspace_id,
            session.client_id,
            trimmedReply,
            clientTurnIndex,
            replyAt
          )
          .run();

        await c.env.DB.prepare(
          `INSERT INTO session_messages (id, session_id, workspace_id, client_id, sender, content, turn_index, client_message_id, created_at)
           VALUES (?, ?, ?, ?, 'client', ?, ?, NULL, ?)`
        )
          .bind(
            clientMsgId,
            sessionId,
            session.workspace_id,
            session.client_id,
            trimmedReply,
            clientTurnIndex,
            replyAt
          )
          .run();

        sendEvent({
          type: 'done',
          clientMessage: {
            id: clientMsgId,
            sessionId,
            speaker: 'client',
            content: trimmedReply,
            turnIndex: clientTurnIndex,
            createdAt: replyAt,
          },
        });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : `AI Gateway (${AI_GATEWAY_CHAT_MODEL}) streaming error.`;
        sendEvent({ type: 'error', error: msg });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
});

// ============================================================================
// DEEPGRAM LIVE VOICE AGENT (With Server-Enforced Hard 60-Minute Limit)
// ============================================================================
app.get('/api/sessions/:sessionId/deepgram-agent', async (c) => {
  const user = c.get('user');
  const workspaceId = c.get('workspaceId');
  const sessionId = c.req.param('sessionId');

  if (c.req.header('Upgrade')?.toLowerCase() !== 'websocket') {
    return c.json({ error: 'Expected WebSocket upgrade.' }, 426);
  }
  if (!c.env.DEEPGRAM_API_KEY) {
    return c.json({ error: 'DEEPGRAM_API_KEY is not configured.' }, 503);
  }

  const session = await c.env.DB.prepare(`SELECT * FROM sessions WHERE id = ?`)
    .bind(sessionId)
    .first<{
      id: string;
      workspace_id: string;
      therapist_id: string | null;
      client_id: string;
      session_number: number;
      status: string;
      started_at: string;
      hard_deadline_at: string | null;
      max_duration_seconds: number | null;
    }>();

  if (!session) return c.json({ error: 'Session not found.' }, 404);
  if (user) {
    const allowed = await canAccessSessionRecord(c.env.DB, user, session);
    if (!allowed) return c.json({ error: 'Forbidden.' }, 403);
  } else if (session.workspace_id !== workspaceId) {
    return c.json({ error: 'Forbidden.' }, 403);
  }

  const deadline = await enforceSessionDeadline(c.env.DB, session);
  if (deadline.expired) {
    return c.json(
      { error: 'Voice session reached the 60-minute hard limit.', code: 'SESSION_TIME_LIMIT' },
      403
    );
  }

  const client = CLIENTS[session.client_id];
  if (!client) return c.json({ error: 'Client not found.' }, 404);

  const context = await buildSessionContext(
    c.env.DB,
    session.workspace_id,
    client,
    session.session_number
  );

  const upstreamRes = await fetch('https://agent.deepgram.com/v1/agent/converse', {
    headers: {
      Upgrade: 'websocket',
      Authorization: `Token ${c.env.DEEPGRAM_API_KEY}`,
    },
  });

  const dgWs = upstreamRes.webSocket;
  if (!dgWs) {
    const errBody = await upstreamRes.text().catch(() => '');
    return c.json(
      { error: `Failed to connect to Deepgram Voice Agent (${upstreamRes.status}): ${errBody}` },
      502
    );
  }
  dgWs.accept();

  const pair = new WebSocketPair();
  const [clientWs, serverWs] = Object.values(pair);
  serverWs.accept();

  dgWs.send(
    JSON.stringify({
      type: 'Settings',
      audio: {
        input: { encoding: 'linear16', sample_rate: 24000 },
        output: { encoding: 'linear16', sample_rate: 24000, container: 'none' },
      },
      agent: {
        language: 'en',
        listen: { provider: { type: 'deepgram', model: 'nova-3' } },
        think: {
          provider: { type: 'open_ai', model: 'gpt-4o-mini', temperature: 0.7 },
          prompt: context.systemPrompt,
        },
        speak: {
          provider: { type: 'deepgram', model: client.voice.vapiVoiceId || 'flux-priya-en' },
        },
        greeting: context.firstMessage,
      },
    })
  );

  // Hard 60-minute server-side cutoff on the live WebSocket
  const hardTimeout = setTimeout(() => {
    try {
      if (serverWs.readyState === WebSocket.READY_STATE_OPEN) {
        serverWs.send(
          JSON.stringify({
            type: 'SessionTimeLimit',
            reason: '60-minute maximum voice session duration reached.',
          })
        );
        serverWs.close(4000, '60-minute session limit reached');
      }
      dgWs.close(1000, '60-minute session limit reached');
    } catch {
      // ignore
    }
  }, deadline.remainingMs);

  serverWs.addEventListener('message', (event) => {
    try {
      if (dgWs.readyState === WebSocket.READY_STATE_OPEN) dgWs.send(event.data);
    } catch {
      // ignore
    }
  });

  dgWs.addEventListener('message', (event) => {
    try {
      if (serverWs.readyState === WebSocket.READY_STATE_OPEN) serverWs.send(event.data);
    } catch {
      // ignore
    }
  });

  serverWs.addEventListener('close', () => {
    clearTimeout(hardTimeout);
    try {
      dgWs.close();
    } catch {
      // ignore
    }
  });

  dgWs.addEventListener('close', (ev) => {
    clearTimeout(hardTimeout);
    try {
      serverWs.close(ev.code || 1000, ev.reason || 'Upstream closed');
    } catch {
      // ignore
    }
  });

  return new Response(null, { status: 101, webSocket: clientWs });
});

app.post('/api/sessions/:sessionId/deepgram-tts', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { text?: string; model?: string };
  if (!body.text?.trim()) return c.json({ error: 'text is required.' }, 400);
  if (!c.env.DEEPGRAM_API_KEY) return c.json({ error: 'DEEPGRAM_API_KEY is not configured.' }, 503);

  try {
    const audioBase64 = await synthesizeFluxWithDeepgram(
      c.env.DEEPGRAM_API_KEY,
      body.text.trim(),
      body.model || 'flux-priya-en'
    );
    return c.json({ audioBase64 });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'TTS failed.' }, 500);
  }
});

app.post('/api/sessions/:sessionId/deepgram-turn', async (c) => {
  const workspaceId = c.get('workspaceId');
  const sessionId = c.req.param('sessionId');
  if (!c.env.DEEPGRAM_API_KEY) return c.json({ error: 'DEEPGRAM_API_KEY is not configured.' }, 503);

  const session = await c.env.DB.prepare(
    `SELECT * FROM sessions WHERE id = ? AND workspace_id = ?`
  )
    .bind(sessionId, workspaceId)
    .first<{ id: string; client_id: string; session_number: number }>();

  if (!session) return c.json({ error: 'Session not found.' }, 404);
  const client = CLIENTS[session.client_id];
  if (!client) return c.json({ error: 'Client not found.' }, 404);

  const form = await c.req.formData().catch(() => null);
  const audioFile = form?.get('audio');
  if (!audioFile || typeof audioFile === 'string') {
    return c.json({ error: 'Audio file is required.' }, 400);
  }
  const audioBlob = audioFile as File;

  const transcript = await transcribeWithDeepgram(
    c.env.DEEPGRAM_API_KEY,
    await audioBlob.arrayBuffer(),
    audioBlob.type || 'audio/webm'
  );
  if (!transcript) return c.json({ error: 'No clear speech detected.' }, 422);

  const maxTurn = await c.env.DB.prepare(
    `SELECT COALESCE(MAX(turn_index), -1) as max_turn FROM transcript_messages WHERE session_id = ?`
  )
    .bind(sessionId)
    .first<{ max_turn: number }>();

  const therapistTurnIndex = (maxTurn?.max_turn ?? -1) + 1;
  const now = new Date().toISOString();
  const therapistMsgId = crypto.randomUUID();

  await c.env.DB.prepare(
    `INSERT INTO transcript_messages (id, session_id, workspace_id, client_id, speaker, content, turn_index, created_at)
     VALUES (?, ?, ?, ?, 'therapist', ?, ?, ?)`
  )
    .bind(therapistMsgId, sessionId, workspaceId, session.client_id, transcript, therapistTurnIndex, now)
    .run();

  const historyRows = await c.env.DB.prepare(
    `SELECT speaker, content FROM transcript_messages WHERE session_id = ? ORDER BY turn_index ASC`
  )
    .bind(sessionId)
    .all<{ speaker: 'therapist' | 'client'; content: string }>();

  const context = await buildSessionContext(c.env.DB, workspaceId, client, session.session_number);
  const reply = c.env.GEMINI_API_KEY
    ? await generateClientReplyWithGemini(c.env.GEMINI_API_KEY, context.systemPrompt, historyRows.results ?? [])
    : "Thank you for asking that—I'm trying to put it into words.";

  const clientMsgId = crypto.randomUUID();
  const replyTime = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO transcript_messages (id, session_id, workspace_id, client_id, speaker, content, turn_index, created_at)
     VALUES (?, ?, ?, ?, 'client', ?, ?, ?)`
  )
    .bind(clientMsgId, sessionId, workspaceId, session.client_id, reply, therapistTurnIndex + 1, replyTime)
    .run();

  const audioBase64 = await synthesizeFluxWithDeepgram(
    c.env.DEEPGRAM_API_KEY,
    reply,
    client.voice.vapiVoiceId || 'flux-priya-en'
  );

  return c.json({
    therapistMessage: {
      id: therapistMsgId,
      sessionId,
      speaker: 'therapist',
      content: transcript,
      turnIndex: therapistTurnIndex,
      createdAt: now,
    },
    clientMessage: {
      id: clientMsgId,
      sessionId,
      speaker: 'client',
      content: reply,
      turnIndex: therapistTurnIndex + 1,
      createdAt: replyTime,
    },
    audioBase64,
  });
});

// ============================================================================
// SESSION FINALISATION, MEMORY EXTRACTION & 12-COMPETENCY EVALUATION
// ============================================================================
app.post('/api/sessions/:sessionId/end', async (c) => {
  const user = c.get('user');
  const workspaceId = c.get('workspaceId');
  const sessionId = c.req.param('sessionId');
  const body = (await c.req.json().catch(() => ({}))) as {
    durationSeconds?: number;
    latencyMetrics?: LatencySummary | null;
    terminatedReason?: string | null;
  };

  const session = await c.env.DB.prepare(`SELECT * FROM sessions WHERE id = ?`)
    .bind(sessionId)
    .first<{
      id: string;
      workspace_id: string;
      therapist_id: string | null;
      started_at: string;
      max_duration_seconds: number | null;
      hard_deadline_at: string | null;
    }>();

  if (!session) return c.json({ error: 'Session not found.' }, 404);
  if (user) {
    const allowed = await canAccessSessionRecord(c.env.DB, user, session);
    if (!allowed) return c.json({ error: 'Forbidden.' }, 403);
  } else if (session.workspace_id !== workspaceId) {
    return c.json({ error: 'Forbidden.' }, 403);
  }

  const endedAt = new Date().toISOString();
  const maxSec = Number(session.max_duration_seconds || VOICE_MAX_DURATION_SECONDS);
  const serverElapsed = Math.max(
    0,
    Math.round((Date.now() - Date.parse(session.started_at)) / 1000)
  );
  const rawDuration =
    typeof body.durationSeconds === 'number'
      ? Math.max(0, Math.round(body.durationSeconds))
      : serverElapsed;
  const durationSeconds = Math.min(maxSec, rawDuration);

  const isTimeLimit =
    body.terminatedReason === 'time_limit' ||
    (session.hard_deadline_at ? Date.now() >= Date.parse(session.hard_deadline_at) : false);

  const lifecycleStatus: SessionLifecycleStatus = isTimeLimit ? 'auto_terminated' : 'completed';
  const terminatedReason = isTimeLimit ? 'time_limit' : body.terminatedReason || null;

  await c.env.DB.prepare(
    `UPDATE sessions
     SET status = 'ended',
         lifecycle_status = ?,
         terminated_reason = ?,
         ended_at = ?,
         duration_seconds = ?,
         latency_metrics_json = ?
     WHERE id = ?`
  )
    .bind(
      lifecycleStatus,
      terminatedReason,
      endedAt,
      durationSeconds,
      body.latencyMetrics ? JSON.stringify(body.latencyMetrics) : null,
      sessionId
    )
    .run();

  return c.json({ ok: true, endedAt, durationSeconds, lifecycleStatus, terminatedReason });
});

app.post('/api/sessions/:sessionId/process-memory', async (c) => {
  const user = c.get('user');
  const workspaceId = c.get('workspaceId');
  const sessionId = c.req.param('sessionId');

  const session = await c.env.DB.prepare(`SELECT * FROM sessions WHERE id = ?`)
    .bind(sessionId)
    .first<{
      id: string;
      workspace_id: string;
      client_id: string;
      session_number: number;
      modality: string | null;
      therapist_id: string | null;
    }>();

  if (!session) return c.json({ error: 'Session not found.' }, 404);
  if (user) {
    const allowed = await canAccessSessionRecord(c.env.DB, user, session);
    if (!allowed) return c.json({ error: 'Forbidden.' }, 403);
  } else if (session.workspace_id !== workspaceId) {
    return c.json({ error: 'Forbidden.' }, 403);
  }

  const client = CLIENTS[session.client_id];
  if (!client) return c.json({ error: 'Client not found.' }, 404);

  await c.env.DB.prepare(
    `UPDATE sessions SET memory_status = 'processing', lifecycle_status = 'evaluation_pending', memory_error = NULL WHERE id = ?`
  )
    .bind(sessionId)
    .run();

  try {
    const transcriptRows = await c.env.DB.prepare(
      `SELECT speaker, content, turn_index FROM transcript_messages
       WHERE session_id = ?
       ORDER BY turn_index ASC`
    )
      .bind(sessionId)
      .all<{ speaker: 'therapist' | 'client'; content: string; turn_index: number }>();

    const transcript = (transcriptRows.results ?? []).map((r) => ({
      speaker: r.speaker,
      content: r.content,
      turnIndex: r.turn_index,
    }));

    const extracted = await extractSessionMemory(c.env, transcript, client, session.session_number);
    const now = new Date().toISOString();

    await c.env.DB.prepare(`DELETE FROM session_summaries WHERE session_id = ?`)
      .bind(sessionId)
      .run();
    await c.env.DB.prepare(`DELETE FROM client_memories WHERE source_session_id = ?`)
      .bind(sessionId)
      .run();

    const summaryId = crypto.randomUUID();
    await c.env.DB.prepare(
      `INSERT INTO session_summaries (id, session_id, workspace_id, client_id, summary_text, topics_json, unresolved_json, agreed_actions_json, developments_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        summaryId,
        sessionId,
        session.workspace_id,
        session.client_id,
        extracted.summaryText,
        JSON.stringify(extracted.topics),
        JSON.stringify(extracted.unresolved),
        JSON.stringify(extracted.agreedActions),
        JSON.stringify(extracted.developments),
        now
      )
      .run();

    for (const mem of extracted.memories) {
      await c.env.DB.prepare(
        `INSERT INTO client_memories (id, workspace_id, client_id, source_session_id, source_session_number, memory_type, content, confidence, is_resolved, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
        .bind(
          crypto.randomUUID(),
          session.workspace_id,
          session.client_id,
          sessionId,
          session.session_number,
          mem.memoryType,
          mem.content,
          mem.confidence,
          now
        )
        .run();
    }

    const therapistId = session.therapist_id || session.workspace_id;
    const therapistRow = await c.env.DB.prepare(`SELECT * FROM therapists WHERE id = ?`)
      .bind(therapistId)
      .first<Record<string, unknown>>();
    const therapist = therapistRow ? mapUserRow(therapistRow) : null;
    const modality: SessionModality = session.modality === 'text' ? 'text' : 'voice';

    // 1. Legacy Gemini scorecard (when key configured & transcript non-empty)
    if (c.env.GEMINI_API_KEY && transcript.length > 0) {
      const scorecard = await generateScorecardWithGemini(
        c.env.GEMINI_API_KEY,
        transcript,
        client,
        therapist,
        session.session_number
      );
      await c.env.DB.prepare(`DELETE FROM session_scorecards WHERE session_id = ?`)
        .bind(sessionId)
        .run();
      await c.env.DB.prepare(
        `INSERT INTO session_scorecards (id, session_id, workspace_id, client_id, overall_impression, dimensions_json, strengths_json, growth_areas_json, next_session_focus, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          crypto.randomUUID(),
          sessionId,
          session.workspace_id,
          session.client_id,
          scorecard.overallImpression,
          JSON.stringify(scorecard.dimensions),
          JSON.stringify(scorecard.strengths),
          JSON.stringify(scorecard.growthAreas),
          scorecard.nextSessionFocus,
          now
        )
        .run();
    }

    // 2. Comprehensive 12-competency evaluation + therapist performance snapshot
    if (transcript.length > 0) {
      const evalPayload = await generateStructuredEvaluation(
        c.env.GEMINI_API_KEY,
        transcript,
        client,
        therapist,
        session.session_number,
        modality
      );
      await saveEvaluationAndUpdatePerformance(c.env.DB, {
        sessionId,
        therapistId,
        clientId: session.client_id,
        modality,
        evaluation: evalPayload,
      });
    }

    // Check if therapist has an assigned supervisor -> mark supervisor_review_pending & notify
    const assignRow = await c.env.DB.prepare(
      `SELECT supervisor_id FROM supervisor_therapist_assignments
       WHERE therapist_id = ? AND is_active = 1 LIMIT 1`
    )
      .bind(therapistId)
      .first<{ supervisor_id: string }>();

    const nextLifecycle: SessionLifecycleStatus = assignRow
      ? 'supervisor_review_pending'
      : 'evaluated';
    const nextReviewStatus = assignRow ? 'pending' : 'not_requested';

    await c.env.DB.prepare(
      `UPDATE sessions
       SET memory_status = 'completed',
           memory_error = NULL,
           lifecycle_status = ?,
           supervisor_review_status = ?
       WHERE id = ?`
    )
      .bind(nextLifecycle, nextReviewStatus, sessionId)
      .run();

    if (assignRow && therapist) {
      await createNotification(
        c.env.DB,
        assignRow.supervisor_id,
        'session_ready_for_review',
        'Session ready for supervision review',
        `${therapist.name} completed a ${modality} session with ${client.name} (Session ${String(
          session.session_number
        ).padStart(2, '0')}).`,
        'supervisor-session',
        sessionId
      );
    }

    return c.json({ status: 'completed', summaryId, memoryCount: extracted.memories.length });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown memory extraction error';
    await c.env.DB.prepare(
      `UPDATE sessions SET memory_status = 'failed', memory_error = ? WHERE id = ?`
    )
      .bind(message, sessionId)
      .run();
    return c.json({ status: 'failed', error: message }, 500);
  }
});

app.get('/api/sessions/:sessionId', async (c) => {
  const user = c.get('user');
  const workspaceId = c.get('workspaceId');
  const sessionId = c.req.param('sessionId');

  const sessionRow = await c.env.DB.prepare(`SELECT * FROM sessions WHERE id = ?`)
    .bind(sessionId)
    .first<Record<string, unknown>>();

  if (!sessionRow) return c.json({ error: 'Session not found.' }, 404);

  if (user) {
    const allowed = await canAccessSessionRecord(c.env.DB, user, {
      workspace_id: String(sessionRow.workspace_id),
      therapist_id: sessionRow.therapist_id ? String(sessionRow.therapist_id) : null,
    });
    if (!allowed) return c.json({ error: 'You are not authorized to view this session.' }, 403);
  } else if (String(sessionRow.workspace_id) !== workspaceId) {
    return c.json({ error: 'Forbidden.' }, 403);
  }

  const transcriptRows = await c.env.DB.prepare(
    `SELECT * FROM transcript_messages WHERE session_id = ? ORDER BY turn_index ASC`
  )
    .bind(sessionId)
    .all<Record<string, unknown>>();

  const summaryRow = await c.env.DB.prepare(
    `SELECT * FROM session_summaries WHERE session_id = ?`
  )
    .bind(sessionId)
    .first<Record<string, unknown>>();

  const scorecardRow = await c.env.DB.prepare(
    `SELECT * FROM session_scorecards WHERE session_id = ?`
  )
    .bind(sessionId)
    .first<Record<string, unknown>>();

  const evalRow = await c.env.DB.prepare(`SELECT * FROM ai_evaluations WHERE session_id = ?`)
    .bind(sessionId)
    .first<Record<string, unknown>>();

  const reviewRow = await c.env.DB.prepare(
    `SELECT sr.*, t.name as supervisor_name
     FROM supervisor_reviews sr
     LEFT JOIN therapists t ON t.id = sr.supervisor_id
     WHERE sr.session_id = ?
     ORDER BY sr.updated_at DESC
     LIMIT 1`
  )
    .bind(sessionId)
    .first<Record<string, unknown>>();

  const fbRows = await c.env.DB.prepare(
    `SELECT fh.*, t.name as supervisor_name
     FROM supervisor_feedback_history fh
     LEFT JOIN therapists t ON t.id = fh.supervisor_id
     WHERE fh.session_id = ?
     ORDER BY fh.created_at DESC`
  )
    .bind(sessionId)
    .all<Record<string, unknown>>();

  const memoryRows = await c.env.DB.prepare(
    `SELECT * FROM client_memories WHERE source_session_id = ? ORDER BY created_at ASC`
  )
    .bind(sessionId)
    .all<Record<string, unknown>>();

  const canSeePrivateNotes = user?.role === 'supervisor' || user?.role === 'admin';

  const detail: SessionDetail = {
    ...mapSessionRow(sessionRow),
    transcript: (transcriptRows.results ?? []).map(mapTranscriptRow),
    summary: summaryRow ? mapSummaryRow(summaryRow) : null,
    scorecard: scorecardRow ? mapScorecardRow(scorecardRow) : null,
    aiEvaluation: evalRow ? mapAiEvaluationRow(evalRow) : null,
    supervisorReview: reviewRow ? mapSupervisorReviewRow(reviewRow, canSeePrivateNotes) : null,
    feedbackHistory: (fbRows.results ?? []).map(mapFeedbackEntryRow),
    extractedMemories: (memoryRows.results ?? []).map(mapMemoryRow),
  };

  return c.json({ session: detail });
});

app.get('/api/inspector/:clientId', async (c) => {
  const workspaceId = c.get('workspaceId');
  const clientId = c.req.param('clientId');
  if (!CLIENTS[clientId]) return c.json({ error: 'Client not found.' }, 404);

  const sessionsRows = await c.env.DB.prepare(
    `SELECT * FROM sessions WHERE workspace_id = ? AND client_id = ? ORDER BY session_number DESC`
  )
    .bind(workspaceId, clientId)
    .all<Record<string, unknown>>();

  const memoryRows = await c.env.DB.prepare(
    `SELECT * FROM client_memories WHERE workspace_id = ? AND client_id = ? ORDER BY source_session_number DESC, created_at DESC`
  )
    .bind(workspaceId, clientId)
    .all<Record<string, unknown>>();

  const summaryRows = await c.env.DB.prepare(
    `SELECT * FROM session_summaries WHERE workspace_id = ? AND client_id = ? ORDER BY created_at DESC`
  )
    .bind(workspaceId, clientId)
    .all<Record<string, unknown>>();

  const loadRows = await c.env.DB.prepare(
    `SELECT * FROM session_memory_loads WHERE workspace_id = ? AND client_id = ? ORDER BY created_at DESC LIMIT 5`
  )
    .bind(workspaceId, clientId)
    .all<Record<string, unknown>>();

  return c.json({
    sessions: (sessionsRows.results ?? []).map(mapSessionRow),
    memories: (memoryRows.results ?? []).map(mapMemoryRow),
    summaries: (summaryRows.results ?? []).map(mapSummaryRow),
    memoryLoads: (loadRows.results ?? []).map((r) => ({
      id: String(r.id),
      sessionId: String(r.session_id),
      loadedMemoryIds: safeJsonArray(r.loaded_memory_ids_json),
      loadedSummaryIds: safeJsonArray(r.loaded_summary_ids_json),
      contextPreview: String(r.context_preview),
      createdAt: String(r.created_at),
    })),
  });
});

app.delete('/api/workspace', async (c) => {
  const workspaceId = c.get('workspaceId');
  await c.env.DB.prepare(`DELETE FROM session_memory_loads WHERE workspace_id = ?`)
    .bind(workspaceId)
    .run();
  await c.env.DB.prepare(`DELETE FROM session_scorecards WHERE workspace_id = ?`)
    .bind(workspaceId)
    .run();
  await c.env.DB.prepare(`DELETE FROM client_memories WHERE workspace_id = ?`)
    .bind(workspaceId)
    .run();
  await c.env.DB.prepare(`DELETE FROM session_summaries WHERE workspace_id = ?`)
    .bind(workspaceId)
    .run();
  await c.env.DB.prepare(`DELETE FROM transcript_messages WHERE workspace_id = ?`)
    .bind(workspaceId)
    .run();
  await c.env.DB.prepare(`DELETE FROM sessions WHERE workspace_id = ?`)
    .bind(workspaceId)
    .run();
  return c.json({ ok: true });
});

function safeJsonArray(val: unknown): string[] {
  if (typeof val !== 'string') return [];
  try {
    const parsed = JSON.parse(val);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function mapSessionRow(row: Record<string, unknown>): SessionRecord {
  let latencyMetrics: LatencySummary | null = null;
  if (typeof row.latency_metrics_json === 'string') {
    try {
      latencyMetrics = JSON.parse(row.latency_metrics_json) as LatencySummary;
    } catch {
      latencyMetrics = null;
    }
  }
  const modality: SessionModality = row.modality === 'text' ? 'text' : 'voice';

  return {
    id: String(row.id),
    therapistId: row.therapist_id ? String(row.therapist_id) : null,
    clientId: String(row.client_id),
    sessionNumber: Number(row.session_number),
    mode: (row.mode as SessionMode) || (modality === 'text' ? 'text' : 'deepgram'),
    modality,
    status: row.status as SessionRecord['status'],
    lifecycleStatus: String(row.lifecycle_status || row.status) as SessionLifecycleStatus,
    terminatedReason: row.terminated_reason ? String(row.terminated_reason) : null,
    maxDurationSeconds: Number(row.max_duration_seconds || VOICE_MAX_DURATION_SECONDS),
    hardDeadlineAt: row.hard_deadline_at ? String(row.hard_deadline_at) : null,
    supervisorReviewStatus: String(
      row.supervisor_review_status || 'not_requested'
    ) as SessionRecord['supervisorReviewStatus'],
    objectives: safeJsonArray(row.objectives_json),
    memoryStatus: row.memory_status as SessionRecord['memoryStatus'],
    memoryError: row.memory_error ? String(row.memory_error) : null,
    startedAt: String(row.started_at),
    endedAt: row.ended_at ? String(row.ended_at) : null,
    durationSeconds: typeof row.duration_seconds === 'number' ? row.duration_seconds : null,
    latencyMetrics,
  };
}

function mapTranscriptRow(row: Record<string, unknown>): TranscriptMessage {
  return {
    id: String(row.id),
    sessionId: String(row.session_id),
    speaker: row.speaker as 'therapist' | 'client',
    content: String(row.content),
    turnIndex: Number(row.turn_index),
    createdAt: String(row.created_at),
  };
}

function mapSummaryRow(row: Record<string, unknown>): SessionSummary {
  return {
    id: String(row.id),
    sessionId: String(row.session_id),
    summaryText: String(row.summary_text),
    topics: safeJsonArray(row.topics_json),
    unresolved: safeJsonArray(row.unresolved_json),
    agreedActions: safeJsonArray(row.agreed_actions_json),
    developments: safeJsonArray(row.developments_json),
    createdAt: String(row.created_at),
  };
}

function mapScorecardRow(row: Record<string, unknown>): SessionScorecard {
  let dimensions = [];
  try {
    dimensions = JSON.parse(String(row.dimensions_json));
  } catch {
    dimensions = [];
  }
  return {
    id: String(row.id),
    sessionId: String(row.session_id),
    overallImpression: String(row.overall_impression),
    dimensions: Array.isArray(dimensions) ? dimensions : [],
    strengths: safeJsonArray(row.strengths_json),
    growthAreas: safeJsonArray(row.growth_areas_json),
    nextSessionFocus: String(row.next_session_focus),
    createdAt: String(row.created_at),
  };
}

function mapAiEvaluationRow(row: Record<string, unknown>): AiEvaluation {
  let competencyScores: CompetencyScoreDetail[] = [];
  try {
    competencyScores = JSON.parse(String(row.competency_scores_json || '[]'));
  } catch {
    competencyScores = [];
  }
  return {
    id: String(row.id),
    sessionId: String(row.session_id),
    therapistId: String(row.therapist_id),
    clientId: String(row.client_id),
    modality: row.modality === 'text' ? 'text' : 'voice',
    summaryText: String(row.summary_text),
    themes: safeJsonArray(row.themes_json),
    disclosures: safeJsonArray(row.disclosures_json),
    positiveMoments: safeJsonArray(row.positive_moments_json),
    missedOpportunities: safeJsonArray(row.missed_opportunities_json),
    inappropriateResponses: safeJsonArray(row.inappropriate_responses_json),
    communicationQuality: String(row.communication_quality || ''),
    competencyScores: Array.isArray(competencyScores) ? competencyScores : [],
    evidenceExcerpts: safeJsonArray(row.evidence_excerpts_json),
    recommendations: safeJsonArray(row.recommendations_json),
    nextObjectives: safeJsonArray(row.next_objectives_json),
    uncertaintyNotes: String(row.uncertainty_notes || ''),
    overallScore: Number(row.overall_score || 0),
    rubricVersion: String(row.rubric_version || '1.0.0'),
    createdAt: String(row.created_at),
  };
}

function mapSupervisorReviewRow(
  row: Record<string, unknown>,
  includePrivateNotes: boolean
): SupervisorReview {
  let compFb = [];
  let excerpts = [];
  try {
    compFb = JSON.parse(String(row.competency_feedback_json || '[]'));
    excerpts = JSON.parse(String(row.highlighted_excerpts_json || '[]'));
  } catch {
    // ignore
  }
  return {
    id: String(row.id),
    sessionId: String(row.session_id),
    therapistId: String(row.therapist_id),
    supervisorId: String(row.supervisor_id),
    supervisorName: row.supervisor_name ? String(row.supervisor_name) : undefined,
    status: row.status === 'completed' ? 'completed' : 'in_progress',
    privateNotes: includePrivateNotes && row.private_notes ? String(row.private_notes) : null,
    overallFeedback: String(row.overall_feedback),
    strengthsNotes: row.strengths_notes ? String(row.strengths_notes) : null,
    improvementNotes: row.improvement_notes ? String(row.improvement_notes) : null,
    recommendedScenario: row.recommended_scenario ? String(row.recommended_scenario) : null,
    followUpAction: row.follow_up_action ? String(row.follow_up_action) : null,
    competencyFeedback: Array.isArray(compFb) ? compFb : [],
    highlightedExcerpts: Array.isArray(excerpts) ? excerpts : [],
    acknowledgedAt: row.acknowledged_at ? String(row.acknowledged_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapFeedbackEntryRow(row: Record<string, unknown>): SupervisorFeedbackEntry {
  return {
    id: String(row.id),
    reviewId: String(row.review_id),
    sessionId: String(row.session_id),
    therapistId: String(row.therapist_id),
    supervisorId: String(row.supervisor_id),
    supervisorName: row.supervisor_name ? String(row.supervisor_name) : undefined,
    feedbackType: String(row.feedback_type) as SupervisorFeedbackEntry['feedbackType'],
    content: String(row.content),
    competencyKey: row.competency_key ? String(row.competency_key) : null,
    excerptRef: row.excerpt_ref ? String(row.excerpt_ref) : null,
    createdAt: String(row.created_at),
  };
}

function mapMemoryRow(row: Record<string, unknown>): ClientMemoryItem {
  return {
    id: String(row.id),
    clientId: String(row.client_id),
    sourceSessionId: String(row.source_session_id),
    sourceSessionNumber: Number(row.source_session_number),
    memoryType: row.memory_type as ClientMemoryItem['memoryType'],
    content: String(row.content),
    confidence: row.confidence as ClientMemoryItem['confidence'],
    isResolved: Boolean(row.is_resolved),
    createdAt: String(row.created_at),
  };
}

export default app;
