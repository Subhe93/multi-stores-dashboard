'use client';

import { type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, CheckCircle2, EyeOff } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCount } from '@/lib/supplierSync';
import {
  MODEL_PRICE_ACTIONS,
  PRICE_ACTIONS,
  REPRICE_STAGES,
  SALE_STATES,
  VARIANT_CHANGES,
  bucketBounds,
  changeBadgeClass,
  formatMoney,
  formatPct,
  guardVerdict,
  histogramWidths,
  type DirectionStats,
  type PriceGuardResult,
  type PriceSample,
  type RepricePreviewBlock,
  type RepriceReportBlock,
} from '@/lib/supplierSyncPrices';

function Tile({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className={`rounded-lg border bg-white p-3 ${tone ?? ''}`}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums tracking-tight">{value}</p>
    </div>
  );
}

function Facts({ items }: { items: [string, string][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-1.5 text-xs sm:grid-cols-2 lg:grid-cols-3">
      {items.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-3 border-b border-dashed py-1">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-medium tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold">{title}</p>
      {children}
    </div>
  );
}

/** Guard verdicts: one that blocks stops the apply, one that needs a confirmation waits for the owner. */
function GuardList({ guards }: { guards: PriceGuardResult[] }) {
  const t = useTranslations('supplierSync.prices.preview');
  const ti = useTranslations('supplierSync.issueCode');
  const raised = guards.filter((g) => g.blocking);
  if (raised.length === 0) {
    return (
      <div className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
        <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span>{t('noGuards')}</span>
      </div>
    );
  }
  return (
    <ul className="space-y-1.5">
      {raised.map((g) => {
        const verdict = guardVerdict(g);
        return (
          <li
            key={g.code}
            className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs ${
              verdict === 'blocks' ? 'border-red-200 bg-red-50 text-red-800' : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">{ti.has(g.code) ? ti(g.code) : t('guardUnknown')}</span>
            <Badge variant="outline" className="shrink-0 bg-white text-[11px]">
              {verdict === 'blocks' ? t('guardBlocks') : t('guardNeedsAccept')}
            </Badge>
          </li>
        );
      })}
    </ul>
  );
}

function DirectionRow({ label, stats }: { label: string; stats: DirectionStats | null }) {
  const t = useTranslations('supplierSync.prices.preview');
  const locale = useLocale();
  if (!stats || stats.n === 0) return null;
  return (
    <TableRow>
      <TableCell className="font-medium">{label}</TableCell>
      <TableCell className="text-end tabular-nums">{formatCount(stats.n, locale)}</TableCell>
      <TableCell className="text-end tabular-nums" aria-label={t('change.min')}>{formatPct(stats.min_pct, locale)}</TableCell>
      <TableCell className="text-end tabular-nums" aria-label={t('change.median')}>{formatPct(stats.median_pct, locale)}</TableCell>
      <TableCell className="text-end tabular-nums" aria-label={t('change.p95')}>{formatPct(stats.p95_pct, locale)}</TableCell>
      <TableCell className="text-end tabular-nums" aria-label={t('change.max')}>{formatPct(stats.max_pct, locale)}</TableCell>
    </TableRow>
  );
}

function SampleTable({ title, rows, currency }: { title: string; rows: PriceSample[]; currency: string }) {
  const t = useTranslations('supplierSync.prices.preview');
  const locale = useLocale();
  if (rows.length === 0) return null;
  return (
    <Block title={title}>
      <div className="overflow-x-auto rounded-md border bg-white">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('samples.model')}</TableHead>
              <TableHead>{t('samples.item')}</TableHead>
              <TableHead className="text-end">{t('samples.before')}</TableHead>
              <TableHead className="text-end">{t('samples.after')}</TableHead>
              <TableHead className="text-end">{t('samples.change')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={`${r.model_code}:${r.supplier_sku}`}>
                <TableCell><bdi dir="ltr" className="font-mono text-xs">{r.model_code}</bdi></TableCell>
                <TableCell><bdi dir="ltr" className="font-mono text-xs">{r.supplier_sku}</bdi></TableCell>
                <TableCell className="text-end tabular-nums">{r.old_amount ? formatMoney(r.old_amount, currency, locale) : t('samples.none')}</TableCell>
                <TableCell className="text-end font-medium tabular-nums">{formatMoney(r.new_amount, currency, locale)}</TableCell>
                <TableCell className="text-end tabular-nums">{r.change_pct ? formatPct(r.change_pct, locale) : '–'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Block>
  );
}

/**
 * The sale price plan of a price dry run: how many models and variants would
 * change and how far, a few old and new prices, the other currencies (not
 * shown to visitors yet), the margin counts and the guards. Sale prices only:
 * the supplier's price and the cost never reach this screen.
 */
export function RepricePreview({ preview }: { preview: RepricePreviewBlock }) {
  const t = useTranslations('supplierSync.prices.preview');
  const tm = useTranslations('supplierSync.prices.modelAction');
  const tc = useTranslations('supplierSync.prices.change');
  const ti = useTranslations('supplierSync.issueCode');
  const locale = useLocale();
  const n = (value: number) => formatCount(value, locale);
  const { counts, change, margin } = preview;
  const widths = histogramWidths(change.histogram);
  const issues = Object.entries(preview.issues).filter(([, v]) => v > 0);
  const label = (code: string) => (ti.has(code) ? ti(code) : code);

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">{t('summary', { version: preview.rule_set.version, currency: preview.currency })}</p>

      <Block title={t('models')}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {MODEL_PRICE_ACTIONS.map((a) => (
            <Tile key={a} label={tm(a)} value={n(counts.models[a])} />
          ))}
        </div>
      </Block>

      <Block title={t('variants')}>
        <Facts items={VARIANT_CHANGES.map((c): [string, string] => [tc(c), n(counts.variants[c])])} />
        <p className="text-[11px] text-muted-foreground">{t('pricedCount', { before: n(counts.priced_before), after: n(counts.priced_after) })}</p>
        {counts.variants.held > 0 && (
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>{preview.options.approve_held ? t('heldIncluded', { count: n(counts.variants.held) }) : t('heldWaiting', { count: n(counts.variants.held) })}</span>
          </div>
        )}
        {counts.zero_guard > 0 && (
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>{t('zeroGuard', { count: n(counts.zero_guard) })}</span>
          </div>
        )}
      </Block>

      {(change.up || change.down) && (
        <Block title={t('change.title')}>
          <div className="overflow-x-auto rounded-md border bg-white">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('change.direction')}</TableHead>
                  <TableHead className="text-end">{t('change.variants')}</TableHead>
                  <TableHead className="text-end">{t('change.min')}</TableHead>
                  <TableHead className="text-end">{t('change.median')}</TableHead>
                  <TableHead className="text-end">{t('change.p95')}</TableHead>
                  <TableHead className="text-end">{t('change.max')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <DirectionRow label={t('change.up')} stats={change.up} />
                <DirectionRow label={t('change.down')} stats={change.down} />
              </TableBody>
            </Table>
          </div>
        </Block>
      )}

      {change.histogram.some((v) => v > 0) && (
        <Block title={t('histogram.title')}>
          <ul className="space-y-1">
            {change.histogram.map((count, i) => {
              const { from, to } = bucketBounds(i);
              return (
                <li key={from} className="flex items-center gap-3 text-xs">
                  <span className="w-28 shrink-0 tabular-nums text-muted-foreground">{to === null ? t('histogram.above', { from }) : t('histogram.range', { from, to })}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-100" aria-hidden="true">
                    <span className="block h-full rounded-full bg-sky-500" style={{ width: `${widths[i]}%` }} />
                  </span>
                  <span className="w-16 shrink-0 text-end tabular-nums">{n(count)}</span>
                </li>
              );
            })}
          </ul>
        </Block>
      )}

      <SampleTable title={t('samples.up')} rows={preview.samples.up} currency={preview.currency} />
      <SampleTable title={t('samples.down')} rows={preview.samples.down} currency={preview.currency} />
      <SampleTable title={t('samples.even')} rows={preview.samples.even} currency={preview.currency} />

      {preview.alt.length > 0 && (
        <Block title={t('alt.title')}>
          <div className="flex items-start gap-2 rounded-md border bg-zinc-50 px-3 py-2 text-xs text-muted-foreground">
            <EyeOff className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>{t('alt.note')}</span>
          </div>
          {preview.alt.map((a) => (
            <div key={a.currency} className="space-y-1.5">
              <p className="text-xs">{t('alt.priced', { count: n(a.priced), currency: a.currency })}</p>
              {a.samples.length > 0 && (
                <div className="overflow-x-auto rounded-md border bg-white">
                  <Table>
                    <TableBody>
                      {a.samples.map((s) => (
                        <TableRow key={`${s.model_code}:${s.supplier_sku}`}>
                          <TableCell><bdi dir="ltr" className="font-mono text-xs">{s.model_code}</bdi></TableCell>
                          <TableCell><bdi dir="ltr" className="font-mono text-xs">{s.supplier_sku}</bdi></TableCell>
                          <TableCell className="text-end tabular-nums">{formatMoney(s.amount, a.currency, locale)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          ))}
        </Block>
      )}

      <Block title={t('margin.title')}>
        {!margin.ran ? (
          <p className="text-xs text-muted-foreground">{t('margin.skipped')}</p>
        ) : (
          <>
            <Facts
              items={[
                [t('margin.checked'), n(margin.checked)],
                [t('margin.belowCost'), n(margin.below_cost)],
                [t('margin.thin'), n(margin.thin)],
              ]}
            />
            {margin.by_band.length > 0 && (
              <ul className="space-y-0.5 text-[11px] text-muted-foreground">
                {margin.by_band.map((b) => (
                  <li key={b.min_qty} className="tabular-nums">
                    {t('margin.band', { qty: n(b.min_qty), pct: b.pct, below: n(b.below_cost), thin: n(b.thin) })}
                  </li>
                ))}
              </ul>
            )}
            {margin.model_codes.length > 0 && (
              <div className="space-y-1">
                <p className="text-[11px] text-muted-foreground">{t('margin.models')}</p>
                <div className="flex flex-wrap gap-1.5">
                  {margin.model_codes.map((code) => (
                    <Badge key={code} variant="outline" className="font-mono text-[11px]">
                      <bdi dir="ltr">{code}</bdi>
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </Block>

      <Block title={t('guards')}>
        <GuardList guards={preview.guards} />
      </Block>

      {issues.length > 0 && (
        <Block title={t('issues')}>
          <Facts items={issues.map(([code, v]): [string, string] => [label(code), n(v)])} />
        </Block>
      )}

      {preview.digest && <p className="text-[11px] text-muted-foreground">{t('fingerprint', { value: preview.digest.slice(0, 12) })}</p>}
    </div>
  );
}

/**
 * What a price apply did, as counts: the models and variants by outcome, the
 * changes, the timing and whether the run reached its end.
 */
export function RepriceResult({ result }: { result: RepriceReportBlock }) {
  const tr = useTranslations('supplierSync.prices.result');
  const tm = useTranslations('supplierSync.prices.modelAction');
  const ts = useTranslations('supplierSync.prices.saleState');
  const tc = useTranslations('supplierSync.prices.change');
  const tg = useTranslations('supplierSync.prices.stage');
  const locale = useLocale();
  const n = (value: number) => formatCount(value, locale);
  const stages = REPRICE_STAGES.filter((s) => (result.stage_ms[s] ?? 0) > 0);

  return (
    <div className="space-y-4">
      <div
        className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs ${
          result.finished ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-900'
        }`}
      >
        {result.finished ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />}
        <span>{result.finished ? tr('finished', { version: result.rule_set_version }) : tr('notFinished', { version: result.rule_set_version })}</span>
      </div>

      <Block title={tr('models')}>
        <Facts items={PRICE_ACTIONS.map((a): [string, string] => [a === 'ERROR' ? tr('error') : tm(a), n(result.models[a])])} />
      </Block>
      <Block title={tr('variants')}>
        <Facts items={SALE_STATES.map((s): [string, string] => [ts(s), n(result.variants[s])])} />
      </Block>
      <Block title={tr('changes')}>
        <Facts items={VARIANT_CHANGES.map((c): [string, string] => [tc(c), n(result.changes[c])])} />
      </Block>
      <Block title={tr('after')}>
        <Facts
          items={[
            [tr('zeroGuard'), n(result.zero_guard)],
            [tr('pending'), n(result.pending)],
            [tr('rowsMoved'), n(result.rows_moved)],
            [tr('lockTimeouts'), n(result.lock_timeouts)],
            [tr('retries'), n(result.retries)],
            [tr('revalidations'), n(result.revalidations)],
          ]}
        />
      </Block>
      {result.tx_ms.n > 0 && (
        <Block title={tr('timing')}>
          <Facts
            items={[
              [tr('transactions'), n(result.tx_ms.n)],
              [tr('p50'), tr('ms', { value: n(result.tx_ms.p50) })],
              [tr('p95'), tr('ms', { value: n(result.tx_ms.p95) })],
              [tr('max'), tr('ms', { value: n(result.tx_ms.max) })],
              ...stages.map((s): [string, string] => [tg(s), tr('ms', { value: n(result.stage_ms[s] ?? 0) })]),
            ]}
          />
        </Block>
      )}
    </div>
  );
}
