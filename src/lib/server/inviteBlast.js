// One message, once, to people who already use the bot: "know someone who could
// listen or needs to be heard? Pass it on." Never repeated (people.invited_at),
// never at night (Addis Ababa time), and only to people who joined before the cut-off,
// so it never goes to someone new. Nothing about anyone else is included.
import { db } from './db.js';
import { sendText, botUsernameNow } from './telegramApi.js';

export const INVITE_CUTOFF = '2026-12-07T00:00:00Z'; // joined before this
export const INVITE_BATCH = 10;                       // per run (the job runs every minute)
const QUIET_FROM_HOUR = 21;
const QUIET_UNTIL_HOUR = 8;
const zone = () => process.env.STATS_TZ || 'Africa/Addis_Ababa';

const TEXT = 'Hi, this is My Home. The more people are here, the sooner someone is free to listen. '
  + 'If you know someone who could use a place to say it out loud, or who could be there for someone, '
  + 'you can pass it on in one tap. Only if you want to, and thank you for being here.';
const SHARE_LINE = 'My Home: a place to say it out loud, or to listen. Anonymous, no accounts.';

/** Sends the invite to whoever has not had it yet. Returns how many were sent. */
export async function sendInviteBlast() {
  const sql = db();
  const [{ hour }] = await sql`select extract(hour from (now() at time zone ${zone()}))::int as hour`;
  if (hour >= QUIET_FROM_HOUR || hour < QUIET_UNTIL_HOUR) return 0;

  // Claim and mark in one step, so overlapping runs never send it twice.
  const rows = await sql`
    update people p set invited_at = now()
    where p.id in (
      select q.id from people q
      where q.channel = 'telegram' and q.tg_chat_id is not null and not q.is_test
        and q.rules_accepted_at is not null
        and q.created_at < ${INVITE_CUTOFF}::timestamptz
        and q.unreachable_at is null and q.suspended_at is null
        and q.invited_at is null
      order by q.created_at
      limit ${INVITE_BATCH}
      for update skip locked)
    returning p.tg_chat_id`;
  if (!rows.length) return 0;

  const bot = await botUsernameNow();
  const link = bot ? `https://t.me/${bot}` : (process.env.APP_URL || process.env.URL || '').replace(/\/$/, '');
  const buttons = link
    ? [[{ text: 'Share My Home', url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(SHARE_LINE)}` }]]
    : undefined;
  for (const row of rows) await sendText(row.tg_chat_id, TEXT, buttons);
  return rows.length;
}
