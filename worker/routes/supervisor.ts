import { Hono } from 'hono';
import { CLIENTS } from '../../shared/clients';
import type { TherapistProfile } from '../../shared/types';
import {
  canAccessSessionRecord,
  canAccessTherapistRecord,
  createNotification,
  mapUserRow,
  recordAuditLog,
} from '../auth';
import { getTherapistPerformanceData } from '../evaluation';
import type { Env } from '../types';
import type { AuthVariables } from './admin';

export const supervisorRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

supervisorRoutes.use('*', async (c, next) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Authentication required.' }, 401);
  if (user.role !== 'supervisor' && user.role !== 'admin') {
    return c.json({ error: 'Supervisor access required.' }, 403);
  }
  return next();
});

async function getAssignedTherapistIds(db: D1Database, actor: TherapistProfile): Promise<string[]> {
  if (actor.role === 'admin') {
    const res = await db
      .prepare(`SELECT id FROM therapists WHERE role = 'therapist'`)
      .all<{ id: string }>();
    return (res.results ?? []).map((r) => r.id);
  }
  const res = await db
    .prepare(
      `SELECT therapist_id FROM supervisor_therapist_assignments
       WHERE supervisor_id = ? AND is_active = 1`
    )
    .bind(actor.id)
    .all<{ therapist_id: string }>();
  return (res.results ?? []).map((r) => r.therapist_id);
}

supervisorRoutes.get('/overview', async (c) => {
  const actor = c.get('user')!;
  const assignedIds = await getAssignedTherapistIds(c.env.DB, actor);

  if (assignedIds.length === 0) {
    return c.json({
      metrics: {
        assignedTherapists: 0,
        teamCompletedSessions: 0,
        awaitingReview: 0,
        improvingCount: 0,
        decliningCount: 0,
      },
      therapists: [],
      recentSessions: [],
      pendingFeedbackSessions: [],
    });
  }

  const therapistsSummary = [];
  let teamCompletedSessions = 0;
  let improvingCount = 0;
  let decliningCount = 0;

  for (const tid of assignedIds) {
    const perf = await getTherapistPerformanceData(c.env.DB, tid);
    if (!perf) continue;

    const sessCountRow = await c.env.DB.prepare(
      `SELECT COUNT(*) as total,
              SUM(CASE WHEN modality = 'voice' OR modality IS NULL THEN 1 ELSE 0 END) as voice_cnt,
              SUM(CASE WHEN modality = 'text' THEN 1 ELSE 0 END) as text_cnt,
              MAX(started_at) as last_at
       FROM sessions
       WHERE (therapist_id = ? OR workspace_id = ?) AND status = 'ended'`
    )
      .bind(tid, tid)
      .first<{ total: number; voice_cnt: number; text_cnt: number; last_at: string | null }>();

    const total = Number(sessCountRow?.total || 0);
    teamCompletedSessions += total;

    const trends = perf.summary.competencies.filter((x) => x.trend !== 'insufficient_data');
    const inc = trends.filter((x) => x.trend === 'improving').length;
    const dec = trends.filter((x) => x.trend === 'declining').length;
    const overallTrend =
      trends.length === 0
        ? 'insufficient_data'
        : inc > dec
          ? 'improving'
          : dec > inc
            ? 'declining'
            : 'steady';

    if (overallTrend === 'improving') improvingCount++;
    if (overallTrend === 'declining') decliningCount++;

    therapistsSummary.push({
      therapist: perf.therapist,
      overallScore: perf.summary.evaluatedSessionCount > 0 ? perf.summary.overallScore : null,
      isProvisional: perf.summary.isProvisional,
      trend: overallTrend,
      totalSessions: total,
      voiceSessions: Number(sessCountRow?.voice_cnt || 0),
      textSessions: Number(sessCountRow?.text_cnt || 0),
      lastSessionAt: sessCountRow?.last_at || null,
      strongest: perf.summary.strongest,
      weakest: perf.summary.weakest,
      needsAttention:
        (perf.summary.evaluatedSessionCount > 0 && perf.summary.overallScore < 68) ||
        overallTrend === 'declining',
    });
  }

  const placeholders = assignedIds.map(() => '?').join(', ');
  const recentRows = await c.env.DB.prepare(
    `SELECT s.*, t.name as therapist_name, e.overall_score
     FROM sessions s
     LEFT JOIN therapists t ON t.id = COALESCE(s.therapist_id, s.workspace_id)
     LEFT JOIN ai_evaluations e ON e.session_id = s.id
     WHERE COALESCE(s.therapist_id, s.workspace_id) IN (${placeholders})
       AND s.status = 'ended'
     ORDER BY s.started_at DESC
     LIMIT 25`
  )
    .bind(...assignedIds)
    .all<Record<string, unknown>>();

  const recentSessions = (recentRows.results ?? []).map((r) => ({
    id: String(r.id),
    therapistId: String(r.therapist_id || r.workspace_id),
    therapistName: r.therapist_name ? String(r.therapist_name) : 'Therapist',
    clientId: String(r.client_id),
    clientName: CLIENTS[String(r.client_id)]?.name || String(r.client_id),
    sessionNumber: Number(r.session_number),
    modality: r.modality === 'text' ? 'text' : 'voice',
    startedAt: String(r.started_at),
    durationSeconds: r.duration_seconds !== null ? Number(r.duration_seconds) : null,
    supervisorReviewStatus: String(r.supervisor_review_status || 'not_requested'),
    overallScore: r.overall_score !== null ? Number(r.overall_score) : null,
  }));

  const pendingFeedbackSessions = recentSessions.filter(
    (s) => s.supervisorReviewStatus !== 'completed'
  );

  return c.json({
    metrics: {
      assignedTherapists: therapistsSummary.length,
      teamCompletedSessions,
      awaitingReview: pendingFeedbackSessions.length,
      improvingCount,
      decliningCount,
    },
    therapists: therapistsSummary,
    recentSessions,
    pendingFeedbackSessions,
  });
});

supervisorRoutes.get('/therapists/:therapistId', async (c) => {
  const actor = c.get('user')!;
  const therapistId = c.req.param('therapistId');

  const allowed = await canAccessTherapistRecord(c.env.DB, actor, therapistId);
  if (!allowed) {
    return c.json({ error: 'You are not assigned to this therapist.' }, 403);
  }

  const performance = await getTherapistPerformanceData(c.env.DB, therapistId);
  if (!performance) {
    return c.json({ error: 'Therapist not found.' }, 404);
  }

  const sessionsRows = await c.env.DB.prepare(
    `SELECT s.*, e.overall_score, sr.status as review_status, sr.acknowledged_at
     FROM sessions s
     LEFT JOIN ai_evaluations e ON e.session_id = s.id
     LEFT JOIN supervisor_reviews sr ON sr.session_id = s.id AND sr.supervisor_id = ?
     WHERE s.therapist_id = ? OR s.workspace_id = ?
     ORDER BY s.started_at DESC`
  )
    .bind(actor.id, therapistId, therapistId)
    .all<Record<string, unknown>>();

  return c.json({
    performance,
    sessions: (sessionsRows.results ?? []).map((r) => ({
      id: String(r.id),
      clientId: String(r.client_id),
      clientName: CLIENTS[String(r.client_id)]?.name || String(r.client_id),
      sessionNumber: Number(r.session_number),
      modality: r.modality === 'text' ? 'text' : 'voice',
      status: String(r.status),
      lifecycleStatus: String(r.lifecycle_status || r.status),
      supervisorReviewStatus: String(r.supervisor_review_status || 'not_requested'),
      startedAt: String(r.started_at),
      endedAt: r.ended_at ? String(r.ended_at) : null,
      durationSeconds: r.duration_seconds !== null ? Number(r.duration_seconds) : null,
      overallScore: r.overall_score !== null ? Number(r.overall_score) : null,
      acknowledgedAt: r.acknowledged_at ? String(r.acknowledged_at) : null,
    })),
  });
});

supervisorRoutes.post('/sessions/:sessionId/review', async (c) => {
  const actor = c.get('user')!;
  const sessionId = c.req.param('sessionId');

  const sessionRow = await c.env.DB.prepare(`SELECT * FROM sessions WHERE id = ?`)
    .bind(sessionId)
    .first<{
      id: string;
      workspace_id: string;
      therapist_id: string | null;
      client_id: string;
      session_number: number;
    }>();

  if (!sessionRow) {
    return c.json({ error: 'Session not found.' }, 404);
  }

  const allowed = await canAccessSessionRecord(c.env.DB, actor, sessionRow);
  if (!allowed) {
    return c.json({ error: 'You are not authorized to review this session.' }, 403);
  }

  const body = (await c.req.json().catch(() => ({}))) as {
    status?: 'in_progress' | 'completed';
    privateNotes?: string;
    overallFeedback?: string;
    strengthsNotes?: string;
    improvementNotes?: string;
    recommendedScenario?: string;
    followUpAction?: string;
    competencyFeedback?: Array<{ competencyKey: string; note: string }>;
    highlightedExcerpts?: Array<{ turnIndex: number; quote: string; note: string }>;
  };

  if (!body.overallFeedback?.trim()) {
    return c.json({ error: 'Overall supervisor feedback is required.' }, 400);
  }

  const therapistId = sessionRow.therapist_id || sessionRow.workspace_id;
  const status = body.status === 'completed' ? 'completed' : 'in_progress';
  const now = new Date().toISOString();

  const existing = await c.env.DB.prepare(
    `SELECT id FROM supervisor_reviews WHERE session_id = ? AND supervisor_id = ?`
  )
    .bind(sessionId, actor.id)
    .first<{ id: string }>();

  const reviewId = existing?.id || crypto.randomUUID();

  await c.env.DB.prepare(
    `INSERT INTO supervisor_reviews (
       id, session_id, therapist_id, supervisor_id, status, private_notes,
       overall_feedback, strengths_notes, improvement_notes, recommended_scenario,
       follow_up_action, competency_feedback_json, highlighted_excerpts_json,
       created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(session_id, supervisor_id) DO UPDATE SET
       status = excluded.status,
       private_notes = excluded.private_notes,
       overall_feedback = excluded.overall_feedback,
       strengths_notes = excluded.strengths_notes,
       improvement_notes = excluded.improvement_notes,
       recommended_scenario = excluded.recommended_scenario,
       follow_up_action = excluded.follow_up_action,
       competency_feedback_json = excluded.competency_feedback_json,
       highlighted_excerpts_json = excluded.highlighted_excerpts_json,
       updated_at = excluded.updated_at`
  )
    .bind(
      reviewId,
      sessionId,
      therapistId,
      actor.id,
      status,
      body.privateNotes?.trim() || null,
      body.overallFeedback.trim(),
      body.strengthsNotes?.trim() || null,
      body.improvementNotes?.trim() || null,
      body.recommendedScenario?.trim() || null,
      body.followUpAction?.trim() || null,
      JSON.stringify(body.competencyFeedback || []),
      JSON.stringify(body.highlightedExcerpts || []),
      now,
      now
    )
    .run();

  // Append immutable feedback history entry
  await c.env.DB.prepare(
    `INSERT INTO supervisor_feedback_history (
       id, review_id, session_id, therapist_id, supervisor_id,
       feedback_type, content, competency_key, excerpt_ref, created_at
     ) VALUES (?, ?, ?, ?, ?, 'general', ?, NULL, NULL, ?)`
  )
    .bind(crypto.randomUUID(), reviewId, sessionId, therapistId, actor.id, body.overallFeedback.trim(), now)
    .run();

  for (const cf of body.competencyFeedback || []) {
    if (cf.note?.trim()) {
      await c.env.DB.prepare(
        `INSERT INTO supervisor_feedback_history (
           id, review_id, session_id, therapist_id, supervisor_id,
           feedback_type, content, competency_key, excerpt_ref, created_at
         ) VALUES (?, ?, ?, ?, ?, 'competency', ?, ?, NULL, ?)`
      )
        .bind(crypto.randomUUID(), reviewId, sessionId, therapistId, actor.id, cf.note.trim(), cf.competencyKey, now)
        .run();
    }
  }

  for (const ex of body.highlightedExcerpts || []) {
    if (ex.note?.trim()) {
      await c.env.DB.prepare(
        `INSERT INTO supervisor_feedback_history (
           id, review_id, session_id, therapist_id, supervisor_id,
           feedback_type, content, competency_key, excerpt_ref, created_at
         ) VALUES (?, ?, ?, ?, ?, 'excerpt', ?, NULL, ?, ?)`
      )
        .bind(
          crypto.randomUUID(),
          reviewId,
          sessionId,
          therapistId,
          actor.id,
          ex.note.trim(),
          `Turn ${ex.turnIndex + 1}: "${ex.quote}"`,
          now
        )
        .run();
    }
  }

  await c.env.DB.prepare(
    `UPDATE sessions
     SET supervisor_review_status = ?,
         lifecycle_status = CASE WHEN ? = 'completed' THEN 'reviewed' ELSE 'supervisor_review_pending' END
     WHERE id = ?`
  )
    .bind(status, status, sessionId)
    .run();

  await createNotification(
    c.env.DB,
    therapistId,
    'supervisor_feedback',
    status === 'completed' ? 'Supervisor review completed' : 'New supervisor feedback',
    `${actor.name} added ${status === 'completed' ? 'a completed review' : 'feedback'} on your ${CLIENTS[sessionRow.client_id]?.name || sessionRow.client_id} Session ${String(sessionRow.session_number).padStart(2, '0')}.`,
    'review',
    sessionId
  );

  await recordAuditLog(c.env.DB, actor, 'supervisor.submit_review', 'session', sessionId, {
    reviewId,
    status,
    therapistId,
  });

  const userRow = await c.env.DB.prepare(`SELECT * FROM therapists WHERE id = ?`)
    .bind(therapistId)
    .first<Record<string, unknown>>();

  return c.json({
    ok: true,
    reviewId,
    status,
    therapist: userRow ? mapUserRow(userRow) : null,
  });
});
