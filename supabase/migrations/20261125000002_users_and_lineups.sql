-- 2/3 Multi-platform Users, Identities (WeChat MP + iOS Apple/WeChat), Groups (Matchups), Lineups & Push Targets
CREATE TABLE public.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nickname text NOT NULL DEFAULT 'NBA Fan',
  avatar_url text,
  lang text NOT NULL DEFAULT 'zh' CHECK (lang IN ('zh','en')),
  timezone text NOT NULL DEFAULT 'Asia/Shanghai',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz                      -- soft-delete for iOS App Store account deletion compliance
);

CREATE TABLE public.user_identities (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('wechat_mp','wechat_app','apple','email','phone')),
  provider_uid text NOT NULL,                 -- WeChat openid / Apple sub / email / phone
  unionid text,                               -- WeChat Open Platform unionid (links MP & iOS app)
  app_id text,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_uid)
);
CREATE INDEX user_identities_user_idx ON public.user_identities (user_id);
CREATE INDEX user_identities_unionid_idx ON public.user_identities (unionid) WHERE unionid IS NOT NULL;

-- Friends rooms (Matchups tab: PK leaderboard, custom fantasy scoring rules & salary cap)
CREATE TABLE public.groups (
  id bigserial PRIMARY KEY,
  name text NOT NULL,
  invite_code text NOT NULL UNIQUE DEFAULT substr(md5(random()::text || clock_timestamp()::text), 1, 8),
  owner_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  salary_cap bigint NOT NULL DEFAULT 150000000,
  rules jsonb NOT NULL DEFAULT '{}'::jsonb,    -- custom FantasyRules ({stats, doubleDouble, tripleDouble})
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.group_members (
  group_id bigint NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner','member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX group_members_user_idx ON public.group_members (user_id);

-- Daily 5-player lineup (solo when group_id IS NULL, or scoped to a friends room)
CREATE TABLE public.lineups (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  game_date date NOT NULL,                    -- US/Eastern contest day
  group_id bigint REFERENCES public.groups(id) ON DELETE CASCADE,
  slots jsonb NOT NULL DEFAULT '{}'::jsonb,   -- {C: {player_id, game_id, salary}, F1: {...}, F2: {...}, G1: {...}, G2: {...}}
  total_salary bigint NOT NULL DEFAULT 0,
  locked boolean NOT NULL DEFAULT false,
  version int NOT NULL DEFAULT 1,             -- optimistic concurrency across iOS / WeChat MP / H5
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (user_id, game_date, group_id)
);
CREATE INDEX lineups_user_day_idx ON public.lineups (user_id, game_date DESC);
CREATE INDEX lineups_group_day_idx ON public.lineups (group_id, game_date DESC) WHERE group_id IS NOT NULL;

-- Push notification targets (APNs for iOS, Subscribe Message for WeChat MP)
CREATE TABLE public.push_targets (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('ios_apns','wechat_mp','web_push')),
  token_or_openid text NOT NULL,
  template_id text,
  remaining_quota int NOT NULL DEFAULT 0,
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (platform, token_or_openid)
);
CREATE INDEX push_targets_user_idx ON public.push_targets (user_id) WHERE enabled;

CREATE TRIGGER users_upd BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER groups_upd BEFORE UPDATE ON public.groups FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER lineups_upd BEFORE UPDATE ON public.lineups FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER push_targets_upd BEFORE UPDATE ON public.push_targets FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
