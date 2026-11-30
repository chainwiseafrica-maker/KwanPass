/** Phone, name, and vehicle checks for onboarding. Nothing here is sent off the device. */

export interface DriverProfile {
  fullName: string;
  /** Ghana mobile, local form `0XXXXXXXXX`. */
  phone: string;
  /** Mobile-money number that should receive pay, same shape as `phone`. */
  momo: string;
  /** Vehicle registration, like `GR 1234-21`. */
  vehicle: string;
  /** Taxi permit or licence number printed on the permit. */
  permit: string;
}

export const PHONE_HINT = "10 digits starting with 02, 03, or 05.";
export const VEHICLE_HINT = "Like GR 1234-21.";
export const PERMIT_HINT = "Letters and numbers on the taxi permit, like TP-10482.";
export const GHANA_CARD_HINT = "Like GHA-123456789-0.";
export const FULL_NAME_HINT = "First and last name, as on your licence.";

/** Strip spaces and turn `+233` / `233` into the local `0` form. */
export function digitsPhone(input: string): string {
  const compact = input.replace(/[\s-]/g, "");
  if (compact.startsWith("+233")) return `0${compact.slice(4)}`;
  if (compact.startsWith("233") && compact.length === 12) return `0${compact.slice(3)}`;
  return compact;
}

/** Ghana mobile numbers start with 02, 03, or 05 and are 10 digits. */
export function validPhone(input: string): boolean {
  return /^0[235]\d{8}$/.test(digitsPhone(input));
}

export function validFirstName(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return true;
  return /^[\p{L}][\p{L}' -]{0,39}$/u.test(trimmed);
}

/** At least two name parts, so a driver cannot continue with a single initial. */
export function validFullName(input: string): boolean {
  const trimmed = input.trim().replace(/\s+/g, " ");
  return /^[\p{L}][\p{L}'-]{1,}(?:\s+[\p{L}][\p{L}'-]{1,})+$/u.test(trimmed) && trimmed.length <= 80;
}

export function normalizeVehicle(input: string): string {
  return input.trim().toUpperCase().replace(/\s+/g, " ");
}

/** Region letters, a serial, and a two-digit year. `GR 1234-21`. */
export function validVehicle(input: string): boolean {
  return /^[A-Z]{2} \d{1,4}-\d{2}$/.test(normalizeVehicle(input));
}

export function normalizePermit(input: string): string {
  return input.trim().toUpperCase().replace(/\s+/g, "");
}

export function validPermit(input: string): boolean {
  return /^[A-Z0-9][A-Z0-9/-]{4,19}$/.test(normalizePermit(input));
}

export function normalizeGhanaCard(input: string): string {
  return input.trim().toUpperCase().replace(/\s+/g, "");
}

/** Ghana Card personal ID: `GHA-` nine digits, a check digit. */
export function validGhanaCard(input: string): boolean {
  return /^GHA-\d{9}-\d$/.test(normalizeGhanaCard(input));
}

export function driverProfileComplete(profile: Partial<DriverProfile> | undefined): profile is DriverProfile {
  if (!profile) return false;
  return validFullName(profile.fullName ?? "")
    && validPhone(profile.phone ?? "")
    && validPhone(profile.momo ?? "")
    && validVehicle(profile.vehicle ?? "")
    && validPermit(profile.permit ?? "");
}
