export type SessionMode = 'vapi' | 'deepgram';

export type SessionStatus = 'active' | 'ended' | 'error';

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

export interface TherapistProfile {
  id: string;
  email: string | null;
  name: string;
  pictureUrl: string | null;
  trainingLevel: string | null;
  focusArea: string | null;
  authProvider: 'google' | 'profile';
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
  voice: ClientVoiceConfig;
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
  clientId: string;
  sessionNumber: number;
  mode: SessionMode;
  status: SessionStatus;
  memoryStatus: MemoryProcessingStatus;
  memoryError: string | null;
  startedAt: string;
  endedAt: string | null;
  durationSeconds: number | null;
  latencyMetrics: LatencySummary | null;
}

export interface SessionDetail extends SessionRecord {
  transcript: TranscriptMessage[];
  summary: SessionSummary | null;
  scorecard: SessionScorecard | null;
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

export interface PublicAppConfig {
  deepgramConfigured: boolean;
  googleClientId: string | null;
  geminiConfigured: boolean;
  voices: Record<string, { provider: string; voiceId: string }>;
}
