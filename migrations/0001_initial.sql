CREATE TABLE profiles (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  key_hash TEXT NOT NULL UNIQUE
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_expiration ON sessions(expires_at);

CREATE TABLE entries (
  id TEXT PRIMARY KEY NOT NULL,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  category TEXT NOT NULL CHECK (category IN ('theory', 'practice', 'reading', 'review')),
  minutes INTEGER NOT NULL CHECK (minutes BETWEEN 1 AND 720),
  date TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 140),
  created_at INTEGER NOT NULL
);
CREATE INDEX entries_by_profile ON entries(profile_id, date DESC, created_at DESC);
