-- Closing review of Sprint 1: constraints that must hold even when PostgREST is called directly (bypassing Server Actions).

-- 1) Gallery ownership check was a tautology: inside the subquery an unqualified `artist_id` resolved to g.artist_id,
--    so `g.artist_id = artist_id` was always true. Qualify the outer row explicitly.
drop policy artworks_insert_own on public.artworks;
create policy artworks_insert_own on public.artworks for insert to authenticated
  with check (
    artworks.artist_id = (select private.current_approved_artist_id())
    and (artworks.gallery_id is null or exists (
      select 1 from public.galleries g where g.id = artworks.gallery_id and g.artist_id = artworks.artist_id))
  );

drop policy artworks_update_own on public.artworks;
create policy artworks_update_own on public.artworks for update to authenticated
  using (artworks.artist_id = (select private.current_approved_artist_id()) and artworks.status in ('draft', 'rejected'))
  with check (
    artworks.artist_id = (select private.current_approved_artist_id())
    and artworks.status in ('draft', 'pending_review', 'retired')
    and (artworks.gallery_id is null or exists (
      select 1 from public.galleries g where g.id = artworks.gallery_id and g.artist_id = artworks.artist_id))
  );

-- 2) Length / format limits (same limits the Zod schemas enforce).
alter table public.artists
  add constraint artists_text_limits check (
    length(display_name) <= 80 and length(coalesce(bio, '')) <= 1000
    and length(coalesce(statement, '')) <= 2000 and length(coalesce(city, '')) <= 80),
  add constraint artists_instagram_format check (instagram is null or instagram ~ '^[A-Za-z0-9._]{1,30}$');
alter table public.galleries
  add constraint galleries_text_limits check (length(title) <= 80 and length(coalesce(description, '')) <= 500);
alter table public.artworks
  add constraint artworks_text_limits check (length(title) <= 120 and length(coalesce(technique, '')) <= 80);

-- 3) artwork_images.storage_path must follow <artist_id>/<artwork_id>/<uuid>.<ext> and point at the artist/artwork it belongs to.
alter table public.artwork_images
  add constraint artwork_images_path_format check (
    storage_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'
    and split_part(storage_path, '/', 2) = artwork_id::text);

create function private.check_image_owner()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if split_part(new.storage_path, '/', 1) is distinct from
     (select a.artist_id::text from public.artworks a where a.id = new.artwork_id) then
    raise exception 'storage path does not belong to the artwork artist' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function private.check_image_owner() from public, anon, authenticated;
create trigger artwork_images_check_owner
  before insert or update of storage_path, artwork_id on public.artwork_images
  for each row execute function private.check_image_owner();

-- 4) An artwork cannot enter review without a primary image, whatever client moves it.
create function private.require_primary_image_to_submit()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'pending_review' and old.status in ('draft', 'rejected')
     and not exists (select 1 from public.artwork_images i where i.artwork_id = new.id and i.is_primary) then
    raise exception 'an artwork needs a primary image before review' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function private.require_primary_image_to_submit() from public, anon, authenticated;
create trigger artworks_require_primary_image
  before update of status on public.artworks
  for each row execute function private.require_primary_image_to_submit();
