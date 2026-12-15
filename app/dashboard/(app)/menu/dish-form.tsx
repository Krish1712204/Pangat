"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { Notice, inputClass, primaryButtonClass, secondaryButtonClass } from "@/components/ui";
import { KIND_LABEL, type OptionKind } from "@/lib/dish-save";
import { LIMITS, type DishSaveResult, type MenuDish, type MenuSection, type MenuStation } from "@/lib/menu-types";
import { paiseToInput, parseRupees } from "@/lib/money";

import { saveDishAction } from "./actions";
import { DishThumb, smallButtonClass } from "./bits";
import { PHOTO_ACCEPT, shrinkPhoto, type ShrunkPhoto } from "./photo";

type OptionDraft = { key: string; id: string | null; kind: OptionKind; name: string; price: string };

const GROUPS: { kind: OptionKind; title: string; help: string; add: string }[] = [
  { kind: "size", title: "Sizes", help: "Guests must pick one. Its price replaces the dish price.", add: "Add size" },
  { kind: "choice", title: "Spice levels", help: "Guests can pick one. Always free.", add: "Add spice level" },
  { kind: "extra", title: "Extras", help: "Guests can pick any. Added to the price. Type 0 if it is free.", add: "Add extra" },
];

const fieldError = (id: string, message: string | undefined) =>
  message ? (
    <p id={`${id}-error`} className="text-sm text-non">
      {message}
    </p>
  ) : null;

export function DishForm({
  dish,
  defaultSectionId,
  sections,
  stations,
  onClose,
  onSaved,
}: {
  dish: MenuDish | null;
  defaultSectionId?: string;
  sections: MenuSection[];
  stations: MenuStation[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const nextKey = useRef(0);
  const previewUrl = useRef<string | null>(null);
  const isNew = dish === null;

  const [dishId, setDishId] = useState<string | null>(dish?.id ?? null);
  const [name, setName] = useState(dish?.name ?? "");
  const [description, setDescription] = useState(dish?.description ?? "");
  const [price, setPrice] = useState(dish ? paiseToInput(dish.pricePaise) : "");
  const [veg, setVeg] = useState(dish?.isVeg ?? true);
  const [categoryId, setCategoryId] = useState(dish?.categoryId ?? defaultSectionId ?? sections[0]?.id ?? "");
  const [stationId, setStationId] = useState(dish?.stationId ?? stations[0]?.id ?? "");
  const [availableChoice, setAvailableChoice] = useState(true);
  const [options, setOptions] = useState<OptionDraft[]>(() =>
    (dish?.options ?? []).map((o) => ({
      key: o.id,
      id: o.id,
      kind: o.kind,
      name: o.name,
      price: o.kind === "choice" ? "" : paiseToInput(o.pricePaise),
    })),
  );
  const [photo, setPhoto] = useState<(ShrunkPhoto & { url: string }) | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<Extract<DishSaveResult, { status: "partial" }> | null>(null);
  const [lostContact, setLostContact] = useState(false);
  // After a half-finished save: the setting to put back on Try again.
  const [retryAvailable, setRetryAvailable] = useState<boolean | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    };
  }, []);

  const hasSizes = options.some((o) => o.kind === "size");

  function addOption(kind: OptionKind, optionName = "") {
    nextKey.current += 1;
    const key = `new${nextKey.current}`;
    setOptions((list) => [...list, { key, id: null, kind, name: optionName, price: "" }]);
  }

  function changeOption(key: string, change: Partial<OptionDraft>) {
    setOptions((list) => list.map((o) => (o.key === key ? { ...o, ...change } : o)));
  }

  async function choosePhoto(file: File | undefined) {
    if (!file) return;
    setPhotoBusy(true);
    setPhotoError(null);
    const shrunk = await shrinkPhoto(file);
    setPhotoBusy(false);
    if (!shrunk.ok) {
      setPhotoError(shrunk.error);
      return;
    }
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = URL.createObjectURL(shrunk.photo.blob);
    setPhoto({ ...shrunk.photo, url: previewUrl.current });
  }

  function save() {
    const formData = new FormData();
    formData.set("dishId", dishId ?? "");
    formData.set("name", name);
    formData.set("description", description);
    formData.set("price", price);
    formData.set("type", veg ? "veg" : "nonveg");
    formData.set("categoryId", categoryId);
    formData.set("stationId", stationId);
    const after = retryAvailable ?? (isNew ? availableChoice : null);
    formData.set("availableAfter", after === null ? "" : String(after));
    formData.set(
      "options",
      JSON.stringify(options.map(({ key, id, kind, name: n, price: p }) => ({ key, id, kind, name: n, price: p }))),
    );
    if (photo) formData.set("photo", photo.blob, `photo.${photo.ext}`);

    startTransition(async () => {
      setLostContact(false);
      let response: DishSaveResult;
      try {
        response = await saveDishAction(formData);
      } catch {
        setLostContact(true);
        return;
      }
      if (response.status === "invalid") {
        setErrors(response.errors);
        setResult(null);
        return;
      }
      setErrors({});
      if (response.status === "saved") {
        const note = response.message.replace(/^Saved\.\s*/, "");
        onSaved(`${name.trim().replace(/\s+/g, " ")} saved.${note ? ` ${note}` : ""}`);
        return;
      }
      if (response.dishId) setDishId(response.dishId);
      setRetryAvailable(response.availableAfter);
      if (response.photoSaved) setPhoto(null);
      setResult(response);
    });
  }

  const errorCount = Object.keys(errors).length;
  const canSave = !pending && !photoBusy && sections.length > 0 && stations.length > 0;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="dish-form-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto bg-bg p-0 text-ink backdrop:bg-black/50 sm:m-auto sm:h-fit sm:max-h-[92dvh] sm:max-w-2xl sm:rounded-2xl"
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (canSave) save();
        }}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-bg px-4 py-3">
          <h2 id="dish-form-title" className="text-2xl">
            {isNew ? "Add dish" : "Edit dish"}
          </h2>
          <button type="button" className={secondaryButtonClass} disabled={pending} onClick={onClose}>
            Close
          </button>
        </div>

        <div className="grid gap-5 px-4 py-4">
          {errors.form ? <Notice tone="error">{errors.form}</Notice> : null}
          {errorCount && !errors.form ? (
            <Notice tone="error">Nothing was saved. Please fix the {errorCount === 1 ? "problem" : "problems"} marked below.</Notice>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1 sm:col-span-2">
              <label htmlFor="dish-name" className="font-medium">
                Dish name
              </label>
              <input
                id="dish-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={LIMITS.dishName}
                required
                aria-invalid={errors.name ? true : undefined}
                aria-describedby={errors.name ? "dish-name-error" : undefined}
                className={inputClass}
              />
              {fieldError("dish-name", errors.name)}
            </div>

            <div className="grid gap-1 sm:col-span-2">
              <label htmlFor="dish-description" className="font-medium">
                Short description
              </label>
              <input
                id="dish-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={LIMITS.description}
                aria-invalid={errors.description ? true : undefined}
                aria-describedby={errors.description ? "dish-description-error" : undefined}
                className={inputClass}
              />
              {fieldError("dish-description", errors.description)}
            </div>

            <div className="grid content-start gap-1">
              <label htmlFor="dish-price" className="font-medium">
                Price in ₹
              </label>
              <input
                id="dish-price"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                inputMode="decimal"
                autoComplete="off"
                placeholder="250"
                required
                aria-invalid={errors.price ? true : undefined}
                aria-describedby={`${errors.price ? "dish-price-error " : ""}${hasSizes ? "dish-price-hint" : ""}`.trim() || undefined}
                className={`${inputClass} tabular-nums`}
              />
              {fieldError("dish-price", errors.price)}
              {hasSizes ? (
                <p id="dish-price-hint" className="rounded-[10px] bg-soft px-3 py-2 text-sm">
                  This dish has sizes. Guests pay the size price instead of this price. It is still needed, for when you remove the sizes.
                </p>
              ) : null}
            </div>

            <fieldset className="grid content-start gap-1">
              <legend className="font-medium">Type</legend>
              <div className="flex flex-wrap gap-x-6">
                {[
                  { value: true, label: "Veg" },
                  { value: false, label: "Non-veg" },
                ].map((choice) => (
                  <label key={choice.label} className="flex min-h-11 cursor-pointer items-center gap-2">
                    <input
                      type="radio"
                      name="dish-type"
                      checked={veg === choice.value}
                      onChange={() => setVeg(choice.value)}
                      className="size-5 accent-[var(--pri)]"
                    />
                    {choice.label}
                  </label>
                ))}
              </div>
              {fieldError("dish-type", errors.type)}
            </fieldset>

            <div className="grid content-start gap-1">
              <label htmlFor="dish-section" className="font-medium">
                Section
              </label>
              <select id="dish-section" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={inputClass}>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              {fieldError("dish-section", errors.categoryId)}
            </div>

            <div className="grid content-start gap-1">
              <label htmlFor="dish-station" className="font-medium">
                Kitchen station
              </label>
              <select id="dish-station" value={stationId} onChange={(e) => setStationId(e.target.value)} className={inputClass}>
                {stations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              {fieldError("dish-station", errors.stationId)}
            </div>

            {isNew ? (
              <label className="flex min-h-11 cursor-pointer items-center gap-2 sm:col-span-2">
                <input
                  type="checkbox"
                  checked={availableChoice}
                  onChange={(e) => setAvailableChoice(e.target.checked)}
                  disabled={retryAvailable !== null}
                  className="size-5 accent-[var(--pri)]"
                />
                Guests can order it now
              </label>
            ) : null}
          </div>

          <div className="grid gap-2">
            <p className="font-medium">Photo</p>
            <div className="flex flex-wrap items-center gap-3">
              <DishThumb url={photo?.url ?? dish?.photoUrl ?? null} size={96} />
              <div className="grid gap-2">
                <label className={`${secondaryButtonClass} cursor-pointer focus-within:outline-3 focus-within:outline-haldi`}>
                  {photoBusy ? "Shrinking photo…" : photo || dish?.photoUrl ? "Choose another photo" : "Choose photo"}
                  <input
                    type="file"
                    accept={PHOTO_ACCEPT}
                    disabled={photoBusy || pending}
                    className="sr-only"
                    onChange={(e) => {
                      void choosePhoto(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                {photo ? (
                  <button type="button" className={smallButtonClass} onClick={() => setPhoto(null)}>
                    Keep the old photo
                  </button>
                ) : null}
              </div>
            </div>
            {photo ? (
              <p className="text-sm text-mute">
                New photo ready ({photo.ext === "webp" ? "WebP" : "JPG"}, {photo.width} × {photo.height}, {Math.ceil(photo.blob.size / 1024)} KB). It is saved when you press Save.
              </p>
            ) : (
              <p className="text-sm text-mute">JPG, PNG or WebP. We make it smaller before sending it.</p>
            )}
            {photoError || errors.photo ? (
              <p role="alert" className="text-sm text-non">
                {photoError ?? errors.photo}
              </p>
            ) : null}
          </div>

          {GROUPS.map((group) => {
            const rows = options.filter((o) => o.kind === group.kind);
            return (
              <fieldset key={group.kind} className="grid gap-2 rounded-[14px] bg-soft p-3">
                <legend className="sr-only">{group.title}</legend>
                <div>
                  <p className="font-display text-xl font-bold" aria-hidden="true">
                    {group.title}
                  </p>
                  <p className="text-sm text-mute">{group.help}</p>
                </div>

                {rows.map((row, index) => {
                  const error = errors[`opt:${row.key}`];
                  const label = `${KIND_LABEL[row.kind].one} ${index + 1}`;
                  const free = row.kind === "extra" && (() => {
                    const parsed = parseRupees(row.price, { allowZero: true });
                    return parsed.ok && parsed.paise === 0;
                  })();
                  return (
                    <div key={row.key} className="grid gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          value={row.name}
                          onChange={(e) => changeOption(row.key, { name: e.target.value })}
                          maxLength={LIMITS.optionName}
                          placeholder={row.kind === "size" ? "Half, 5 pieces" : row.kind === "choice" ? "Medium" : "Extra cheese"}
                          aria-label={`Name of ${label}`}
                          aria-invalid={error ? true : undefined}
                          className={`${inputClass} min-w-0 flex-1 basis-40`}
                        />
                        {row.kind !== "choice" ? (
                          <div className="flex items-center gap-1">
                            <span aria-hidden="true">₹</span>
                            <input
                              value={row.price}
                              onChange={(e) => changeOption(row.key, { price: e.target.value })}
                              inputMode="decimal"
                              autoComplete="off"
                              placeholder={row.kind === "extra" ? "0" : "250"}
                              aria-label={`Price of ${label} in rupees`}
                              aria-invalid={error ? true : undefined}
                              className={`${inputClass} w-24 tabular-nums`}
                            />
                            {free ? <span className="text-sm font-bold text-veg">Free</span> : null}
                          </div>
                        ) : null}
                        <button
                          type="button"
                          className={smallButtonClass}
                          onClick={() => setOptions((list) => list.filter((o) => o.key !== row.key))}
                          aria-label={`Remove ${label}${row.name ? `, ${row.name}` : ""}`}
                        >
                          Remove
                        </button>
                      </div>
                      {error ? <p className="text-sm text-non">{error}</p> : null}
                    </div>
                  );
                })}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={smallButtonClass}
                    disabled={options.length >= LIMITS.options}
                    onClick={() => addOption(group.kind)}
                  >
                    {group.add}
                  </button>
                  {group.kind === "choice" && rows.length === 0 ? (
                    <button
                      type="button"
                      className={smallButtonClass}
                      disabled={options.length + 3 > LIMITS.options}
                      onClick={() => ["Mild", "Medium", "Spicy"].forEach((n) => addOption("choice", n))}
                    >
                      Add Mild, Medium, Spicy
                    </button>
                  ) : null}
                </div>
              </fieldset>
            );
          })}
        </div>

        <div className="sticky bottom-0 grid gap-3 border-t border-line bg-bg px-4 py-3">
          {lostContact ? (
            <Notice tone="error">
              We lost contact with the server, so we do not know what was saved. Close this, refresh the page and check the dish.
            </Notice>
          ) : null}
          {result ? (
            <Notice tone="error">
              <p>{result.message}</p>
            </Notice>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={!canSave} className={`${primaryButtonClass} flex-1 sm:flex-none`}>
              {pending ? "Saving…" : result ? "Try again" : isNew && !dishId ? "Save dish" : "Save changes"}
            </button>
            <button type="button" disabled={pending} className={secondaryButtonClass} onClick={onClose}>
              {result ? "Close" : "Cancel"}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
