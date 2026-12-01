-- Client accounts for renting (SCRUM-44).
-- 1) Signup with metadata account_type = 'client' creates a 'client' profile and NO artist row.
--    Any other value (or none) behaves as before: role 'artist' + pending artist row. The role never comes from metadata.
-- 2) Only signed-in users can request a rental (anonymous callers can no longer reach the RPC directly).

create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_client    boolean := coalesce(new.raw_user_meta_data ->> 'account_type', '') = 'client';
  v_full_name text := left(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), 80);
  v_display   text := left(coalesce(
                        nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
                        v_full_name,
                        nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
                        'Artista'), 80);
  v_city      text := left(nullif(btrim(new.raw_user_meta_data ->> 'city'), ''), 80);
begin
  insert into public.profiles (id, role, full_name, email)
  values (new.id, case when v_client then 'client'::public.user_role else 'artist'::public.user_role end, v_full_name, new.email);

  if not v_client then
    insert into public.artists (profile_id, display_name, city)
    values (new.id, v_display, v_city);
  end if;

  return new;
end;
$$;
revoke execute on function private.handle_new_user() from public, anon, authenticated;

revoke execute on function public.request_rental(uuid, public.rental_plan, public.payment_frequency, date, text, text, text, text, text, text, text, text, boolean) from anon;
