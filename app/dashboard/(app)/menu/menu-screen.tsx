"use client";

import { useOptimistic, useRef, useState, useTransition } from "react";

import { Notice, inputClass, primaryButtonClass, secondaryButtonClass } from "@/components/ui";
import { GST_RATES, LIMITS, type ActionResult, type MenuData, type MenuDish, type MenuSection } from "@/lib/menu-types";
import { formatRupees } from "@/lib/money";

import {
  addSection,
  addStation,
  archiveDish,
  deleteSection,
  moveSection,
  renameSection,
  renameStation,
  restoreDish,
  setGstRate,
} from "./actions";
import { AvailableSwitch, DishThumb, InlineRename, VegMark, smallButtonClass } from "./bits";
import { DishForm } from "./dish-form";
import { GstinWarning } from "@/components/gstin-warning";

const OFFLINE: ActionResult = { ok: false, error: "Could not reach the server. Check your internet and try again." };

async function call(action: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await action();
  } catch {
    return OFFLINE;
  }
}

type Banner = { tone: "ok" | "error"; text: string } | null;

export function MenuScreen({ data, isOwner }: { data: MenuData; isOwner: boolean }) {
  const [form, setForm] = useState<{ key: number; dishId: string | null; sectionId?: string } | null>(null);
  const [banner, setBanner] = useState<Banner>(null);
  const [undo, setUndo] = useState<{ id: string; name: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const formKey = useRef(0);

  const report = (result: ActionResult) =>
    setBanner(result.ok ? (result.notice ? { tone: "ok", text: result.notice } : null) : { tone: "error", text: result.error });

  const run = (action: () => Promise<ActionResult>, after?: (result: ActionResult) => void) =>
    startTransition(async () => {
      const result = await call(action);
      report(result);
      after?.(result);
    });

  const openForm = (dishId: string | null, sectionId?: string) => {
    formKey.current += 1;
    setForm({ key: formKey.current, dishId, sectionId });
  };

  const active = data.dishes.filter((d) => !d.archived);
  const archived = data.dishes.filter((d) => d.archived);
  const sectionName = new Map(data.sections.map((s) => [s.id, s.name]));
  const stationName = new Map(data.stations.map((s) => [s.id, s.name]));
  const canAddDish = data.sections.length > 0 && data.stations.length > 0;

  const dishRow = (dish: MenuDish) => (
    <DishRow
      key={dish.id}
      dish={dish}
      isOwner={isOwner}
      stationName={stationName.get(dish.stationId) ?? ""}
      disabled={pending}
      onResult={report}
      onEdit={() => openForm(dish.id)}
      onArchive={() =>
        run(
          () => archiveDish(dish.id),
          (result) => setUndo(result.ok ? { id: dish.id, name: dish.name } : null),
        )
      }
    />
  );

  return (
    <>
      {isOwner ? (
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-[1_1_260px] text-mute">Changes show on the customer phone at once.</p>
          <GstPicker rate={data.gstRate} openTables={data.openTables} onResult={report} />
          <button type="button" className={primaryButtonClass} disabled={!canAddDish} onClick={() => openForm(null)}>
            Add dish
          </button>
        </div>
      ) : (
        <p className="mt-1 text-mute">
          When the kitchen runs out of a dish, switch it to Sold out. Guests see it at once.
        </p>
      )}
      {isOwner ? <GstinWarning rate={data.gstRate} gstin={data.gstin} isOwner /> : null}

      {banner || undo ? (
        <div className="sticky top-2 z-[5] mt-4 grid gap-2">
          {undo ? (
            <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-haldi px-4 py-2 text-[#2b0c18]">
              <span className="min-w-0 flex-1 basis-48">
                <b>{undo.name}</b> archived. Guests no longer see it.
              </span>
              <button
                type="button"
                disabled={pending}
                className="min-h-11 rounded-[10px] border border-[#2b0c18] bg-[#2b0c18] px-4 font-bold text-white disabled:opacity-50"
                onClick={() => run(() => restoreDish(undo.id), (result) => result.ok && setUndo(null))}
              >
                Undo
              </button>
              <button
                type="button"
                className="min-h-11 rounded-[10px] border border-[#2b0c18] px-3 font-medium"
                onClick={() => setUndo(null)}
                aria-label="Hide this message"
              >
                OK
              </button>
            </div>
          ) : null}
          {banner && !(undo && banner.tone === "ok") ? (
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <Notice tone={banner.tone}>{banner.text}</Notice>
              </div>
              <button type="button" className={smallButtonClass} onClick={() => setBanner(null)} aria-label="Hide this message">
                ✕
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {data.sections.length === 0 ? (
        isOwner ? (
          <div className="mt-6 rounded-2xl bg-soft p-5">
            <h2 className="text-2xl">Add your first section</h2>
            <p className="mt-1 text-mute">
              Sections group your dishes, like Starters, Mains or Drinks. Add one, then add dishes to it.
            </p>
            <AddNameForm
              label="Section name"
              placeholder="Starters"
              button="Add section"
              maxLength={LIMITS.sectionName}
              autoFocus
              action={addSection}
              onResult={report}
            />
          </div>
        ) : (
          <EmptyForStaff />
        )
      ) : isOwner ? (
        <>
          {data.stations.length === 0 ? (
            <div className="mt-4">
              <Notice tone="info">Add a kitchen station below before adding dishes.</Notice>
            </div>
          ) : null}
          {data.sections.map((section, index) => (
            <OwnerSection
              key={section.id}
              section={section}
              first={index === 0}
              last={index === data.sections.length - 1}
              dishes={active.filter((d) => d.categoryId === section.id)}
              renderDish={dishRow}
              canAddDish={canAddDish}
              onAddDish={() => openForm(null, section.id)}
              onResult={report}
            />
          ))}
          <div className="mt-6 rounded-[14px] bg-soft p-4">
            <AddNameForm
              label="New section"
              placeholder="Sweets"
              button="Add section"
              maxLength={LIMITS.sectionName}
              action={addSection}
              onResult={report}
            />
          </div>
        </>
      ) : active.length === 0 ? (
        <EmptyForStaff />
      ) : (
        data.sections.map((section) => {
          const dishes = active.filter((d) => d.categoryId === section.id);
          return dishes.length ? (
            <section key={section.id} className="mt-6" aria-labelledby={`section-${section.id}`}>
              <h2 id={`section-${section.id}`} className="border-b-2 border-ink pb-2 text-[22px]">
                {section.name}
              </h2>
              <ul>{dishes.map(dishRow)}</ul>
            </section>
          ) : null;
        })
      )}

      {isOwner && archived.length ? (
        <details className="mt-8 rounded-[14px] border border-line">
          <summary className="flex min-h-11 cursor-pointer items-center px-4 font-bold">
            Archived dishes ({archived.length})
          </summary>
          <p className="px-4 text-sm text-mute">Guests do not see these. Old bills still show them.</p>
          <ul className="px-4 pb-2">
            {archived.map((dish) => (
              <li key={dish.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-2.5 last:border-b-0">
                <DishThumb url={dish.photoUrl} size={44} />
                <div className="min-w-0 flex-1 basis-40">
                  <p className="font-bold leading-tight">
                    <VegMark veg={dish.isVeg} />
                    {dish.name}
                  </p>
                  <p className="text-sm text-mute">{sectionName.get(dish.categoryId)}</p>
                </div>
                <div className="ml-auto flex gap-2">
                  <button type="button" className={smallButtonClass} onClick={() => openForm(dish.id)} aria-label={`Edit ${dish.name}`}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className={smallButtonClass}
                    disabled={pending}
                    onClick={() => run(() => restoreDish(dish.id), (result) => result.ok && undo?.id === dish.id && setUndo(null))}
                  >
                    Bring back
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {isOwner ? (
        <section className="mt-8" aria-labelledby="stations-title">
          <h2 id="stations-title" className="text-2xl">
            Kitchen stations
          </h2>
          <p className="mt-1 text-mute">Each dish goes to one station&apos;s tickets in the kitchen.</p>
          <ul className="mt-2 rounded-[14px] border border-line px-4">
            {data.stations.map((station) => {
              const count = data.dishes.filter((d) => d.stationId === station.id && !d.archived).length;
              return (
                <li key={station.id} className="flex flex-wrap items-center gap-2 border-b border-line py-2 last:border-b-0">
                  <InlineRename
                    value={station.name}
                    what="station"
                    maxLength={LIMITS.stationName}
                    onSave={async (name) => {
                      const result = await renameStation(station.id, name);
                      if (result.ok) report(result);
                      return result;
                    }}
                  >
                    <span className="min-w-0 flex-1 font-medium">
                      {station.name}
                      <span className="block text-sm font-normal text-mute">
                        {count === 1 ? "1 dish" : `${count} dishes`}
                      </span>
                    </span>
                  </InlineRename>
                </li>
              );
            })}
            {data.stations.length === 0 ? <li className="py-3 text-mute">No stations yet.</li> : null}
          </ul>
          <div className="mt-3 rounded-[14px] bg-soft p-4">
            <AddNameForm
              label="New station"
              placeholder="Chinese"
              button="Add station"
              maxLength={LIMITS.stationName}
              action={addStation}
              onResult={report}
            />
          </div>
        </section>
      ) : null}

      {form ? (
        <DishForm
          key={form.key}
          dish={form.dishId ? (data.dishes.find((d) => d.id === form.dishId) ?? null) : null}
          defaultSectionId={form.sectionId}
          sections={data.sections}
          stations={data.stations}
          onClose={() => setForm(null)}
          onSaved={(message) => {
            setForm(null);
            setBanner({ tone: "ok", text: message });
          }}
        />
      ) : null}
    </>
  );
}

function EmptyForStaff() {
  return (
    <div className="mt-6 rounded-2xl bg-soft p-5">
      <h2 className="text-2xl">No dishes yet</h2>
      <p className="mt-1 text-mute">The owner adds dishes on this screen. They will show here.</p>
    </div>
  );
}

function priceText(dish: MenuDish) {
  const sizes = dish.options.filter((o) => o.kind === "size");
  if (sizes.length) return sizes.map((s) => `${s.name} ${formatRupees(s.pricePaise)}`).join(" · ");
  return formatRupees(dish.pricePaise);
}

function DishRow({
  dish,
  isOwner,
  stationName,
  disabled,
  onResult,
  onEdit,
  onArchive,
}: {
  dish: MenuDish;
  isOwner: boolean;
  stationName: string;
  disabled: boolean;
  onResult: (result: ActionResult) => void;
  onEdit: () => void;
  onArchive: () => void;
}) {
  const spice = dish.options.filter((o) => o.kind === "choice");
  const extras = dish.options.filter((o) => o.kind === "extra");
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2.5">
      <DishThumb url={dish.photoUrl} />
      <div className="min-w-0 flex-1 basis-40">
        <p className="font-bold leading-tight">
          <VegMark veg={dish.isVeg} />
          {dish.name}
        </p>
        <p className="text-sm text-mute tabular-nums">
          {priceText(dish)}
          {isOwner && stationName ? ` · ${stationName}` : ""}
        </p>
        {spice.length ? <p className="text-sm text-mute">Spice: {spice.map((o) => o.name).join(", ")}</p> : null}
        {extras.length ? (
          <p className="text-sm text-mute tabular-nums">
            Extras: {extras.map((o) => `${o.name} ${o.pricePaise ? formatRupees(o.pricePaise) : "Free"}`).join(", ")}
          </p>
        ) : null}
      </div>
      <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
        <AvailableSwitch id={dish.id} name={dish.name} available={dish.available} onResult={onResult} />
        {isOwner ? (
          <>
            <button type="button" className={smallButtonClass} onClick={onEdit} aria-label={`Edit ${dish.name}`}>
              Edit
            </button>
            <button type="button" className={smallButtonClass} disabled={disabled} onClick={onArchive} aria-label={`Archive ${dish.name}`}>
              Archive
            </button>
          </>
        ) : null}
      </div>
    </li>
  );
}

function OwnerSection({
  section,
  first,
  last,
  dishes,
  renderDish,
  canAddDish,
  onAddDish,
  onResult,
}: {
  section: MenuSection;
  first: boolean;
  last: boolean;
  dishes: MenuDish[];
  renderDish: (dish: MenuDish) => React.ReactNode;
  canAddDish: boolean;
  onAddDish: () => void;
  onResult: (result: ActionResult) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const act = (action: () => Promise<ActionResult>) =>
    startTransition(async () => {
      const result = await call(action);
      setError(result.ok ? null : result.error);
      if (result.ok) {
        setConfirming(false);
        onResult(result);
      }
    });

  return (
    <section className="mt-6" aria-labelledby={`section-${section.id}`}>
      <div className="flex flex-wrap items-center gap-2 border-b-2 border-ink pb-2">
        <InlineRename
          value={section.name}
          what="section"
          maxLength={LIMITS.sectionName}
          onSave={async (name) => {
            const result = await renameSection(section.id, name);
            if (result.ok) onResult(result);
            return result;
          }}
        >
          <h2 id={`section-${section.id}`} className="min-w-0 text-[22px] break-words">
            {section.name}
          </h2>
        </InlineRename>
        <div className="flex gap-2">
          <button
            type="button"
            className={smallButtonClass}
            disabled={first || pending}
            onClick={() => act(() => moveSection(section.id, "up"))}
            aria-label={`Move ${section.name} up`}
          >
            ↑
          </button>
          <button
            type="button"
            className={smallButtonClass}
            disabled={last || pending}
            onClick={() => act(() => moveSection(section.id, "down"))}
            aria-label={`Move ${section.name} down`}
          >
            ↓
          </button>
          <button
            type="button"
            className={smallButtonClass}
            disabled={pending}
            onClick={() => {
              setError(null);
              setConfirming(true);
            }}
            aria-label={`Delete section ${section.name}`}
          >
            Delete
          </button>
        </div>
      </div>

      {confirming ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-[14px] bg-soft p-3">
          <span className="flex-1 basis-48">Delete the section &ldquo;{section.name}&rdquo;?</span>
          <button
            type="button"
            disabled={pending}
            className="min-h-11 rounded-[10px] border border-non bg-non px-4 font-bold text-bg disabled:opacity-50"
            onClick={() => act(() => deleteSection(section.id))}
          >
            {pending ? "Deleting…" : "Yes, delete"}
          </button>
          <button type="button" disabled={pending} className={secondaryButtonClass} onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </div>
      ) : null}
      {error ? (
        <div className="mt-2">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}

      {dishes.length ? (
        <ul>{dishes.map(renderDish)}</ul>
      ) : (
        <div className="flex flex-wrap items-center gap-3 py-3">
          <p className="flex-1 basis-48 text-mute">No dishes in this section yet.</p>
          <button type="button" className={smallButtonClass} disabled={!canAddDish} onClick={onAddDish}>
            Add a dish here
          </button>
        </div>
      )}
    </section>
  );
}

function AddNameForm({
  label,
  placeholder,
  button,
  maxLength,
  autoFocus,
  action,
  onResult,
}: {
  label: string;
  placeholder: string;
  button: string;
  maxLength: number;
  autoFocus?: boolean;
  action: (name: string) => Promise<ActionResult>;
  onResult: (result: ActionResult) => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const id = `add-${label.toLowerCase().replace(/\s+/g, "-")}`;

  return (
    <form
      ref={formRef}
      className="mt-3 grid gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        const name = String(new FormData(event.currentTarget).get("name") ?? "");
        startTransition(async () => {
          const result = await call(() => action(name));
          setError(result.ok ? null : result.error);
          if (result.ok) {
            formRef.current?.reset();
            onResult(result);
          }
        });
      }}
    >
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id={id}
          name="name"
          required
          maxLength={maxLength}
          placeholder={placeholder}
          autoFocus={autoFocus}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`${inputClass} min-w-0 flex-1 basis-48`}
        />
        <button type="submit" disabled={pending} className={primaryButtonClass}>
          {pending ? "Adding…" : button}
        </button>
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-non">
          {error}
        </p>
      ) : null}
    </form>
  );
}

function GstPicker({
  rate,
  openTables,
  onResult,
}: {
  rate: number;
  openTables: number | null;
  onResult: (result: ActionResult) => void;
}) {
  const [shown, setShown] = useOptimistic(rate);
  const [pending, startTransition] = useTransition();
  const known = (GST_RATES as readonly number[]).includes(rate);

  return (
    <div className="grid gap-1">
      <label className="flex items-center gap-2 text-mute">
        GST rate
        <select
          value={String(shown)}
          disabled={pending}
          aria-describedby="gst-hint"
          onChange={(event) => {
            const next = Number(event.target.value);
            startTransition(async () => {
              setShown(next);
              onResult(await call(() => setGstRate(next)));
            });
          }}
          className={`${inputClass} w-[92px] text-ink`}
        >
          {known ? null : <option value={String(rate)}>{rate}%</option>}
          {GST_RATES.map((g) => (
            <option key={g} value={String(g)}>
              {g}%
            </option>
          ))}
        </select>
      </label>
      <p id="gst-hint" className="max-w-64 text-xs text-mute">
        Applies to every bill not yet paid
        {openTables ? `, including the ${openTables === 1 ? "table" : `${openTables} tables`} eating now` : ""}.
      </p>
    </div>
  );
}
