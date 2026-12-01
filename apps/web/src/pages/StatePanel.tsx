import type { NoticeKind } from "../human";

const titles: Record<NoticeKind, string> = {
  rejected: "Signature cancelled",
  "wallet-missing": "No wallet installed",
  "wrong-network": "Wrong network",
  passkey: "Passkey needs the hosted site",
  pending: "Waiting for the network",
  other: "Something went wrong",
};

export function StatePanel({ kind, text, title }: { kind: NoticeKind; text: string; title?: string }) {
  return (
    <section className={`panel stack state-panel state-${kind}`} role={kind === "rejected" || kind === "other" ? "alert" : "status"} data-testid={`state-${kind}`}>
      <h2>{title ?? titles[kind]}</h2>
      <p>{text}</p>
    </section>
  );
}

export function PendingTx({ text, title }: { text: string; title?: string }) {
  return <StatePanel kind="pending" text={text} title={title} />;
}
