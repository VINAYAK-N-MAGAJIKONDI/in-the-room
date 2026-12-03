export interface CompetencyDefinition {
  key: string;
  name: string;
  weight: number;
  description: string;
  observableCriteria: string;
}

export const RUBRIC_VERSION = '1.0.0';

/**
 * Transparent 12-competency evaluation framework (0-100 scale per competency).
 * Weights sum to 1.00.
 */
export const COMPETENCY_FRAMEWORK: CompetencyDefinition[] = [
  {
    key: 'active_listening',
    name: 'Active Listening',
    weight: 0.1,
    description: 'Attends closely to what the client actually says without rushing or projecting.',
    observableCriteria: 'References specific client phrases, notices hesitations, avoids premature topic shifts.',
  },
  {
    key: 'empathy_validation',
    name: 'Empathy & Emotional Validation',
    weight: 0.1,
    description: 'Acknowledges emotional experience without hollow platitudes or fixing.',
    observableCriteria: 'Names or mirrors the client’s feeling accurately without clichés like "that sounds hard".',
  },
  {
    key: 'questioning_skills',
    name: 'Questioning Skills',
    weight: 0.08,
    description: 'Uses open, purposeful questions rather than rapid-fire interrogation.',
    observableCriteria: 'Balances open-ended prompts with space for reflection; avoids stacked or leading questions.',
  },
  {
    key: 'rapport_building',
    name: 'Rapport Building',
    weight: 0.08,
    description: 'Establishes psychological safety, warmth, and collaborative alliance.',
    observableCriteria: 'Maintains steady, non-judgemental tone adapted to the client’s pace.',
  },
  {
    key: 'communication_clarity',
    name: 'Communication Clarity',
    weight: 0.08,
    description: 'Communicates clearly and concisely in speech or text without clinical jargon.',
    observableCriteria: 'Uses accessible language; in text mode, writes with clear tone and unambiguous phrasing.',
  },
  {
    key: 'reflective_responses',
    name: 'Reflective Responses',
    weight: 0.09,
    description: 'Offers accurate reflections of meaning, ambivalence, and unspoken tension.',
    observableCriteria: 'Goes beyond parroting to capture underlying tension or values.',
  },
  {
    key: 'emotional_awareness',
    name: 'Emotional Awareness',
    weight: 0.08,
    description: 'Tracks subtle shifts in affect, withdrawal, or unspoken distress.',
    observableCriteria: 'Notices defensiveness, humour-as-shield, or minimisation in the client’s turns.',
  },
  {
    key: 'handling_resistance',
    name: 'Handling Resistance',
    weight: 0.08,
    description: 'Responds non-defensively when the client deflects, disagrees, or withdraws.',
    observableCriteria: 'Explores reluctance with curiosity rather than pushing harder or lecturing.',
  },
  {
    key: 'conversation_management',
    name: 'Conversation Management',
    weight: 0.08,
    description: 'Guides pacing, transitions, and continuity across sessions.',
    observableCriteria: 'Maintains thread coherence and connects naturally to prior session context.',
  },
  {
    key: 'ethical_boundaries',
    name: 'Ethical Boundaries',
    weight: 0.08,
    description: 'Maintains appropriate therapeutic role, scope, and non-prescriptive boundaries.',
    observableCriteria: 'Avoids personal self-disclosure, diagnosing prematurely, or giving directive life orders.',
  },
  {
    key: 'intervention_selection',
    name: 'Appropriate Intervention Selection',
    weight: 0.08,
    description: 'Matches exploration or gentle reframing to the client’s readiness.',
    observableCriteria: 'Times observations appropriately instead of offering premature advice or tips.',
  },
  {
    key: 'session_structure_closure',
    name: 'Session Structure & Closure',
    weight: 0.07,
    description: 'Opens clearly, paces the middle work, and closes with grounding continuity.',
    observableCriteria: 'Summarises or checks in cleanly before ending rather than stopping abruptly.',
  },
];

export interface CompetencyScoreInput {
  key: string;
  score: number; // 0-100
}

export interface EvaluatedSessionInput {
  sessionId: string;
  modality: 'voice' | 'text';
  overallScore: number;
  createdAt: string;
  competencies: CompetencyScoreInput[];
}

export interface AggregatedCompetencyResult {
  key: string;
  name: string;
  currentScore: number;
  previousScore: number | null;
  trend: 'improving' | 'declining' | 'steady' | 'insufficient_data';
  evidenceCount: number;
}

export interface PerformanceAggregation {
  overallScore: number;
  rawWeightedScore: number;
  isProvisional: boolean;
  evaluatedSessionCount: number;
  voiceScore: number | null;
  textScore: number | null;
  competencies: AggregatedCompetencyResult[];
  strongest: AggregatedCompetencyResult[];
  weakest: AggregatedCompetencyResult[];
  methodologyNote: string;
}

/**
 * Transparent, explainable weighted aggregation with provisional evidence damping.
 * - Uses recency weighting (newer sessions slightly higher weight, 1.0 -> 1.5 linearly).
 * - Applies provisional confidence damping when fewer than 5 sessions are evaluated
 *   so a single lucky or rough session never produces an extreme 0 or 100 rating.
 */
export function aggregateTherapistPerformance(
  sessions: EvaluatedSessionInput[]
): PerformanceAggregation {
  if (sessions.length === 0) {
    return {
      overallScore: 0,
      rawWeightedScore: 0,
      isProvisional: true,
      evaluatedSessionCount: 0,
      voiceScore: null,
      textScore: null,
      competencies: COMPETENCY_FRAMEWORK.map((c) => ({
        key: c.key,
        name: c.name,
        currentScore: 0,
        previousScore: null,
        trend: 'insufficient_data',
        evidenceCount: 0,
      })),
      strongest: [],
      weakest: [],
      methodologyNote:
        'No completed evaluations yet. Scores use a 12-competency weighted rubric (0-100) and remain provisional until at least 5 sessions are evaluated.',
    };
  }

  const sorted = [...sessions].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  // Recency weights: oldest = 1.0, newest = 1.5
  const n = sorted.length;
  const sessionWeights = sorted.map((_, idx) => (n === 1 ? 1 : 1 + (0.5 * idx) / (n - 1)));
  const totalSessionWeight = sessionWeights.reduce((acc, w) => acc + w, 0);

  const compMap = new Map<string, Array<{ score: number; weight: number }>>();
  for (const def of COMPETENCY_FRAMEWORK) {
    compMap.set(def.key, []);
  }

  sorted.forEach((sess, idx) => {
    const w = sessionWeights[idx];
    for (const c of sess.competencies) {
      const list = compMap.get(c.key);
      if (list) {
        list.push({ score: Math.max(0, Math.min(100, c.score)), weight: w });
      }
    }
  });

  const competencies: AggregatedCompetencyResult[] = COMPETENCY_FRAMEWORK.map((def) => {
    const entries = compMap.get(def.key) ?? [];
    if (entries.length === 0) {
      return {
        key: def.key,
        name: def.name,
        currentScore: 0,
        previousScore: null,
        trend: 'insufficient_data',
        evidenceCount: 0,
      };
    }

    const wSum = entries.reduce((acc, e) => acc + e.weight, 0);
    const currentScore = Math.round(
      entries.reduce((acc, e) => acc + e.score * e.weight, 0) / (wSum || 1)
    );

    let previousScore: number | null = null;
    let trend: AggregatedCompetencyResult['trend'] = 'insufficient_data';
    if (entries.length >= 2) {
      const prior = entries.slice(0, -1);
      const priorWSum = prior.reduce((acc, e) => acc + e.weight, 0);
      previousScore = Math.round(
        prior.reduce((acc, e) => acc + e.score * e.weight, 0) / (priorWSum || 1)
      );
      const delta = currentScore - previousScore;
      trend = delta >= 3 ? 'improving' : delta <= -3 ? 'declining' : 'steady';
    }

    return {
      key: def.key,
      name: def.name,
      currentScore,
      previousScore,
      trend,
      evidenceCount: entries.length,
    };
  });

  // Weighted competency overall score
  let weightedCompSum = 0;
  let activeWeightSum = 0;
  for (const def of COMPETENCY_FRAMEWORK) {
    const comp = competencies.find((c) => c.key === def.key);
    if (comp && comp.evidenceCount > 0) {
      weightedCompSum += comp.currentScore * def.weight;
      activeWeightSum += def.weight;
    }
  }

  const rawWeightedScore =
    activeWeightSum > 0
      ? Math.round(weightedCompSum / activeWeightSum)
      : Math.round(
          sorted.reduce((acc, s, i) => acc + s.overallScore * sessionWeights[i], 0) /
            totalSessionWeight
        );

  // Provisional damping: shrinks gently toward neutral 65 baseline when < 5 sessions
  const isProvisional = n < 5;
  const confidenceFactor = Math.min(1, n / 5);
  const overallScore = isProvisional
    ? Math.round(65 * (1 - confidenceFactor) + rawWeightedScore * confidenceFactor)
    : rawWeightedScore;

  const voiceSessions = sorted.filter((s) => s.modality === 'voice');
  const textSessions = sorted.filter((s) => s.modality === 'text');

  const voiceScore =
    voiceSessions.length > 0
      ? Math.round(
          voiceSessions.reduce((acc, s) => acc + s.overallScore, 0) / voiceSessions.length
        )
      : null;

  const textScore =
    textSessions.length > 0
      ? Math.round(textSessions.reduce((acc, s) => acc + s.overallScore, 0) / textSessions.length)
      : null;

  const withEvidence = competencies.filter((c) => c.evidenceCount > 0);
  const byDesc = [...withEvidence].sort((a, b) => b.currentScore - a.currentScore);
  const strongest = byDesc.slice(0, 3);
  const weakest = [...withEvidence].sort((a, b) => a.currentScore - b.currentScore).slice(0, 3);

  return {
    overallScore,
    rawWeightedScore,
    isProvisional,
    evaluatedSessionCount: n,
    voiceScore,
    textScore,
    competencies,
    strongest,
    weakest,
    methodologyNote: isProvisional
      ? `Provisional score (${n}/5 sessions evaluated). Weighted across 12 competencies with recency weighting and baseline damping toward 65 until 5 evaluations are complete.`
      : `Established score across ${n} evaluated sessions using 12-competency weighted aggregation (Rubric v${RUBRIC_VERSION}) with recency weighting.`,
  };
}
