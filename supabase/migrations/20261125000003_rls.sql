-- 3/3 Row Level Security
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY[
    'sync_runs','external_id_map','teams','players','games',
    'player_game_stats','player_season_stats','team_season_stats',
    'users','user_identities','groups','group_members','lineups','push_targets'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;

  -- Public read-only NBA data (anon + authenticated)
  FOREACH t IN ARRAY ARRAY[
    'teams','players','games','player_game_stats','player_season_stats','team_season_stats'
  ] LOOP
    EXECUTE format('CREATE POLICY read_all ON public.%I FOR SELECT USING (true)', t);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.is_group_member(g bigint) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT EXISTS (SELECT 1 FROM public.group_members WHERE group_id = g AND user_id = auth.uid()) $$;

CREATE POLICY users_self_read ON public.users FOR SELECT TO authenticated USING (id = auth.uid() AND deleted_at IS NULL);
CREATE POLICY users_self_upd ON public.users FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

CREATE POLICY identities_self_read ON public.user_identities FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE POLICY groups_member_read ON public.groups FOR SELECT TO authenticated USING (public.is_group_member(id) OR owner_id = auth.uid());
CREATE POLICY groups_owner_write ON public.groups FOR ALL TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());

CREATE POLICY gm_member_read ON public.group_members FOR SELECT TO authenticated USING (public.is_group_member(group_id));
CREATE POLICY gm_self_del ON public.group_members FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE POLICY lineups_read ON public.lineups FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR (group_id IS NOT NULL AND public.is_group_member(group_id)));
CREATE POLICY lineups_self_write ON public.lineups FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY push_targets_self_all ON public.push_targets FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
