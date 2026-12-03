-- Migration 0004: Multi-role RBAC (Admin, Supervisor, Therapist), Text Sessions,
-- Hard 60-min Voice Limits, 12-Competency Evaluations, Supervisor Reviews,
-- Message Perception Lab, Notifications, and Audit Logs.

-- 1. Extend therapists/users table with role & account status
ALTER TABLE therapists ADD COLUMN role TEXT NOT NULL DEFAULT 'therapist';
ALTER TABLE therapists ADD COLUMN status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE therapists ADD COLUMN invited_by TEXT;
ALTER TABLE therapists ADD COLUMN updated_at TEXT;

CREATE INDEX IF NOT EXISTS idx_therapists_role_status ON therapists(role, status);

-- 2. Supervisor <-> Therapist assignments
CREATE TABLE IF NOT EXISTS supervisor_therapist_assignments (
  id TEXT PRIMARY KEY,
  supervisor_id TEXT NOT NULL,
  therapist_id TEXT NOT NULL,
  assigned_by TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  ended_at TEXT,
  FOREIGN KEY (supervisor_id) REFERENCES therapists(id) ON DELETE CASCADE,
  FOREIGN KEY (therapist_id) REFERENCES therapists(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_assignments_supervisor
  ON supervisor_therapist_assignments(supervisor_id, is_active);
CREATE INDEX IF NOT EXISTS idx_assignments_therapist
  ON supervisor_therapist_assignments(therapist_id, is_active);

-- 3. Extend clients table with text communication style, difficulty & active flag
ALTER TABLE clients ADD COLUMN communication_style TEXT;
ALTER TABLE clients ADD COLUMN preferred_modality TEXT NOT NULL DEFAULT 'both';
ALTER TABLE clients ADD COLUMN difficulty_level TEXT NOT NULL DEFAULT 'intermediate';
ALTER TABLE clients ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1;

-- 4. Extend sessions with shared lifecycle, modality, hard deadline & review status
ALTER TABLE sessions ADD COLUMN modality TEXT NOT NULL DEFAULT 'voice';
ALTER TABLE sessions ADD COLUMN lifecycle_status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE sessions ADD COLUMN terminated_reason TEXT;
ALTER TABLE sessions ADD COLUMN max_duration_seconds INTEGER NOT NULL DEFAULT 3600;
ALTER TABLE sessions ADD COLUMN hard_deadline_at TEXT;
ALTER TABLE sessions ADD COLUMN supervisor_review_status TEXT NOT NULL DEFAULT 'not_requested';
ALTER TABLE sessions ADD COLUMN objectives_json TEXT;

CREATE INDEX IF NOT EXISTS idx_sessions_therapist ON sessions(therapist_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_lifecycle ON sessions(lifecycle_status, supervisor_review_status);

-- 5. Text session messages (deduplicated via client_message_id)
CREATE TABLE IF NOT EXISTS session_messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  sender TEXT NOT NULL CHECK (sender IN ('therapist', 'client')),
  content TEXT NOT NULL,
  turn_index INTEGER NOT NULL,
  client_message_id TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_session_messages_dedup
  ON session_messages(session_id, client_message_id)
  WHERE client_message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_session_messages_order
  ON session_messages(session_id, turn_index);

-- 6. Structured 12-competency AI evaluations
CREATE TABLE IF NOT EXISTS ai_evaluations (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL UNIQUE,
  therapist_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  modality TEXT NOT NULL,
  summary_text TEXT NOT NULL,
  themes_json TEXT NOT NULL,
  disclosures_json TEXT NOT NULL,
  positive_moments_json TEXT NOT NULL,
  missed_opportunities_json TEXT NOT NULL,
  inappropriate_responses_json TEXT NOT NULL,
  communication_quality TEXT NOT NULL,
  competency_scores_json TEXT NOT NULL,
  evidence_excerpts_json TEXT NOT NULL,
  recommendations_json TEXT NOT NULL,
  next_objectives_json TEXT NOT NULL,
  uncertainty_notes TEXT NOT NULL,
  overall_score INTEGER NOT NULL,
  rubric_version TEXT NOT NULL DEFAULT '1.0.0',
  created_at TEXT NOT NULL,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS competency_scores (
  id TEXT PRIMARY KEY,
  evaluation_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  therapist_id TEXT NOT NULL,
  competency_key TEXT NOT NULL,
  competency_name TEXT NOT NULL,
  score INTEGER NOT NULL,
  evidence_quote TEXT NOT NULL,
  rationale TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (evaluation_id) REFERENCES ai_evaluations(id) ON DELETE CASCADE,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_competency_scores_therapist
  ON competency_scores(therapist_id, competency_key, created_at);

-- 7. Historical therapist performance snapshots
CREATE TABLE IF NOT EXISTS therapist_performance_snapshots (
  id TEXT PRIMARY KEY,
  therapist_id TEXT NOT NULL,
  overall_score INTEGER NOT NULL,
  raw_weighted_score INTEGER NOT NULL,
  is_provisional INTEGER NOT NULL DEFAULT 1,
  evaluated_session_count INTEGER NOT NULL,
  voice_score INTEGER,
  text_score INTEGER,
  competency_breakdown_json TEXT NOT NULL,
  rubric_version TEXT NOT NULL DEFAULT '1.0.0',
  created_at TEXT NOT NULL,
  FOREIGN KEY (therapist_id) REFERENCES therapists(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_perf_snapshots_therapist
  ON therapist_performance_snapshots(therapist_id, created_at DESC);

-- 8. Supervisor reviews & immutable feedback history
CREATE TABLE IF NOT EXISTS supervisor_reviews (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  therapist_id TEXT NOT NULL,
  supervisor_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed')),
  private_notes TEXT,
  overall_feedback TEXT NOT NULL,
  strengths_notes TEXT,
  improvement_notes TEXT,
  recommended_scenario TEXT,
  follow_up_action TEXT,
  competency_feedback_json TEXT NOT NULL DEFAULT '[]',
  highlighted_excerpts_json TEXT NOT NULL DEFAULT '[]',
  acknowledged_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
  FOREIGN KEY (therapist_id) REFERENCES therapists(id) ON DELETE CASCADE,
  FOREIGN KEY (supervisor_id) REFERENCES therapists(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_supervisor_reviews_session_sup
  ON supervisor_reviews(session_id, supervisor_id);

CREATE TABLE IF NOT EXISTS supervisor_feedback_history (
  id TEXT PRIMARY KEY,
  review_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  therapist_id TEXT NOT NULL,
  supervisor_id TEXT NOT NULL,
  feedback_type TEXT NOT NULL,
  content TEXT NOT NULL,
  competency_key TEXT,
  excerpt_ref TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (review_id) REFERENCES supervisor_reviews(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_feedback_history_therapist
  ON supervisor_feedback_history(therapist_id, created_at DESC);

-- 9. Message Perception Lab exercises & user attempts
CREATE TABLE IF NOT EXISTS perception_exercises (
  id TEXT PRIMARY KEY,
  prompt_message TEXT NOT NULL,
  context_note TEXT NOT NULL,
  target_client_ids_json TEXT NOT NULL,
  learning_goal TEXT NOT NULL,
  difficulty TEXT NOT NULL DEFAULT 'intermediate',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS perception_attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  exercise_id TEXT,
  message_text TEXT NOT NULL,
  predicted_interpretation TEXT NOT NULL,
  selected_client_ids_json TEXT NOT NULL,
  ai_interpretations_json TEXT NOT NULL,
  learning_feedback TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES therapists(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_perception_attempts_user
  ON perception_attempts(user_id, created_at DESC);

-- 10. In-app notifications
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link_view TEXT,
  link_id TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES therapists(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_notifications_user
  ON notifications(user_id, is_read, created_at DESC);

-- 11. Audit logs for administrative & supervisory actions
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  details_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created
  ON audit_logs(created_at DESC);
