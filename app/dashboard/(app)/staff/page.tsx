import type { Metadata } from "next";

import { Notice } from "@/components/ui";
import { requireStaff } from "@/lib/auth/session";
import { rolesFor } from "@/lib/roles";
import { listStaff } from "@/lib/staff-admin";

import { AddStaffForm } from "./add-staff-form";
import { StaffList } from "./staff-list";

export const metadata: Metadata = { title: "Staff · Pangat" };

export default async function StaffPage() {
  await requireStaff(rolesFor("staff")); // owner only
  const result = await listStaff(); // checks the owner again before using the secret key

  return (
    <>
      <h1 className="text-3xl">Staff</h1>
      <p className="mt-1 text-mute">
        Counter staff approve orders and take payment. Kitchen staff see the tickets.
      </p>

      <section className="mt-6" aria-labelledby="team">
        <h2 id="team" className="text-2xl">
          Your team
        </h2>
        {result.ok ? (
          <StaffList staff={result.staff} />
        ) : (
          <div className="mt-3">
            <Notice tone="error">{result.error}</Notice>
          </div>
        )}
      </section>

      <section className="mt-8" aria-labelledby="add">
        <h2 id="add" className="text-2xl">
          Add staff
        </h2>
        <AddStaffForm />
      </section>
    </>
  );
}
