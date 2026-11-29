import { Hono } from 'hono';
import { CLIENTS, CLIENT_LIST, getPublicClientProfile } from '../shared/clients';
import type {
  ClientMemoryItem,
  ClientSummaryCard,
  LatencySummary,
  SessionDetail,
  SessionMode,
  SessionRecord,
  SessionScorecard,
  SessionSummary,
  TherapistProfile,
  TranscriptMessage,
} from '../shared/types';
import { synthesizeFluxWithDeepgram, transcribeWithDeepgram } from './deepgram';
import { generateClientReplyWithGemini, generateScorecardWithGemini } from './gemini';
import { buildSessionContext, extractSessionMemory } from './memory';
import type { Env } from './types';

type AppVariables = {
  workspaceId: string;
};

const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function ensureClientsSeeded(db: D1Database): Promise<void> {
  const now = new Date().toISOString();
  for (const client of CLIENT_LIST) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO clients (id, name, age, location, occupation, presenting_concern, profile_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        client.id,
        client.name,
        client.age,
        client.location,
        client.occupation,
        client.presentingConcern,
        JSON.stringify(getPublicClientProfile(client)),
        now
      )
      .run();
  }
}

async function deterministicUuidFromKey(input: string): Promise<string> {
  const data = new TextEncoder().encode(`in-the-room:${input}`);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  hash[6] = (hash[6] & 0x0f) | 0x40;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = Array.from(hash.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

async function hashPassword(password: string, existingSalt?: string): Promise<string> {
  const salt =
    existingSalt ||
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
      b.toString(16).padStart(2, '0')
    ).join('');
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: new TextEncoder().encode(salt),
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  const hashHex = Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, '0')).join('');
  return `${salt}:${hashHex}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt] = stored.split(':');
  if (!salt) return false;
  const candidate = await hashPassword(password, salt);
  if (candidate.length !== stored.length) return false;
  const a = new TextEncoder().encode(candidate);
  const b = new TextEncoder().encode(stored);
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

// Security headers for all API responses
app.use('/api/*', async (c, next) => {
  await next();
  if (c.res.status !== 101) {
    c.res.headers.set('X-Content-Type-Options', 'nosniff');
    c.res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    c.res.headers.set('X-Frame-Options', 'DENY');
  }
});

// Workspace isolation middleware for all /api/* routes except public/auth endpoints
app.use('/api/*', async (c, next) => {
  const p = c.req.path;
  if (
    p === '/api/config' ||
    p === '/api/health' ||
    p.startsWith('/api/auth/')
  ) {
    return next();
  }

  const workspaceId = (
    c.req.header('X-Workspace-Id') ||
    c.req.query('workspaceId') ||
    ''
  ).trim();
  if (!workspaceId || !UUID_RE.test(workspaceId)) {
    return c.json({ error: 'Valid X-Workspace-Id header (UUID) is required.' }, 400);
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

app.get('/api/config', (c) => {
  return c.json({
    deepgramConfigured: Boolean(c.env.DEEPGRAM_API_KEY?.trim()),
    googleClientId: c.env.GOOGLE_CLIENT_ID?.trim() || null,
    geminiConfigured: Boolean(c.env.GEMINI_API_KEY?.trim()),
    voices: {
      anonymous: {
        provider: 'deepgram',
        voiceId: CLIENTS.anonymous.voice.vapiVoiceId,
      },
      maya: {
        provider: 'deepgram',
        voiceId: CLIENTS.maya.voice.vapiVoiceId,
      },
      kabir: {
        provider: 'deepgram',
        voiceId: CLIENTS.kabir.voice.vapiVoiceId,
      },
      liam: {
        provider: 'deepgram',
        voiceId: CLIENTS.liam.voice.vapiVoiceId,
      },
    },
  });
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
    `INSERT INTO therapists (id, email, name, picture_url, training_level, focus_area, auth_provider, created_at, last_login_at)
     VALUES (?, ?, ?, ?, ?, ?, 'google', ?, ?)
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

  return c.json({
    therapist: mapTherapistRow(row!),
    workspaceId: therapistId,
  });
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

  if (!name || name.length > 120 || !email || email.length > 254 || password.length < 6 || password.length > 128) {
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
    `INSERT INTO therapists (id, email, name, picture_url, training_level, focus_area, auth_provider, password_hash, created_at, last_login_at)
     VALUES (?, ?, ?, NULL, ?, ?, 'password', ?, ?, ?)`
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

  return c.json({
    therapist: mapTherapistRow(row!),
    workspaceId: therapistId,
  });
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

  const now = new Date().toISOString();
  await c.env.DB.prepare(`UPDATE therapists SET last_login_at = ? WHERE id = ?`)
    .bind(now, String(row.id))
    .run();

  return c.json({
    therapist: mapTherapistRow(row),
    workspaceId: String(row.id),
  });
});

app.post('/api/auth/profile', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    name?: string;
    email?: string;
    trainingLevel?: string;
    focusArea?: string;
  };

  const name = body.name?.trim();
  if (!name) {
    return c.json({ error: 'Therapist name is required.' }, 400);
  }

  const email = body.email?.trim().toLowerCase() || null;
  const therapistId = email
    ? await deterministicUuidFromKey(`profile:${email}`)
    : await deterministicUuidFromKey(`profile:${name.toLowerCase()}`);

  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO therapists (id, email, name, picture_url, training_level, focus_area, auth_provider, created_at, last_login_at)
     VALUES (?, ?, ?, NULL, ?, ?, 'profile', ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       training_level = COALESCE(excluded.training_level, therapists.training_level),
       focus_area = COALESCE(excluded.focus_area, therapists.focus_area),
       last_login_at = excluded.last_login_at`
  )
    .bind(
      therapistId,
      email,
      name,
      body.trainingLevel?.trim() || 'Early-career trainee',
      body.focusArea?.trim() || 'General counselling practice',
      now,
      now
    )
    .run();

  const row = await c.env.DB.prepare(`SELECT * FROM therapists WHERE id = ?`)
    .bind(therapistId)
    .first<Record<string, unknown>>();

  return c.json({
    therapist: mapTherapistRow(row!),
    workspaceId: therapistId,
  });
});

app.get('/api/clients', async (c) => {
  const workspaceId = c.get('workspaceId');
  await ensureClientsSeeded(c.env.DB);

  const statsResult = await c.env.DB.prepare(
    `SELECT client_id, COUNT(*) as session_count, MAX(started_at) as last_session_date
     FROM sessions
     WHERE workspace_id = ? AND status = 'ended'
     GROUP BY client_id`
  )
    .bind(workspaceId)
    .all<{ client_id: string; session_count: number; last_session_date: string | null }>();

  const statsMap = new Map(
    (statsResult.results ?? []).map((row) => [
      row.client_id,
      { sessionCount: row.session_count, lastSessionDate: row.last_session_date },
    ])
  );

  const cards: ClientSummaryCard[] = CLIENT_LIST.map((client) => {
    const stat = statsMap.get(client.id);
    return {
      ...getPublicClientProfile(client),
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
     WHERE workspace_id = ? AND client_id = ?
     ORDER BY session_number DESC`
  )
    .bind(workspaceId, clientId)
    .all<Record<string, unknown>>();

  const sessions = (sessionsResult.results ?? []).map(mapSessionRow);

  return c.json({
    client: getPublicClientProfile(client),
    sessions,
  });
});

app.post('/api/sessions', async (c) => {
  const workspaceId = c.get('workspaceId');
  const body = (await c.req.json().catch(() => ({}))) as {
    clientId?: string;
    mode?: SessionMode;
    therapistId?: string;
  };

  const clientId = body.clientId;
  if (!clientId || !CLIENTS[clientId]) {
    return c.json({ error: 'Valid clientId is required.' }, 400);
  }

  const therapistRow = await c.env.DB.prepare(
    `SELECT id FROM therapists WHERE id = ?`
  )
    .bind(body.therapistId || workspaceId)
    .first<{ id: string }>();

  if (!therapistRow) {
    return c.json({ error: 'Please sign in as a therapist before starting a session.' }, 401);
  }

  const mode: SessionMode = 'deepgram';
  await ensureClientsSeeded(c.env.DB);

  const countRow = await c.env.DB.prepare(
    `SELECT COALESCE(MAX(session_number), 0) as max_num
     FROM sessions
     WHERE workspace_id = ? AND client_id = ?`
  )
    .bind(workspaceId, clientId)
    .first<{ max_num: number }>();

  const sessionNumber = (countRow?.max_num ?? 0) + 1;
  const sessionId = crypto.randomUUID();
  const now = new Date().toISOString();
  const client = CLIENTS[clientId];

  await c.env.DB.prepare(
    `INSERT INTO sessions (id, workspace_id, client_id, session_number, mode, status, memory_status, started_at, therapist_id)
     VALUES (?, ?, ?, ?, ?, 'active', 'pending', ?, ?)`
  )
    .bind(sessionId, workspaceId, clientId, sessionNumber, mode, now, body.therapistId || workspaceId)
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

  const session: SessionRecord = {
    id: sessionId,
    clientId,
    sessionNumber,
    mode,
    status: 'active',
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

  const session = await c.env.DB.prepare(
    `SELECT * FROM sessions WHERE id = ? AND workspace_id = ?`
  )
    .bind(sessionId, workspaceId)
    .first<{ id: string; client_id: string }>();

  if (!session) {
    return c.json({ error: 'Session not found.' }, 404);
  }

  const maxTurn = await c.env.DB.prepare(
    `SELECT COALESCE(MAX(turn_index), -1) as max_turn FROM transcript_messages WHERE session_id = ?`
  )
    .bind(sessionId)
    .first<{ max_turn: number }>();

  const turnIndex = typeof body.turnIndex === 'number' ? body.turnIndex : (maxTurn?.max_turn ?? -1) + 1;
  const msgId = crypto.randomUUID();
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO transcript_messages (id, session_id, workspace_id, client_id, speaker, content, turn_index, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(msgId, sessionId, workspaceId, session.client_id, body.speaker, body.content.trim(), turnIndex, now)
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

app.get('/api/sessions/:sessionId/deepgram-agent', async (c) => {
  const workspaceId = c.get('workspaceId');
  const sessionId = c.req.param('sessionId');

  if (c.req.header('Upgrade')?.toLowerCase() !== 'websocket') {
    return c.json({ error: 'Expected WebSocket upgrade.' }, 426);
  }
  if (!c.env.DEEPGRAM_API_KEY) {
    return c.json({ error: 'DEEPGRAM_API_KEY is not configured.' }, 503);
  }

  const session = await c.env.DB.prepare(
    `SELECT * FROM sessions WHERE id = ? AND workspace_id = ?`
  )
    .bind(sessionId, workspaceId)
    .first<{ id: string; client_id: string; session_number: number }>();

  if (!session) {
    return c.json({ error: 'Session not found.' }, 404);
  }

  const client = CLIENTS[session.client_id];
  if (!client) {
    return c.json({ error: 'Client not found.' }, 404);
  }

  const context = await buildSessionContext(c.env.DB, workspaceId, client, session.session_number);

  // Connect upstream to Deepgram Voice Agent V1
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

  // Send Settings immediately upon upstream accept
  dgWs.send(
    JSON.stringify({
      type: 'Settings',
      audio: {
        input: {
          encoding: 'linear16',
          sample_rate: 24000,
        },
        output: {
          encoding: 'linear16',
          sample_rate: 24000,
          container: 'none',
        },
      },
      agent: {
        language: 'en',
        listen: {
          provider: {
            type: 'deepgram',
            model: 'nova-3',
          },
        },
        think: {
          provider: {
            type: 'open_ai',
            model: 'gpt-4o-mini',
            temperature: 0.7,
          },
          prompt: context.systemPrompt,
        },
        speak: {
          provider: {
            type: 'deepgram',
            model: client.voice.vapiVoiceId || 'flux-priya-en',
          },
        },
        greeting: context.firstMessage,
      },
    })
  );

  serverWs.addEventListener('message', (event) => {
    try {
      if (dgWs.readyState === WebSocket.READY_STATE_OPEN) {
        dgWs.send(event.data);
      }
    } catch {
      // ignore closed socket
    }
  });

  dgWs.addEventListener('message', (event) => {
    try {
      if (serverWs.readyState === WebSocket.READY_STATE_OPEN) {
        serverWs.send(event.data);
      }
    } catch {
      // ignore closed socket
    }
  });

  serverWs.addEventListener('close', () => {
    try {
      dgWs.close();
    } catch {
      // ignore
    }
  });

  dgWs.addEventListener('close', (ev) => {
    try {
      serverWs.close(ev.code || 1000, ev.reason || 'Upstream closed');
    } catch {
      // ignore
    }
  });

  return new Response(null, { status: 101, webSocket: clientWs });
});

app.post('/api/sessions/:sessionId/deepgram-tts', async (c) => {
  const workspaceId = c.get('workspaceId');
  const sessionId = c.req.param('sessionId');
  const body = (await c.req.json().catch(() => ({}))) as { text?: string };

  if (!c.env.DEEPGRAM_API_KEY) {
    return c.json({ error: 'DEEPGRAM_API_KEY is not configured.' }, 503);
  }
  if (!body.text?.trim()) {
    return c.json({ error: 'text is required.' }, 400);
  }

  const session = await c.env.DB.prepare(
    `SELECT client_id FROM sessions WHERE id = ? AND workspace_id = ?`
  )
    .bind(sessionId, workspaceId)
    .first<{ client_id: string }>();

  if (!session) {
    return c.json({ error: 'Session not found.' }, 404);
  }

  const client = CLIENTS[session.client_id];
  const model = client?.voice.vapiVoiceId || 'flux-priya-en';
  const audioBase64 = await synthesizeFluxWithDeepgram(
    c.env.DEEPGRAM_API_KEY,
    body.text.trim(),
    model
  );

  return c.json({ audioBase64 });
});

app.post('/api/sessions/:sessionId/deepgram-turn', async (c) => {
  const workspaceId = c.get('workspaceId');
  const sessionId = c.req.param('sessionId');

  if (!c.env.DEEPGRAM_API_KEY || !c.env.GEMINI_API_KEY) {
    return c.json({ error: 'DEEPGRAM_API_KEY or GEMINI_API_KEY is not configured.' }, 503);
  }

  const session = await c.env.DB.prepare(
    `SELECT * FROM sessions WHERE id = ? AND workspace_id = ?`
  )
    .bind(sessionId, workspaceId)
    .first<{ id: string; client_id: string; session_number: number }>();

  if (!session) {
    return c.json({ error: 'Session not found.' }, 404);
  }

  const client = CLIENTS[session.client_id];
  if (!client) {
    return c.json({ error: 'Client not found.' }, 404);
  }

  const form = await c.req.formData();
  const audioFile = form.get('audio') as unknown as {
    arrayBuffer: () => Promise<ArrayBuffer>;
    type?: string;
  } | null;
  if (!audioFile || typeof audioFile === 'string') {
    return c.json({ error: 'Audio file is required.' }, 400);
  }

  const audioBuffer = await audioFile.arrayBuffer();
  const therapistText = await transcribeWithDeepgram(
    c.env.DEEPGRAM_API_KEY,
    audioBuffer,
    audioFile.type || 'audio/webm'
  );

  if (!therapistText) {
    return c.json({ empty: true, therapistText: '' });
  }

  const maxTurn = await c.env.DB.prepare(
    `SELECT COALESCE(MAX(turn_index), -1) as max_turn FROM transcript_messages WHERE session_id = ?`
  )
    .bind(sessionId)
    .first<{ max_turn: number }>();

  const therapistTurnIndex = (maxTurn?.max_turn ?? -1) + 1;
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO transcript_messages (id, session_id, workspace_id, client_id, speaker, content, turn_index, created_at)
     VALUES (?, ?, ?, ?, 'therapist', ?, ?, ?)`
  )
    .bind(
      crypto.randomUUID(),
      sessionId,
      workspaceId,
      session.client_id,
      therapistText,
      therapistTurnIndex,
      now
    )
    .run();

  const historyRows = await c.env.DB.prepare(
    `SELECT speaker, content FROM transcript_messages WHERE session_id = ? ORDER BY turn_index ASC`
  )
    .bind(sessionId)
    .all<{ speaker: 'therapist' | 'client'; content: string }>();

  const context = await buildSessionContext(c.env.DB, workspaceId, client, session.session_number);
  const reply = await generateClientReplyWithGemini(
    c.env.GEMINI_API_KEY,
    context.systemPrompt,
    historyRows.results ?? []
  );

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
    empty: false,
    therapistMessage: {
      id: crypto.randomUUID(),
      sessionId,
      speaker: 'therapist',
      content: therapistText,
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

app.post('/api/sessions/:sessionId/end', async (c) => {
  const workspaceId = c.get('workspaceId');
  const sessionId = c.req.param('sessionId');
  const body = (await c.req.json().catch(() => ({}))) as {
    durationSeconds?: number;
    latencyMetrics?: LatencySummary | null;
  };

  const session = await c.env.DB.prepare(
    `SELECT * FROM sessions WHERE id = ? AND workspace_id = ?`
  )
    .bind(sessionId, workspaceId)
    .first<Record<string, unknown>>();

  if (!session) {
    return c.json({ error: 'Session not found.' }, 404);
  }

  const endedAt = new Date().toISOString();
  const durationSeconds = typeof body.durationSeconds === 'number' ? Math.max(0, Math.round(body.durationSeconds)) : 0;

  await c.env.DB.prepare(
    `UPDATE sessions
     SET status = 'ended', ended_at = ?, duration_seconds = ?, latency_metrics_json = ?
     WHERE id = ? AND workspace_id = ?`
  )
    .bind(
      endedAt,
      durationSeconds,
      body.latencyMetrics ? JSON.stringify(body.latencyMetrics) : null,
      sessionId,
      workspaceId
    )
    .run();

  return c.json({ ok: true, endedAt, durationSeconds });
});

app.post('/api/sessions/:sessionId/process-memory', async (c) => {
  const workspaceId = c.get('workspaceId');
  const sessionId = c.req.param('sessionId');

  const session = await c.env.DB.prepare(
    `SELECT * FROM sessions WHERE id = ? AND workspace_id = ?`
  )
    .bind(sessionId, workspaceId)
    .first<{ id: string; client_id: string; session_number: number; therapist_id: string | null }>();

  if (!session) {
    return c.json({ error: 'Session not found.' }, 404);
  }

  const client = CLIENTS[session.client_id];
  if (!client) {
    return c.json({ error: 'Client not found.' }, 404);
  }

  await c.env.DB.prepare(
    `UPDATE sessions SET memory_status = 'processing', memory_error = NULL WHERE id = ? AND workspace_id = ?`
  )
    .bind(sessionId, workspaceId)
    .run();

  try {
    const transcriptRows = await c.env.DB.prepare(
      `SELECT speaker, content, turn_index FROM transcript_messages
       WHERE session_id = ? AND workspace_id = ?
       ORDER BY turn_index ASC`
    )
      .bind(sessionId, workspaceId)
      .all<{ speaker: 'therapist' | 'client'; content: string; turn_index: number }>();

    const transcript = (transcriptRows.results ?? []).map((r) => ({
      speaker: r.speaker,
      content: r.content,
      turnIndex: r.turn_index,
    }));

    const extracted = await extractSessionMemory(c.env, transcript, client, session.session_number);
    const now = new Date().toISOString();

    await c.env.DB.prepare(`DELETE FROM session_summaries WHERE session_id = ? AND workspace_id = ?`)
      .bind(sessionId, workspaceId)
      .run();
    await c.env.DB.prepare(`DELETE FROM client_memories WHERE source_session_id = ? AND workspace_id = ?`)
      .bind(sessionId, workspaceId)
      .run();

    const summaryId = crypto.randomUUID();
    await c.env.DB.prepare(
      `INSERT INTO session_summaries (id, session_id, workspace_id, client_id, summary_text, topics_json, unresolved_json, agreed_actions_json, developments_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        summaryId,
        sessionId,
        workspaceId,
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
          workspaceId,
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

    // Generate Gemini structured scorecard using client profile, therapist details, and transcript
    if (c.env.GEMINI_API_KEY && transcript.length > 0) {
      const therapistRow = await c.env.DB.prepare(`SELECT * FROM therapists WHERE id = ?`)
        .bind(session.therapist_id || workspaceId)
        .first<Record<string, unknown>>();
      const therapist = therapistRow ? mapTherapistRow(therapistRow) : null;

      const scorecard = await generateScorecardWithGemini(
        c.env.GEMINI_API_KEY,
        transcript,
        client,
        therapist,
        session.session_number
      );

      await c.env.DB.prepare(`DELETE FROM session_scorecards WHERE session_id = ? AND workspace_id = ?`)
        .bind(sessionId, workspaceId)
        .run();

      await c.env.DB.prepare(
        `INSERT INTO session_scorecards (id, session_id, workspace_id, client_id, overall_impression, dimensions_json, strengths_json, growth_areas_json, next_session_focus, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          crypto.randomUUID(),
          sessionId,
          workspaceId,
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

    await c.env.DB.prepare(
      `UPDATE sessions SET memory_status = 'completed', memory_error = NULL WHERE id = ? AND workspace_id = ?`
    )
      .bind(sessionId, workspaceId)
      .run();

    return c.json({ status: 'completed', summaryId, memoryCount: extracted.memories.length });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown memory extraction error';
    await c.env.DB.prepare(
      `UPDATE sessions SET memory_status = 'failed', memory_error = ? WHERE id = ? AND workspace_id = ?`
    )
      .bind(message, sessionId, workspaceId)
      .run();
    return c.json({ status: 'failed', error: message }, 500);
  }
});

app.get('/api/sessions/:sessionId', async (c) => {
  const workspaceId = c.get('workspaceId');
  const sessionId = c.req.param('sessionId');

  const sessionRow = await c.env.DB.prepare(
    `SELECT * FROM sessions WHERE id = ? AND workspace_id = ?`
  )
    .bind(sessionId, workspaceId)
    .first<Record<string, unknown>>();

  if (!sessionRow) {
    return c.json({ error: 'Session not found.' }, 404);
  }

  const transcriptRows = await c.env.DB.prepare(
    `SELECT * FROM transcript_messages WHERE session_id = ? AND workspace_id = ? ORDER BY turn_index ASC`
  )
    .bind(sessionId, workspaceId)
    .all<Record<string, unknown>>();

  const summaryRow = await c.env.DB.prepare(
    `SELECT * FROM session_summaries WHERE session_id = ? AND workspace_id = ?`
  )
    .bind(sessionId, workspaceId)
    .first<Record<string, unknown>>();

  const scorecardRow = await c.env.DB.prepare(
    `SELECT * FROM session_scorecards WHERE session_id = ? AND workspace_id = ?`
  )
    .bind(sessionId, workspaceId)
    .first<Record<string, unknown>>();

  const memoryRows = await c.env.DB.prepare(
    `SELECT * FROM client_memories WHERE source_session_id = ? AND workspace_id = ? ORDER BY created_at ASC`
  )
    .bind(sessionId, workspaceId)
    .all<Record<string, unknown>>();

  const detail: SessionDetail = {
    ...mapSessionRow(sessionRow),
    transcript: (transcriptRows.results ?? []).map(mapTranscriptRow),
    summary: summaryRow ? mapSummaryRow(summaryRow) : null,
    scorecard: scorecardRow ? mapScorecardRow(scorecardRow) : null,
    extractedMemories: (memoryRows.results ?? []).map(mapMemoryRow),
  };

  return c.json({ session: detail });
});

app.get('/api/inspector/:clientId', async (c) => {
  const workspaceId = c.get('workspaceId');
  const clientId = c.req.param('clientId');
  if (!CLIENTS[clientId]) {
    return c.json({ error: 'Client not found.' }, 404);
  }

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
  await c.env.DB.prepare(`DELETE FROM session_memory_loads WHERE workspace_id = ?`).bind(workspaceId).run();
  await c.env.DB.prepare(`DELETE FROM session_scorecards WHERE workspace_id = ?`).bind(workspaceId).run();
  await c.env.DB.prepare(`DELETE FROM client_memories WHERE workspace_id = ?`).bind(workspaceId).run();
  await c.env.DB.prepare(`DELETE FROM session_summaries WHERE workspace_id = ?`).bind(workspaceId).run();
  await c.env.DB.prepare(`DELETE FROM transcript_messages WHERE workspace_id = ?`).bind(workspaceId).run();
  await c.env.DB.prepare(`DELETE FROM sessions WHERE workspace_id = ?`).bind(workspaceId).run();
  await c.env.DB.prepare(`DELETE FROM workspaces WHERE id = ?`).bind(workspaceId).run();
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

function mapTherapistRow(row: Record<string, unknown>): TherapistProfile {
  return {
    id: String(row.id),
    email: row.email ? String(row.email) : null,
    name: String(row.name),
    pictureUrl: row.picture_url ? String(row.picture_url) : null,
    trainingLevel: row.training_level ? String(row.training_level) : null,
    focusArea: row.focus_area ? String(row.focus_area) : null,
    authProvider: row.auth_provider === 'google' ? 'google' : 'profile',
  };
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

  return {
    id: String(row.id),
    clientId: String(row.client_id),
    sessionNumber: Number(row.session_number),
    mode: row.mode as SessionMode,
    status: row.status as SessionRecord['status'],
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
