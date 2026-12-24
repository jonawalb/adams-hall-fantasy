-- pg_net stops waiting after 5 seconds by default, which hid whether
-- resolve-bets finished. Same function as before, with a 30-second limit.
create or replace function call_resolve_bets() returns void
language plpgsql security definer as $$
declare
  func_url text;
  service_key text;
begin
  select decrypted_secret into func_url
    from vault.decrypted_secrets where name = 'resolve_bets_url';
  select decrypted_secret into service_key
    from vault.decrypted_secrets where name = 'service_role_key';

  if func_url is null or service_key is null then return; end if;

  perform net.http_post(
    url := func_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || service_key
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end $$;
