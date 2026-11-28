/**
 * Web NFC (Android Chrome 89+, HTTPS or localhost). The card's NDEF text record
 * carries `kwanpass:2:<card>:<proof>` (or the QR's `kwanpass:1:<card>`).
 * Pilot cards would be NTAG 424 DNA with SUN (per-tap MAC); see docs.
 */
interface NdefRecordLike {
  recordType: string;
  data?: DataView;
  encoding?: string;
}
interface NdefReaderLike {
  scan(options?: { signal?: AbortSignal }): Promise<void>;
  write(message: { records: { recordType: string; data: string }[] }, options?: { signal?: AbortSignal }): Promise<void>;
  onreading: ((event: { message: { records: NdefRecordLike[] }; serialNumber: string }) => void) | null;
  onreadingerror: (() => void) | null;
}

function reader(): NdefReaderLike | null {
  const ctor = (globalThis as unknown as { NDEFReader?: new () => NdefReaderLike }).NDEFReader;
  return ctor ? new ctor() : null;
}

export function nfcSupported(): boolean {
  return typeof (globalThis as unknown as { NDEFReader?: unknown }).NDEFReader === "function";
}

export function recordText(record: NdefRecordLike): string | null {
  if (!record.data) return null;
  if (record.recordType === "text" || record.recordType === "url" || record.recordType === "mime") {
    return new TextDecoder(record.encoding ?? "utf-8").decode(record.data);
  }
  return null;
}

/**
 * Keeps scanning and calls `onTag` for every KwanPass tag presented, until the
 * signal aborts. Resolves once scanning has started (after the permission prompt).
 */
export async function watchCards(onTag: (text: string, serial: string) => void, onError: (message: string) => void, signal: AbortSignal): Promise<void> {
  const r = reader();
  if (!r) throw new Error("This browser cannot read NFC. Use Chrome on Android, or scan the QR.");
  r.onreading = (event) => {
    for (const record of event.message.records) {
      const text = recordText(record);
      if (text && text.startsWith("kwanpass:")) {
        onTag(text.trim(), event.serialNumber);
        return;
      }
    }
    onError("That tag is not a KwanPass card.");
  };
  r.onreadingerror = () => onError("Hold the card still against the back of the phone.");
  await r.scan({ signal });
}

/** Writes a card tag (back-office issuance on an Android phone). */
export async function writeCardTag(text: string, signal?: AbortSignal): Promise<void> {
  const r = reader();
  if (!r) throw new Error("This browser cannot write NFC.");
  await r.write({ records: [{ recordType: "text", data: text }] }, { signal });
}
