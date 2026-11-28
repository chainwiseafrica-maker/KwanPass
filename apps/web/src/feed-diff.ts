/** Stable id for a ledger event row. Two events in one transaction differ by name, time, or card. */
export function rowId(event: { txHash: string; name: string; at: string; card?: bigint }): string {
  return `${event.txHash}-${event.name}-${event.at}-${event.card ?? ""}`;
}

/**
 * Ids in `rows` that were not in the previous read. The first read (`known` is null) is the
 * baseline, so a page that just loaded never flashes its whole feed as new.
 */
export function newRowIds(known: ReadonlySet<string> | null, rows: Array<Parameters<typeof rowId>[0]>): { ids: Set<string>; added: Set<string> } {
  const ids = new Set(rows.map(rowId));
  const added = new Set<string>();
  if (known) for (const id of ids) if (!known.has(id)) added.add(id);
  return { ids, added };
}
