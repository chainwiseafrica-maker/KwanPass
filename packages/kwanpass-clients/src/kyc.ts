/**
 * Test-mode KYC for the 4 Dec 2026 demo.
 * Limits are placeholders so a judge can hit them. They are not Bank of Ghana figures.
 * A licensed EMI sets the real caps, and a real ID check (NIA Ghana Card) replaces the stub.
 * Photos are never accepted as bytes. The only photo token is "device".
 */

export const GHANA_CARD_OK = "GHA-000000001-0";
export const GHANA_CARD_REJECT = "GHA-000000000-0";

export const KYC_DEMO_LIMITS = {
  notice: "Demo placeholders for the Testnet pitch. Not Bank of Ghana e-money limits.",
  rider: { topUpGhs: "50.00", dayTopUpGhs: "150.00", withdrawGhs: "50.00", balanceGhs: "200.00" },
  riderPlus: { topUpGhs: "1000.00", dayTopUpGhs: "1000.00", withdrawGhs: "500.00", balanceGhs: "2000.00" },
  driver: { payoutGhs: "2000.00" },
} as const;

export type KycRole = "rider" | "driver";
export type KycTier = "none" | "rider" | "rider_plus" | "driver";
export type KycStatus = "NEEDS_INFO" | "ACCEPTED" | "REJECTED";

export interface Customer {
  id: string;
  role: KycRole;
  account: string;
  memo: string;
  phone: string;
  idNumber: string;
  firstName: string;
  lastName: string;
  birthDate: string;
  tier: KycTier;
  status: KycStatus;
  message: string;
  photoIdHeld: boolean;
  licenceHeld: boolean;
  toppedUpGhs: string;
  toppedUpDay: string;
  toppedUpDayGhs: string;
  withdrawnDay: string;
  withdrawnDayGhs: string;
}

export interface CustomerInput {
  id?: string;
  type?: string;
  account?: string;
  memo?: string;
  mobile_number?: string;
  id_number?: string;
  first_name?: string;
  last_name?: string;
  birth_date?: string;
  photo_id_front?: string;
  photo_id_back?: string;
}

export interface Sep12Field {
  description: string;
  type: "string" | "binary";
  optional?: boolean;
}

export interface Sep12Body {
  id?: string;
  status: KycStatus;
  message?: string;
  fields?: Record<string, Sep12Field>;
  provided_fields?: Record<string, { status: string; description: string }>;
}

export type Review =
  | { ok: true }
  | {
      ok: false;
      code: "verification_needed" | "verification_rejected" | "limit";
      status: "pending_customer_info_update";
      message: string;
      upgrade: boolean;
      kycStatus: KycStatus;
    };

const LOCAL_MOBILE = /^0[235]\d{8}$/;
const CARD = /^GHA-\d{9}-\d$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const NAME = /^[\p{L}][\p{L} '\-]{0,39}$/u;
const PHOTO_KEEP = "Keep the photo on this phone. We do not take a copy.";

/** Local `0XXXXXXXXX`, `+233…`, or `233…` → 10-digit Ghana mobile (02/03/05), or null. */
export function normalizeGhanaMobile(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  let local = digits;
  if (digits.startsWith("233") && digits.length === 12) local = `0${digits.slice(3)}`;
  else if (digits.startsWith("00233") && digits.length === 14) local = `0${digits.slice(5)}`;
  return LOCAL_MOBILE.test(local) ? local : null;
}

const RIDER_FIELDS: Record<string, Sep12Field> = {
  mobile_number: { type: "string", description: "Ghana mobile number, 0XX… or +233…" },
  id_number: { type: "string", description: "Ghana Card number, like GHA-000000001-0" },
};

const PLUS_FIELDS: Record<string, Sep12Field> = {
  first_name: { type: "string", description: "First name" },
  last_name: { type: "string", description: "Last name" },
  birth_date: { type: "string", description: "Date of birth, YYYY-MM-DD" },
};

const DRIVER_FIELDS: Record<string, Sep12Field> = {
  id_number: { type: "string", description: "Ghana Card number, like GHA-000000001-0" },
  photo_id_front: { type: "binary", description: "Photo of the Ghana Card. It stays on this phone." },
  photo_id_back: { type: "binary", description: "Photo of the driver's licence. It stays on this phone." },
};

function blank(id: string, role: KycRole): Customer {
  return {
    id,
    role,
    account: "",
    memo: "",
    phone: "",
    idNumber: "",
    firstName: "",
    lastName: "",
    birthDate: "",
    tier: "none",
    status: "NEEDS_INFO",
    message: "",
    photoIdHeld: false,
    licenceHeld: false,
    toppedUpGhs: "0.00",
    toppedUpDay: "",
    toppedUpDayGhs: "0.00",
    withdrawnDay: "",
    withdrawnDayGhs: "0.00",
  };
}

export function roleOf(type: string | undefined): KycRole {
  return type === "driver" ? "driver" : "rider";
}

function pesewas(amount: string): number | null {
  if (!/^\d+(?:\.\d{1,2})?$/.test(amount)) return null;
  const [whole, frac = ""] = amount.split(".");
  return Number(whole) * 100 + Number((frac + "00").slice(0, 2));
}

function fromPesewas(value: number): string {
  const whole = Math.floor(value / 100);
  const frac = String(value % 100).padStart(2, "0");
  return `${whole}.${frac}`;
}

function dayKey(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function formatDemoGhs(amount: string): string {
  const [whole, frac = "00"] = amount.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `GHS ${grouped}.${frac.padEnd(2, "0").slice(0, 2)}`;
}

function caps(tier: KycTier) {
  if (tier === "rider_plus") return KYC_DEMO_LIMITS.riderPlus;
  if (tier === "driver") return { ...KYC_DEMO_LIMITS.riderPlus, withdrawGhs: KYC_DEMO_LIMITS.driver.payoutGhs, topUpGhs: KYC_DEMO_LIMITS.riderPlus.topUpGhs, dayTopUpGhs: KYC_DEMO_LIMITS.riderPlus.dayTopUpGhs };
  return KYC_DEMO_LIMITS.rider;
}

function blocked(code: "verification_needed" | "verification_rejected" | "limit", message: string, kycStatus: KycStatus, upgrade = false): Review {
  return { ok: false, code, status: "pending_customer_info_update", message, upgrade, kycStatus };
}

function leaked(value: unknown): boolean {
  if (typeof value !== "string" || value === "" || value === "device") return false;
  if (value.startsWith("data:") || value.length > 64) return true;
  return value !== value.trim() ? false : /[+/=]{2,}/.test(value) && value.length > 40;
}

export function sanitizeCustomerInput(raw: Record<string, unknown>): { ok: true; value: CustomerInput } | { ok: false; message: string } {
  for (const value of Object.values(raw)) {
    if (leaked(value)) return { ok: false, message: PHOTO_KEEP };
  }
  const photoFront = typeof raw.photo_id_front === "string" ? raw.photo_id_front : "";
  const photoBack = typeof raw.photo_id_back === "string" ? raw.photo_id_back : "";
  if ((photoFront && photoFront !== "device") || (photoBack && photoBack !== "device")) return { ok: false, message: PHOTO_KEEP };
  const pick = (key: string) => (typeof raw[key] === "string" ? (raw[key] as string).trim() : undefined);
  return {
    ok: true,
    value: {
      id: pick("id"),
      type: pick("type"),
      account: pick("account"),
      memo: pick("memo"),
      mobile_number: pick("mobile_number"),
      id_number: pick("id_number")?.toUpperCase(),
      first_name: pick("first_name"),
      last_name: pick("last_name"),
      birth_date: pick("birth_date"),
      photo_id_front: photoFront === "device" ? "device" : undefined,
      photo_id_back: photoBack === "device" ? "device" : undefined,
    },
  };
}

/** Read a JSON or multipart body. File parts are dropped. Only the field name is kept. */
export function parseCustomerBody(contentType: string, raw: Uint8Array): { ok: true; value: CustomerInput } | { ok: false; message: string } {
  if (contentType.toLowerCase().includes("multipart/form-data")) return parseMultipart(contentType, raw);
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(raw) || "{}");
  } catch {
    return { ok: false, message: "Body must be JSON." };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ok: false, message: "Body must be JSON." };
  return sanitizeCustomerInput(parsed as Record<string, unknown>);
}

function latin1(raw: Uint8Array): string {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) out += String.fromCharCode(raw[i] ?? 0);
  return out;
}

function parseMultipart(contentType: string, raw: Uint8Array): { ok: true; value: CustomerInput } | { ok: false; message: string } {
  const found = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  if (!found) return { ok: false, message: "Upload could not be read." };
  const boundary = found[1] || found[2];
  const fields: Record<string, string> = {};
  for (const part of latin1(raw).split(`--${boundary}`)) {
    const split = part.indexOf("\r\n\r\n");
    if (split < 0) continue;
    const headers = part.slice(0, split);
    let body = part.slice(split + 4);
    if (body.endsWith("\r\n")) body = body.slice(0, -2);
    const name = /name="([^"]+)"/i.exec(headers)?.[1];
    if (!name) continue;
    if (/filename="/i.test(headers)) {
      if (name !== "photo_id_front" && name !== "photo_id_back") return { ok: false, message: PHOTO_KEEP };
      fields[name] = "device";
      continue;
    }
    if (body.length > 200) return { ok: false, message: PHOTO_KEEP };
    fields[name] = body;
  }
  return sanitizeCustomerInput(fields);
}

export function sep12Get(customer: Customer | null, type?: string): Sep12Body {
  if (!customer || customer.status === "NEEDS_INFO") {
    const fields = type === "driver" || customer?.role === "driver" ? DRIVER_FIELDS : type === "rider-plus" ? PLUS_FIELDS : RIDER_FIELDS;
    return { id: customer?.id, status: "NEEDS_INFO", fields, message: customer?.message || undefined };
  }
  if (customer.status === "REJECTED") {
    return { id: customer.id, status: "REJECTED", message: customer.message || "That Ghana Card number was refused." };
  }
  const provided: Record<string, { status: string; description: string }> = {};
  if (customer.phone) provided.mobile_number = { status: "ACCEPTED", description: "Mobile number" };
  if (customer.idNumber) provided.id_number = { status: "ACCEPTED", description: "Ghana Card number" };
  if (customer.photoIdHeld) provided.photo_id_front = { status: "ACCEPTED", description: "Ghana Card photo, held on the phone" };
  if (customer.licenceHeld) provided.photo_id_back = { status: "ACCEPTED", description: "Driver's licence photo, held on the phone" };
  if (customer.firstName) provided.first_name = { status: "ACCEPTED", description: "First name" };
  return { id: customer.id, status: "ACCEPTED", message: customer.message || "Checked.", provided_fields: provided };
}

export function decidePut(existing: Customer | null, input: CustomerInput, now: Date, id: string): { httpStatus: number; customer: Customer | null; body: Sep12Body } {
  if (leaked(input.photo_id_front) || leaked(input.photo_id_back)) {
    return { httpStatus: 400, customer: null, body: { status: "NEEDS_INFO", message: PHOTO_KEEP } };
  }
  const type = input.type ?? (existing?.role === "driver" ? "driver" : "rider");
  if (type === "driver") return putDriver(existing, input, id);
  if (type === "rider-plus") return putPlus(existing, input, now, id);
  return putRider(existing, input, id);
}

function putRider(existing: Customer | null, input: CustomerInput, id: string): { httpStatus: number; customer: Customer | null; body: Sep12Body } {
  const phone = normalizeGhanaMobile(input.mobile_number ?? existing?.phone ?? "");
  const card = (input.id_number ?? existing?.idNumber ?? "").toUpperCase();
  if (!phone || !card) {
    const fields: Record<string, Sep12Field> = {};
    if (!phone) fields.mobile_number = RIDER_FIELDS.mobile_number;
    if (!card) fields.id_number = RIDER_FIELDS.id_number;
    const message =
      !phone && !card
        ? "Add your mobile number and Ghana Card number."
        : !phone
          ? "Enter a Ghana mobile number, like 055 123 4987 or +233 55 123 4987."
          : "Add your Ghana Card number.";
    return { httpStatus: 400, customer: null, body: { status: "NEEDS_INFO", fields, message } };
  }
  if (!CARD.test(card)) {
    return { httpStatus: 400, customer: null, body: { status: "NEEDS_INFO", fields: { id_number: RIDER_FIELDS.id_number }, message: "Enter a Ghana Card number like GHA-000000001-0." } };
  }
  const base = existing && existing.role === "rider" ? existing : blank(id, "rider");
  const rejected = card === GHANA_CARD_REJECT;
  const customer: Customer = {
    ...base,
    id: base.id || id,
    account: input.account || base.account,
    memo: input.memo || base.memo,
    phone,
    idNumber: card,
    tier: rejected ? "none" : base.tier === "rider_plus" ? "rider_plus" : "rider",
    status: rejected ? "REJECTED" : "ACCEPTED",
    message: rejected ? "That Ghana Card number was refused." : "Checked. You can add money and ride.",
  };
  return { httpStatus: 200, customer, body: sep12Get(customer, "rider") };
}

function putPlus(existing: Customer | null, input: CustomerInput, now: Date, id: string): { httpStatus: number; customer: Customer | null; body: Sep12Body } {
  if (!existing || existing.role !== "rider" || existing.status !== "ACCEPTED") {
    return { httpStatus: 400, customer: null, body: { status: "NEEDS_INFO", fields: RIDER_FIELDS, message: "Check your mobile number and Ghana Card before raising the limit." } };
  }
  const first = input.first_name ?? "";
  const last = input.last_name ?? "";
  const birth = input.birth_date ?? "";
  const fields: Record<string, Sep12Field> = {};
  if (!NAME.test(first)) fields.first_name = PLUS_FIELDS.first_name;
  if (!NAME.test(last)) fields.last_name = PLUS_FIELDS.last_name;
  if (!adult(birth, now)) fields.birth_date = PLUS_FIELDS.birth_date;
  if (Object.keys(fields).length) {
    return { httpStatus: 400, customer: existing, body: { id: existing.id, status: "NEEDS_INFO", fields, message: "Add your name and date of birth to raise the limit." } };
  }
  const customer: Customer = {
    ...existing,
    id: existing.id || id,
    firstName: first,
    lastName: last,
    birthDate: birth,
    tier: "rider_plus",
    status: "ACCEPTED",
    message: "Higher limit unlocked.",
  };
  return { httpStatus: 200, customer, body: sep12Get(customer, "rider-plus") };
}

function adult(birth: string, now: Date): boolean {
  const match = DATE.exec(birth);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const born = new Date(Date.UTC(year, month - 1, day));
  if (born.getUTCFullYear() !== year || born.getUTCMonth() !== month - 1 || born.getUTCDate() !== day) return false;
  let age = now.getUTCFullYear() - year;
  const beforeBirthday = now.getUTCMonth() + 1 < month || (now.getUTCMonth() + 1 === month && now.getUTCDate() < day);
  if (beforeBirthday) age -= 1;
  return age >= 18 && age < 120;
}

function putDriver(existing: Customer | null, input: CustomerInput, id: string): { httpStatus: number; customer: Customer | null; body: Sep12Body } {
  const card = (input.id_number ?? "").toUpperCase();
  const photo = input.photo_id_front === "device";
  const licence = input.photo_id_back === "device";
  const fields: Record<string, Sep12Field> = {};
  if (!CARD.test(card)) fields.id_number = DRIVER_FIELDS.id_number;
  if (!photo) fields.photo_id_front = DRIVER_FIELDS.photo_id_front;
  if (!licence) fields.photo_id_back = DRIVER_FIELDS.photo_id_back;
  if (Object.keys(fields).length) {
    return { httpStatus: 400, customer: null, body: { status: "NEEDS_INFO", fields, message: "Add your Ghana Card number and both photos. The photos stay on this phone." } };
  }
  const base = existing && existing.role === "driver" ? existing : blank(id, "driver");
  const rejected = card === GHANA_CARD_REJECT;
  const customer: Customer = {
    ...base,
    id: base.id || id,
    role: "driver",
    account: input.account || base.account,
    memo: input.memo || base.memo,
    phone: input.mobile_number || base.phone,
    idNumber: card,
    photoIdHeld: true,
    licenceHeld: true,
    tier: rejected ? "none" : "driver",
    status: rejected ? "REJECTED" : "ACCEPTED",
    message: rejected ? "That Ghana Card number was refused. The meter stays off." : "You're checked. You can start the meter.",
  };
  return { httpStatus: 200, customer, body: sep12Get(customer, "driver") };
}

export function driverSubmitFields(input: { idNumber: string; cardPhoto: boolean; licencePhoto: boolean }): CustomerInput | { error: string } {
  if (!input.cardPhoto) return { error: "Add a photo of your Ghana Card. It stays on this phone." };
  if (!input.licencePhoto) return { error: "Add a photo of your driver's licence. It stays on this phone." };
  return { type: "driver", id_number: input.idNumber.trim().toUpperCase(), photo_id_front: "device", photo_id_back: "device" };
}

function readyRider(customer: Customer | null): customer is Customer {
  return Boolean(customer && customer.role === "rider" && customer.status === "ACCEPTED" && (customer.tier === "rider" || customer.tier === "rider_plus"));
}

export function reviewTopUp(customer: Customer | null, amountGhs: string, now: Date): Review {
  const amount = pesewas(amountGhs);
  if (amount === null || amount <= 0) return blocked("limit", "Enter an amount like 10.00. Nothing was charged.", "NEEDS_INFO");
  if (customer?.status === "REJECTED") return blocked("verification_rejected", "That Ghana Card number was refused. Nothing was charged.", "REJECTED");
  if (!readyRider(customer)) {
    return blocked("verification_needed", "Check needed. The first time you add money, enter your mobile number and Ghana Card number. Nothing was charged.", "NEEDS_INFO");
  }
  const limit = caps(customer.tier);
  const single = pesewas(limit.topUpGhs)!;
  const dayCap = pesewas(limit.dayTopUpGhs)!;
  const upgrade = customer.tier === "rider";
  if (amount > single) {
    return blocked("verification_needed", `${formatDemoGhs(fromPesewas(amount))} is above the normal limit of ${formatDemoGhs(limit.topUpGhs)}. ${upgrade ? "Raise your limit, or add " + formatDemoGhs(limit.topUpGhs) + " or less." : "Add a smaller amount."} Nothing was charged.`, upgrade ? "ACCEPTED" : "ACCEPTED", upgrade);
  }
  const used = customer.toppedUpDay === dayKey(now) ? pesewas(customer.toppedUpDayGhs)! : 0;
  if (used + amount > dayCap) {
    return blocked("limit", `That would go over today's limit of ${formatDemoGhs(limit.dayTopUpGhs)}. Nothing was charged.`, "ACCEPTED", upgrade);
  }
  const balanceCap = pesewas(limit.balanceGhs)!;
  const soFar = pesewas(customer.toppedUpGhs)!;
  if (soFar + amount > balanceCap) {
    return blocked("limit", `That would go over the ${formatDemoGhs(limit.balanceGhs)} holding limit. Nothing was charged.`, "ACCEPTED", upgrade);
  }
  return { ok: true };
}

export function reviewCashOut(customer: Customer | null, amountGhs: string, now: Date): Review {
  const amount = pesewas(amountGhs);
  if (amount === null || amount <= 0) return blocked("limit", "Enter an amount like 10.00. Nothing was sent.", customer?.status ?? "NEEDS_INFO");
  if (customer?.status === "REJECTED") return blocked("verification_rejected", "That Ghana Card number was refused. Nothing was sent.", "REJECTED");
  if (customer?.role === "driver") return reviewDriverPayout(customer, amountGhs, now);
  if (!readyRider(customer)) return blocked("verification_needed", "Check needed before you cash out. Add your mobile number and Ghana Card number. Nothing was sent.", "NEEDS_INFO");
  const limit = caps(customer.tier);
  const cap = pesewas(limit.withdrawGhs)!;
  const upgrade = customer.tier === "rider";
  if (amount > cap) {
    return blocked("verification_needed", `${formatDemoGhs(fromPesewas(amount))} is above the cash-out limit of ${formatDemoGhs(limit.withdrawGhs)}. Nothing was sent.`, "ACCEPTED", upgrade);
  }
  const used = customer.withdrawnDay === dayKey(now) ? pesewas(customer.withdrawnDayGhs)! : 0;
  if (used + amount > cap) return blocked("limit", `That would go over today's cash-out limit of ${formatDemoGhs(limit.withdrawGhs)}. Nothing was sent.`, "ACCEPTED", upgrade);
  return { ok: true };
}

export function reviewDriverOnline(customer: Customer | null): Review {
  if (customer?.status === "REJECTED" && customer.role === "driver") {
    return blocked("verification_rejected", "That Ghana Card number was refused. The meter stays off.", "REJECTED");
  }
  if (customer?.role === "driver" && customer.status === "ACCEPTED" && customer.tier === "driver") return { ok: true };
  if (customer?.role === "rider") return blocked("verification_needed", "A rider check is not enough to drive. Add your Ghana Card and licence photos. The meter stays off.", "NEEDS_INFO");
  return blocked("verification_needed", "Check your Ghana Card and driver's licence before you go online. The meter stays off until this passes.", "NEEDS_INFO");
}

export function reviewDriverPayout(customer: Customer | null, amountGhs: string, now: Date): Review {
  const online = reviewDriverOnline(customer);
  if (!online.ok) return online;
  const amount = pesewas(amountGhs);
  if (amount === null || amount <= 0) return blocked("limit", "Enter an amount like 10.00. Nothing was sent.", "ACCEPTED");
  const cap = pesewas(KYC_DEMO_LIMITS.driver.payoutGhs)!;
  if (amount > cap) return blocked("limit", `${formatDemoGhs(fromPesewas(amount))} is above the payout limit of ${formatDemoGhs(KYC_DEMO_LIMITS.driver.payoutGhs)}. Nothing was sent.`, "ACCEPTED");
  const used = customer && customer.withdrawnDay === dayKey(now) ? pesewas(customer.withdrawnDayGhs)! : 0;
  if (used + amount > cap) return blocked("limit", `That would go over today's payout limit of ${formatDemoGhs(KYC_DEMO_LIMITS.driver.payoutGhs)}. Nothing was sent.`, "ACCEPTED");
  return { ok: true };
}

export function noteTopUp(customer: Customer, amountGhs: string, now: Date): Customer {
  return note(customer, amountGhs, now, "top");
}

export function noteCashOut(customer: Customer, amountGhs: string, now: Date): Customer {
  return note(customer, amountGhs, now, "out");
}

function note(customer: Customer, amountGhs: string, now: Date, kind: "top" | "out"): Customer {
  const amount = pesewas(amountGhs) ?? 0;
  const today = dayKey(now);
  if (kind === "top") {
    const used = customer.toppedUpDay === today ? pesewas(customer.toppedUpDayGhs)! : 0;
    return { ...customer, toppedUpGhs: fromPesewas(pesewas(customer.toppedUpGhs)! + amount), toppedUpDay: today, toppedUpDayGhs: fromPesewas(used + amount) };
  }
  const used = customer.withdrawnDay === today ? pesewas(customer.withdrawnDayGhs)! : 0;
  return { ...customer, withdrawnDay: today, withdrawnDayGhs: fromPesewas(used + amount) };
}

export function limitSentence(customer: Customer | null): string {
  if (!customer || customer.status !== "ACCEPTED") return "The first time you add money, we check your mobile number and Ghana Card. Until then you can't add money or cash out.";
  if (customer.tier === "driver") return `Driver checked. You can take fares, and cash out up to ${formatDemoGhs(KYC_DEMO_LIMITS.driver.payoutGhs)} at a time.`;
  if (customer.tier === "rider_plus") return `Higher limit. You can add up to ${formatDemoGhs(KYC_DEMO_LIMITS.riderPlus.topUpGhs)} at a time.`;
  return `Checked. You can add up to ${formatDemoGhs(KYC_DEMO_LIMITS.rider.topUpGhs)} at a time, and ${formatDemoGhs(KYC_DEMO_LIMITS.rider.dayTopUpGhs)} today.`;
}

export function badgeLabel(customer: Customer | null): string {
  if (!customer || customer.status === "NEEDS_INFO") return "Not checked";
  if (customer.status === "REJECTED") return "Check refused";
  if (customer.tier === "rider_plus") return "Higher limit";
  if (customer.tier === "driver") return "Driver checked";
  return "Checked";
}

export interface KycPersist {
  load(): Customer[];
  save(rows: Customer[]): void;
}

export class KycDirectory {
  private rows = new Map<string, Customer>();

  constructor(
    private persist?: KycPersist,
    private ids: () => string = () => crypto.randomUUID(),
  ) {
    for (const row of persist?.load() ?? []) this.rows.set(row.id, row);
  }

  get(id: string): Customer | null {
    return this.rows.get(id) ?? null;
  }

  find(query: { id?: string; account?: string; memo?: string; phone?: string; role?: KycRole }): Customer | null {
    if (query.id && this.rows.has(query.id)) return this.rows.get(query.id) ?? null;
    const rows = [...this.rows.values()];
    const role = query.role;
    const match = (row: Customer) => !role || row.role === role;
    if (query.account) {
      const found = rows.find((row) => match(row) && row.account === query.account);
      if (found) return found;
    }
    if (query.memo) {
      const found = rows.find((row) => match(row) && row.memo === query.memo);
      if (found) return found;
    }
    if (query.phone) return rows.find((row) => match(row) && row.phone === query.phone) ?? null;
    return null;
  }

  put(input: CustomerInput, now = new Date()): { httpStatus: number; customer: Customer | null; body: Sep12Body } {
    const role = input.type === "rider-plus" ? "rider" : roleOf(input.type);
    const existing =
      (input.id ? this.get(input.id) : null) ??
      this.find({ id: input.id, account: input.account, memo: input.memo, phone: input.mobile_number, role });
    const decided = decidePut(existing, input, now, existing?.id ?? this.ids());
    if (decided.customer) this.save(decided.customer);
    return decided;
  }

  noteTopUp(id: string, amountGhs: string, now = new Date()): Customer | null {
    const row = this.get(id);
    if (!row) return null;
    return this.save(noteTopUp(row, amountGhs, now));
  }

  noteCashOut(id: string, amountGhs: string, now = new Date()): Customer | null {
    const row = this.get(id);
    if (!row) return null;
    return this.save(noteCashOut(row, amountGhs, now));
  }

  remove(id: string): boolean {
    const gone = this.rows.delete(id);
    if (gone) this.flush();
    return gone;
  }

  private save(row: Customer): Customer {
    this.rows.set(row.id, row);
    this.flush();
    return row;
  }

  private flush(): void {
    this.persist?.save([...this.rows.values()]);
  }
}
