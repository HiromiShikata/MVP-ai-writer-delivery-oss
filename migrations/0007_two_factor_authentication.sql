ALTER TABLE tenants ADD COLUMN require_totp INTEGER NOT NULL DEFAULT 0 CHECK (require_totp IN (0,1));
CREATE TABLE user_totp_credentials (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  encrypted_secret TEXT NOT NULL,
  nonce TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','active')),
  last_accepted_step INTEGER,
  created_at TEXT NOT NULL,
  activated_at TEXT
);
CREATE TABLE user_recovery_codes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  used_at TEXT
);
CREATE INDEX user_recovery_codes_user_used ON user_recovery_codes(user_id, used_at);
CREATE TABLE totp_login_challenges (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('totp','enrollment')),
  expires_at TEXT NOT NULL
);
CREATE INDEX totp_login_challenges_expiry ON totp_login_challenges(expires_at);
CREATE TABLE user_totp_attempt_guards (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  failed_attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempt_count >= 0),
  locked_until TEXT,
  updated_at TEXT NOT NULL
);
