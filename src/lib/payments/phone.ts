import { parsePhoneNumberFromString } from "libphonenumber-js/min";

/**
 * Returns a canonical E.164 phone number. Ugandan local numbers such as
 * 0701234567 are accepted and converted to +256701234567; numbers from other
 * countries must include their +country code.
 */
export function normalizePhoneNumber(input: string): string {
  const value = input.trim();
  if (!value) throw new Error("Enter your phone number, for example 0701 234 567.");
  const parsed = parsePhoneNumberFromString(value, "UG");
  if (!parsed?.isValid() || parsed.number.length < 9 || parsed.number.length > 16) {
    throw new Error("Enter a valid phone number, for example 0701 234 567 or +256701234567.");
  }
  return parsed.number;
}

/** Supabase Auth returns phones without the leading "+"; compare E.164 numbers ignoring it. */
export function samePhoneNumber(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const strip = (value: string) => value.replace(/[^\d]/g, "");
  return strip(a) === strip(b);
}
