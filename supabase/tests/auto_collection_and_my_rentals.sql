-- SCRUM-45 / SCRUM-46 checks. Run as one statement batch: it always ends with an exception, so nothing is kept.
-- Success looks like: ERROR: TESTS PASSED
do $$
declare
  v_op uuid := gen_random_uuid();
  v_art uuid := gen_random_uuid();
  v_cli uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_artist uuid;
  v_gallery uuid;
  v_w uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
  v_col public.collections%rowtype;
  v_n int;
  i int;
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (v_op, 'op-test@kons.test', '{}'),
    (v_art, 'art-test@kons.test', '{"display_name":"Ñandú Prueba"}'),
    (v_cli, 'cli-test@kons.test', '{"account_type":"client"}'),
    (v_other, 'other-test@kons.test', '{"account_type":"client"}');
  update public.profiles set role = 'operator' where id = v_op;
  select id into v_artist from public.artists where profile_id = v_art;
  insert into public.galleries (artist_id, title, slug) values (v_artist, 'Galería Única', 'galeria-prueba-' || left(v_art::text, 8))
    returning id into v_gallery;
  for i in 1..4 loop
    insert into public.artworks (id, artist_id, gallery_id, title, width_cm, height_cm, monthly_rent, status)
    values (v_w[i], v_artist, case when i = 4 then null else v_gallery end, 'Obra ' || i, 80, 60, 1234, 'draft');
    insert into public.artwork_images (artwork_id, storage_path, is_primary)
    values (v_w[i], v_artist || '/' || v_w[i] || '/' || gen_random_uuid() || '.webp', true);
    update public.artworks set status = 'pending_review' where id = v_w[i];
  end loop;

  perform set_config('request.jwt.claims', json_build_object('sub', v_op, 'role', 'authenticated')::text, true);
  perform public.review_entity('artist', v_artist, 'approved', null);

  -- first approval creates and publishes
  perform public.review_entity('artwork', v_w[1], 'approved', null);
  select * into strict v_col from public.collections where source_gallery_id = v_gallery;
  assert v_col.status = 'published' and v_col.reveal = 'open' and v_col.kind = 'artist', 'not published';
  assert v_col.title = 'Galería Única · Ñandú Prueba', 'title ' || v_col.title;
  assert v_col.slug ~ '^galeria-unica-nandu-prueba', 'slug ' || v_col.slug;
  assert v_col.monthly_price = 1250 and v_col.cover_artwork_id = v_w[1], 'price or cover';

  -- second joins at the end
  perform public.review_entity('artwork', v_w[2], 'approved', null);
  select count(*) into v_n from public.collection_items where collection_id = v_col.id;
  assert v_n = 2, 'second not added';
  assert (select position from public.collection_items where artwork_id = v_w[2]) = 1, 'position';
  assert (select count(*) from public.collections where source_gallery_id = v_gallery) = 1, 'duplicated';

  -- retired stays retired
  update public.collections set status = 'retired' where id = v_col.id;
  perform public.review_entity('artwork', v_w[3], 'approved', null);
  assert not exists (select 1 from public.collection_items where artwork_id = v_w[3]), 'added to retired';
  assert (select status from public.collections where id = v_col.id) = 'retired', 'reactivated';

  -- no gallery, no collection
  perform public.review_entity('artwork', v_w[4], 'approved', null);
  assert not exists (select 1 from public.collection_items where artwork_id = v_w[4]), 'orphan added';

  -- my_rental_requests: only own, never older than the account
  insert into public.rental_requests (collection_id, plan, payment_frequency, start_date, end_date, client_name, email,
    terms_version, accepted_terms_at, status, review_notes, created_at) values
    (v_col.id, 'temporada', 'monthly', current_date, current_date + 120, 'Cli Test', 'cli-test@kons.test', 't', now(), 'declined', 'sin fechas', now()),
    (v_col.id, 'temporada', 'monthly', current_date + 200, current_date + 320, 'Cli Test', 'cli-test@kons.test', 't', now(), 'pending', 'interna', now()),
    (v_col.id, 'temporada', 'monthly', current_date + 400, current_date + 520, 'Cli Test', 'cli-test@kons.test', 't', now(), 'cancelled', null, now() - interval '1 year');

  perform set_config('request.jwt.claims', json_build_object('sub', v_cli, 'role', 'authenticated')::text, true);
  set local role authenticated;
  assert (select count(*) from public.my_rental_requests()) = 2, 'client rows';
  assert (select status from public.my_rental_requests() limit 1) = 'pending', 'pending first';
  assert (select review_notes from public.my_rental_requests() where status = 'pending') is null, 'note leaked';
  assert (select count(*) from public.rental_requests) = 0, 'table readable';

  perform set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
  assert (select count(*) from public.my_rental_requests()) = 0, 'sees others';

  set local role anon;
  begin
    perform public.my_rental_requests();
    raise exception 'anon can execute';
  exception when insufficient_privilege then null;
  end;

  raise exception 'TESTS PASSED';
end;
$$;
