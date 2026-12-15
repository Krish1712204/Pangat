import type { Metadata } from "next";

import { GstinWarning } from "@/components/gstin-warning";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

import { LoadError } from "../menu/load-error";
import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Restaurant settings" };

// Owner only: the gear in the header. The save action checks again.
export default async function SettingsPage() {
  const ctx = await requireStaff(["owner"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("restaurants")
    .select("name, address, gstin, gst_rate")
    .eq("id", ctx.restaurantId)
    .single();

  return (
    <>
      <h1 className="text-3xl">Restaurant settings</h1>
      <p className="mt-1 text-mute">Your name, address and GSTIN are printed on every bill.</p>
      {error || !data ? (
        <LoadError message="Could not load your restaurant. Check your internet and try again." />
      ) : (
        <>
          <GstinWarning rate={Number(data.gst_rate)} gstin={data.gstin} isOwner />
          <SettingsForm initial={{ name: data.name, address: data.address, gstin: data.gstin }} />
          <p className="mt-4 text-sm text-mute">The GST rate (0%, 5% or 18%) is on the Menu screen.</p>
        </>
      )}
    </>
  );
}
