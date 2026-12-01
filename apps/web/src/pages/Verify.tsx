import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { GHANA_CARD_OK, GHANA_CARD_REJECT, KYC_DEMO_LIMITS, formatDemoGhs, normalizeGhanaMobile } from "@kwanpass/clients";
import { readDemoCard } from "../demo-card";
import { gatewayHealth } from "../gateway";
import { riderRecord, submitKyc, type KycSave } from "../kyc-client";
import { loadOnboarding, markIdentitySubmitted } from "../onboarding";
import { PHONE_HINT } from "../profile";
import { useClients } from "../useClients";
import { Banner, Shell } from "./Shell";

function nextPath(params: URLSearchParams, fallback: string): string {
  const next = params.get("next") ?? "";
  return next.startsWith("/") && !next.startsWith("//") ? next : fallback;
}

function Saved({ result, photo = false }: { result: KycSave; photo?: boolean }) {
  const where = result.localOnly
    ? `Saved on this phone.${photo ? " Photos were not uploaded." : ""} The top-up service checks the same rules once this version is deployed.`
    : `Saved with the top-up service.${photo ? " No photo was uploaded." : ""}`;
  return (
    <>
      <p>{result.customer?.message}</p>
      <p className="hint">{where}</p>
    </>
  );
}

/** Light check for a rider, the first time they add money. */
export function VerifyRiderPage() {
  const [params] = useSearchParams();
  const { clients } = useClients();
  const next = nextPath(params, "/card");
  const onboard = loadOnboarding();
  const card = params.get("card") || onboard.card || readDemoCard();
  // Prefill signup phone when present (KP-008). Empty Ghana Card until the rider types or fills demo.
  const [phone, setPhone] = useState(onboard.phone ?? "");
  const [ghanaCard, setGhanaCard] = useState("");
  const [bad, setBad] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<KycSave | null>(null);
  const [demoOps, setDemoOps] = useState(false);

  useEffect(() => {
    if (!clients) return;
    let stop = false;
    gatewayHealth(clients)
      .then((h) => { if (!stop) setDemoOps(Boolean(h.demoOps)); })
      .catch(() => { if (!stop) setDemoOps(false); });
    return () => { stop = true; };
  }, [clients]);

  function fillDemo() {
    setPhone(onboard.phone || "0240000000");
    setGhanaCard(GHANA_CARD_OK);
    setBad(null);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBad(null);
    const localPhone = normalizeGhanaMobile(phone);
    if (!localPhone) {
      setBad("Enter a Ghana mobile number, like 055 123 4987 or +233 55 123 4987.");
      return;
    }
    if (!ghanaCard.trim()) {
      setBad("Enter a Ghana Card number like GHA-000000001-0.");
      return;
    }
    setBusy(true);
    try {
      const result = await Promise.race([
        submitKyc({
          type: "rider",
          memo: card,
          account: onboard.wallet || undefined,
          mobile_number: localPhone,
          id_number: ghanaCard.trim(),
        }),
        new Promise<never>((_, reject) => {
          window.setTimeout(() => reject(new Error("The check timed out. Try again.")), 8_000);
        }),
      ]);
      if (result.customer?.status === "ACCEPTED") {
        setSaved(result);
        return;
      }
      setBad(
        result.customer?.status === "REJECTED"
          ? result.customer.message || "That Ghana Card was refused."
          : result.message || "That check did not pass.",
      );
    } catch (error) {
      setBad(error instanceof Error ? error.message : "That check did not pass.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell role="Card" title="Check your number" lede="The first time you add money, we need your mobile number and Ghana Card number. After that, you can top up and ride." crumbs={false}>
      {saved ? (
        <section className="panel stack kyc" data-testid="kyc-done">
          <h2>You're checked</h2>
          <Saved result={saved} />
          <Link className="button xl wide" to={next}>Continue</Link>
        </section>
      ) : (
        <form className="panel stack kyc" onSubmit={(event) => void onSubmit(event)}>
          <p className="hint">Test mode only. No photo. {GHANA_CARD_REJECT} is refused if you want to see a failed check.</p>
          {demoOps ? (
            <button className="link-button" type="button" data-testid="kyc-fill-demo" onClick={fillDemo}>
              Fill testnet demo details
            </button>
          ) : null}
          <label>
            Mobile number
            <input inputMode="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} data-testid="kyc-phone" />
            <span className="hint">{PHONE_HINT} +233 is fine.</span>
          </label>
          <label>
            Ghana Card number
            <input autoCapitalize="characters" autoCorrect="off" spellCheck={false} value={ghanaCard} onChange={(event) => setGhanaCard(event.target.value)} data-testid="kyc-ghana-card" />
          </label>
          {bad ? <p className="field-error" role="alert">{bad}</p> : null}
          <button className="button xl wide" type="submit" disabled={busy} data-testid="kyc-submit">{busy ? "Checking…" : "Check and continue"}</button>
        </form>
      )}
    </Shell>
  );
}

/** Optional. Normal use does not need this. */
export function VerifyLimitPage() {
  const [params] = useSearchParams();
  const next = nextPath(params, "/card");
  const card = params.get("card") || loadOnboarding().card || readDemoCard();
  const existing = riderRecord(card);
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [birth, setBirth] = useState("");
  const [bad, setBad] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<KycSave | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setBad(null);
    const result = await submitKyc({ type: "rider-plus", memo: card, mobile_number: existing?.phone, id_number: existing?.idNumber, first_name: first.trim(), last_name: last.trim(), birth_date: birth });
    setBusy(false);
    if (result.customer?.tier === "rider_plus") {
      setSaved(result);
      return;
    }
    setBad(result.message || "The higher limit was not unlocked.");
  }

  return (
    <Shell role="Card" title="Raise your limit" lede={`Normal top-ups are fine up to ${formatDemoGhs(KYC_DEMO_LIMITS.rider.topUpGhs)} at a time. Add your name and date of birth if you want a higher limit. You can skip this.`} crumbs={false}>
      {saved ? (
        <section className="panel stack kyc" data-testid="kyc-done">
          <h2>Limit raised</h2>
          <Saved result={saved} />
          <Link className="button xl wide" to={next}>Continue</Link>
        </section>
      ) : (
        <form className="panel stack kyc" onSubmit={(event) => void onSubmit(event)}>
          {!existing || existing.status !== "ACCEPTED" ? (
            <Banner kind="warn">
              Check your mobile number and Ghana Card first.{" "}
              <Link to={`/verify/rider?next=${encodeURIComponent(`/verify/rider/limit?next=${encodeURIComponent(next)}${card ? `&card=${encodeURIComponent(card)}` : ""}`)}&card=${encodeURIComponent(card)}`}>Check now</Link>
            </Banner>
          ) : null}
          <label>
            First name
            <input autoComplete="given-name" value={first} onChange={(event) => setFirst(event.target.value)} data-testid="kyc-first" />
          </label>
          <label>
            Last name
            <input autoComplete="family-name" value={last} onChange={(event) => setLast(event.target.value)} data-testid="kyc-last" />
          </label>
          <label>
            Date of birth
            <input type="date" value={birth} onChange={(event) => setBirth(event.target.value)} data-testid="kyc-birth" />
          </label>
          {bad ? <p className="field-error" role="alert">{bad}</p> : null}
          <button className="button xl wide" type="submit" disabled={busy || !existing || existing.status !== "ACCEPTED"} data-testid="kyc-submit">{busy ? "Saving…" : "Raise my limit"}</button>
          <Link className="link-button" to={next}>Keep the normal limit</Link>
        </form>
      )}
    </Shell>
  );
}

async function acceptDriverPhoto(file: File | undefined): Promise<string | null> {
  if (!file) return "Add a clear photo. It stays on this phone.";
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) return "Use a JPEG, PNG, or WebP photo.";
  if (file.size < 20_000) return "That photo is too small. Use a clearer shot (at least 20 KB).";
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const node = new Image();
      node.onload = () => resolve(node);
      node.onerror = () => reject(new Error("unreadable"));
      node.src = url;
    });
    if (image.naturalWidth < 300 || image.naturalHeight < 300) {
      return "That photo is too small. Use at least 300×300 pixels.";
    }
  } catch {
    return "That photo could not be read. Try another file.";
  } finally {
    URL.revokeObjectURL(url);
  }
  return null;
}

/** Full check before a driver goes online or takes a payout. Photos stay on the phone. */
export function VerifyDriverPage() {
  const [params] = useSearchParams();
  const next = nextPath(params, "/driver");
  const account = params.get("account") ?? "";
  const [ghanaCard, setGhanaCard] = useState(GHANA_CARD_OK);
  const [cardPhoto, setCardPhoto] = useState(false);
  const [licencePhoto, setLicencePhoto] = useState(false);
  const [bad, setBad] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<KycSave | null>(null);

  async function onPhoto(kind: "card" | "licence", file: File | undefined) {
    const reason = await acceptDriverPhoto(file);
    if (reason) {
      setBad(reason);
      if (kind === "card") setCardPhoto(false);
      else setLicencePhoto(false);
      return;
    }
    setBad(null);
    if (kind === "card") setCardPhoto(true);
    else setLicencePhoto(true);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!cardPhoto || !licencePhoto) {
      setBad(!cardPhoto ? "Add a photo of your Ghana Card. It stays on this phone." : "Add a photo of your driver's licence. It stays on this phone.");
      return;
    }
    setBusy(true);
    setBad(null);
    const result = await submitKyc({ type: "driver", account, id_number: ghanaCard.trim(), photo_id_front: "device", photo_id_back: "device" });
    setBusy(false);
    if (result.customer?.status === "ACCEPTED") {
      markIdentitySubmitted();
      setSaved(result);
      return;
    }
    setBad(result.message || "That check did not pass. The meter stays off.");
  }

  return (
    <Shell role="Driver" title="Check before you drive" lede="We need your Ghana Card number, a photo of the card, and a photo of your driver's licence. The meter stays off until this passes. Photos stay on this phone. We do not upload them." crumbs={false}>
      {!account ? (
        <section className="panel stack kyc">
          <p>Sign in on the meter page first. Then come back to this check.</p>
          <Link className="button xl wide" to="/driver">Go to the meter</Link>
        </section>
      ) : saved ? (
        <section className="panel stack kyc" data-testid="kyc-done">
          <h2>You're checked</h2>
          <Saved result={saved} photo />
          <Link className="button xl wide" to={next}>Start the meter</Link>
        </section>
      ) : (
        <form className="panel stack kyc" onSubmit={(event) => void onSubmit(event)}>
          <p className="hint">Test mode. Ghana Card starts with the passing demo value. {GHANA_CARD_REJECT} is refused. The photos are not sent anywhere.</p>
          <label>
            Ghana Card number
            <input autoCapitalize="characters" autoCorrect="off" spellCheck={false} value={ghanaCard} onChange={(event) => setGhanaCard(event.target.value)} data-testid="kyc-ghana-card" />
          </label>
          <label>
            Photo of your Ghana Card
            <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" data-testid="kyc-card-photo" onChange={(event) => void onPhoto("card", event.target.files?.[0])} />
          </label>
          <label>
            Photo of your driver's licence
            <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" data-testid="kyc-licence-photo" onChange={(event) => void onPhoto("licence", event.target.files?.[0])} />
          </label>
          <p className="hint">Both photos stay on this phone. This demo does not store them.</p>
          {bad ? <p className="field-error" role="alert">{bad}</p> : null}
          <button className="button xl wide" type="submit" disabled={busy} data-testid="kyc-submit">{busy ? "Checking…" : "Submit check"}</button>
        </form>
      )}
    </Shell>
  );
}
