"use client";

import { useActionState, useState } from "react";

import { Notice, secondaryButtonClass } from "@/components/ui";
import { emptyForm } from "@/lib/form-state";
import { ROLE_LABEL } from "@/lib/roles";
import type { StaffMember } from "@/lib/staff-admin";

import { removeStaffAction } from "./actions";

export function StaffList({ staff }: { staff: StaffMember[] }) {
  const [state, action, pending] = useActionState(removeStaffAction, emptyForm);
  const [confirming, setConfirming] = useState<string | null>(null);
  const onlyOwners = staff.every((s) => s.role === "owner");

  return (
    <div className="mt-3 grid gap-3">
      {state.error ? <Notice tone="error">{state.error}</Notice> : null}
      {state.notice ? <Notice tone="ok">{state.notice}</Notice> : null}

      <ul className="divide-y divide-line rounded-[14px] border border-line">
        {staff.map((person) => (
          <li key={person.userId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <div className="min-w-0 flex-1 basis-48">
              <p className="truncate font-bold">
                {person.email}
                {person.isYou ? <span className="font-normal text-mute"> (you)</span> : null}
              </p>
              <p className="text-sm text-mute">
                {ROLE_LABEL[person.role]}
                {person.waitingForFirstSignIn ? ", has not set their own password yet" : ""}
              </p>
            </div>

            {person.role !== "owner" && !person.isYou ? (
              confirming === person.userId ? (
                <form action={action} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="userId" value={person.userId} />
                  <span className="text-sm">Remove?</span>
                  <button
                    type="submit"
                    disabled={pending}
                    className="min-h-11 rounded-[10px] border border-non bg-non px-4 font-bold text-bg disabled:opacity-50"
                  >
                    {pending ? "Removing…" : "Yes, remove"}
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => setConfirming(null)}
                    className={secondaryButtonClass}
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirming(person.userId)}
                  className={secondaryButtonClass}
                  aria-label={`Remove ${person.email}`}
                >
                  Remove
                </button>
              )
            ) : null}
          </li>
        ))}
      </ul>

      {onlyOwners ? (
        <p className="text-mute">No staff yet. Add your counter and kitchen staff below.</p>
      ) : null}
    </div>
  );
}
