import "server-only";

import type { StaffContext } from "@/lib/auth/session";
import { menuDbMessage } from "@/lib/menu-errors";
import { makeQr, type QrShape } from "@/lib/qr";
import { readSiteUrl, tableLink } from "@/lib/site-url";
import { compareLabels } from "@/lib/table-names";
import { createClient } from "@/lib/supabase/server";

// Uses the signed-in owner's own Supabase client, so the security rules
// apply. The restaurant id comes from their staff record and every query
// filters on it.

export type TableView = {
  id: string;
  label: string;
  /** Guests are at this table now (an open session). */
  busy: boolean;
  /** null when SITE_URL is missing or broken. */
  link: string | null;
  qr: QrShape | null;
};

export type TablesData = {
  tables: TableView[];
  siteError: string | null;
  siteWarning: string | null;
};

export async function loadTables(
  ctx: StaffContext,
  onlyIds?: string[],
): Promise<{ ok: true; data: TablesData } | { ok: false; error: string }> {
  const supabase = await createClient();

  let query = supabase.from("dining_tables").select("id, label, qr_token").eq("restaurant_id", ctx.restaurantId);
  if (onlyIds) query = query.in("id", onlyIds);

  const [tables, open] = await Promise.all([
    query,
    supabase
      .from("table_sessions")
      .select("table_id")
      .eq("restaurant_id", ctx.restaurantId)
      .eq("status", "open"),
  ]);
  if (tables.error || open.error) {
    menuDbMessage(tables.error ?? open.error, "load tables");
    return { ok: false, error: "Could not load your tables. Check your internet and try again." };
  }

  const site = readSiteUrl(process.env.SITE_URL);
  const busy = new Set(((open.data ?? []) as { table_id: string }[]).map((s) => s.table_id));
  const rows = (tables.data ?? []) as { id: string; label: string; qr_token: string }[];

  return {
    ok: true,
    data: {
      tables: rows
        .sort((a, b) => compareLabels(a.label, b.label))
        .map((row) => {
          const link = site.ok ? tableLink(site.base, row.qr_token) : null;
          return { id: row.id, label: row.label, busy: busy.has(row.id), link, qr: link ? makeQr(link) : null };
        }),
      siteError: site.ok ? null : site.error,
      siteWarning: site.ok ? site.warning : null,
    },
  };
}
