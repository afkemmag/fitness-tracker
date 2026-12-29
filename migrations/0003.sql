CREATE TABLE owner_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX owner_sessions_expiry ON owner_sessions (expires_at);
