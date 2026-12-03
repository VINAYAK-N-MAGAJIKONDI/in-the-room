export type UserRole = 'admin' | 'supervisor' | 'therapist';
export type AccountStatus = 'active' | 'inactive' | 'invited';

export type SessionMode = 'vapi' | 'deepgram' | 'text';
export type SessionModality = 'voice' | 'text';

export type SessionStatus = 'active' | 'ended' | 'error';
export type SessionLifecycleStatus =
  | 'created'
  | 'active'
  | 'completed'
  | 'auto_terminated'
  | 'evaluation_pending'
  | 'evaluated'
  | 'supervisor_review_pending'
  | 'reviewed';

export type SupervisorReviewStatus = 'not_requested' | 'pending' | 'in_progress' | 'completed';

export type MemoryProcessingStatus = 'pending' | 'processing' | 'completed' | 'failed';

export type MemoryType =
  | 'client_fact'
  | 'therapist_suggestion'
  | 'client_intention'
  | 'emotional_theme'
  | 'unresolved_topic'
  | 'between_session_development'
  | 'correction'
  | 'ai_observation';

export type MemoryConfidence = 'explicit' | 'inferred';

export interface ClientVoiceConfig {
  vapiProvider: 'vapi' | '11labs' | 'cartesia' | 'deepgram';
  vapiVoiceId: string;
  geminiTtsVoice: string;
  introScript: string;
  webSpeechRate: number;
  webSpeechPitch: number;
  voiceDescription: string;
}

export interface ClientTextStyle {
  cadence: string;
  punctuationPattern: string;
  emotionalMarkers: string;
  sampleText: string;
}

export interface TherapistProfile {
  id: string;
  email: string | null;
  name: string;
  role: UserRole;
  status: AccountStatus;
  pictureUrl: string | null;
  trainingLevel: string | null;
  focusArea: string | null;
  authProvider: 'google' | 'profile';
  createdAt?: string;
  lastLoginAt?: string;
}

export interface ScorecardDimension {
  name: string;
  score: number;
  observation: string;
}

export interface SessionScorecard {
  id: string;
  sessionId: string;
  overallImpression: string;
  dimensions: ScorecardDimension[];
  strengths: string[];
  growthAreas: string[];
  nextSessionFocus: string;
  createdAt: string;
}

export interface CompetencyScoreDetail {
  key: string;
  name: string;
  score: number; // 0-100
  evidenceQuote: string;
  rationale: string;
}

export interface AiEvaluation {
  id: string;
  sessionId: string;
  therapistId: string;
  clientId: string;
  modality: SessionModality;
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
  rubricVersion: string;
  createdAt: string;
}

export interface ClientProfile {
  id: string;
  name: string;
  age: number;
  location: string;
  occupation: string;
  imageUrl: string;
  presentingConcern: string;
  background: string;
  personality: string[];
  potentialAreas: string[];
  communicationStyle: string;
  preferredModality: 'both' | 'voice' | 'text';
  difficultyLevel: 'foundational' | 'intermediate' | 'advanced';
  trainingObjectives: string[];
  textStyle: ClientTextStyle;
  voice: ClientVoiceConfig;
  isActive?: boolean;
}

export interface ClientSummaryCard extends ClientProfile {
  sessionCount: number;
  lastSessionDate: string | null;
}

export interface TranscriptMessage {
  id: string;
  sessionId: string;
  speaker: 'therapist' | 'client';
  content: string;
  turnIndex: number;
  createdAt: string;
}

export interface SessionSummary {
  id: string;
  sessionId: string;
  summaryText: string;
  topics: string[];
  unresolved: string[];
  agreedActions: string[];
  developments: string[];
  createdAt: string;
}

export interface ClientMemoryItem {
  id: string;
  clientId: string;
  sourceSessionId: string;
  sourceSessionNumber: number;
  memoryType: MemoryType;
  content: string;
  confidence: MemoryConfidence;
  isResolved: boolean;
  createdAt: string;
}

export interface SessionRecord {
  id: string;
  therapistId?: string | null;
  clientId: string;
  sessionNumber: number;
  mode: SessionMode;
  modality: SessionModality;
  status: SessionStatus;
  lifecycleStatus: SessionLifecycleStatus;
  terminatedReason: string | null;
  maxDurationSeconds: number;
  hardDeadlineAt: string | null;
  supervisorReviewStatus: SupervisorReviewStatus;
  objectives?: string[];
  memoryStatus: MemoryProcessingStatus;
  memoryError: string | null;
  startedAt: string;
  endedAt: string | null;
  durationSeconds: number | null;
  latencyMetrics: LatencySummary | null;
}

export interface SupervisorFeedbackEntry {
  id: string;
  reviewId: string;
  sessionId: string;
  therapistId: string;
  supervisorId: string;
  supervisorName?: string;
  feedbackType: 'general' | 'competency' | 'excerpt' | 'recommendation' | 'follow_up';
  content: string;
  competencyKey: string | null;
  excerptRef: string | null;
  createdAt: string;
}

export interface SupervisorReview {
  id: string;
  sessionId: string;
  therapistId: string;
  supervisorId: string;
  supervisorName?: string;
  status: 'in_progress' | 'completed';
  privateNotes: string | null;
  overallFeedback: string;
  strengthsNotes: string | null;
  improvementNotes: string | null;
  recommendedScenario: string | null;
  followUpAction: string | null;
  competencyFeedback: Array<{ competencyKey: string; note: string }>;
  highlightedExcerpts: Array<{ turnIndex: number; quote: string; note: string }>;
  acknowledgedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SessionDetail extends SessionRecord {
  transcript: TranscriptMessage[];
  summary: SessionSummary | null;
  scorecard: SessionScorecard | null;
  aiEvaluation: AiEvaluation | null;
  supervisorReview: SupervisorReview | null;
  feedbackHistory: SupervisorFeedbackEntry[];
  extractedMemories: ClientMemoryItem[];
}

export interface LatencySample {
  turnIndex: number;
  speechEndMs?: number;
  transcriptionMs?: number;
  endpointingDelayMs?: number;
  llmFirstTokenMs?: number;
  ttsFirstAudioMs?: number;
  firstAudioPlaybackMs?: number;
  voiceToVoiceMs?: number;
  source: 'vapi' | 'browser' | 'server';
}

export interface LatencySummary {
  sampleCount: number;
  samples: LatencySample[];
  avgVoiceToVoiceMs: number | null;
  medianVoiceToVoiceMs: number | null;
  p90VoiceToVoiceMs: number | null;
}

export interface SessionMemoryLoad {
  id: string;
  sessionId: string;
  loadedMemoryIds: string[];
  loadedSummaryIds: string[];
  contextPreview: string;
  createdAt: string;
}

export interface TherapistPerformanceSnapshot {
  id: string;
  therapistId: string;
  overallScore: number;
  rawWeightedScore: number;
  isProvisional: boolean;
  evaluatedSessionCount: number;
  voiceScore: number | null;
  textScore: number | null;
  createdAt: string;
}

export interface TherapistPerformanceData {
  therapist: TherapistProfile;
  summary: import('./competencies').PerformanceAggregation;
  snapshots: TherapistPerformanceSnapshot[];
  evaluatedSessions: Array<{
    sessionId: string;
    clientId: string;
    clientName: string;
    sessionNumber: number;
    modality: SessionModality;
    overallScore: number;
    startedAt: string;
    durationSeconds: number | null;
    supervisorReviewStatus: SupervisorReviewStatus;
    competencyScores: CompetencyScoreDetail[];
  }>;
  recentFeedback: SupervisorFeedbackEntry[];
  recommendedScenarios: Array<{
    clientId: string;
    clientName: string;
    reason: string;
    recommendedModality: SessionModality;
  }>;
}

export interface PerceptionExercise {
  id: string;
  promptMessage: string;
  contextNote: string;
  targetClientIds: string[];
  learningGoal: string;
  difficulty: 'foundational' | 'intermediate' | 'advanced';
}

export interface PerceptionInterpretation {
  clientId: string;
  clientName: string;
  perceivedTone: string;
  interpretation: string;
  emotionalReaction: string;
  whyPerceivedThisWay: string;
  influencingTokens: string[];
  alternativeWording: string;
  learningNote: string;
}

export interface PerceptionAttempt {
  id: string;
  userId: string;
  exerciseId: string | null;
  messageText: string;
  predictedInterpretation: string;
  selectedClientIds: string[];
  aiInterpretations: PerceptionInterpretation[];
  learningFeedback: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  linkView: string | null;
  linkId: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorName?: string;
  actorRole: UserRole;
  action: string;
  targetType: string;
  targetId: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface AdminTherapistRow extends TherapistProfile {
  assignedSupervisorId: string | null;
  assignedSupervisorName: string | null;
  completedSessions: number;
  lastSessionAt: string | null;
  overallScore: number | null;
  isProvisional: boolean;
  trend: 'improving' | 'declining' | 'steady' | 'insufficient_data';
}

export interface AdminSupervisorRow extends TherapistProfile {
  assignedTherapistCount: number;
  reviewedSessionsCount: number;
  pendingReviewsCount: number;
  lastReviewAt: string | null;
}

export interface PublicAppConfig {
  deepgramConfigured: boolean;
  aiGatewayConfigured: boolean;
  chatModelId: string;
  googleClientId: string | null;
  geminiConfigured: boolean;
  voiceMaxDurationSeconds: number;
  textMaxDurationSeconds: number;
  voices: Record<string, { provider: string; voiceId: string }>;
}
