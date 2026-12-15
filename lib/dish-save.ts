// The order in which a dish and its options are saved.
//
// There is no single database function for menu edits, so a save is several
// writes and one of them can fail half way. The order below makes sure a
// guest can never order the dish at a wrong price while that happens:
//
// 1. A new dish is first saved as Sold out.
//    An existing dish whose prices or sizes change is switched to Sold out.
// 2. Dish details are saved.
// 3. Options: new ones are added, changed ones updated, old ones removed last.
// 4. Only when 2 and 3 all worked, the dish is made available again
//    (the old setting for an edit, the owner's choice for a new dish).
// 5. The photo is saved last. A photo failure alone never keeps it Sold out.
//
// If 2 or 3 fail, the dish stays Sold out and the owner is told why.
// This file has no runtime imports so Node's test runner can load it directly.

export type OptionKind = "size" | "choice" | "extra";

export const KIND_LABEL: Record<OptionKind, { one: string; many: string }> = {
  size: { one: "size", many: "sizes" },
  choice: { one: "spice level", many: "spice levels" },
  extra: { one: "extra", many: "extras" },
};

export type DishFields = {
  name: string;
  description: string;
  pricePaise: number;
  isVeg: boolean;
  categoryId: string;
  stationId: string;
};

/** What the owner wants an option to be. id is null for a new option. */
export type OptionInput = {
  id: string | null;
  kind: OptionKind;
  name: string;
  pricePaise: number;
  sort: number;
};

/** An option as it is in the database now. */
export type OptionRow = {
  id: string;
  kind: OptionKind;
  name: string;
  pricePaise: number;
  sort: number;
};

export type DishRow = DishFields & {
  id: string;
  available: boolean;
  photoPath: string | null;
};

export type StoreResult<T = null> =
  | { ok: true; value: T }
  | { ok: false; error: string };

/** The database writes a save needs. Every one checks the restaurant itself. */
export interface DishStore {
  loadDish(id: string): Promise<StoreResult<{ dish: DishRow; options: OptionRow[] } | null>>;
  /** Must save the dish as Sold out. Returns the new id. */
  insertDishSoldOut(fields: DishFields): Promise<StoreResult<string>>;
  updateDish(id: string, fields: DishFields): Promise<StoreResult>;
  setAvailable(id: string, available: boolean): Promise<StoreResult>;
  insertOption(dishId: string, option: OptionInput): Promise<StoreResult<string>>;
  updateOption(dishId: string, optionId: string, option: OptionInput): Promise<StoreResult>;
  deleteOption(dishId: string, optionId: string): Promise<StoreResult>;
}

/** Saves the photo for a dish, after everything else. */
export type PhotoStep = (
  dishId: string,
  oldPath: string | null,
) => Promise<{ ok: true; note?: string } | { ok: false; error: string }>;

export type SaveRequest = {
  /** null for a new dish. */
  dishId: string | null;
  fields: DishFields;
  options: OptionInput[];
  /**
   * For a new dish: the owner's Available choice. For an edit: leave it
   * out and the dish keeps the setting it had. For Try again: the
   * availableAfter of the outcome that failed.
   */
  availableAfter?: boolean;
  photo: PhotoStep | null;
};

export type SaveOutcome = {
  /** The dish id, also when only part of a new dish was saved. */
  dishId: string | null;
  /** Details and options are all saved. */
  dataSaved: boolean;
  /** Everything worked, the photo too. */
  allSaved: boolean;
  /** The dish was left Sold out because something failed. */
  leftSoldOut: boolean;
  /**
   * The setting the dish should have in the end. Send it back as
   * SaveRequest.availableAfter when the owner presses Try again, because
   * by then the dish may already be Sold out from this save.
   */
  availableAfter: boolean | null;
  saved: string[];
  notSaved: string[];
  message: string;
};

/** For comparing names: ignores capital letters and extra spaces. */
export function normalizeName(name: string): string {
  return cleanName(name).toLowerCase();
}

/** For saving names: no spaces at the ends, single spaces inside. */
export function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

/** Two options of the same kind with the same name are not allowed. */
export function duplicateOptionProblem(options: Pick<OptionInput, "kind" | "name">[]): string | null {
  const seen = new Set<string>();
  for (const option of options) {
    const key = `${option.kind}:${normalizeName(option.name)}`;
    if (seen.has(key)) {
      return `You have two ${KIND_LABEL[option.kind].many} called "${cleanName(option.name)}". Give each a different name.`;
    }
    seen.add(key);
  }
  return null;
}

export type OptionPlan = {
  inserts: OptionInput[];
  updates: { before: OptionRow; option: OptionInput & { id: string } }[];
  deletes: OptionRow[];
};

/**
 * Works out which options to add, change and remove.
 * An option without an id that has the same kind and name as an unused
 * saved option is treated as that option. So pressing Try again after a
 * half-finished save never adds the same option twice.
 */
export function planOptionChanges(
  existing: OptionRow[],
  desired: OptionInput[],
): { ok: true; plan: OptionPlan } | { ok: false; error: string } {
  const byId = new Map(existing.map((o) => [o.id, o]));
  const claimed = new Set<string>();
  const matched: { before: OptionRow; option: OptionInput & { id: string } }[] = [];
  const inserts: OptionInput[] = [];

  for (const option of desired) {
    if (option.id === null) continue;
    const before = byId.get(option.id);
    if (!before || claimed.has(option.id)) {
      return {
        ok: false,
        error: "This dish's options were changed somewhere else. Close the dish, then open it again.",
      };
    }
    claimed.add(option.id);
    matched.push({ before, option: { ...option, id: option.id } });
  }

  for (const option of desired) {
    if (option.id !== null) continue;
    const before = existing.find(
      (o) => !claimed.has(o.id) && o.kind === option.kind && normalizeName(o.name) === normalizeName(option.name),
    );
    if (before) {
      claimed.add(before.id);
      matched.push({ before, option: { ...option, id: before.id } });
    } else {
      inserts.push(option);
    }
  }

  const updates = matched.filter(
    ({ before, option }) =>
      before.kind !== option.kind ||
      before.name !== option.name ||
      before.pricePaise !== option.pricePaise ||
      before.sort !== option.sort,
  );
  const deletes = existing.filter((o) => !claimed.has(o.id));
  return { ok: true, plan: { inserts, updates, deletes } };
}

/** True when the save changes what a guest pays or which size they must pick. */
export function changesPricesOrSizes(before: DishFields, after: DishFields, plan: OptionPlan): boolean {
  const pricedKind = (kind: OptionKind) => kind === "size" || kind === "extra";
  if (before.pricePaise !== after.pricePaise) return true;
  if (plan.inserts.some((o) => pricedKind(o.kind))) return true;
  if (plan.deletes.some((o) => pricedKind(o.kind))) return true;
  return plan.updates.some(
    ({ before: b, option: o }) =>
      b.kind !== o.kind ||
      b.pricePaise !== o.pricePaise ||
      (o.kind === "size" && b.name !== o.name),
  );
}

function optionLabel(option: { kind: OptionKind; name: string }) {
  return `the ${KIND_LABEL[option.kind].one} "${option.name}"`;
}

function count(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

function sentenceList(items: string[]) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function finish(
  state: {
    dishId: string | null;
    availableAfter?: boolean | null;
    dataSaved: boolean;
    photoOk: boolean;
    leftSoldOut: boolean;
    saved: string[];
    notSaved: string[];
    notes: string[];
  },
): SaveOutcome {
  const { dishId, dataSaved, photoOk, leftSoldOut, saved, notSaved, notes } = state;
  const availableAfter = state.availableAfter ?? null;
  const allSaved = dataSaved && photoOk && !leftSoldOut && notSaved.length === 0;
  let message: string;
  if (allSaved) {
    message = ["Saved.", ...notes].join(" ");
  } else if (saved.length === 0) {
    message = `Nothing was saved. ${notSaved.join(" ")}`;
  } else {
    message = `Saved: ${sentenceList(saved)}. Not saved: ${notSaved.join(" ")}`;
    if (leftSoldOut) message += " The dish stays Sold out until this is fixed. Press Try again.";
    else message += " Press Try again.";
    if (notes.length) message += ` ${notes.join(" ")}`;
  }
  return { dishId, dataSaved, allSaved, leftSoldOut, availableAfter, saved, notSaved, message };
}

export async function saveDish(store: DishStore, request: SaveRequest): Promise<SaveOutcome> {
  const saved: string[] = [];
  const notSaved: string[] = [];
  const notes: string[] = [];

  const duplicate = duplicateOptionProblem(request.options);
  if (duplicate) {
    return finish({ dishId: request.dishId, dataSaved: false, photoOk: false, leftSoldOut: false, saved, notSaved: [duplicate], notes });
  }

  // 1. Load the dish as it is now, or create a new one as Sold out.
  let dish: DishRow;
  let existingOptions: OptionRow[];
  let isNew = false;

  if (request.dishId === null) {
    const inserted = await store.insertDishSoldOut(request.fields);
    if (!inserted.ok) {
      return finish({ dishId: null, dataSaved: false, photoOk: false, leftSoldOut: false, saved, notSaved: [`The dish: ${inserted.error}`], notes });
    }
    isNew = true;
    dish = { ...request.fields, id: inserted.value, available: false, photoPath: null };
    existingOptions = [];
    saved.push("the dish details");
  } else {
    const loaded = await store.loadDish(request.dishId);
    if (!loaded.ok) {
      return finish({ dishId: request.dishId, dataSaved: false, photoOk: false, leftSoldOut: false, saved, notSaved: [loaded.error], notes });
    }
    if (!loaded.value) {
      return finish({
        dishId: request.dishId, dataSaved: false, photoOk: false, leftSoldOut: false, saved,
        notSaved: ["This dish was not found. It may have been changed somewhere else. Please refresh."], notes,
      });
    }
    dish = loaded.value.dish;
    existingOptions = loaded.value.options;
  }
  const dishId = dish.id;

  // What the dish should be at the end.
  const wantAvailable = request.availableAfter ?? dish.available;
  let availableNow = dish.available;

  const planned = planOptionChanges(existingOptions, request.options);
  if (!planned.ok) {
    return finish({ availableAfter: wantAvailable, dishId, dataSaved: false, photoOk: false, leftSoldOut: !availableNow && wantAvailable, saved, notSaved: [planned.error], notes });
  }
  const { plan } = planned;

  // Switch to Sold out while prices or sizes change.
  if (!isNew && availableNow && changesPricesOrSizes(dish, request.fields, plan)) {
    const paused = await store.setAvailable(dishId, false);
    if (!paused.ok) {
      return finish({
        availableAfter: wantAvailable,
        dishId, dataSaved: false, photoOk: false, leftSoldOut: false, saved,
        notSaved: [`We could not switch the dish to Sold out while saving, so we saved nothing. ${paused.error}`], notes,
      });
    }
    availableNow = false;
  }
  // From here on, a failure leaves the dish Sold out if it is Sold out now
  // and should not be. That is the safe side.
  const stuckSoldOut = () => !availableNow && wantAvailable;

  // 2. Dish details (a new dish already has them).
  if (!isNew) {
    const updated = await store.updateDish(dishId, request.fields);
    if (!updated.ok) {
      return finish({ availableAfter: wantAvailable, dishId, dataSaved: false, photoOk: false, leftSoldOut: stuckSoldOut(), saved, notSaved: [`The dish details: ${updated.error}`], notes });
    }
    saved.push("the dish details");
  }

  // 3. Options: add, then change, then remove.
  const steps: { label: string; run: () => Promise<StoreResult<unknown>>; done: "added" | "changed" | "removed" }[] = [
    ...plan.inserts.map((o) => ({ label: optionLabel(o), run: () => store.insertOption(dishId, o), done: "added" as const })),
    ...plan.updates.map(({ option }) => ({ label: optionLabel(option), run: () => store.updateOption(dishId, option.id, option), done: "changed" as const })),
    ...plan.deletes.map((o) => ({ label: optionLabel(o), run: () => store.deleteOption(dishId, o.id), done: "removed" as const })),
  ];
  const done = { added: 0, changed: 0, removed: 0 };
  for (let i = 0; i < steps.length; i += 1) {
    const result = await steps[i].run();
    if (!result.ok) {
      if (done.added) saved.push(count(done.added, "new option", "new options"));
      if (done.changed) saved.push(count(done.changed, "changed option", "changed options"));
      if (done.removed) saved.push(count(done.removed, "removed option", "removed options"));
      const left = steps.length - i - 1;
      notSaved.push(`${steps[i].label[0].toUpperCase()}${steps[i].label.slice(1)}: ${result.error}`);
      if (left) notSaved.push(`${count(left, "other option change was", "other option changes were")} not tried.`);
      if (request.photo) notSaved.push("The photo was not tried.");
      return finish({ availableAfter: wantAvailable, dishId, dataSaved: false, photoOk: false, leftSoldOut: stuckSoldOut(), saved, notSaved, notes });
    }
    done[steps[i].done] += 1;
  }
  if (steps.length) saved.push("the options");

  // 4. Everything is saved: put availability back.
  let leftSoldOut = false;
  if (wantAvailable && !availableNow) {
    const restored = await store.setAvailable(dishId, true);
    if (restored.ok) {
      availableNow = true;
    } else {
      leftSoldOut = true;
      notSaved.push(`Switching the dish back to Available: ${restored.error}`);
    }
  }

  // 5. Photo last. Its failure does not change availability.
  let photoOk = true;
  if (request.photo) {
    const photo = await request.photo(dishId, dish.photoPath);
    if (photo.ok) {
      saved.push("the photo");
      if (photo.note) notes.push(photo.note);
    } else {
      photoOk = false;
      notSaved.push(`The photo: ${photo.error}`);
    }
  }

  return finish({ availableAfter: wantAvailable, dishId, dataSaved: true, photoOk, leftSoldOut, saved, notSaved, notes });
}
