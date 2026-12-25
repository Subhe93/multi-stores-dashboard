// "Single unit only" setting of the feeds app: the variant option names that
// mean pack quantity (mirror of the API's feeds-settings.ts). Pure helpers
// of the settings panel.

export const SINGLE_UNIT_LIMITS = { count: 5, name: 60 } as const;

const fold = (s: string) => s.trim().toLowerCase();

/** Lenient read: trimmed names, empty / over-long / duplicate ones dropped, capped. */
export function normalizeSingleUnitOptions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const name = entry.trim();
    if (!name || name.length > SINGLE_UNIT_LIMITS.name) continue;
    const key = fold(name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= SINGLE_UNIT_LIMITS.count) break;
  }
  return out;
}

export function sameSingleUnitOptions(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((name, i) => name === b[i]);
}

export function isSingleUnitSelected(selected: readonly string[], name: string): boolean {
  const key = fold(name);
  return selected.some((s) => fold(s) === key);
}

/** Adds or removes a name (case-insensitive); adding past the cap changes nothing. */
export function toggleSingleUnitOption(selected: readonly string[], name: string): string[] {
  const key = fold(name);
  if (!key) return selected.slice();
  if (isSingleUnitSelected(selected, name)) return selected.filter((s) => fold(s) !== key);
  if (selected.length >= SINGLE_UNIT_LIMITS.count) return selected.slice();
  return normalizeSingleUnitOptions([...selected, name]);
}

/**
 * Names offered as choices: the store's option names, then the selected
 * names that no product carries any more (still shown, so they can be
 * switched off).
 */
export function singleUnitChoices(available: readonly string[] | null | undefined, selected: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const name of [...(available ?? []), ...selected]) {
    const key = fold(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(name.trim());
  }
  return out;
}
