-- Members could set their own is_commissioner flag (RLS checked the row, not
-- the column), and anyone with the public key could call notify_push() to send
-- a push to the whole league. Close both.
revoke insert, update on members from anon, authenticated;
grant update (display_name) on members to authenticated;

revoke execute on function notify_push(text, text, text) from public, anon, authenticated;
revoke execute on function settle_bet(bigint) from public, anon, authenticated;
revoke execute on function call_resolve_bets() from public, anon, authenticated;

-- resolve-bets asks for a manual grade once per leg instead of every 15 minutes.
alter table bet_legs add column if not exists verify_notified_at timestamptz;
