"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

import { optionProblem, unitPrice, type GuestDish } from "@/lib/guest-cart";
import { STEPS, stepsDone, type Stage } from "@/lib/guest-status";
import type { GuestBill } from "@/lib/guest-types";
import { formatRupees } from "@/lib/money";

export const button =
  "inline-flex min-h-11 items-center justify-center rounded-[10px] border border-line bg-bg px-3.5 font-medium text-ink disabled:cursor-not-allowed disabled:opacity-50";
export const primary =
  "inline-flex min-h-11 items-center justify-center rounded-[10px] border border-pri bg-pri px-3.5 font-bold text-onpri disabled:cursor-not-allowed disabled:opacity-50";

/** Rs with 2 decimals, for bill lines like the demo: Rs 1,250.00 */
export function rupees2(paise: number): string {
  const sign = paise < 0 ? "−" : "";
  const p = Math.abs(paise);
  return `${sign}₹${Math.trunc(p / 100).toLocaleString("en-IN")}.${String(p % 100).padStart(2, "0")}`;
}

export function VegMark({ veg }: { veg: boolean }) {
  return (
    <span
      role="img"
      aria-label={veg ? "Veg" : "Non-veg"}
      className={`relative mr-1.5 inline-block size-3.5 shrink-0 rounded-[3px] border-2 align-[-1px] after:absolute after:inset-[2px] after:rounded-full after:content-[''] ${
        veg ? "border-veg after:bg-veg" : "border-non after:bg-non"
      }`}
    />
  );
}

/** A small dish photo, shrunk by our server. A neat tile if it cannot load. */
export function DishPhoto({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div aria-hidden="true" className="grid size-[88px] place-items-center rounded-[14px] bg-soft text-mute">
        <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="1.6">
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="4.5" />
        </svg>
      </div>
    );
  }
  return (
    <Image
      src={src}
      alt=""
      width={88}
      height={88}
      quality={70}
      loading="lazy"
      onError={() => setFailed(true)}
      className="size-[88px] rounded-[14px] bg-soft object-cover"
    />
  );
}

export function Stepper({
  qty,
  name,
  disabled,
  onLess,
  onMore,
}: {
  qty: number;
  name: string;
  disabled?: boolean;
  onLess: () => void;
  onMore: () => void;
}) {
  return (
    <span className="inline-flex items-center rounded-[10px] border border-pri">
      <button type="button" disabled={disabled} onClick={onLess} aria-label={`One less ${name}`} className="min-h-11 w-11 text-xl disabled:opacity-50">
        −
      </button>
      <b className="min-w-5 text-center tabular-nums" aria-live="polite">
        {qty}
      </b>
      <button type="button" disabled={disabled} onClick={onMore} aria-label={`One more ${name}`} className="min-h-11 w-11 text-xl disabled:opacity-50">
        +
      </button>
    </span>
  );
}

const STAGE_LABEL: Record<Stage, string> = {
  waiting: "Waiting",
  rejected: "Not accepted",
  accepted: "Accepted",
  cooking: "Cooking",
  ready: "Ready",
  served: "Served",
};

export function stageLabel(stage: Stage) {
  return STAGE_LABEL[stage];
}

export function Tracker({ stage }: { stage: Stage }) {
  const done = stepsDone(stage);
  return (
    <ol className="my-2 grid grid-cols-4 gap-1" aria-label={`Order status: ${STAGE_LABEL[stage]}`}>
      {STEPS.map((step, index) => (
        <li
          key={step}
          className={`border-t-[6px] pt-1 text-[13px] ${index < done ? "border-haldi font-bold text-ink" : "border-line text-mute"}`}
        >
          {step}
        </li>
      ))}
    </ol>
  );
}

export function BillView({ bill }: { bill: GuestBill }) {
  const half = bill.gstRate / 2;
  return (
    <div>
      {bill.lines.map((line, index) => (
        <div key={index} className="flex justify-between gap-3 py-1">
          <span>
            {line.qty} × {line.name}
            {line.options ? <small className="block text-[13px] text-mute">{line.options}</small> : null}
          </span>
          <span className="whitespace-nowrap tabular-nums">{formatRupees(line.totalPaise)}</span>
        </div>
      ))}
      <div className="mt-1.5 flex justify-between gap-3 border-t border-line py-1">
        <span>Subtotal</span>
        <span className="tabular-nums">{rupees2(bill.subtotalPaise)}</span>
      </div>
      {bill.discountPaise ? (
        <div className="flex justify-between gap-3 py-1">
          <span>Discount {bill.discountPercent}%</span>
          <span className="tabular-nums">{rupees2(-bill.discountPaise)}</span>
        </div>
      ) : null}
      <div className="flex justify-between gap-3 py-1">
        <span>CGST {half}%</span>
        <span className="tabular-nums">{rupees2(bill.cgstPaise)}</span>
      </div>
      <div className="flex justify-between gap-3 py-1">
        <span>SGST {half}%</span>
        <span className="tabular-nums">{rupees2(bill.sgstPaise)}</span>
      </div>
      {bill.roundOffPaise ? (
        <div className="flex justify-between gap-3 py-1">
          <span>Round off</span>
          <span className="tabular-nums">
            {bill.roundOffPaise > 0 ? "+" : ""}
            {rupees2(bill.roundOffPaise)}
          </span>
        </div>
      ) : null}
      <div className="mt-1.5 flex justify-between gap-3 border-t-2 border-ink pt-2 text-xl font-bold">
        <span>Total</span>
        <span className="tabular-nums">{formatRupees(bill.totalPaise)}</span>
      </div>
    </div>
  );
}

/** The bottom sheet for a dish with sizes, spice levels or extras. */
export function OptionsSheet({
  dish,
  onAdd,
  onClose,
}: {
  dish: GuestDish;
  onAdd: (optionIds: string[]) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const sizes = dish.options.filter((o) => o.kind === "size");
  const spice = dish.options.filter((o) => o.kind === "choice");
  const extras = dish.options.filter((o) => o.kind === "extra");
  const [size, setSize] = useState<string | null>(sizes[0]?.id ?? null);
  const [choice, setChoice] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const ids = [size, choice, ...picked].filter((x): x is string => !!x);
  const ok = optionProblem(dish, ids) === null;

  return (
    <dialog
      ref={ref}
      aria-label={dish.name}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose(); // tap outside the sheet
      }}
      className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-[22px] bg-bg p-0 text-ink backdrop:bg-[#1c070fb0] sm:right-0 sm:left-0 sm:mx-auto sm:max-w-md"
    >
      <div className="grid gap-3 px-4 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-2xl">
            <VegMark veg={dish.isVeg} />
            {dish.name}
          </h2>
          <button type="button" className={button} onClick={onClose}>
            Close
          </button>
        </div>

        {sizes.length ? (
          <fieldset>
            <legend className="font-bold">Size</legend>
            {sizes.map((o) => (
              <label key={o.id} className="flex min-h-11 cursor-pointer items-center gap-2.5 border-b border-line">
                <input type="radio" name="size" checked={size === o.id} onChange={() => setSize(o.id)} className="size-5 accent-[var(--pri)]" />
                <span className="flex-1">{o.name}</span>
                <span className="tabular-nums">{formatRupees(o.pricePaise)}</span>
              </label>
            ))}
          </fieldset>
        ) : null}

        {spice.length ? (
          <fieldset>
            <legend className="font-bold">Spice level</legend>
            {spice.map((o) => (
              <label key={o.id} className="flex min-h-11 cursor-pointer items-center gap-2.5 border-b border-line">
                <input type="radio" name="spice" checked={choice === o.id} onChange={() => setChoice(o.id)} className="size-5 accent-[var(--pri)]" />
                {o.name}
              </label>
            ))}
          </fieldset>
        ) : null}

        {extras.length ? (
          <fieldset>
            <legend className="font-bold">Extras</legend>
            {extras.map((o) => (
              <label key={o.id} className="flex min-h-11 cursor-pointer items-center gap-2.5 border-b border-line">
                <input
                  type="checkbox"
                  checked={picked.includes(o.id)}
                  onChange={(e) => setPicked((list) => (e.target.checked ? [...list, o.id] : list.filter((x) => x !== o.id)))}
                  className="size-5 accent-[var(--pri)]"
                />
                <span className="flex-1">{o.name}</span>
                <span className="tabular-nums">{o.pricePaise ? `+${formatRupees(o.pricePaise)}` : "Free"}</span>
              </label>
            ))}
          </fieldset>
        ) : null}

        <button type="button" disabled={!ok} className={primary} onClick={() => onAdd(ids)}>
          Add, {formatRupees(unitPrice(dish, ids))}
        </button>
      </div>
    </dialog>
  );
}
