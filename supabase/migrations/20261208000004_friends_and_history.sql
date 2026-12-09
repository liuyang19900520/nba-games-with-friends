-- 4/4 Friends (friend code, requests, list) & Personal Game History / Settlement Results
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS friend_code text UNIQUE DEFAULT upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));

UPDATE public.users
SET friend_code = upper(substr(md5(id::text || clock_timestamp()::text), 1, 8))
WHERE friend_code IS NULL;

CREATE TABLE IF NOT EXISTS public.friendships (
  id bigserial PRIMARY KEY,
  requester_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  addressee_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (requester_id <> addressee_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS friendships_pair_uniq
  ON public.friendships (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));
CREATE INDEX IF NOT EXISTS friendships_req_idx ON public.friendships (requester_id, status);
CREATE INDEX IF NOT EXISTS friendships_addr_idx ON public.friendships (addressee_id, status);

CREATE TABLE IF NOT EXISTS public.lineup_results (
  id bigserial PRIMARY KEY,
  lineup_id bigint NOT NULL REFERENCES public.lineups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  game_date date NOT NULL,
  group_id bigint REFERENCES public.groups(id) ON DELETE CASCADE,
  group_name text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'live', 'missing_stats', 'final')),
  score numeric(7,1) NOT NULL DEFAULT 0,
  rank int,
  total_entries int NOT NULL DEFAULT 1,
  slots_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  settled_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (lineup_id)
);

CREATE INDEX IF NOT EXISTS lineup_results_user_date_idx
  ON public.lineup_results (user_id, game_date DESC, id DESC);

CREATE TRIGGER friendships_upd BEFORE UPDATE ON public.friendships
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER lineup_results_upd BEFORE UPDATE ON public.lineup_results
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lineup_results ENABLE ROW LEVEL SECURITY;

CREATE POLICY friendships_participant_read ON public.friendships FOR SELECT TO authenticated
  USING (requester_id = auth.uid() OR addressee_id = auth.uid());
CREATE POLICY friendships_participant_write ON public.friendships FOR ALL TO authenticated
  USING (requester_id = auth.uid() OR addressee_id = auth.uid())
  WITH CHECK (requester_id = auth.uid() OR addressee_id = auth.uid());

CREATE POLICY lineup_results_self_read ON public.lineup_results FOR SELECT TO authenticated
  USING (user_id = auth.uid());
