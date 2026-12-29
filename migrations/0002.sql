CREATE TABLE IF NOT EXISTS telegram_deliveries (
  day TEXT NOT NULL,
  slot TEXT NOT NULL CHECK (slot IN ('initial', 'followup')),
  claimed_at INTEGER NOT NULL,
  PRIMARY KEY (day, slot)
);

CREATE TABLE IF NOT EXISTS telegram_updates (
  update_id INTEGER PRIMARY KEY,
  claimed_at INTEGER NOT NULL
);
