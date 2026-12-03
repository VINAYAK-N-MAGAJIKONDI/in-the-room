import { Hono } from 'hono';
import { CLIENT_LIST } from '../../shared/clients';
import type {
  AdminSupervisorRow,
  AdminTherapistRow,
  AccountStatus,
  TherapistProfile,
  UserRole,
} from '../../shared/types';
import {
  createNotification,
  deterministicUuidFromKey,
  hashPassword,
  mapUserRow,
  recordAuditLog,
} from '../auth';
import { getTherapistPerformanceData } from '../evaluation';
import type { Env } from '../types';

export type AuthVariables = {
  workspaceId: string;
  user: TherapistProfile | null;
};

export const adminRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

adminRoutes.use('*', async (c, next) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Authentication required.' }, 401);
  if (user.role !== 'admin') return c.json({ error: 'Administrator access required.' }, 403);
  return next();
});

adminRoutes.get('/overview', async (c) => {
  const usersRes = await c.env.DB.prepare(
    `SELECT role, status FROM therapists`
  ).all<{ role: string; status: string }>();

  const users = usersRes.results ?? [];
  const totalTherapists = users.filter((u) => u.role === 'therapist').length;
  const totalSupervisors = users.filter((u) => u.role === 'supervisor').length;
  const activeUsers = users.filter((u) => u.status === 'active').length;

  const sessStats = await c.env.DB.prepare(
    `SELECT
       COUNT(*) as total_sessions,
       SUM(CASE WHEN modality = 'voice' OR modality IS NULL THEN 1 ELSE 0 END) as voice_sessions,
       SUM(CASE WHEN modality = 'text' THEN 1 ELSE 0 END) as text_sessions,
       SUM(CASE WHEN status = 'ended' THEN 1 ELSE 0 END) as completed_sessions,
       AVG(CASE WHEN duration_seconds IS NOT NULL THEN duration_seconds END) as avg_duration
     FROM sessions`
  ).first<{
    total_sessions: number;
    voice_sessions: number;
    text_sessions: number;
    completed_sessions: number;
    avg_duration: number | null;
  }>();

  const recentSessions = await c.env.DB.prepare(
    `SELECT s.id, s.client_id, s.session_number, s.modality, s.status, s.lifecycle_status,
            s.started_at, s.duration_seconds, t.name as therapist_name, t.id as therapist_id
     FROM sessions s
     LEFT JOIN therapists t ON t.id = COALESCE(s.therapist_id, s.workspace_id)
     ORDER BY s.started_at DESC
     LIMIT 12`
  ).all<Record<string, unknown>>();

  const attentionRows = await c.env.DB.prepare(
    `SELECT t.id, t.name, t.email,
            (SELECT overall_score FROM therapist_performance_snapshots ps
             WHERE ps.therapist_id = t.id ORDER BY ps.created_at DESC LIMIT 1) as latest_score,
            (SELECT COUNT(*) FROM sessions s
             WHERE (s.therapist_id = t.id OR s.workspace_id = t.id) AND s.status = 'ended') as completed_count
     FROM therapists t
     WHERE t.role = 'therapist' AND t.status = 'active'`
  ).all<{
    id: string;
    name: string;
    email: string | null;
    latest_score: number | null;
    completed_count: number;
  }>();

  const therapistsRequiringAttention = (attentionRows.results ?? [])
    .filter((r) => (r.latest_score !== null && r.latest_score < 65) || r.completed_count === 0)
    .slice(0, 8)
    .map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      latestScore: r.latest_score,
      completedCount: r.completed_count,
      reason:
        r.latest_score !== null && r.latest_score < 65
          ? `Score below 65 (${r.latest_score}/100)`
          : 'No completed practice sessions yet',
    }));

  return c.json({
    metrics: {
      totalTherapists,
      totalSupervisors,
      activeUsers,
      totalSessions: Number(sessStats?.total_sessions || 0),
      voiceSessions: Number(sessStats?.voice_sessions || 0),
      textSessions: Number(sessStats?.text_sessions || 0),
      completedSessions: Number(sessStats?.completed_sessions || 0),
      avgDurationSeconds: sessStats?.avg_duration ? Math.round(Number(sessStats.avg_duration)) : 0,
    },
    therapistsRequiringAttention,
    recentActivity: (recentSessions.results ?? []).map((r) => ({
      id: String(r.id),
      clientId: String(r.client_id),
      sessionNumber: Number(r.session_number),
      modality: r.modality === 'text' ? 'text' : 'voice',
      status: String(r.status),
      lifecycleStatus: String(r.lifecycle_status || r.status),
      startedAt: String(r.started_at),
      durationSeconds: r.duration_seconds !== null ? Number(r.duration_seconds) : null,
      therapistId: r.therapist_id ? String(r.therapist_id) : null,
      therapistName: r.therapist_name ? String(r.therapist_name) : 'Therapist',
    })),
  });
});

adminRoutes.get('/users', async (c) => {
  const allRows = await c.env.DB.prepare(
    `SELECT * FROM therapists ORDER BY created_at DESC`
  ).all<Record<string, unknown>>();

  const users = (allRows.results ?? []).map(mapUserRow);

  const assignRows = await c.env.DB.prepare(
    `SELECT a.therapist_id, a.supervisor_id, s.name as supervisor_name
     FROM supervisor_therapist_assignments a
     JOIN therapists s ON s.id = a.supervisor_id
     WHERE a.is_active = 1`
  ).all<{ therapist_id: string; supervisor_id: string; supervisor_name: string }>();

  const assignByTherapist = new Map<string, { supervisorId: string; supervisorName: string }>();
  const countBySupervisor = new Map<string, number>();
  for (const a of assignRows.results ?? []) {
    assignByTherapist.set(a.therapist_id, {
      supervisorId: a.supervisor_id,
      supervisorName: a.supervisor_name,
    });
    countBySupervisor.set(a.supervisor_id, (countBySupervisor.get(a.supervisor_id) ?? 0) + 1);
  }

  const therapists: AdminTherapistRow[] = [];
  const supervisors: AdminSupervisorRow[] = [];
  const admins: TherapistProfile[] = [];

  for (const u of users) {
    if (u.role === 'admin') {
      admins.push(u);
      continue;
    }

    if (u.role === 'therapist') {
      const sessAgg = await c.env.DB.prepare(
        `SELECT COUNT(*) as cnt, MAX(started_at) as last_at
         FROM sessions
         WHERE (therapist_id = ? OR workspace_id = ?) AND status = 'ended'`
      )
        .bind(u.id, u.id)
        .first<{ cnt: number; last_at: string | null }>();

      const perf = await getTherapistPerformanceData(c.env.DB, u.id);
      const assign = assignByTherapist.get(u.id);

      const compTrends = perf?.summary.competencies.filter((x) => x.trend !== 'insufficient_data') ?? [];
      const improvingCount = compTrends.filter((x) => x.trend === 'improving').length;
      const decliningCount = compTrends.filter((x) => x.trend === 'declining').length;
      const trend: AdminTherapistRow['trend'] =
        compTrends.length === 0
          ? 'insufficient_data'
          : improvingCount > decliningCount
            ? 'improving'
            : decliningCount > improvingCount
              ? 'declining'
              : 'steady';

      therapists.push({
        ...u,
        assignedSupervisorId: assign?.supervisorId || null,
        assignedSupervisorName: assign?.supervisorName || null,
        completedSessions: Number(sessAgg?.cnt || 0),
        lastSessionAt: sessAgg?.last_at || null,
        overallScore: perf && perf.summary.evaluatedSessionCount > 0 ? perf.summary.overallScore : null,
        isProvisional: perf?.summary.isProvisional ?? true,
        trend,
      });
    } else if (u.role === 'supervisor') {
      const revAgg = await c.env.DB.prepare(
        `SELECT COUNT(*) as reviewed_cnt, MAX(updated_at) as last_rev
         FROM supervisor_reviews
         WHERE supervisor_id = ? AND status = 'completed'`
      )
        .bind(u.id)
        .first<{ reviewed_cnt: number; last_rev: string | null }>();

      const pendingAgg = await c.env.DB.prepare(
        `SELECT COUNT(*) as pending_cnt
         FROM sessions s
         JOIN supervisor_therapist_assignments a
           ON a.therapist_id = COALESCE(s.therapist_id, s.workspace_id)
          AND a.supervisor_id = ?
          AND a.is_active = 1
         WHERE s.status = 'ended'
           AND s.supervisor_review_status IN ('not_requested', 'pending', 'in_progress')`
      )
        .bind(u.id)
        .first<{ pending_cnt: number }>();

      supervisors.push({
        ...u,
        assignedTherapistCount: countBySupervisor.get(u.id) ?? 0,
        reviewedSessionsCount: Number(revAgg?.reviewed_cnt || 0),
        pendingReviewsCount: Number(pendingAgg?.pending_cnt || 0),
        lastReviewAt: revAgg?.last_rev || null,
      });
    }
  }

  return c.json({ therapists, supervisors, admins });
});

adminRoutes.post('/users', async (c) => {
  const actor = c.get('user')!;
  const body = (await c.req.json().catch(() => ({}))) as {
    name?: string;
    email?: string;
    password?: string;
    role?: UserRole;
    status?: AccountStatus;
    trainingLevel?: string;
    focusArea?: string;
    supervisorId?: string;
  };

  const name = body.name?.trim();
  const email = body.email?.trim().toLowerCase();
  const role: UserRole =
    body.role === 'admin' || body.role === 'supervisor' ? body.role : 'therapist';
  const status: AccountStatus = body.status === 'invited' ? 'invited' : 'active';
  const password = body.password || crypto.randomUUID().slice(0, 14);

  if (!name || !email || password.length < 6) {
    return c.json(
      { error: 'Name, valid email, and password (min 6 chars) are required.' },
      400
    );
  }

  const existing = await c.env.DB.prepare(`SELECT id FROM therapists WHERE email = ?`)
    .bind(email)
    .first<{ id: string }>();
  if (existing) {
    return c.json({ error: 'An account with this email already exists.' }, 409);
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
       role, status, invited_by, created_at, last_login_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, 'profile', ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      userId,
      email,
      name,
      body.trainingLevel?.trim() || (role === 'supervisor' ? 'Senior Clinical Supervisor' : 'Early-career trainee'),
      body.focusArea?.trim() || 'Active listening & continuity',
      passwordHash,
      role,
      status,
      actor.id,
      now,
      now,
      now
    )
    .run();

  if (role === 'therapist' && body.supervisorId) {
    await c.env.DB.prepare(
      `INSERT INTO supervisor_therapist_assignments (id, supervisor_id, therapist_id, assigned_by, is_active, created_at)
       VALUES (?, ?, ?, ?, 1, ?)`
    )
      .bind(crypto.randomUUID(), body.supervisorId, userId, actor.id, now)
      .run();

    await createNotification(
      c.env.DB,
      body.supervisorId,
      'therapist_assigned',
      'New therapist assigned',
      `${name} has been assigned to your supervision cohort.`,
      'supervisor-therapist',
      userId
    );
  }

  await recordAuditLog(c.env.DB, actor, 'admin.create_user', 'user', userId, {
    email,
    role,
    status,
    supervisorId: body.supervisorId || null,
  });

  const row = await c.env.DB.prepare(`SELECT * FROM therapists WHERE id = ?`)
    .bind(userId)
    .first<Record<string, unknown>>();

  return c.json({ user: mapUserRow(row!) }, 201);
});

adminRoutes.patch('/users/:userId', async (c) => {
  const actor = c.get('user')!;
  const userId = c.req.param('userId');
  const body = (await c.req.json().catch(() => ({}))) as {
    name?: string;
    role?: UserRole;
    status?: AccountStatus;
    trainingLevel?: string;
    focusArea?: string;
  };

  const existing = await c.env.DB.prepare(`SELECT * FROM therapists WHERE id = ?`)
    .bind(userId)
    .first<Record<string, unknown>>();
  if (!existing) {
    return c.json({ error: 'User not found.' }, 404);
  }

  if (userId === actor.id && body.status === 'inactive') {
    return c.json({ error: 'You cannot deactivate your own admin account.' }, 400);
  }

  const now = new Date().toISOString();
  const nextName = body.name?.trim() || String(existing.name);
  const nextRole =
    body.role === 'admin' || body.role === 'supervisor' || body.role === 'therapist'
      ? body.role
      : String(existing.role || 'therapist');
  const nextStatus =
    body.status === 'active' || body.status === 'inactive' || body.status === 'invited'
      ? body.status
      : String(existing.status || 'active');
  const nextLevel =
    body.trainingLevel !== undefined ? body.trainingLevel.trim() : existing.training_level;
  const nextFocus = body.focusArea !== undefined ? body.focusArea.trim() : existing.focus_area;

  await c.env.DB.prepare(
    `UPDATE therapists
     SET name = ?, role = ?, status = ?, training_level = ?, focus_area = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(nextName, nextRole, nextStatus, nextLevel, nextFocus, now, userId)
    .run();

  await recordAuditLog(c.env.DB, actor, 'admin.update_user', 'user', userId, {
    role: nextRole,
    status: nextStatus,
  });

  const updated = await c.env.DB.prepare(`SELECT * FROM therapists WHERE id = ?`)
    .bind(userId)
    .first<Record<string, unknown>>();

  return c.json({ user: mapUserRow(updated!) });
});

adminRoutes.post('/assignments', async (c) => {
  const actor = c.get('user')!;
  const body = (await c.req.json().catch(() => ({}))) as {
    therapistId?: string;
    supervisorId?: string | null;
  };

  if (!body.therapistId) {
    return c.json({ error: 'therapistId is required.' }, 400);
  }

  const therapistRow = await c.env.DB.prepare(`SELECT * FROM therapists WHERE id = ?`)
    .bind(body.therapistId)
    .first<Record<string, unknown>>();
  if (!therapistRow) {
    return c.json({ error: 'Therapist not found.' }, 404);
  }

  const now = new Date().toISOString();

  // Deactivate prior active assignments
  await c.env.DB.prepare(
    `UPDATE supervisor_therapist_assignments
     SET is_active = 0, ended_at = ?
     WHERE therapist_id = ? AND is_active = 1`
  )
    .bind(now, body.therapistId)
    .run();

  if (body.supervisorId) {
    const supRow = await c.env.DB.prepare(
      `SELECT id, name, role FROM therapists WHERE id = ?`
    )
      .bind(body.supervisorId)
      .first<{ id: string; name: string; role: string }>();

    if (!supRow || (supRow.role !== 'supervisor' && supRow.role !== 'admin')) {
      return c.json({ error: 'Selected supervisor account is invalid.' }, 400);
    }

    await c.env.DB.prepare(
      `INSERT INTO supervisor_therapist_assignments (id, supervisor_id, therapist_id, assigned_by, is_active, created_at)
       VALUES (?, ?, ?, ?, 1, ?)`
    )
      .bind(crypto.randomUUID(), body.supervisorId, body.therapistId, actor.id, now)
      .run();

    await createNotification(
      c.env.DB,
      body.supervisorId,
      'therapist_assigned',
      'Therapist assigned to your cohort',
      `${String(therapistRow.name)} is now assigned to you for clinical supervision.`,
      'supervisor-therapist',
      body.therapistId
    );
  }

  await recordAuditLog(c.env.DB, actor, 'admin.assign_supervisor', 'assignment', body.therapistId, {
    supervisorId: body.supervisorId || null,
  });

  return c.json({ ok: true });
});

adminRoutes.get('/sessions', async (c) => {
  const modality = c.req.query('modality');
  const where = modality === 'voice' || modality === 'text' ? `WHERE s.modality = ?` : '';
  const stmt = c.env.DB.prepare(
    `SELECT s.*, t.name as therapist_name, e.overall_score
     FROM sessions s
     LEFT JOIN therapists t ON t.id = COALESCE(s.therapist_id, s.workspace_id)
     LEFT JOIN ai_evaluations e ON e.session_id = s.id
     ${where}
     ORDER BY s.started_at DESC
     LIMIT 60`
  );
  const rows =
    modality === 'voice' || modality === 'text'
      ? await stmt.bind(modality).all<Record<string, unknown>>()
      : await stmt.all<Record<string, unknown>>();

  return c.json({
    sessions: (rows.results ?? []).map((r) => ({
      id: String(r.id),
      clientId: String(r.client_id),
      therapistId: r.therapist_id ? String(r.therapist_id) : String(r.workspace_id),
      therapistName: r.therapist_name ? String(r.therapist_name) : 'Therapist',
      sessionNumber: Number(r.session_number),
      modality: r.modality === 'text' ? 'text' : 'voice',
      status: String(r.status),
      lifecycleStatus: String(r.lifecycle_status || r.status),
      supervisorReviewStatus: String(r.supervisor_review_status || 'not_requested'),
      startedAt: String(r.started_at),
      endedAt: r.ended_at ? String(r.ended_at) : null,
      durationSeconds: r.duration_seconds !== null ? Number(r.duration_seconds) : null,
      overallScore: r.overall_score !== null ? Number(r.overall_score) : null,
    })),
  });
});

adminRoutes.get('/clients', async (c) => {
  const dbRows = await c.env.DB.prepare(
    `SELECT id, difficulty_level, preferred_modality, is_active FROM clients`
  ).all<{ id: string; difficulty_level: string | null; preferred_modality: string | null; is_active: number | null }>();

  const overrides = new Map((dbRows.results ?? []).map((r) => [r.id, r]));

  return c.json({
    clients: CLIENT_LIST.map((cl) => {
      const ov = overrides.get(cl.id);
      return {
        id: cl.id,
        name: cl.name,
        age: cl.age,
        location: cl.location,
        occupation: cl.occupation,
        preferredModality: ov?.preferred_modality || cl.preferredModality,
        difficultyLevel: ov?.difficulty_level || cl.difficultyLevel,
        isActive: ov ? ov.is_active !== 0 : true,
      };
    }),
  });
});

adminRoutes.patch('/clients/:clientId', async (c) => {
  const actor = c.get('user')!;
  const clientId = c.req.param('clientId');
  const body = (await c.req.json().catch(() => ({}))) as {
    difficultyLevel?: string;
    preferredModality?: string;
    isActive?: boolean;
  };

  await c.env.DB.prepare(
    `UPDATE clients
     SET difficulty_level = COALESCE(?, difficulty_level),
         preferred_modality = COALESCE(?, preferred_modality),
         is_active = COALESCE(?, is_active)
     WHERE id = ?`
  )
    .bind(
      body.difficultyLevel || null,
      body.preferredModality || null,
      typeof body.isActive === 'boolean' ? (body.isActive ? 1 : 0) : null,
      clientId
    )
    .run();

  await recordAuditLog(c.env.DB, actor, 'admin.update_client', 'client', clientId, body);
  return c.json({ ok: true });
});

adminRoutes.get('/audit-logs', async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT l.*, t.name as actor_name
     FROM audit_logs l
     LEFT JOIN therapists t ON t.id = l.actor_id
     ORDER BY l.created_at DESC
     LIMIT 100`
  ).all<Record<string, unknown>>();

  return c.json({
    logs: (rows.results ?? []).map((r) => ({
      id: String(r.id),
      actorId: String(r.actor_id),
      actorName: r.actor_name ? String(r.actor_name) : undefined,
      actorRole: String(r.actor_role),
      action: String(r.action),
      targetType: String(r.target_type),
      targetId: String(r.target_id),
      details: JSON.parse(String(r.details_json || '{}')) as Record<string, unknown>,
      createdAt: String(r.created_at),
    })),
  });
});
