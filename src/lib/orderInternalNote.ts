// Internal staff note on an order (M187): a free text the shop staff pin at
// the top of the order page (e.g. "Weight 5 kg, 150 g"). Staff only: the API
// never returns it to the customer. PUT /orders/:id/internal-note.
export const INTERNAL_NOTE_MAX = 2000;

/** The three order fields the API returns on the staff order detail. */
export interface InternalNoteState {
  internal_note: string | null;
  internal_note_updated_at: string | null;
  internal_note_updated_by: string | null;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);

/**
 * Note fields of an order payload (or of the PUT response). Missing / non-string
 * values become null, so an older API without the columns reads as "no note".
 */
export function readInternalNote(order: unknown): InternalNoteState {
  const o = (order && typeof order === 'object' ? order : {}) as Record<string, unknown>;
  const note = str(o.internal_note);
  return {
    internal_note: note ? note.trim() : null,
    internal_note_updated_at: str(o.internal_note_updated_at),
    internal_note_updated_by: str(o.internal_note_updated_by),
  };
}

/** Text the user typed, as the API stores it: trimmed, empty -> null. */
export function normalizeInternalNote(value: string | null | undefined): string | null {
  const v = (value ?? '').trim();
  return v ? v : null;
}

/** True when saving `draft` would change the stored note (no request otherwise). */
export function internalNoteChanged(draft: string | null | undefined, stored: string | null | undefined): boolean {
  return normalizeInternalNote(draft) !== normalizeInternalNote(stored);
}

/** PUT body: the normalised note plus the loaded timestamp for the conflict check. */
export function internalNotePayload(
  draft: string | null | undefined,
  loadedUpdatedAt: string | null | undefined,
): { internal_note: string | null; expected_updated_at: string | null } {
  return { internal_note: normalizeInternalNote(draft), expected_updated_at: loadedUpdatedAt ?? null };
}

/** `creator.orderDetail.internalNote.*` key of a known save error, or null. */
export function internalNoteErrorKey(err: unknown): 'errorChanged' | 'errorTooLong' | 'errorNotFound' | null {
  const code = (err as { code?: string } | null | undefined)?.code;
  switch (code) {
    case 'ORDER_NOTE_CHANGED':
      return 'errorChanged';
    case 'ORDER_NOTE_TOO_LONG':
      return 'errorTooLong';
    case 'ORDER_NOT_FOUND':
      return 'errorNotFound';
    default:
      return null;
  }
}

/** List rows: the API sends `has_internal_note`; a full row may carry the text. */
export function rowHasInternalNote(row: { has_internal_note?: boolean | null; internal_note?: string | null } | null | undefined): boolean {
  if (!row) return false;
  if (row.has_internal_note === true) return true;
  return !!normalizeInternalNote(row.internal_note);
}
