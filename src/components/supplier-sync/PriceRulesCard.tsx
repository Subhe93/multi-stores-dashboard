'use client';

import { useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, Calculator, Plus, Trash2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  DECIMAL_TEXT_MAX,
  PRICE_ORIGINS,
  ROUND_MODES,
  fxAge,
  liveExample,
  missingOverrides,
  newRowId,
  formatDay,
  formatMoney,
  overrideRow,
  type IssueTargets,
  type PriceOrigin,
  type PricesForm,
  type RuleRowForm,
} from '@/lib/supplierSyncPrices';
import { PriceChoice } from './PricePolicyCard';

interface PriceRulesCardProps {
  form: PricesForm;
  onChange: (form: PricesForm) => void;
  disabled: boolean;
  /** Band step per currency: a rule's step must be a whole multiple of it. */
  bandSteps: Record<string, string>;
  issues: IssueTargets;
}

const DECIMAL_CHARS = /[^\d.]/g;

/**
 * The price rules: per currency the multiplier, the exchange rate, the
 * rounding step and mode, with optional overrides for one brand, and a live
 * example that prices a typed supplier price with the shared price function.
 * The typed number stays in the browser.
 */
export function PriceRulesCard({ form, onChange, disabled, bandSteps, issues }: PriceRulesCardProps) {
  const t = useTranslations('supplierSync.prices.rules');
  const ti = useTranslations('supplierSync.prices.ruleIssue');
  const tb = useTranslations('supplierSync.catalogs');
  const locale = useLocale();
  const [example, setExample] = useState('');
  const [exampleOrigin, setExampleOrigin] = useState<'' | PriceOrigin>('');
  // Read once per render pass: the reminder compares with the day the screen is used.
  const [now] = useState(() => Date.now());

  const hasOverrides = form.rules.some((r) => r.scope === 'ORIGIN');
  const overrides = missingOverrides(form);
  const result = useMemo(() => liveExample(form, example, exampleOrigin), [form, example, exampleOrigin]);

  const updateRow = (id: string, patch: Partial<RuleRowForm>) =>
    onChange({ ...form, rules: form.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const removeRow = (id: string) => onChange({ ...form, rules: form.rules.filter((r) => r.id !== id) });
  const addOverride = (currency: string, origin: PriceOrigin) => {
    const row = overrideRow(form, currency, origin);
    if (row) onChange({ ...form, rules: [...form.rules, { ...row, id: newRowId() }] });
  };

  const fieldIssue = (index: number, field: string) => issues.rows[index]?.[field]?.[0];
  const originText = (v: '' | PriceOrigin) => (v === '' ? t('allBrands') : tb(v));

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">{t('title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <p className="text-sm text-muted-foreground">{t('intro', { base: form.base_currency })}</p>

        {issues.general.length > 0 && (
          <ul className="space-y-1 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">
            {issues.general.map((code) => (
              <li key={code}>{ti(code)}</li>
            ))}
          </ul>
        )}

        <div className="space-y-4">
          {form.rules.map((row, index) => {
            const age = fxAge(row, form, now);
            const bandStep = bandSteps[row.currency];
            const rowIssues = issues.rows[index]?.[''] ?? [];
            return (
              <div key={row.id} className="space-y-3 rounded-lg border bg-zinc-50/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">
                    <bdi dir="ltr">{row.currency}</bdi>
                    <span className="ms-2 text-xs font-normal text-muted-foreground">
                      {row.scope === 'ORIGIN' && row.scope_ref !== '' ? t('brandRule', { brand: tb(row.scope_ref) }) : t('globalRule')}
                    </span>
                  </p>
                  {row.scope === 'ORIGIN' && (
                    <Button type="button" size="sm" variant="outline" className="bg-white" disabled={disabled} onClick={() => removeRow(row.id)}>
                      <Trash2 />
                      {t('removeOverride')}
                    </Button>
                  )}
                </div>
                {rowIssues.length > 0 && (
                  <ul className="space-y-1 text-xs text-red-600" role="alert">
                    {rowIssues.map((code) => (
                      <li key={code}>{ti(code)}</li>
                    ))}
                  </ul>
                )}
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor={`price-mult-${row.id}`} className="text-xs">{t('multiplier')}</Label>
                    <Input
                      id={`price-mult-${row.id}`}
                      dir="ltr"
                      inputMode="decimal"
                      value={row.multiplier}
                      onChange={(e) => updateRow(row.id, { multiplier: e.target.value.replace(DECIMAL_CHARS, '').slice(0, DECIMAL_TEXT_MAX) })}
                      aria-invalid={!!fieldIssue(index, 'multiplier')}
                      disabled={disabled}
                      className="h-9"
                    />
                    {fieldIssue(index, 'multiplier') && <p className="text-[11px] text-red-600">{ti(fieldIssue(index, 'multiplier')!)}</p>}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`price-fx-${row.id}`} className="text-xs">
                      {t('fxRate', { base: form.base_currency, currency: row.currency })}
                    </Label>
                    <Input
                      id={`price-fx-${row.id}`}
                      dir="ltr"
                      inputMode="decimal"
                      value={row.fx_rate}
                      onChange={(e) => updateRow(row.id, { fx_rate: e.target.value.replace(DECIMAL_CHARS, '').slice(0, DECIMAL_TEXT_MAX) })}
                      aria-invalid={!!fieldIssue(index, 'fx_rate')}
                      disabled={disabled}
                      className="h-9"
                    />
                    {fieldIssue(index, 'fx_rate') ? (
                      <p className="text-[11px] text-red-600">{ti(fieldIssue(index, 'fx_rate')!)}</p>
                    ) : row.currency === form.base_currency ? (
                      <p className="text-[11px] text-muted-foreground">{t('fxBase')}</p>
                    ) : (
                      <p className={`text-[11px] ${age.stale ? 'text-amber-700' : 'text-muted-foreground'}`}>
                        {age.changed
                          ? t('fxToday')
                          : row.fx_set_at
                            ? age.stale
                              ? t('fxStale', { date: formatDay(row.fx_set_at, locale), days: age.days ?? 0 })
                              : t('fxSetOn', { date: formatDay(row.fx_set_at, locale) })
                            : t('fxNever')}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`price-step-${row.id}`} className="text-xs">{t('roundStep')}</Label>
                    <Input
                      id={`price-step-${row.id}`}
                      dir="ltr"
                      inputMode="decimal"
                      value={row.round_step}
                      onChange={(e) => updateRow(row.id, { round_step: e.target.value.replace(DECIMAL_CHARS, '').slice(0, DECIMAL_TEXT_MAX) })}
                      aria-invalid={!!fieldIssue(index, 'round_step')}
                      disabled={disabled}
                      className="h-9"
                    />
                    {fieldIssue(index, 'round_step') ? (
                      <p className="text-[11px] text-red-600">{ti(fieldIssue(index, 'round_step')!)}</p>
                    ) : bandStep ? (
                      <p className="text-[11px] text-muted-foreground">{t('bandStep', { step: bandStep })}</p>
                    ) : null}
                  </div>
                </div>
                <PriceChoice
                  label={t('roundMode')}
                  values={ROUND_MODES}
                  value={row.round_mode}
                  text={(v) => t(`roundModes.${v}`)}
                  disabled={disabled}
                  onChange={(round_mode) => updateRow(row.id, { round_mode })}
                />
                {age.stale && (
                  <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    <span>{t('fxReminder', { currency: row.currency, days: age.days ?? 0 })}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {overrides.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-medium">{t('addOverride')}</p>
            <div className="flex flex-wrap gap-2">
              {overrides.map((o) => (
                <Button key={`${o.currency}:${o.origin}`} type="button" size="sm" variant="outline" disabled={disabled} onClick={() => addOverride(o.currency, o.origin)}>
                  <Plus />
                  {t('overrideButton', { brand: tb(o.origin), currency: o.currency })}
                </Button>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground">{t('overrideHint')}</p>
          </div>
        )}

        <div className="space-y-3 border-t pt-4">
          <div className="flex items-center gap-2">
            <Calculator className="size-4 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-semibold">{t('example.title')}</p>
          </div>
          <p className="text-xs text-muted-foreground">{t('example.hint')}</p>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="price-example-base" className="text-xs">{t('example.label', { base: form.base_currency })}</Label>
              <Input
                id="price-example-base"
                dir="ltr"
                inputMode="decimal"
                autoComplete="off"
                value={example}
                onChange={(e) => setExample(e.target.value.replace(/[^\d.,]/g, '').slice(0, 14))}
                placeholder={t('example.placeholder')}
                className="h-9 w-40"
              />
            </div>
            {hasOverrides && (
              <PriceChoice label={t('example.brand')} values={['', ...PRICE_ORIGINS] as const} value={exampleOrigin} text={originText} disabled={false} onChange={setExampleOrigin} />
            )}
          </div>
          <div aria-live="polite" className="space-y-1.5 text-sm">
            {result.ok ? (
              result.lines.map((line) => (
                <p key={line.currency} className="tabular-nums">
                  {t(line.showFx ? 'example.line' : 'example.lineNoFx', {
                    base: result.base,
                    baseCurrency: form.base_currency,
                    multiplier: line.multiplier,
                    fx: line.fx_rate,
                    exact: line.exact,
                    currency: line.currency,
                    shown: formatMoney(line.shown, line.currency, locale),
                  })}
                </p>
              ))
            ) : (
              <p className="text-xs text-muted-foreground">{result.reason === 'empty' ? t('example.empty') : t('example.invalid')}</p>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
