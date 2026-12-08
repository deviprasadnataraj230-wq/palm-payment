CREATE TABLE IF NOT EXISTS pp_users (
 id uuid PRIMARY KEY, username varchar(24) UNIQUE NOT NULL, display_name varchar(64) NOT NULL,
 password_hash text NOT NULL, role text NOT NULL DEFAULT 'member' CHECK(role IN ('member','admin')),
 balance integer NOT NULL DEFAULT 100000 CHECK(balance>=0), enrolled boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS pp_sessions (
 token_hash char(64) PRIMARY KEY, user_id uuid NOT NULL REFERENCES pp_users(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS pp_sessions_exp ON pp_sessions(expires_at);
CREATE TABLE IF NOT EXISTS pp_verifications (
 id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES pp_users(id) ON DELETE CASCADE,
 session_hash char(64) NOT NULL REFERENCES pp_sessions(token_hash) ON DELETE CASCADE,
 accepted boolean NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL, used_at timestamptz
);
CREATE INDEX IF NOT EXISTS pp_verify_user ON pp_verifications(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS pp_transactions (
 id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES pp_users(id) ON DELETE CASCADE,
 amount integer NOT NULL CHECK(amount>0), merchant varchar(80) NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pp_transactions_user ON pp_transactions(user_id,created_at DESC);
