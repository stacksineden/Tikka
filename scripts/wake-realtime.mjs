// Wakes Supabase Realtime before the database tests. Realtime sleeps when nobody is connected and,
// on waking, makes the daily storage for broadcasts (realtime.messages_YYYY_MM_DD). Without it,
// realtime.send() drops signals silently and test 017 fails. Connecting once is enough.
// Never fails the run: it only prints what happened.
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) {
  console.log("Realtime: no Supabase URL or key in the environment, not woken.");
  process.exit(0);
}

const sb = createClient(url, key);
const done = (msg) => {
  console.log(msg);
  sb.removeAllChannels().finally(() => process.exit(0));
};
const giveUp = setTimeout(() => done("Realtime: no answer in 20 seconds, carrying on."), 20_000);

sb.channel("test-db-wake").subscribe((status) => {
  if (status === "SUBSCRIBED") {
    clearTimeout(giveUp);
    // Give it a moment to make the day's storage.
    setTimeout(() => done("Realtime: awake."), 3_000);
  } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
    clearTimeout(giveUp);
    done(`Realtime: ${status.toLowerCase()}, carrying on.`);
  }
});
