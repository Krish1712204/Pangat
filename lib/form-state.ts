// What a form's server action sends back. Never includes a password,
// except the owner's own temporary password right after adding staff.
export type FormState = {
  error?: string;
  notice?: string;
  values?: Record<string, string>;
};

export const emptyForm: FormState = {};

export function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}
