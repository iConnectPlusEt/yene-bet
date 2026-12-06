-- One-time "pass it on" message to people who were already in the bot: remembers who got it.
alter table people add column if not exists invited_at timestamptz;
