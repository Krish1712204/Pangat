"use client";

import { useEffect, useEffectEvent, useState } from "react";

import { createClient } from "@/lib/supabase/client";

// Live updates through the signed-in person's own Supabase client, so the
// security rules decide what arrives. Each event is only a signal: we then
// load fresh data. Quick events are joined into one load. We also load after
// reconnecting, when the tab becomes visible, when the internet returns, and
// every 30 seconds as a backup.

const TABLES = ["orders", "kots", "table_sessions", "bills"] as const;
const JOIN_MS = 400;
const BACKUP_MS = 30_000;

export type LiveState = "connecting" | "live" | "down";

export function useLive(restaurantId: string, reload: () => Promise<boolean>): LiveState {
  const [state, setState] = useState<LiveState>("connecting");
  const load = useEffectEvent(reload);
  const mark = useEffectEvent((next: LiveState) => setState(next));

  useEffect(() => {
    const supabase = createClient();
    let joinTimer: ReturnType<typeof setTimeout> | null = null;
    let loading = false;
    let again = false;
    let wasDown = false;

    const run = async () => {
      if (loading) {
        again = true; // something changed while loading: load once more after
        return;
      }
      loading = true;
      try {
        await load();
      } finally {
        loading = false;
        if (again) {
          again = false;
          void run();
        }
      }
    };

    const signal = () => {
      if (joinTimer) return;
      joinTimer = setTimeout(() => {
        joinTimer = null;
        void run();
      }, JOIN_MS);
    };

    const channel = supabase.channel(`counter:${restaurantId}`);
    for (const table of TABLES) {
      channel.on("postgres_changes", { event: "*", schema: "public", table, filter: `restaurant_id=eq.${restaurantId}` }, signal);
    }
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        mark("live");
        if (wasDown) void run(); // we may have missed events
        wasDown = false;
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        wasDown = true;
        mark("down");
      }
    });

    const onVisible = () => {
      if (document.visibilityState === "visible") void run();
    };
    const onOnline = () => void run();
    const onOffline = () => {
      wasDown = true;
      mark("down");
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    const backup = setInterval(() => void run(), BACKUP_MS);

    return () => {
      if (joinTimer) clearTimeout(joinTimer);
      clearInterval(backup);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      void supabase.removeChannel(channel);
    };
  }, [restaurantId]);

  return state;
}
