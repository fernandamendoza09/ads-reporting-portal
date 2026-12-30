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
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS objective text;
ALTER TABLE daily_performance ADD COLUMN IF NOT EXISTS reach bigint;
ALTER TABLE daily_performance ADD COLUMN IF NOT EXISTS conversions bigint;
ALTER TABLE daily_performance ADD COLUMN IF NOT EXISTS revenue numeric;
CREATE TABLE IF NOT EXISTS ads (
  platform text NOT NULL,
  account_id text NOT NULL,
  id text NOT NULL,
  campaign_id text NOT NULL,
  name text NOT NULL,
  thumbnail_url text,
  format text,
  PRIMARY KEY (platform, account_id, id),
  FOREIGN KEY (platform, account_id) REFERENCES accounts
);
CREATE TABLE IF NOT EXISTS ad_daily (
  platform text NOT NULL,
  account_id text NOT NULL,
  ad_id text NOT NULL,
  campaign_id text NOT NULL,
  day date NOT NULL,
  spend numeric NOT NULL,
  impressions bigint NOT NULL,
  clicks bigint NOT NULL,
  lpv bigint,
  conversions bigint,
  revenue numeric,
  PRIMARY KEY (platform, account_id, ad_id, day),
  FOREIGN KEY (platform, account_id, ad_id) REFERENCES ads
);
CREATE TABLE IF NOT EXISTS platform_daily (
  platform text NOT NULL,
  account_id text NOT NULL,
  campaign_id text NOT NULL,
  day date NOT NULL,
  publisher text NOT NULL,
  spend numeric NOT NULL,
  impressions bigint NOT NULL,
  clicks bigint NOT NULL,
  PRIMARY KEY (platform, account_id, campaign_id, day, publisher)
);
CREATE TABLE IF NOT EXISTS demographic_daily (
  platform text NOT NULL,
  account_id text NOT NULL,
  campaign_id text NOT NULL,
  day date NOT NULL,
  age text NOT NULL,
  gender text NOT NULL,
  spend numeric NOT NULL,
  impressions bigint NOT NULL,
  clicks bigint NOT NULL,
  PRIMARY KEY (platform, account_id, campaign_id, day, age, gender)
);
ALTER TABLE daily_performance ADD COLUMN IF NOT EXISTS views bigint;
ALTER TABLE ad_daily ADD COLUMN IF NOT EXISTS views bigint;

CREATE TABLE IF NOT EXISTS ads_proposals (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  data jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ads_proposal_shares (
  token text PRIMARY KEY,
  proposal_id bigint NOT NULL REFERENCES ads_proposals(id) ON DELETE CASCADE,
  data jsonb NOT NULL,
  accepted_at timestamptz,
  accepted_by text,
  revoked_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS ads_proposal_active_share
  ON ads_proposal_shares(proposal_id) WHERE revoked_at IS NULL;


CREATE TABLE IF NOT EXISTS qualified_listens (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_key text NOT NULL UNIQUE,
  track_uri text NOT NULL,
  track_title text,
  qualified_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS qualified_listens_track_time ON qualified_listens (track_uri, qualified_at DESC);

ALTER TABLE qualified_listens ADD COLUMN IF NOT EXISTS artist_name text;
CREATE INDEX IF NOT EXISTS qualified_listens_artist_time ON qualified_listens (artist_name, qualified_at DESC);

-- A null token records revocation, including for initial links.
CREATE TABLE IF NOT EXISTS report_links (
  release_id bigint PRIMARY KEY REFERENCES releases(id) ON DELETE CASCADE,
  token text UNIQUE CHECK (token ~ '^[0-9a-f]{48}$')
);

-- Independent of daily_performance, which gets refreshed by the importer.
CREATE TABLE IF NOT EXISTS youtube_public_daily (
  platform text NOT NULL CHECK (platform='google'),
  account_id text NOT NULL,
  campaign_id text NOT NULL,
  day date NOT NULL,
  public_views bigint CHECK (public_views >= 0),
  PRIMARY KEY (platform,account_id,campaign_id,day),
  FOREIGN KEY (platform,account_id,campaign_id) REFERENCES campaigns(platform,account_id,id) ON DELETE CASCADE
);
