import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { readQuote } from "@kwanpass/clients";
import { useClients } from "../useClients";
import { useSignIn } from "../signin";
import { authorizeTaxi, parseTaxiRequest, type TaxiRequest } from "../taxi-approval";
import { formatMoney } from "../display";
import { classifyError } from "../human";
import { SignInPanel } from "./SignInPanel";
import { Banner, Shell, TxLink } from "./Shell";

export function TaxiApprovalPage() {
  const [params] = useSearchParams();
  const {clients, error} = useClients();
  const auth = useSignIn(clients, "rider");
  const [quote, setQuote] = useState<bigint | null>(null);
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [bad, setBad] = useState<string | null>(null);
  const [hash, setHash] = useState<string | null>(null);
  let request: TaxiRequest | null = null;
  let invalid: string | null = null;
  try { request = parseTaxiRequest(params); } catch(e) { invalid = e instanceof Error ? e.message : "Invalid trip request."; }
  const requestKey = params.toString();
  useEffect(() => { setHash(null); setAccepted(false); setBad(null); }, [requestKey]);
  const metres = request?.metres;
  const waitSecs = request?.waitSecs;
  useEffect(() => {
    if (!clients || metres === undefined || waitSecs === undefined) return;
    let stopped = false;
    setQuote(null);
    void readQuote(clients, metres, waitSecs).then(value => { if (!stopped) setQuote(value); }).catch(() => { if (!stopped) setBad("The fare could not be checked. Reopen this request to retry."); });
    return () => { stopped = true; };
  }, [clients, metres, waitSecs]);
  async function approve() {
    if (!clients || !request || !auth.signer || !accepted || quote === null) return;
    setBusy(true); setBad(null);
    try { setHash(await authorizeTaxi(clients, auth.signer.address, request)); }
    catch(e) { setBad(classifyError(e).text); }
    finally { setBusy(false); }
  }
  return <Shell role="Rider" title="Approve this taxi driver" lede="Check the request on your own phone before using your passkey.">
    {error || invalid ? <Banner kind="bad">{error || invalid}</Banner> : null}
    {request ? <div className="stack">
      <section className="panel stack">
        <h2>Trip request</h2>
        <dl><dt>Card</dt><dd>{request.card}</dd><dt>Driver wallet</dt><dd style={{overflowWrap:"anywhere"}}>{request.driver}</dd><dt>Distance</dt><dd>{request.metres / 1000} km</dd><dt>Waiting</dt><dd>{request.waitSecs} seconds</dd><dt>Current fare estimate</dt><dd>{quote === null ? "Checking fare…" : formatMoney(quote)}</dd></dl>
        <p className="banner warn">This approves one debit by this driver. The current Testnet authorization does not lock the amount or expire at the end of this trip. The driver can change the meter before charging. Approve only a driver you trust.</p>
      </section>
      {hash ? <section className="panel stack" role="status"><h2>Driver authorized</h2><p>Ask the driver to charge the trip. This approval has not charged your card.</p><TxLink hash={hash} /><Link to="/card/trips">Check your trip receipt</Link></section> : <>
        <SignInPanel auth={auth} title="Rider sign-in" who="rider" passkeyName="KwanPass rider" />
        <label><input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} disabled={busy} /> I checked the driver and understand this authorizes one debit, not a fixed fare.</label>
        <button className="button xl wide" disabled={!auth.signer || !clients || quote === null || !accepted || busy} onClick={() => void approve()}>{busy ? "Confirm with your passkey…" : "Authorize this driver once"}</button>
      </>}
      {bad ? <Banner kind="bad">{bad}</Banner> : null}
    </div> : null}
  </Shell>;
}
