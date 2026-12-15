import "server-only";

import type { StaffContext } from "@/lib/auth/session";
import { isUuid } from "@/lib/guest-cart";
import { sortTickets, type KitchenData, type Ticket, type TicketLine, type TicketStatus } from "@/lib/kitchen-logic";
import { menuDbMessage } from "@/lib/menu-errors";
import { createClient } from "@/lib/supabase/server";

// Kitchen data, read with the signed-in person's OWN client: the security
// rules apply. The restaurant id comes from their staff record, and every
// query filters on it too. Dish prices are never selected, so they never
// reach the kitchen's browser.

type ItemRow = { name: string; options_text: string; qty: number; station_id: string };
type KotRow = { id: string; kot_no: number; status: TicketStatus | "served"; station_id: string };
type OrderRow = {
  id: string;
  order_no: number;
  note: string;
  created_at: string;
  session_id: string;
  order_items: ItemRow[];
  kots: KotRow[];
};

/** The dishes of one ticket: its order's dishes for its station. */
function linesFor(items: ItemRow[], stationId: string): TicketLine[] {
  return items.filter((i) => i.station_id === stationId).map((i) => ({ name: i.name, options: i.options_text, qty: i.qty }));
}

export async function loadKitchen(ctx: StaffContext): Promise<{ ok: true; data: KitchenData } | { ok: false; error: string }> {
  try {
    const supabase = await createClient();
    const r = ctx.restaurantId;

    const [stations, sessions] = await Promise.all([
      supabase.from("stations").select("id, name").eq("restaurant_id", r).order("name"),
      supabase.from("table_sessions").select("id, dining_tables(label)").eq("restaurant_id", r).eq("status", "open"),
    ]);
    if (stations.error) throw stations.error;
    if (sessions.error) throw sessions.error;

    const stationRows = (stations.data ?? []) as { id: string; name: string }[];
    const stationName = new Map(stationRows.map((s) => [s.id, s.name]));
    const open = (sessions.data ?? []) as unknown as { id: string; dining_tables: { label: string } | null }[];
    const labelBySession = new Map(open.map((s) => [s.id, s.dining_tables?.label ?? "Table"]));

    let orders: OrderRow[] = [];
    if (open.length) {
      const result = await supabase
        .from("orders")
        .select("id, order_no, note, created_at, session_id, order_items(name, options_text, qty, station_id), kots(id, kot_no, status, station_id)")
        .eq("restaurant_id", r)
        .eq("status", "approved")
        .in("session_id", open.map((s) => s.id));
      if (result.error) throw result.error;
      orders = (result.data ?? []) as unknown as OrderRow[];
    }

    const tickets: Ticket[] = [];
    for (const order of orders) {
      for (const kot of order.kots) {
        if (kot.status === "served") continue;
        tickets.push({
          id: kot.id,
          kotNo: kot.kot_no,
          status: kot.status,
          stationId: kot.station_id,
          stationName: stationName.get(kot.station_id) ?? "Kitchen",
          tableLabel: labelBySession.get(order.session_id) ?? "Table",
          orderNo: order.order_no,
          orderedAt: order.created_at,
          note: order.note,
          lines: linesFor(order.order_items, kot.station_id),
        });
      }
    }

    return {
      ok: true,
      data: { restaurantId: r, serverNow: Date.now(), stations: stationRows, tickets: sortTickets(tickets) },
    };
  } catch (error) {
    menuDbMessage(error as { code?: string }, "load kitchen");
    return { ok: false, error: "Could not load the kitchen tickets. Check your internet and try again." };
  }
}

export type PrintKot = Omit<Ticket, "status"> & { status: TicketStatus | "served" };

/** One ticket for printing. Any ticket of this restaurant, so a lost one can be printed again. */
export async function loadPrintKot(ctx: StaffContext, kotId: string): Promise<PrintKot | null | "error"> {
  if (!isUuid(kotId)) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("kots")
      .select(
        "id, kot_no, status, station_id, stations(name), orders(order_no, note, created_at, order_items(name, options_text, qty, station_id), table_sessions(dining_tables(label)))",
      )
      .eq("id", kotId)
      .eq("restaurant_id", ctx.restaurantId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const row = data as unknown as KotRow & {
      stations: { name: string } | null;
      orders: {
        order_no: number;
        note: string;
        created_at: string;
        order_items: ItemRow[];
        table_sessions: { dining_tables: { label: string } | null } | null;
      } | null;
    };
    if (!row.orders) return null;
    return {
      id: row.id,
      kotNo: row.kot_no,
      status: row.status,
      stationId: row.station_id,
      stationName: row.stations?.name ?? "Kitchen",
      tableLabel: row.orders.table_sessions?.dining_tables?.label ?? "Table",
      orderNo: row.orders.order_no,
      orderedAt: row.orders.created_at,
      note: row.orders.note,
      lines: linesFor(row.orders.order_items, row.station_id),
    };
  } catch (error) {
    menuDbMessage(error as { code?: string }, "load KOT");
    return "error";
  }
}
