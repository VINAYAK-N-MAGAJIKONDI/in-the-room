-- Migration 0001: Initial schema for In The Room

CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  age INTEGER NOT NULL,
  location TEXT NOT NULL,
  occupation TEXT NOT NULL,
  presenting_concern TEXT NOT NULL,
  profile_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  session_number INTEGER NOT NULL,
  mode TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  memory_status TEXT NOT NULL DEFAULT 'pending',
  memory_error TEXT,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  duration_seconds INTEGER,
  latency_metrics_json TEXT,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (client_id) REFERENCES clients(id)
);

CREATE INDEX IF NOT EXISTS idx_sessions_workspace_client
  ON sessions(workspace_id, client_id, session_number);

CREATE TABLE IF NOT EXISTS transcript_messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  speaker TEXT NOT NULL CHECK (speaker IN ('therapist', 'client')),
  content TEXT NOT NULL,
  turn_index INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_transcript_session
  ON transcript_messages(session_id, turn_index);

CREATE TABLE IF NOT EXISTS session_summaries (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL UNIQUE,
  workspace_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  summary_text TEXT NOT NULL,
  topics_json TEXT NOT NULL,
  unresolved_json TEXT NOT NULL,
  agreed_actions_json TEXT NOT NULL,
  developments_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_summaries_workspace_client
  ON session_summaries(workspace_id, client_id, created_at);

CREATE TABLE IF NOT EXISTS client_memories (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  source_session_id TEXT NOT NULL,
  source_session_number INTEGER NOT NULL,
  memory_type TEXT NOT NULL CHECK (
    memory_type IN (
      'client_fact',
      'therapist_suggestion',
      'client_intention',
      'emotional_theme',
      'unresolved_topic',
      'between_session_development',
      'correction',
      'ai_observation'
    )
  ),
  content TEXT NOT NULL,
  confidence TEXT NOT NULL CHECK (confidence IN ('explicit', 'inferred')),
  is_resolved INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (source_session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_memories_workspace_client
  ON client_memories(workspace_id, client_id, source_session_number);

CREATE TABLE IF NOT EXISTS session_memory_loads (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  loaded_memory_ids_json TEXT NOT NULL,
  loaded_summary_ids_json TEXT NOT NULL,
  context_preview TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);
