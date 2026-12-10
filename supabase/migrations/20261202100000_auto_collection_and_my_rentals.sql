-- SCRUM-45: approving a work puts it in the open collection of its gallery (created and published on the first one).
-- SCRUM-46: a signed-in account can list its own rental requests.

create function private.attach_to_artist_collection(p_artwork uuid, p_reviewer uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_work       public.artworks%rowtype;
  v_gallery    public.galleries%rowtype;
  v_collection uuid;
  v_status     public.collection_status;
  v_title      text;
  v_base       text;
  v_slug       text;
begin
  select * into v_work from public.artworks where id = p_artwork;
  if v_work.gallery_id is null
     or exists (select 1 from public.collection_items i where i.artwork_id = p_artwork) then
    return;
  end if;

  -- Two approvals of the same gallery at once must not create two collections.
  perform pg_advisory_xact_lock(hashtextextended(v_work.gallery_id::text, 0));
  select * into v_gallery from public.galleries where id = v_work.gallery_id;

  select c.id, c.status into v_collection, v_status
    from public.collections c
   where c.kind = 'artist' and c.source_gallery_id = v_gallery.id
   order by (c.status = 'retired'), c.created_at
   limit 1;

  -- The operator retired it on purpose: leave it alone.
  if v_status = 'retired' then
    return;
  end if;

  if v_collection is null then
    select left(v_gallery.title || ' · ' || a.display_name, 80) into v_title
      from public.artists a where a.id = v_work.artist_id;

    v_base := translate(lower(v_title), 'áàäâãéèëêíìïîóòöôõúùüûñç', 'aaaaaeeeeiiiiooooouuuunc');
    v_base := btrim(regexp_replace(v_base, '[^a-z0-9]+', '-', 'g'), '-');
    v_base := btrim(left(v_base, 60), '-');
    if v_base = '' then v_base := 'coleccion'; end if;
    v_slug := v_base;
    while exists (select 1 from public.collections c where c.slug = v_slug) loop
      v_slug := v_base || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 4);
    end loop;

    insert into public.collections (
      title, slug, description, kind, reveal, source_gallery_id, cover_artwork_id, space_types, palette,
      monthly_price, status, created_by)
    values (
      v_title, v_slug, left(v_gallery.description, 600), 'artist', 'open', v_gallery.id, p_artwork,
      coalesce(v_work.recommended_spaces[1:3], '{}'), coalesce(v_work.dominant_palette[1:3], '{}'),
      greatest(50, round(v_work.monthly_rent / 50) * 50), 'published', p_reviewer)
    returning id into v_collection;
  end if;

  insert into public.collection_items (collection_id, artwork_id, position)
  select v_collection, p_artwork, coalesce(max(i.position), -1) + 1
    from public.collection_items i where i.collection_id = v_collection
  on conflict do nothing;

  update public.collections set cover_artwork_id = p_artwork
   where id = v_collection and cover_artwork_id is null;
end;
$$;
revoke execute on function private.attach_to_artist_collection(uuid, uuid) from public, anon, authenticated;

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

  if p_entity_type = 'artwork' and p_decision = 'approved' then
    perform private.attach_to_artist_collection(p_entity_id, v_reviewer);
  end if;
end;
$$;

-- Own requests only: matched by the profile e-mail (not editable) and never older than the account, so requests
-- made before that account existed stay private.
create function public.my_rental_requests()
returns table (
  folio text, plan public.rental_plan, start_date date, end_date date, status public.rental_status,
  review_notes text, created_at timestamptz,
  collection_title text, collection_slug text, collection_published boolean)
language sql stable security definer set search_path = ''
as $$
  select r.folio, r.plan, r.start_date, r.end_date, r.status,
         case when r.status = 'declined' then r.review_notes end, r.created_at,
         c.title, c.slug, c.status = 'published'
    from public.profiles p
    join public.rental_requests r on lower(r.email) = lower(p.email) and r.created_at >= p.created_at
    join public.collections c on c.id = r.collection_id
   where p.id = (select auth.uid())
   order by (r.status <> 'pending'), r.created_at desc;
$$;
revoke execute on function public.my_rental_requests() from public, anon;
grant execute on function public.my_rental_requests() to authenticated;
