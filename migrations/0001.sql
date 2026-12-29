CREATE TABLE settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  zone TEXT NOT NULL DEFAULT 'UTC',
  time TEXT NOT NULL DEFAULT '18:00',
  target INTEGER NOT NULL DEFAULT 4 CHECK (target BETWEEN 1 AND 7),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1))
);
INSERT INTO settings (id) VALUES (1);

CREATE TABLE entries (
  day TEXT PRIMARY KEY NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('done', 'skipped', 'snoozed')),
  minutes INTEGER NOT NULL DEFAULT 0,
  until INTEGER NOT NULL DEFAULT 0,
  CHECK (CASE status
    WHEN 'done' THEN minutes > 0 AND until = 0
    WHEN 'skipped' THEN minutes = 0 AND until = 0
    WHEN 'snoozed' THEN minutes = 0 AND until > 0
  END)
);
