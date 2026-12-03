import { CLIENT_LIST, type InternalClientConfig } from '../shared/clients';
import {
  COMPETENCY_FRAMEWORK,
  RUBRIC_VERSION,
  aggregateTherapistPerformance,
  type EvaluatedSessionInput,
} from '../shared/competencies';
import type {
  AiEvaluation,
  CompetencyScoreDetail,
  SessionModality,
  SupervisorFeedbackEntry,
  TherapistPerformanceData,
  TherapistPerformanceSnapshot,
  TherapistProfile,
} from '../shared/types';
import { mapUserRow } from './auth';

const GEMINI_EVAL_MODELS = [
  'gemini-flash-lite-latest',
  'gemini-3.1-flash-lite-preview',
  'gemini-3-flash-preview',
];

export interface TranscriptTurn {
  speaker: 'therapist' | 'client';
  content: string;
  turnIndex: number;
}

export interface GeneratedEvaluationPayload {
  summaryText: string;
  themes: string[];
  disclosures: string[];
  positiveMoments: string[];
  missedOpportunities: string[];
  inappropriateResponses: string[];
  communicationQuality: string;
  competencyScores: CompetencyScoreDetail[];
  evidenceExcerpts: string[];
  recommendations: string[];
  nextObjectives: string[];
  uncertaintyNotes: string;
  overallScore: number;
}

function buildHeuristicEvaluation(
  transcript: TranscriptTurn[],
  client: InternalClientConfig,
  modality: SessionModality
): GeneratedEvaluationPayload {
  const therapistTurns = transcript.filter((t) => t.speaker === 'therapist');
  const openQuestions = therapistTurns.filter((t) =>
    /\b(what|how|tell me|could you|when|where|feel)\b/i.test(t.content)
  );
  const baseScore = therapistTurns.length === 0 ? 50 : Math.min(82, 62 + openQuestions.length * 4);

  const sampleQuote =
    therapistTurns[0]?.content.slice(0, 140) || 'No therapist turns recorded in this session.';

  const competencyScores: CompetencyScoreDetail[] = COMPETENCY_FRAMEWORK.map((def, idx) => ({
    key: def.key,
    name: def.name,
    score: Math.max(45, Math.min(88, baseScore + ((idx % 3) - 1) * 3)),
    evidenceQuote: sampleQuote,
    rationale: `Observed across ${therapistTurns.length} therapist turn(s) in ${modality} mode.`,
  }));

  const overallScore = Math.round(
    competencyScores.reduce((acc, c) => {
      const def = COMPETENCY_FRAMEWORK.find((d) => d.key === c.key);
      return acc + c.score * (def?.weight ?? 1 / 12);
    }, 0)
  );

  return {
    summaryText: `Completed ${modality} session with ${client.name} (${transcript.length} total turns).`,
    themes: [client.presentingConcern],
    disclosures: [],
    positiveMoments:
      openQuestions.length > 0
        ? [`Asked ${openQuestions.length} exploratory question(s): "${openQuestions[0].content.slice(0, 120)}"`]
        : [],
    missedOpportunities:
      therapistTurns.length < 3
        ? ['Brief session with limited turns; deeper exploration could be practised in a longer follow-up.']
        : [],
    inappropriateResponses: [],
    communicationQuality:
      modality === 'text'
        ? 'Written responses maintained a calm, readable pace.'
        : 'Spoken responses maintained a steady conversational pace.',
    competencyScores,
    evidenceExcerpts: therapistTurns.slice(0, 3).map((t) => `Turn ${t.turnIndex + 1}: "${t.content}"`),
    recommendations: ['Continue exploring unspoken emotional themes before offering suggestions.'],
    nextObjectives: ['Follow up on unresolved threads from this conversation.'],
    uncertaintyNotes:
      'Generated using deterministic fallback rubric because GEMINI_API_KEY was unavailable; treat as a provisional training indicator.',
    overallScore,
  };
}

export async function generateStructuredEvaluation(
  apiKey: string | undefined,
  transcript: TranscriptTurn[],
  client: InternalClientConfig,
  therapist: TherapistProfile | null,
  sessionNumber: number,
  modality: SessionModality
): Promise<GeneratedEvaluationPayload> {
  if (!apiKey?.trim() || transcript.length === 0) {
    return buildHeuristicEvaluation(transcript, client, modality);
  }

  const formattedTranscript = transcript
    .map(
      (m) =>
        `[Turn ${m.turnIndex + 1}] ${m.speaker === 'therapist' ? 'Therapist' : client.name}: ${m.content}`
    )
    .join('\n');

  const competencySpec = COMPETENCY_FRAMEWORK.map(
    (c) => `- "${c.key}" (${c.name}): ${c.observableCriteria}`
  ).join('\n');

  const prompt = `You are an objective clinical training evaluator analysing a simulated ${modality.toUpperCase()} therapy session.
CRITICAL INTEGRITY RULES:
1. NEVER fabricate transcript quotes. Every quote in "evidenceQuote" and "evidenceExcerpts" MUST appear verbatim in the ACTUAL TRANSCRIPT below (or state "No direct therapist turn available").
2. Distinguish clearly between observable evidence, model interpretation, and uncertainty.
3. Do NOT reward high question counts or blind agreement; evaluate timing, attunement, and quality.
4. AI scores are formative training feedback, NOT clinical certification.

CLIENT: ${client.name} (${client.age}, ${client.location}, ${client.occupation})
MODALITY: ${modality} | SESSION NUMBER: ${sessionNumber}
THERAPIST: ${therapist ? `${therapist.name} (${therapist.trainingLevel || 'Early-career trainee'})` : 'Trainee'}

12 COMPETENCIES TO SCORE (0-100 integer each):
${competencySpec}

ACTUAL TRANSCRIPT:
${formattedTranscript}

Return ONLY valid JSON with this exact structure:
{
  "summaryText": "2-3 sentence factual summary of what occurred.",
  "themes": ["main themes discussed"],
  "disclosures": ["explicit client disclosures from transcript"],
  "positiveMoments": ["concrete effective therapist moments grounded in transcript"],
  "missedOpportunities": ["places where deeper reflection or pacing could have helped"],
  "inappropriateResponses": ["any premature advice, judgement, or boundary issue, or empty array if none"],
  "communicationQuality": "1-2 sentences on tone, pacing, and modality fit (${modality}).",
  "competencyScores": [
    {
      "key": "active_listening",
      "name": "Active Listening",
      "score": 74,
      "evidenceQuote": "verbatim therapist or exchange quote from transcript",
      "rationale": "1 sentence linking observable evidence to score."
    }
  ],
  "evidenceExcerpts": ["Turn X: verbatim excerpt"],
  "recommendations": ["2-3 concrete practice recommendations"],
  "nextObjectives": ["1-2 suggested objectives for next session"],
  "uncertaintyNotes": "1-2 sentences noting any ambiguity or limited sample size."
}`;

  for (const model of GEMINI_EVAL_MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.25,
              responseMimeType: 'application/json',
            },
          }),
        }
      );

      if (!res.ok) continue;

      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!raw) continue;

      const parsed = JSON.parse(raw) as Partial<GeneratedEvaluationPayload>;
      const rawComps = Array.isArray(parsed.competencyScores) ? parsed.competencyScores : [];

      const normalizedComps: CompetencyScoreDetail[] = COMPETENCY_FRAMEWORK.map((def) => {
        const match = rawComps.find((c) => c.key === def.key);
        return {
          key: def.key,
          name: def.name,
          score: Math.max(0, Math.min(100, Math.round(Number(match?.score) || 65))),
          evidenceQuote: String(match?.evidenceQuote || 'Limited direct evidence in transcript.'),
          rationale: String(match?.rationale || 'Formative estimate from available session turns.'),
        };
      });

      const overallScore = Math.round(
        normalizedComps.reduce((acc, c) => {
          const def = COMPETENCY_FRAMEWORK.find((d) => d.key === c.key);
          return acc + c.score * (def?.weight ?? 1 / 12);
        }, 0)
      );

      return {
        summaryText: String(parsed.summaryText || `Session ${sessionNumber} with ${client.name}.`),
        themes: Array.isArray(parsed.themes) ? parsed.themes.map(String) : [],
        disclosures: Array.isArray(parsed.disclosures) ? parsed.disclosures.map(String) : [],
        positiveMoments: Array.isArray(parsed.positiveMoments)
          ? parsed.positiveMoments.map(String)
          : [],
        missedOpportunities: Array.isArray(parsed.missedOpportunities)
          ? parsed.missedOpportunities.map(String)
          : [],
        inappropriateResponses: Array.isArray(parsed.inappropriateResponses)
          ? parsed.inappropriateResponses.map(String)
          : [],
        communicationQuality: String(
          parsed.communicationQuality || `Evaluated in ${modality} modality.`
        ),
        competencyScores: normalizedComps,
        evidenceExcerpts: Array.isArray(parsed.evidenceExcerpts)
          ? parsed.evidenceExcerpts.map(String)
          : [],
        recommendations: Array.isArray(parsed.recommendations)
          ? parsed.recommendations.map(String)
          : [],
        nextObjectives: Array.isArray(parsed.nextObjectives)
          ? parsed.nextObjectives.map(String)
          : [],
        uncertaintyNotes: String(
          parsed.uncertaintyNotes ||
            'AI-generated formative training feedback; review alongside human supervision.'
        ),
        overallScore,
      };
    } catch {
      // try next fallback model
    }
  }

  return buildHeuristicEvaluation(transcript, client, modality);
}

export async function saveEvaluationAndUpdatePerformance(
  db: D1Database,
  params: {
    sessionId: string;
    therapistId: string;
    clientId: string;
    modality: SessionModality;
    evaluation: GeneratedEvaluationPayload;
  }
): Promise<AiEvaluation> {
  const now = new Date().toISOString();
  const evalId = crypto.randomUUID();
  const { evaluation } = params;

  await db
    .prepare(
      `INSERT INTO ai_evaluations (
         id, session_id, therapist_id, client_id, modality, summary_text,
         themes_json, disclosures_json, positive_moments_json, missed_opportunities_json,
         inappropriate_responses_json, communication_quality, competency_scores_json,
         evidence_excerpts_json, recommendations_json, next_objectives_json,
         uncertainty_notes, overall_score, rubric_version, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(session_id) DO UPDATE SET
         summary_text = excluded.summary_text,
         themes_json = excluded.themes_json,
         disclosures_json = excluded.disclosures_json,
         positive_moments_json = excluded.positive_moments_json,
         missed_opportunities_json = excluded.missed_opportunities_json,
         inappropriate_responses_json = excluded.inappropriate_responses_json,
         communication_quality = excluded.communication_quality,
         competency_scores_json = excluded.competency_scores_json,
         evidence_excerpts_json = excluded.evidence_excerpts_json,
         recommendations_json = excluded.recommendations_json,
         next_objectives_json = excluded.next_objectives_json,
         uncertainty_notes = excluded.uncertainty_notes,
         overall_score = excluded.overall_score`
    )
    .bind(
      evalId,
      params.sessionId,
      params.therapistId,
      params.clientId,
      params.modality,
      evaluation.summaryText,
      JSON.stringify(evaluation.themes),
      JSON.stringify(evaluation.disclosures),
      JSON.stringify(evaluation.positiveMoments),
      JSON.stringify(evaluation.missedOpportunities),
      JSON.stringify(evaluation.inappropriateResponses),
      evaluation.communicationQuality,
      JSON.stringify(evaluation.competencyScores),
      JSON.stringify(evaluation.evidenceExcerpts),
      JSON.stringify(evaluation.recommendations),
      JSON.stringify(evaluation.nextObjectives),
      evaluation.uncertaintyNotes,
      evaluation.overallScore,
      RUBRIC_VERSION,
      now
    )
    .run();

  const storedEval = await db
    .prepare(`SELECT id FROM ai_evaluations WHERE session_id = ?`)
    .bind(params.sessionId)
    .first<{ id: string }>();
  const finalEvalId = storedEval?.id || evalId;

  await db.prepare(`DELETE FROM competency_scores WHERE session_id = ?`).bind(params.sessionId).run();

  for (const comp of evaluation.competencyScores) {
    await db
      .prepare(
        `INSERT INTO competency_scores (
           id, evaluation_id, session_id, therapist_id, competency_key,
           competency_name, score, evidence_quote, rationale, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        crypto.randomUUID(),
        finalEvalId,
        params.sessionId,
        params.therapistId,
        comp.key,
        comp.name,
        comp.score,
        comp.evidenceQuote,
        comp.rationale,
        now
      )
      .run();
  }

  // Recompute therapist performance snapshot
  const evalRows = await db
    .prepare(
      `SELECT session_id, modality, overall_score, competency_scores_json, created_at
       FROM ai_evaluations
       WHERE therapist_id = ?
       ORDER BY created_at ASC`
    )
    .bind(params.therapistId)
    .all<{
      session_id: string;
      modality: string;
      overall_score: number;
      competency_scores_json: string;
      created_at: string;
    }>();

  const evalInputs: EvaluatedSessionInput[] = (evalRows.results ?? []).map((r) => {
    const comps = JSON.parse(r.competency_scores_json || '[]') as CompetencyScoreDetail[];
    return {
      sessionId: r.session_id,
      modality: r.modality === 'text' ? 'text' : 'voice',
      overallScore: Number(r.overall_score),
      createdAt: r.created_at,
      competencies: comps.map((c) => ({ key: c.key, score: c.score })),
    };
  });

  const agg = aggregateTherapistPerformance(evalInputs);

  await db
    .prepare(
      `INSERT INTO therapist_performance_snapshots (
         id, therapist_id, overall_score, raw_weighted_score, is_provisional,
         evaluated_session_count, voice_score, text_score,
         competency_breakdown_json, rubric_version, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      crypto.randomUUID(),
      params.therapistId,
      agg.overallScore,
      agg.rawWeightedScore,
      agg.isProvisional ? 1 : 0,
      agg.evaluatedSessionCount,
      agg.voiceScore,
      agg.textScore,
      JSON.stringify(agg.competencies),
      RUBRIC_VERSION,
      now
    )
    .run();

  return {
    id: finalEvalId,
    sessionId: params.sessionId,
    therapistId: params.therapistId,
    clientId: params.clientId,
    modality: params.modality,
    summaryText: evaluation.summaryText,
    themes: evaluation.themes,
    disclosures: evaluation.disclosures,
    positiveMoments: evaluation.positiveMoments,
    missedOpportunities: evaluation.missedOpportunities,
    inappropriateResponses: evaluation.inappropriateResponses,
    communicationQuality: evaluation.communicationQuality,
    competencyScores: evaluation.competencyScores,
    evidenceExcerpts: evaluation.evidenceExcerpts,
    recommendations: evaluation.recommendations,
    nextObjectives: evaluation.nextObjectives,
    uncertaintyNotes: evaluation.uncertaintyNotes,
    overallScore: evaluation.overallScore,
    rubricVersion: RUBRIC_VERSION,
    createdAt: now,
  };
}

export async function getTherapistPerformanceData(
  db: D1Database,
  therapistId: string,
  filters?: { modality?: string; clientId?: string; days?: number }
): Promise<TherapistPerformanceData | null> {
  const userRow = await db
    .prepare(`SELECT * FROM therapists WHERE id = ?`)
    .bind(therapistId)
    .first<Record<string, unknown>>();
  if (!userRow) return null;

  const therapist = mapUserRow(userRow);

  const whereParts = [`(e.therapist_id = ? OR s.workspace_id = ?)`];
  const binds: unknown[] = [therapistId, therapistId];

  if (filters?.modality === 'voice' || filters?.modality === 'text') {
    whereParts.push(`e.modality = ?`);
    binds.push(filters.modality);
  }
  if (filters?.clientId) {
    whereParts.push(`e.client_id = ?`);
    binds.push(filters.clientId);
  }
  if (filters?.days && filters.days > 0) {
    const since = new Date(Date.now() - filters.days * 86400 * 1000).toISOString();
    whereParts.push(`s.started_at >= ?`);
    binds.push(since);
  }

  const evalRows = await db
    .prepare(
      `SELECT e.*, s.session_number, s.started_at, s.duration_seconds, s.supervisor_review_status
       FROM ai_evaluations e
       JOIN sessions s ON s.id = e.session_id
       WHERE ${whereParts.join(' AND ')}
       ORDER BY s.started_at ASC`
    )
    .bind(...binds)
    .all<Record<string, unknown>>();

  const evalInputs: EvaluatedSessionInput[] = [];
  const evaluatedSessions: TherapistPerformanceData['evaluatedSessions'] = [];

  for (const r of evalRows.results ?? []) {
    const comps = JSON.parse(String(r.competency_scores_json || '[]')) as CompetencyScoreDetail[];
    const modality = r.modality === 'text' ? 'text' : 'voice';
    const overallScore = Number(r.overall_score || 0);
    const clientMatch = CLIENT_LIST.find((c) => c.id === String(r.client_id));

    evalInputs.push({
      sessionId: String(r.session_id),
      modality,
      overallScore,
      createdAt: String(r.created_at),
      competencies: comps.map((c) => ({ key: c.key, score: c.score })),
    });

    evaluatedSessions.push({
      sessionId: String(r.session_id),
      clientId: String(r.client_id),
      clientName: clientMatch?.name || String(r.client_id),
      sessionNumber: Number(r.session_number || 1),
      modality,
      overallScore,
      startedAt: String(r.started_at),
      durationSeconds: r.duration_seconds !== null ? Number(r.duration_seconds) : null,
      supervisorReviewStatus: String(
        r.supervisor_review_status || 'not_requested'
      ) as TherapistPerformanceData['evaluatedSessions'][number]['supervisorReviewStatus'],
      competencyScores: comps,
    });
  }

  const summary = aggregateTherapistPerformance(evalInputs);

  const snapRows = await db
    .prepare(
      `SELECT * FROM therapist_performance_snapshots
       WHERE therapist_id = ?
       ORDER BY created_at ASC
       LIMIT 30`
    )
    .bind(therapistId)
    .all<Record<string, unknown>>();

  const snapshots: TherapistPerformanceSnapshot[] = (snapRows.results ?? []).map((r) => ({
    id: String(r.id),
    therapistId: String(r.therapist_id),
    overallScore: Number(r.overall_score),
    rawWeightedScore: Number(r.raw_weighted_score),
    isProvisional: Number(r.is_provisional) === 1,
    evaluatedSessionCount: Number(r.evaluated_session_count),
    voiceScore: r.voice_score !== null ? Number(r.voice_score) : null,
    textScore: r.text_score !== null ? Number(r.text_score) : null,
    createdAt: String(r.created_at),
  }));

  const fbRows = await db
    .prepare(
      `SELECT fh.*, t.name as supervisor_name
       FROM supervisor_feedback_history fh
       LEFT JOIN therapists t ON t.id = fh.supervisor_id
       WHERE fh.therapist_id = ?
       ORDER BY fh.created_at DESC
       LIMIT 20`
    )
    .bind(therapistId)
    .all<Record<string, unknown>>();

  const recentFeedback: SupervisorFeedbackEntry[] = (fbRows.results ?? []).map((r) => ({
    id: String(r.id),
    reviewId: String(r.review_id),
    sessionId: String(r.session_id),
    therapistId: String(r.therapist_id),
    supervisorId: String(r.supervisor_id),
    supervisorName: r.supervisor_name ? String(r.supervisor_name) : undefined,
    feedbackType: String(r.feedback_type) as SupervisorFeedbackEntry['feedbackType'],
    content: String(r.content),
    competencyKey: r.competency_key ? String(r.competency_key) : null,
    excerptRef: r.excerpt_ref ? String(r.excerpt_ref) : null,
    createdAt: String(r.created_at),
  }));

  // Recommend next scenarios based on weakest competencies or untried modality
  const recommendedScenarios: TherapistPerformanceData['recommendedScenarios'] = [];
  const weakestKey = summary.weakest[0]?.key;
  if (weakestKey === 'communication_clarity' || weakestKey === 'emotional_awareness') {
    recommendedScenarios.push({
      clientId: 'tara',
      clientName: 'Tara',
      reason: 'Practise tone sensitivity and warmth in text-only communication.',
      recommendedModality: 'text',
    });
  }
  if (weakestKey === 'handling_resistance' || weakestKey === 'reflective_responses') {
    recommendedScenarios.push({
      clientId: 'rohan',
      clientName: 'Rohan',
      reason: 'Practise gently stepping past intellectualisation in text sessions.',
      recommendedModality: 'text',
    });
  }
  if (recommendedScenarios.length === 0) {
    recommendedScenarios.push(
      {
        clientId: 'anonymous',
        clientName: 'Anonymous',
        reason: 'Practise open-ended intake discovery with minimal background notes.',
        recommendedModality: 'voice',
      },
      {
        clientId: 'tara',
        clientName: 'Tara',
        reason: 'Practise text-first rapport with an anxious, tone-sensitive client.',
        recommendedModality: 'text',
      }
    );
  }

  return {
    therapist,
    summary,
    snapshots,
    evaluatedSessions: evaluatedSessions.reverse(),
    recentFeedback,
    recommendedScenarios,
  };
}
