// Roles come from public.staff.role in supabase/schema.sql.
export type Role = "owner" | "counter" | "kitchen";

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Owner",
  counter: "Counter",
  kitchen: "Kitchen",
};

export type ScreenKey = "counter" | "kitchen" | "menu" | "tables" | "staff";

type Screen = {
  key: ScreenKey;
  href: `/dashboard/${ScreenKey}`;
  label: string;
  roles: readonly Role[];
};

// One list for both the links and the server checks, so they never disagree.
export const SCREENS: readonly Screen[] = [
  { key: "counter", href: "/dashboard/counter", label: "Counter", roles: ["owner", "counter"] },
  { key: "kitchen", href: "/dashboard/kitchen", label: "Kitchen", roles: ["owner", "counter", "kitchen"] },
  { key: "menu", href: "/dashboard/menu", label: "Menu", roles: ["owner", "counter", "kitchen"] },
  { key: "tables", href: "/dashboard/tables", label: "Tables", roles: ["owner"] },
  { key: "staff", href: "/dashboard/staff", label: "Staff", roles: ["owner"] },
];

export function screensFor(role: Role) {
  return SCREENS.filter((s) => s.roles.includes(role));
}

export function rolesFor(key: ScreenKey): readonly Role[] {
  return SCREENS.find((s) => s.key === key)!.roles;
}

export function homeFor(role: Role) {
  return screensFor(role)[0].href;
}
