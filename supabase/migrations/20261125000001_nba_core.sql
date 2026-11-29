-- 1/3 NBA Core Data (source-agnostic, driven by v2 frontend UI)
CREATE OR REPLACE FUNCTION public.set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;

-- Sync job tracking
CREATE TABLE public.sync_runs (
  id bigserial PRIMARY KEY,
  source text NOT NULL,                       -- e.g. 'nba_cdn', 'nba_stats', 'balldontlie'
  job_type text NOT NULL,                     -- 'teams', 'roster', 'schedule', 'live', 'postgame', 'season_agg'
  scope text,                                 -- e.g. '2026-11-25' or 'season:2027'
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running','ok','error')),
  items_synced int NOT NULL DEFAULT 0,
  error text,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX sync_runs_idx ON public.sync_runs (job_type, started_at DESC);

-- Decouples internal IDs from any external provider ID
CREATE TABLE public.external_id_map (
  entity_type text NOT NULL CHECK (entity_type IN ('team','player','game')),
  internal_id bigint NOT NULL,
  source text NOT NULL,
  external_id text NOT NULL,
  PRIMARY KEY (entity_type, source, external_id),
  UNIQUE (entity_type, internal_id, source)
);

-- 1. Teams (covers /teams, /teams/:id, /standings)
CREATE TABLE public.teams (
  id int PRIMARY KEY,                         -- standard NBA team id (e.g. 1610612747) or internal id
  abbr text NOT NULL UNIQUE,                  -- LAL, BOS, GSW...
  name text NOT NULL,                         -- Los Angeles Lakers
  name_zh text NOT NULL,                      -- 洛杉矶湖人
  short_name text NOT NULL,                   -- Lakers
  short_name_zh text NOT NULL,                -- 湖人
  location text,                              -- Los Angeles
  conference text NOT NULL CHECK (conference IN ('East','West')),
  division text NOT NULL,
  division_zh text NOT NULL,
  color text,
  alt_color text,
  logo_url text,
  venue jsonb,                                -- {name, city, state, capacity, image_url}
  coaches jsonb NOT NULL DEFAULT '[]'::jsonb, -- [{id, name, role, experience}]
  executives jsonb,                           -- [{name, role}] nullable
  standing jsonb,                             -- {conf_rank, seed, wins, losses, win_pct, games_behind, home, away, conf, div, last10, streak, ppg, opp_ppg, diff, summary, clincher}
  record_splits jsonb,                        -- {overall:{wins,losses,...}, home:{...}, road:{...}}
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Players (covers /players, /players/:id, /teams/:id roster, /injuries)
CREATE TABLE public.players (
  id bigint PRIMARY KEY,
  name text NOT NULL,
  name_zh text,
  first_name text,
  last_name text,
  short_name text,                            -- e.g. L. James
  team_id int REFERENCES public.teams(id) ON DELETE SET NULL,
  position text,                              -- PG, SG, SF, PF, C, G, F
  position_zh text,
  pos_group text CHECK (pos_group IN ('G','F','C')),
  jersey text,
  headshot_url text,
  salary bigint,                              -- current season salary (USD)
  is_active boolean NOT NULL DEFAULT true,
  status text DEFAULT 'Active',
  injury_status text,                         -- Out, Day-To-Day, Questionable, Doubtful, Probable
  injury_status_zh text,                      -- 缺阵, 每日观察, 出战成疑...
  injury jsonb,                               -- {status, status_zh, date, type, detail, side, return_date, short_comment, long_comment}
  bio jsonb NOT NULL DEFAULT '{}'::jsonb,     -- {height_in, height, weight_lb, weight, birth_date, age, birth_place, college, draft:{year,round,pick,team,display}, experience, debut_year}
  contracts jsonb NOT NULL DEFAULT '[]'::jsonb, -- [{season, salary, team_abbr}]
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX players_team_idx ON public.players (team_id) WHERE is_active;
CREATE INDEX players_name_idx ON public.players (lower(name));
CREATE INDEX players_injury_idx ON public.players (team_id) WHERE injury_status IS NOT NULL;

-- 3. Games (covers /games, /games/:id, /teams/:id schedule)
CREATE TABLE public.games (
  id bigint PRIMARY KEY,
  season int NOT NULL,                        -- ending year: 2027 = 2026-27
  season_type smallint NOT NULL DEFAULT 2,    -- 1=Pre, 2=Regular, 3=Playoffs, 5=Play-In
  game_date date NOT NULL,                    -- US/Eastern contest day YYYY-MM-DD
  start_time timestamptz NOT NULL,            -- UTC tipoff
  home_team_id int NOT NULL REFERENCES public.teams(id),
  away_team_id int NOT NULL REFERENCES public.teams(id),
  state text NOT NULL DEFAULT 'pre' CHECK (state IN ('pre','in','final')),
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','live','final','postponed','canceled')),
  status_zh text,
  status_detail text,
  period smallint DEFAULT 0,
  clock text,
  home_score int DEFAULT 0,
  away_score int DEFAULT 0,
  home_record text,
  away_record text,
  linescores jsonb NOT NULL DEFAULT '{}'::jsonb,      -- {home:[30,28,...], away:[25,30,...]}
  leaders jsonb NOT NULL DEFAULT '{}'::jsonb,         -- {home:{pts,reb,ast}, away:{pts,reb,ast}, detail:[...]}
  team_stats jsonb NOT NULL DEFAULT '[]'::jsonb,      -- [{team_id, home_away, stats:{...}}]
  plays jsonb NOT NULL DEFAULT '[]'::jsonb,           -- [{seq, id, period, clock, type, text, team_id, scoring, away_score, home_score, wallclock}]
  win_probability jsonb NOT NULL DEFAULT '[]'::jsonb, -- [{seq, home_win_pct, tie_pct}]
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,            -- {venue, attendance, neutral_site, broadcasts, officials, odds, season_series, injuries}
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX games_date_idx ON public.games (game_date);
CREATE INDEX games_home_idx ON public.games (home_team_id, season);
CREATE INDEX games_away_idx ON public.games (away_team_id, season);
CREATE INDEX games_live_idx ON public.games (state) WHERE state <> 'final';

-- 4. Player Game Stats (box score + player game log + season aggregation source)
CREATE TABLE public.player_game_stats (
  game_id bigint NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  player_id bigint NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  team_id int NOT NULL REFERENCES public.teams(id),
  starter boolean NOT NULL DEFAULT false,
  dnp boolean NOT NULL DEFAULT false,
  dnp_reason text,
  minutes smallint,
  pts smallint, reb smallint, oreb smallint, dreb smallint,
  ast smallint, stl smallint, blk smallint, tov smallint, pf smallint,
  fgm smallint, fga smallint, fg3m smallint, fg3a smallint, ftm smallint, fta smallint,
  plus_minus smallint,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (game_id, player_id)
);
CREATE INDEX pgs_player_idx ON public.player_game_stats (player_id, game_id DESC);

-- 5. Player Season Stats (aggregated/synced per season & type, precomputed ranks)
CREATE TABLE public.player_season_stats (
  player_id bigint NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  season int NOT NULL,
  season_type smallint NOT NULL DEFAULT 2,
  team_id int REFERENCES public.teams(id),
  gp int NOT NULL DEFAULT 0,
  gs int NOT NULL DEFAULT 0,
  min numeric(5,1), pts numeric(5,1), reb numeric(5,1), oreb numeric(5,1), dreb numeric(5,1),
  ast numeric(5,1), stl numeric(5,1), blk numeric(5,1), tov numeric(5,1), pf numeric(5,1),
  fgm numeric(5,1), fga numeric(5,1), fg_pct numeric(5,1),
  fg3m numeric(5,1), fg3a numeric(5,1), fg3_pct numeric(5,1),
  ftm numeric(5,1), fta numeric(5,1), ft_pct numeric(5,1),
  ts_pct numeric(5,1), efg_pct numeric(5,1),
  per numeric(5,1), nba_rating numeric(5,1), usage_rate numeric(5,1), vorp numeric(5,1),
  ast_to numeric(5,2), stl_to numeric(5,2), reb_rate numeric(5,1), pts_per_poss numeric(5,2), plus_minus numeric(5,1),
  dd2 int DEFAULT 0, td3 int DEFAULT 0,
  pts_total int DEFAULT 0, reb_total int DEFAULT 0, ast_total int DEFAULT 0,
  stl_total int DEFAULT 0, blk_total int DEFAULT 0, fg3m_total int DEFAULT 0,
  qualified boolean NOT NULL DEFAULT false,
  ranks jsonb NOT NULL DEFAULT '{}'::jsonb,   -- {pts: 3, reb: 12, ...}
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, season, season_type)
);
CREATE INDEX pss_season_idx ON public.player_season_stats (season, season_type);

-- 6. Team Season Stats (covers /api/v1/stats/teams & team stats tab)
CREATE TABLE public.team_season_stats (
  team_id int NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  season int NOT NULL,
  season_type smallint NOT NULL DEFAULT 2,
  gp int NOT NULL DEFAULT 0,
  pts numeric(5,1), reb numeric(5,1), ast numeric(5,1), stl numeric(5,1), blk numeric(5,1), tov numeric(5,1),
  fg_pct numeric(5,1), fg3_pct numeric(5,1), ft_pct numeric(5,1), oreb numeric(5,1),
  pts_in_paint numeric(5,1), fast_break_pts numeric(5,1), opp_pts numeric(5,1),
  ranks jsonb NOT NULL DEFAULT '{}'::jsonb,   -- {pts: {value, display, rank}, ...}
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, season, season_type)
);

CREATE TRIGGER teams_upd BEFORE UPDATE ON public.teams FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER players_upd BEFORE UPDATE ON public.players FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER games_upd BEFORE UPDATE ON public.games FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER pgs_upd BEFORE UPDATE ON public.player_game_stats FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER pss_upd BEFORE UPDATE ON public.player_season_stats FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER tss_upd BEFORE UPDATE ON public.team_season_stats FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
