import { useEffect, useState } from "react";
import {
  BUS_SPLIT,
  explainError,
  formatGhs,
  parseGhs,
  readCfg,
  readPending,
  readSplit,
  readTariff,
  readValidator,
  submitBlock,
  submitRegisterValidator,
  submitSetCfg,
  submitSetSplit,
  submitSetTariff,
  submitWithdraw,
  TESTNET_PASSPHRASE,
  type KwanpassClients,
} from "@kwanpass/clients";
import {
  demoBlock,
  demoOperatorWithdraw,
  demoRegisterValidator,
  demoSetCfg,
  demoSetSplit,
  demoSetTariff,
} from "../api";
import { walletSigner } from "../wallet";
import { Banner, TxLink } from "./Shell";

interface Props {
  clients: KwanpassClients;
  demo: boolean;
  address: string | null;
  onDone: () => void;
}

type Notice = { ok: boolean; text: string; hash?: string } | null;

function whole(value: string, label: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) throw new Error(`${label} must be a whole number.`);
  return parsed;
}

export function OpsAdmin({ clients, demo, address, onDone }: Props) {
  const accounts = clients.config.accounts;
  const [bus, setBus] = useState("5.00");
  const [train, setTrain] = useState("8.00");
  const [cap, setCap] = useState("20.00");
  const [discount, setDiscount] = useState("50");
  const [windowMin, setWindowMin] = useState("60");
  const [base, setBase] = useState("10.00");
  const [perKm, setPerKm] = useState("3.00");
  const [perMin, setPerMin] = useState("0.50");
  const [validator, setValidator] = useState(accounts.validator);
  const [operator, setOperator] = useState(accounts.operator);
  const [active, setActive] = useState(true);
  const [splitOperator, setSplitOperator] = useState(accounts.operator);
  const [operatorBps, setOperatorBps] = useState(String(BUS_SPLIT.operatorBps));
  const [driverBps, setDriverBps] = useState(String(BUS_SPLIT.driverBps));
  const [unionBps, setUnionBps] = useState(String(BUS_SPLIT.unionBps));
  const [platformBps, setPlatformBps] = useState(String(BUS_SPLIT.platformBps));
  const [card, setCard] = useState("1001");
  const [operatorPending, setOperatorPending] = useState(0n);
  const [review, setReview] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  async function loadCurrent() {
    const tariff = clients.config.tariff;
    const [cfg, rates, split, reg, pending] = await Promise.all([
      readCfg(clients),
      readTariff(clients, tariff.version, tariff.mode),
      readSplit(clients, accounts.operator).catch(() => null),
      readValidator(clients, accounts.validator).catch(() => null),
      readPending(clients, accounts.operator),
    ]);
    setBus(formatGhs(cfg.bus_fare));
    setTrain(formatGhs(cfg.train_fare));
    setCap(formatGhs(cfg.daily_cap));
    setDiscount(String(cfg.discount_bps / 100));
    setWindowMin(String(Number(cfg.window_secs) / 60));
    setBase(formatGhs(rates.base));
    setPerKm(formatGhs(rates.perKm));
    setPerMin(formatGhs(rates.perMinWait));
    if (split) {
      setOperatorBps(String(split.operatorBps));
      setDriverBps(String(split.driverBps));
      setUnionBps(String(split.unionBps));
      setPlatformBps(String(split.platformBps));
    }
    if (reg) {
      setOperator(reg.operator);
      setActive(reg.active);
    }
    setOperatorPending(pending);
  }

  useEffect(() => {
    loadCurrent().catch((error: unknown) => {
      setNotice({ ok: false, text: explainError(error, "fare") });
    });
    // The contract ids do not change during a page view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clients]);

  async function run(action: () => Promise<string>, scope: "fare" | "taxi" | "settlement" = "fare") {
    setBusy(true);
    setNotice(null);
    try {
      const hash = await action();
      setReview(null);
      setNotice({ ok: true, text: "Confirmed on Testnet.", hash });
      await loadCurrent();
      onDone();
    } catch (error) {
      setNotice({ ok: false, text: explainError(error, scope) });
    } finally {
      setBusy(false);
    }
  }

  function adminSigner() {
    if (!address) throw new Error("Connect the admin wallet, or turn demo mode on.");
    return walletSigner(address, TESTNET_PASSPHRASE);
  }

  async function confirm() {
    if (review === "cfg") {
      const cfg = {
        bus_fare: parseGhs(bus),
        train_fare: parseGhs(train),
        daily_cap: parseGhs(cap),
        discount_bps: whole(discount, "Discount") * 100,
        window_secs: BigInt(whole(windowMin, "Window")) * 60n,
      };
      await run(async () => {
        if (demo) {
          const sent = await demoSetCfg({
            busFare: cfg.bus_fare.toString(),
            trainFare: cfg.train_fare.toString(),
            dailyCap: cfg.daily_cap.toString(),
            discountBps: cfg.discount_bps,
            windowSecs: cfg.window_secs.toString(),
          });
          return sent.txHash;
        }
        const sent = await submitSetCfg(clients, adminSigner(), cfg);
        return sent.hash;
      });
      return;
    }
    if (review === "tariff") {
      const version = clients.config.tariff.version;
      const mode = clients.config.tariff.mode;
      const amounts = { base: parseGhs(base), perKm: parseGhs(perKm), perMin: parseGhs(perMin) };
      await run(async () => {
        if (demo) {
          const sent = await demoSetTariff({
            version,
            mode,
            base: amounts.base.toString(),
            perKm: amounts.perKm.toString(),
            perMinWait: amounts.perMin.toString(),
          });
          return sent.txHash;
        }
        const sent = await submitSetTariff(clients, adminSigner(), version, mode, amounts.base, amounts.perKm, amounts.perMin);
        return sent.hash;
      }, "taxi");
      return;
    }
    if (review === "validator") {
      await run(async () => {
        if (demo) {
          const sent = await demoRegisterValidator({ validator, operator, active });
          return sent.txHash;
        }
        const sent = await submitRegisterValidator(clients, adminSigner(), validator, operator, active);
        return sent.hash;
      });
      return;
    }
    if (review === "split") {
      const split = {
        operatorBps: whole(operatorBps, "Operator share"),
        driverBps: whole(driverBps, "Driver share"),
        unionBps: whole(unionBps, "Union share"),
        platformBps: whole(platformBps, "Platform share"),
      };
      await run(async () => {
        if (demo) {
          const sent = await demoSetSplit({ operator: splitOperator, ...split });
          return sent.txHash;
        }
        const sent = await submitSetSplit(clients, adminSigner(), splitOperator, split);
        return sent.hash;
      }, "settlement");
      return;
    }
    if (review === "block" || review === "unblock") {
      const blocked = review === "block";
      await run(async () => {
        if (demo) {
          const sent = await demoBlock(card, blocked);
          return sent.txHash;
        }
        const sent = await submitBlock(clients, adminSigner(), BigInt(card), blocked);
        return sent.hash;
      });
      return;
    }
    if (review === "withdraw") {
      await run(async () => {
        if (demo) {
          const sent = await demoOperatorWithdraw();
          return sent.txHash;
        }
        if (!address) throw new Error("Connect the wallet that should withdraw.");
        const sent = await submitWithdraw(clients, walletSigner(address, TESTNET_PASSPHRASE));
        return sent.hash;
      }, "settlement");
    }
  }

  return (
    <div className="stack">
      {notice ? (
        <Banner kind={notice.ok ? "ok" : "bad"}>
          {notice.text} {notice.hash ? <TxLink hash={notice.hash} /> : null}
        </Banner>
      ) : null}
      {review ? (
        <section className="panel stack" data-testid="confirm-panel">
          <h2>Confirm {review}</h2>
          <p className="hint">This submits a Testnet transaction. The form already shows the values currently on chain.</p>
          <div className="row">
            <button className="button grow" type="button" data-testid="confirm-tx" disabled={busy} onClick={() => void confirm()}>
              {busy ? "Submitting…" : "Confirm"}
            </button>
            <button className="button secondary grow" type="button" disabled={busy} onClick={() => setReview(null)}>Cancel</button>
          </div>
        </section>
      ) : null}
      <p className="lock-note">Each change still needs the admin token on the signer.</p>
      <div className="ops-admin-grid">

      <details className="fold">
        <summary>Fares and cap</summary>
        <p className="hint" data-testid="cfg-now">On chain: bus {bus} · train {train} · cap {cap} · discount {discount}% · window {windowMin} min</p>
        <label>Bus fare (GHS)<input data-testid="cfg-bus" value={bus} onChange={(event) => setBus(event.target.value)} /></label>
        <label>Train fare (GHS)<input value={train} onChange={(event) => setTrain(event.target.value)} /></label>
        <label>Daily cap (GHS)<input value={cap} onChange={(event) => setCap(event.target.value)} /></label>
        <label>Train discount (%)<input value={discount} onChange={(event) => setDiscount(event.target.value)} /></label>
        <label>Discount window (minutes)<input value={windowMin} onChange={(event) => setWindowMin(event.target.value)} /></label>
        <button className="button secondary" type="button" disabled={busy} onClick={() => setReview("cfg")}>Review fare update</button>
      </details>

      <details className="fold">
        <summary>Taxi tariff</summary>
        <p className="hint">On chain: base {base} · per km {perKm} · per waiting minute {perMin}</p>
        <label>Base (GHS)<input value={base} onChange={(event) => setBase(event.target.value)} /></label>
        <label>Per km (GHS)<input value={perKm} onChange={(event) => setPerKm(event.target.value)} /></label>
        <label>Per waiting minute (GHS)<input value={perMin} onChange={(event) => setPerMin(event.target.value)} /></label>
        <button className="button secondary" type="button" disabled={busy} onClick={() => setReview("tariff")}>Review tariff</button>
      </details>

      <details className="fold">
        <summary>Validator</summary>
        <p className="hint">On chain: {active ? "active" : "inactive"} · operator {operator.slice(0, 4)}…{operator.slice(-4)}</p>
        <label>Validator account<input value={validator} onChange={(event) => setValidator(event.target.value)} /></label>
        <label>Operator account<input value={operator} onChange={(event) => setOperator(event.target.value)} /></label>
        <label className="check">
          <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
          Active
        </label>
        <button className="button secondary" type="button" disabled={busy} onClick={() => setReview("validator")}>Review registration</button>
      </details>

      <details className="fold">
        <summary>Split</summary>
        <p className="hint">On chain for the operator: {operatorBps} / {driverBps} / {unionBps} / {platformBps} bps. A total above 10,000 is rejected. Any shortfall, and division dust, is paid to the operator.</p>
        <label>Operator account<input value={splitOperator} onChange={(event) => setSplitOperator(event.target.value)} /></label>
        <div className="meter">
          <label>Operator<input value={operatorBps} onChange={(event) => setOperatorBps(event.target.value)} /></label>
          <label>Driver<input value={driverBps} onChange={(event) => setDriverBps(event.target.value)} /></label>
          <label>Union<input value={unionBps} onChange={(event) => setUnionBps(event.target.value)} /></label>
          <label>Platform<input value={platformBps} onChange={(event) => setPlatformBps(event.target.value)} /></label>
        </div>
        <button className="button secondary" type="button" disabled={busy} onClick={() => setReview("split")}>Review split</button>
      </details>

      <details className="fold">
        <summary>Card block</summary>
        <label>Card number<input value={card} onChange={(event) => setCard(event.target.value)} /></label>
        <div className="row">
          <button className="button danger grow" type="button" disabled={busy} onClick={() => setReview("block")}>Review block</button>
          <button className="button secondary grow" type="button" disabled={busy} onClick={() => setReview("unblock")}>Review unblock</button>
        </div>
      </details>

      <details className="fold">
        <summary>Operator withdraw</summary>
        <p className="hint" data-testid="ops-withdraw-pending">Pending {formatGhs(operatorPending)} KGHS. Demo mode signs as the operator account.</p>
        <button className="button" type="button" data-testid="ops-withdraw" disabled={busy} onClick={() => setReview("withdraw")}>Review withdraw</button>
      </details>
      </div>
    </div>
  );
}
