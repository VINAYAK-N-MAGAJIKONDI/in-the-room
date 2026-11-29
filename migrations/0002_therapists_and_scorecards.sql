-- Migration 0002: Therapist accounts & Gemini structured scorecards

CREATE TABLE IF NOT EXISTS therapists (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,
  name TEXT NOT NULL,
  picture_url TEXT,
  training_level TEXT,
  focus_area TEXT,
  auth_provider TEXT NOT NULL DEFAULT 'profile',
  created_at TEXT NOT NULL,
  last_login_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS session_scorecards (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL UNIQUE,
  workspace_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  overall_impression TEXT NOT NULL,
  dimensions_json TEXT NOT NULL,
  strengths_json TEXT NOT NULL,
  growth_areas_json TEXT NOT NULL,
  next_session_focus TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

ALTER TABLE sessions ADD COLUMN therapist_id TEXT;
