import { cookies } from "next/headers";
import { notFound } from "next/navigation";

import { getGuestPage, visitCookie } from "@/lib/guest";

import { GuestApp } from "./guest-app";
import { GuestMessage, ReloadButton } from "./guest-message";

// The table's menu. The restaurant and table come only from the QR token.
// Everything is read on our server: the phone never talks to Supabase.
export default async function TablePage({ params }: PageProps<"/t/[token]">) {
  const { token } = await params;
  const store = await cookies();
  const result = await getGuestPage(token, store.get(visitCookie(token, false).name)?.value);

  if (result.kind === "bad_qr") notFound();
  if (result.kind === "error") {
    return (
      <GuestMessage title="We could not load the menu">
        <p>Please check your internet and try again. If it keeps happening, ask our staff.</p>
        <ReloadButton />
      </GuestMessage>
    );
  }

  const page = result.value;
  if (page.menu.dishes.length === 0 && !page.status) {
    return (
      <GuestMessage title={page.restaurantName} subtitle={page.tableLabel}>
        <p>The menu is not ready yet. Please ask our staff.</p>
      </GuestMessage>
    );
  }
  return <GuestApp token={token} initial={page} />;
}
