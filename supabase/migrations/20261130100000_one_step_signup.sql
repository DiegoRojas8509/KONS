-- One-step artist signup (SCRUM-40, SCRUM-41).
-- 1) artists.portfolio_url (public credit, next to Instagram).
-- 2) A PENDING artist may already manage its own drafts (galleries, artworks, images); a rejected one may not.
-- 3) review_entity refuses to approve an artwork whose artist is not approved yet, so nothing reaches the catalog early.
-- 4) The signup trigger also stores the city from the auth metadata.

-- 1) portfolio_url ---------------------------------------------------------------------------
alter table public.artists
  add column portfolio_url text,
  add constraint artists_portfolio_url_format
    check (portfolio_url is null or (portfolio_url ~ '^https?://[^\s]+$' and length(portfolio_url) <= 300));

grant select (portfolio_url) on public.artists to anon;
grant insert (portfolio_url), update (portfolio_url) on public.artists to authenticated;

-- 2) active (= pending or approved) artist id --------------------------------------------------
create function private.current_active_artist_id()
returns uuid language sql stable security definer set search_path = ''
as $$
  select a.id from public.artists a
  where a.profile_id = (select auth.uid()) and a.status in ('pending', 'approved');
$$;
revoke execute on function private.current_active_artist_id() from public, anon;
grant execute on function private.current_active_artist_id() to authenticated;

-- galleries
drop policy galleries_insert on public.galleries;
create policy galleries_insert on public.galleries for insert to authenticated
  with check (artist_id = (select private.current_active_artist_id()));
drop policy galleries_update on public.galleries;
create policy galleries_update on public.galleries for update to authenticated
  using (artist_id = (select private.current_active_artist_id()))
  with check (artist_id = (select private.current_active_artist_id()));
drop policy galleries_delete on public.galleries;
create policy galleries_delete on public.galleries for delete to authenticated
  using (artist_id = (select private.current_active_artist_id()));

-- artworks (same shape as 20261021130000_security_hardening, qualified columns)
drop policy artworks_insert_own on public.artworks;
create policy artworks_insert_own on public.artworks for insert to authenticated
  with check (
    artworks.artist_id = (select private.current_active_artist_id())
    and (artworks.gallery_id is null or exists (
      select 1 from public.galleries g where g.id = artworks.gallery_id and g.artist_id = artworks.artist_id))
  );
drop policy artworks_update_own on public.artworks;
create policy artworks_update_own on public.artworks for update to authenticated
  using (artworks.artist_id = (select private.current_active_artist_id()) and artworks.status in ('draft', 'rejected'))
  with check (
    artworks.artist_id = (select private.current_active_artist_id())
    and artworks.status in ('draft', 'pending_review', 'retired')
    and (artworks.gallery_id is null or exists (
      select 1 from public.galleries g where g.id = artworks.gallery_id and g.artist_id = artworks.artist_id))
  );

-- artwork_images
drop policy artwork_images_insert_own on public.artwork_images;
create policy artwork_images_insert_own on public.artwork_images for insert to authenticated
  with check (exists (select 1 from public.artworks w
                      where w.id = artwork_images.artwork_id and w.artist_id = (select private.current_active_artist_id())
                        and w.status in ('draft', 'rejected')));
drop policy artwork_images_update_own on public.artwork_images;
create policy artwork_images_update_own on public.artwork_images for update to authenticated
  using (exists (select 1 from public.artworks w
                 where w.id = artwork_images.artwork_id and w.artist_id = (select private.current_active_artist_id())
                   and w.status in ('draft', 'rejected')))
  with check (exists (select 1 from public.artworks w
                      where w.id = artwork_images.artwork_id and w.artist_id = (select private.current_active_artist_id())
                        and w.status in ('draft', 'rejected')));
drop policy artwork_images_delete_own on public.artwork_images;
create policy artwork_images_delete_own on public.artwork_images for delete to authenticated
  using (exists (select 1 from public.artworks w
                 where w.id = artwork_images.artwork_id and w.artist_id = (select private.current_active_artist_id())
                   and w.status in ('draft', 'rejected')));

-- storage (bucket 'artworks')
drop policy artworks_bucket_insert on storage.objects;
create policy artworks_bucket_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'artworks'
    and (storage.foldername(name))[1] = (select private.current_active_artist_id())::text
    and exists (
      select 1 from public.artworks w
      where w.id::text = (storage.foldername(name))[2]
        and w.artist_id = (select private.current_active_artist_id())
        and w.status in ('draft', 'rejected')
    )
  );
drop policy artworks_bucket_delete on storage.objects;
create policy artworks_bucket_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'artworks'
    and (storage.foldername(name))[1] = (select private.current_active_artist_id())::text
    and exists (
      select 1 from public.artworks w
      where w.id::text = (storage.foldername(name))[2]
        and w.artist_id = (select private.current_active_artist_id())
        and w.status in ('draft', 'rejected')
    )
  );

-- 3) approval lock ------------------------------------------------------------------------------
create or replace function public.review_entity(
  p_entity_type public.review_entity,
  p_entity_id   uuid,
  p_decision    public.review_decision,
  p_notes       text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_reviewer uuid := (select auth.uid());
  v_rows int;
begin
  if not (select private.is_operator()) then
    raise exception 'only operators can review' using errcode = '42501';
  end if;
  if p_decision = 'rejected' and length(btrim(coalesce(p_notes, ''))) = 0 then
    raise exception 'a rejection requires a note' using errcode = '22023';
  end if;

  if p_entity_type = 'artist' then
    update public.artists
       set status = p_decision::text::public.review_status, reviewed_at = now(), reviewed_by = v_reviewer
     where id = p_entity_id and status = 'pending';
  else
    -- An artwork can only be approved once its artist is approved.
    if p_decision = 'approved' and not exists (
      select 1 from public.artworks w join public.artists a on a.id = w.artist_id
      where w.id = p_entity_id and a.status = 'approved'
    ) then
      raise exception 'artist not approved' using errcode = '22023';
    end if;
    update public.artworks
       set status = p_decision::text::public.artwork_status, reviewed_at = now(), reviewed_by = v_reviewer
     where id = p_entity_id and status = 'pending_review';
  end if;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'entity not found or not pending review' using errcode = 'P0002';
  end if;

  insert into public.review_logs (entity_type, entity_id, reviewer_id, decision, notes)
  values (p_entity_type, p_entity_id, v_reviewer, p_decision, nullif(btrim(p_notes), ''));
end;
$$;

-- 4) signup trigger also takes the city ---------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_full_name text := left(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), 80);
  v_display   text := left(coalesce(
                        nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
                        v_full_name,
                        nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
                        'Artista'), 80);
  v_city      text := left(nullif(btrim(new.raw_user_meta_data ->> 'city'), ''), 80);
begin
  insert into public.profiles (id, role, full_name, email)
  values (new.id, 'artist', v_full_name, new.email);

  insert into public.artists (profile_id, display_name, city)
  values (new.id, v_display, v_city);

  return new;
end;
$$;
revoke execute on function private.handle_new_user() from public, anon, authenticated;
