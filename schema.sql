CREATE TABLE IF NOT EXISTS releases (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  artist text NOT NULL,
  title text NOT NULL
);
CREATE TABLE IF NOT EXISTS clients (
  email text PRIMARY KEY,
  password_hash text NOT NULL
);
CREATE TABLE IF NOT EXISTS release_access (
  email text REFERENCES clients ON DELETE CASCADE,
  release_id bigint REFERENCES releases ON DELETE CASCADE,
  PRIMARY KEY (email, release_id)
);
CREATE TABLE IF NOT EXISTS accounts (
  platform text NOT NULL DEFAULT 'meta',
  id text NOT NULL,
  name text NOT NULL,
  currency char(3) NOT NULL,
  timezone text NOT NULL,
  last_success timestamptz,
  sync_status text NOT NULL DEFAULT 'Pending',
  PRIMARY KEY (platform, id)
);
CREATE TABLE IF NOT EXISTS campaigns (
  platform text NOT NULL,
  account_id text NOT NULL,
  id text NOT NULL,
  name text NOT NULL,
  release_id bigint REFERENCES releases ON DELETE SET NULL,
  PRIMARY KEY (platform, account_id, id),
  FOREIGN KEY (platform, account_id) REFERENCES accounts
);
CREATE INDEX IF NOT EXISTS campaigns_release ON campaigns (release_id);
CREATE TABLE IF NOT EXISTS daily_performance (
  platform text NOT NULL,
  account_id text NOT NULL,
  campaign_id text NOT NULL,
  day date NOT NULL,
  spend numeric NOT NULL,
  impressions bigint NOT NULL,
  clicks bigint NOT NULL,
  lpv bigint,
  PRIMARY KEY (platform, account_id, campaign_id, day),
  FOREIGN KEY (platform, account_id, campaign_id) REFERENCES campaigns
);
CREATE TABLE IF NOT EXISTS login_limits (
  email text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  attempts integer NOT NULL
);
