'use client';

import { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { QuoteTier } from '@multi-stores/core/quote-bands';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import {
  QUOTE_TIER_ADD_ID,
  QUOTE_TIER_LIMITS,
  addQuoteTierRow,
  defaultQuoteTiers,
  formatQuoteMoney,
  formatTierPct,
  parseTierPct,
  parseTierUpTo,
  quoteBandExample,
  quoteTierIssues,
  quoteTierPctId,
  quoteTierUpToId,
  removeQuoteTierRow,
  setQuoteTierPct,
  setQuoteTierUpTo,
  type QuoteSettingsIssue,
} from '@/lib/quoteRequests';

const EXAMPLE_CURRENCIES = ['SEK', 'EUR', 'NOK', 'DKK', 'GBP', 'USD'] as const;

interface BandsEditorProps {
  tiers: QuoteTier[];
  onChange: (next: QuoteTier[]) => void;
  /** Reports whether a typed value cannot be read yet, so the panel can hold the save. */
  onDraftInvalid?: (invalid: boolean) => void;
  disabled?: boolean;
}

/**
 * Editor of the quantity bands. A row is edited as "up to N pieces" and
 * "discount %"; where a band starts follows from the band before it, so a
 * gap or an overlap cannot be typed. The last band is always "and up". The
 * list is checked live by the same function the API runs on save, and the
 * example below prices one listed price through the shared band function.
 */
export function BandsEditor({ tiers, onChange, onDraftInvalid, disabled }: BandsEditorProps) {
  const t = useTranslations('quoteRequests.settings.bands');
  const locale = useLocale();
  // Text being typed, by field id. Kept until the field loses focus (so "12."
  // and "12.0" are not rewritten under the cursor) and while it cannot be read.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [examplePrice, setExamplePrice] = useState('100');
  const [exampleCurrency, setExampleCurrency] = useState<string>('SEK');

  const bad = (id: string): boolean => {
    const text = drafts[id];
    if (text === undefined) return false;
    return id.endsWith('-upto') ? parseTierUpTo(text) === null : parseTierPct(text) === null;
  };
  const anyBad = Object.keys(drafts).some(bad);
  useEffect(() => {
    onDraftInvalid?.(anyBad);
  }, [anyBad, onDraftInvalid]);

  const setDraft = (id: string, text: string | null) =>
    setDrafts((prev) => {
      const next = { ...prev };
      if (text === null) delete next[id];
      else next[id] = text;
      return next;
    });

  const editUpTo = (index: number, text: string) => {
    const id = quoteTierUpToId(index);
    setDraft(id, text);
    const value = parseTierUpTo(text);
    if (value !== null) onChange(setQuoteTierUpTo(tiers, index, value));
  };
  const editPct = (index: number, text: string) => {
    const id = quoteTierPctId(index);
    setDraft(id, text);
    const value = parseTierPct(text);
    if (value !== null) onChange(setQuoteTierPct(tiers, index, value));
  };
  const blur = (id: string) => {
    // A readable value is shown in its canonical form again; a value that
    // cannot be read stays visible with its message.
    if (!bad(id)) setDraft(id, null);
  };

  const issues = useMemo(() => quoteTierIssues(tiers), [tiers]);
  const issuesOf = (field: string): QuoteSettingsIssue[] => issues.filter((i) => i.field === field);

  const resetAll = () => {
    setDrafts({});
    onChange(defaultQuoteTiers());
  };

  const price = Number(examplePrice.replace(',', '.'));
  const examplePriceOk = Number.isFinite(price) && price > 0 && price <= 1_000_000;
  const example = useMemo(
    () => (examplePriceOk ? quoteBandExample(tiers, price, exampleCurrency) : []),
    [tiers, price, exampleCurrency, examplePriceOk],
  );
  const currencyOptions = EXAMPLE_CURRENCIES.map((c) => ({ value: c, label: c }));

  const rowError = (field: string, text: string | null) => {
    if (!text) return null;
    return (
      <p id={`${field}-error`} className="text-[11px] text-red-600">
        {text}
      </p>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="max-w-prose text-xs text-muted-foreground">{t('hint')}</p>
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={resetAll}>
          <RotateCcw className="me-1.5 size-3.5" aria-hidden />
          {t('reset')}
        </Button>
      </div>

      {tiers.length === 0 ? (
        <p className="rounded-md border border-dashed px-3 py-4 text-sm text-muted-foreground">{t('none')}</p>
      ) : (
        <ol className="space-y-3">
          {tiers.map((tier, index) => {
            const last = index === tiers.length - 1;
            const upId = quoteTierUpToId(index);
            const pctId = quoteTierPctId(index);
            const upText = drafts[upId] ?? (tier.max === 0 ? '' : String(tier.max));
            const pctText = drafts[pctId] ?? formatTierPct(tier.pct);
            const upMsgs = [
              ...issuesOf(upId).map((i) => t(`issues.${i.kind}`, { row: index + 1 })),
              ...(bad(upId) ? [t('issues.upToFormat', { max: QUOTE_TIER_LIMITS.maxPieces.toLocaleString(locale) })] : []),
            ];
            const pctMsgs = [
              ...issuesOf(pctId).map((i) => t(`issues.${i.kind}`, { row: index + 1 })),
              ...(bad(pctId) ? [t('issues.pctFormat', { max: QUOTE_TIER_LIMITS.maxPct })] : []),
            ];
            const upMsg = upMsgs[0] ?? null;
            const pctMsg = pctMsgs[0] ?? null;
            return (
              <li key={index} className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-2 rounded-md border px-3 py-3 sm:grid-cols-[6rem_1fr_1fr_auto]">
                <p className="col-span-2 self-center text-sm font-medium sm:col-span-1" dir="auto">
                  {t('from', { min: tier.min.toLocaleString(locale) })}
                </p>
                <div className="space-y-1">
                  <Label htmlFor={upId} className="text-xs">
                    {t('upTo')}
                  </Label>
                  {last ? (
                    <Input id={upId} value={t('andUp')} readOnly disabled aria-label={t('andUpLabel', { row: index + 1 })} />
                  ) : (
                    <Input
                      id={upId}
                      dir="ltr"
                      inputMode="numeric"
                      className="h-10 text-start"
                      value={upText}
                      disabled={disabled}
                      aria-invalid={!!upMsg}
                      aria-describedby={upMsg ? `${upId}-error` : undefined}
                      onBlur={() => blur(upId)}
                      onChange={(e) => editUpTo(index, e.target.value)}
                    />
                  )}
                  {rowError(upId, upMsg)}
                </div>
                <div className="space-y-1">
                  <Label htmlFor={pctId} className="text-xs">
                    {t('discount')}
                  </Label>
                  <Input
                    id={pctId}
                    dir="ltr"
                    inputMode="decimal"
                    className="h-10 text-start"
                    value={pctText}
                    disabled={disabled}
                    aria-invalid={!!pctMsg}
                    aria-describedby={pctMsg ? `${pctId}-error` : undefined}
                    onBlur={() => blur(pctId)}
                    onChange={(e) => editPct(index, e.target.value)}
                  />
                  {rowError(pctId, pctMsg)}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="mt-5 size-10 self-start"
                  disabled={disabled}
                  aria-label={t('removeRow', { row: index + 1 })}
                  onClick={() => {
                    setDrafts({});
                    onChange(removeQuoteTierRow(tiers, index));
                  }}
                >
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </li>
            );
          })}
        </ol>
      )}

      <div>
        <Button
          id={QUOTE_TIER_ADD_ID}
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || tiers.length >= QUOTE_TIER_LIMITS.rows}
          onClick={() => onChange(addQuoteTierRow(tiers))}
        >
          <Plus className="me-1.5 size-3.5" aria-hidden />
          {t('addRow')}
        </Button>
        {tiers.length >= QUOTE_TIER_LIMITS.rows && <span className="ms-3 text-xs text-muted-foreground">{t('maxRows', { max: QUOTE_TIER_LIMITS.rows })}</span>}
        {issuesOf(QUOTE_TIER_ADD_ID).map((i) => (
          <p key={i.kind} className="mt-1 text-[11px] text-red-600">
            {t(`issues.${i.kind}`, { row: 0 })}
          </p>
        ))}
      </div>

      <div className="space-y-3 rounded-md border bg-zinc-50 px-3 py-3">
        <p className="text-sm font-semibold">{t('example.title')}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="quote-band-example-price" className="text-xs">
              {t('example.price')}
            </Label>
            <Input
              id="quote-band-example-price"
              dir="ltr"
              inputMode="decimal"
              className="h-10 text-start"
              value={examplePrice}
              onChange={(e) => setExamplePrice(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="quote-band-example-currency" className="text-xs">
              {t('example.currency')}
            </Label>
            <SearchableSelect id="quote-band-example-currency" options={currencyOptions} value={exampleCurrency} onChange={setExampleCurrency} />
          </div>
        </div>
        {!examplePriceOk ? (
          <p className="text-xs text-muted-foreground">{t('example.badPrice')}</p>
        ) : example.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t('example.noBands')}</p>
        ) : (
          <table className="w-full text-sm">
            <caption className="sr-only">{t('example.caption')}</caption>
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th scope="col" className="py-1 text-start font-normal">{t('example.pieces')}</th>
                <th scope="col" className="py-1 text-start font-normal">{t('discount')}</th>
                <th scope="col" className="py-1 text-end font-normal">{t('example.unitPrice')}</th>
              </tr>
            </thead>
            <tbody>
              {example.map((row) => (
                <tr key={row.label} className="border-t">
                  <td className="py-1.5 tabular-nums" dir="ltr">{row.label}</td>
                  <td className="py-1.5 tabular-nums" dir="ltr">{formatTierPct(row.pct)} %</td>
                  <td className="py-1.5 text-end font-medium tabular-nums">{formatQuoteMoney(row.unitPrice, exampleCurrency, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="text-[11px] text-muted-foreground">{t('example.note')}</p>
      </div>
    </div>
  );
}
