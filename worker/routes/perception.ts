import { Hono } from 'hono';
import { CLIENTS, type InternalClientConfig } from '../../shared/clients';
import {
  AI_GATEWAY_CHAT_MODEL,
  GatewayConfigError,
  generatePerceptionInterpretations,
} from '../aiGateway';
import { ensurePerceptionExercisesSeeded } from '../perception';
import type { Env } from '../types';
import type { AuthVariables } from './admin';

export const perceptionRoutes = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

perceptionRoutes.use('*', async (c, next) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Authentication required.' }, 401);
  return next();
});

perceptionRoutes.get('/exercises', async (c) => {
  const user = c.get('user')!;
  await ensurePerceptionExercisesSeeded(c.env.DB);

  const exRows = await c.env.DB.prepare(
    `SELECT * FROM perception_exercises ORDER BY created_at ASC`
  ).all<Record<string, unknown>>();

  const attemptRows = await c.env.DB.prepare(
    `SELECT * FROM perception_attempts WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`
  )
    .bind(user.id)
    .all<Record<string, unknown>>();

  return c.json({
    modelId: AI_GATEWAY_CHAT_MODEL,
    exercises: (exRows.results ?? []).map((r) => ({
      id: String(r.id),
      promptMessage: String(r.prompt_message),
      contextNote: String(r.context_note),
      targetClientIds: JSON.parse(String(r.target_client_ids_json || '[]')) as string[],
      learningGoal: String(r.learning_goal),
      difficulty: String(r.difficulty || 'intermediate'),
    })),
    attempts: (attemptRows.results ?? []).map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      exerciseId: r.exercise_id ? String(r.exercise_id) : null,
      messageText: String(r.message_text),
      predictedInterpretation: String(r.predicted_interpretation),
      selectedClientIds: JSON.parse(String(r.selected_client_ids_json || '[]')) as string[],
      aiInterpretations: JSON.parse(String(r.ai_interpretations_json || '[]')),
      learningFeedback: String(r.learning_feedback),
      createdAt: String(r.created_at),
    })),
  });
});

perceptionRoutes.post('/analyse', async (c) => {
  const user = c.get('user')!;
  const body = (await c.req.json().catch(() => ({}))) as {
    messageText?: string;
    clientIds?: string[];
    predictedInterpretation?: string;
    exerciseId?: string | null;
    saveAttempt?: boolean;
  };

  const messageText = body.messageText?.trim();
  if (!messageText || messageText.length > 1000) {
    return c.json({ error: 'Please enter a message between 1 and 1000 characters.' }, 400);
  }

  const requestedIds = Array.isArray(body.clientIds) ? body.clientIds : ['tara', 'maya', 'kabir'];
  const selectedClients = requestedIds
    .map((id) => CLIENTS[id])
    .filter((cl): cl is InternalClientConfig => Boolean(cl))
    .slice(0, 4);

  if (selectedClients.length === 0) {
    return c.json({ error: 'Select at least one client persona.' }, 400);
  }

  try {
    const result = await generatePerceptionInterpretations(
      c.env.AI_GATEWAY_API_KEY,
      messageText,
      selectedClients,
      body.predictedInterpretation
    );

    let attemptId: string | null = null;
    if (body.saveAttempt || body.predictedInterpretation?.trim()) {
      attemptId = crypto.randomUUID();
      await c.env.DB.prepare(
        `INSERT INTO perception_attempts (
           id, user_id, exercise_id, message_text, predicted_interpretation,
           selected_client_ids_json, ai_interpretations_json, learning_feedback, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          attemptId,
          user.id,
          body.exerciseId || null,
          messageText,
          body.predictedInterpretation?.trim() || '',
          JSON.stringify(selectedClients.map((cl) => cl.id)),
          JSON.stringify(result.interpretations),
          result.learningFeedback,
          new Date().toISOString()
        )
        .run();
    }

    return c.json({
      modelId: AI_GATEWAY_CHAT_MODEL,
      disclaimer:
        'Simulated possibilities for communication reflection — not objective psychological truth.',
      interpretations: result.interpretations,
      learningFeedback: result.learningFeedback,
      attemptId,
    });
  } catch (err) {
    if (err instanceof GatewayConfigError) {
      return c.json({ error: err.message, modelId: AI_GATEWAY_CHAT_MODEL }, err.status as 502 | 503);
    }
    const msg = err instanceof Error ? err.message : 'Failed to analyse message perception.';
    return c.json({ error: msg }, 500);
  }
});
