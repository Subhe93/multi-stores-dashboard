'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { AlertCircle, FlaskConical, Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import {
  ISSUE_LEVELS,
  formatCount,
  issueBadgeClass,
  issueLevelKey,
  pageCount,
  rowMismatchTotal,
  type DiffCounts,
  type ReportModelSample,
  type ReportVariantSample,
  type SupplierIssuesPage,
  type SupplierReport,
} from '@/lib/supplierSync';
import { listSupplierRunIssues } from '@/lib/supplierSync.api';
import { ApplyPreview, ApplyResult } from './ApplyPreview';
import { RepricePreview, RepriceResult } from './RepricePreview';
import { useSupplierError } from './useSupplierError';

const ALL = 'all';

/** "a: 3, b: 5" for a counter of the report. */
function countersText(counter: Record<string, number>, n: (value: number) => string): string {
  const parts = Object.entries(counter).map(([key, value]) => `${key}: ${n(value)}`);
  return parts.length > 0 ? parts.join(', ') : '–';
}

function rangeText(range: { min: string | null; median: string | null; max: string | null } | null): string {
  if (!range || (range.min === null && range.max === null)) return '–';
  return `${range.min ?? '–'} / ${range.median ?? '–'} / ${range.max ?? '–'}`;
}

/** A share between 0 and 1 as a percentage; any other number as is. */
function shareText(value: number | null, locale: string): string {
  if (value === null) return '–';
  try {
    return value >= 0 && value <= 1
      ? new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(value)
      : new Intl.NumberFormat(locale).format(value);
  } catch {
    return String(value);
  }
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">{children}</CardContent>
    </Card>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-lg border bg-white p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums tracking-tight">{value}</p>
      {note && <p className="mt-0.5 text-[11px] text-muted-foreground">{note}</p>}
    </div>
  );
}

/** Small "label: value" facts under a section. */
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

/**
 * The dry-run report of one finished run: what the supplier catalog holds,
 * how it differs from the last run, how the answers matched the expected
 * format, a few samples and the issues. Nothing here changes the store.
 */
export function RunReport({ token, runId, report }: { token: string; runId: string; report: SupplierReport }) {
  const t = useTranslations('supplierSync.report');
  const tcat = useTranslations('supplierSync.catalogs');
  const tset = useTranslations('supplierSync.settings');
  const tenv = (value: string) => (tset.has(`environments.${value}`) ? tset(`environments.${value}`) : value);
  const tfetch = (value: string) => (tset.has(`fetchModes.${value}`) ? tset(`fetchModes.${value}`) : value);
  const locale = useLocale();
  const { describeCode } = useSupplierError();
  const n = (value: number | null | undefined) => formatCount(value, locale);
  const { counts, ledger_diff: ledger, shape, samples, calls } = report;
  const money = (value: string | null) => (value === null ? '–' : `${value}${counts.price.currency ? ` ${counts.price.currency}` : ''}`);
  const rowMismatches = rowMismatchTotal(shape.row_mismatches);

  const diffRow = (label: string, d: DiffCounts) => (
    <TableRow key={label}>
      <TableCell className="font-medium">{label}</TableCell>
      <TableCell className="text-end tabular-nums">{n(d.new)}</TableCell>
      <TableCell className="text-end tabular-nums">{n(d.changed)}</TableCell>
      <TableCell className="text-end tabular-nums">{n(d.unchanged)}</TableCell>
      <TableCell className="text-end tabular-nums">{n(d.missing)}</TableCell>
    </TableRow>
  );

  // Also used for the zero-price sample: the API samples variant rows there.
  const variantTable = (rows: ReportVariantSample[]) => (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('sample.sku')}</TableHead>
            <TableHead>{t('sample.model')}</TableHead>
            <TableHead>{t('sample.color')}</TableHead>
            <TableHead>{t('sample.size')}</TableHead>
            <TableHead className="text-end">{t('sample.price')}</TableHead>
            <TableHead>{t('sample.ean')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, index) => (
            <TableRow key={`${row.sku}-${index}`}>
              <TableCell className="font-mono text-xs"><bdi dir="ltr">{row.sku}</bdi></TableCell>
              <TableCell className="font-mono text-xs"><bdi dir="ltr">{row.model}</bdi></TableCell>
              <TableCell><bdi>{row.color || '–'}</bdi></TableCell>
              <TableCell><bdi>{row.size || '–'}</bdi></TableCell>
              <TableCell className="whitespace-nowrap text-end tabular-nums"><bdi dir="ltr">{money(row.price)}</bdi></TableCell>
              <TableCell className="font-mono text-xs"><bdi dir="ltr">{row.ean ?? '–'}</bdi></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );

  const modelTable = (rows: ReportModelSample[]) => (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('sample.code')}</TableHead>
            <TableHead>{t('sample.title')}</TableHead>
            <TableHead className="text-end">{t('variants')}</TableHead>
            <TableHead className="text-end">{t('images')}</TableHead>
            <TableHead className="text-end">{t('sample.price')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, index) => (
            <TableRow key={`${row.code}-${index}`}>
              <TableCell className="font-mono text-xs"><bdi dir="ltr">{row.code}</bdi></TableCell>
              <TableCell className="max-w-64 truncate">
                <bdi>{row.title || '–'}</bdi>
                {row.outlet && (
                  <Badge variant="outline" className="ms-2 border-amber-200 bg-amber-50 text-[10px] text-amber-700">{t('outletTag')}</Badge>
                )}
              </TableCell>
              <TableCell className="text-end tabular-nums">{n(row.variants)}</TableCell>
              <TableCell className="text-end tabular-nums">{n(row.images)}</TableCell>
              <TableCell className="whitespace-nowrap text-end tabular-nums">
                <bdi dir="ltr">{row.price_min === row.price_max ? money(row.price_min) : `${row.price_min ?? '–'} – ${money(row.price_max)}`}</bdi>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );

  // A sale price run reads no supplier catalog: only its own blocks and issues are shown.
  if (report.reprice || report.reprice_preview) {
    return (
      <div className="space-y-5">
        {report.reprice && (
          <Section title={t('repriceResult')}>
            <RepriceResult result={report.reprice} />
          </Section>
        )}
        {report.reprice_preview && (
          <Section title={t('repricePreview')}>
            <RepricePreview preview={report.reprice_preview} />
          </Section>
        )}
        <IssuesSection token={token} runId={runId} report={report} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {report.shapes_source !== 'probe' && (
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
          <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{report.shapes_source === 'documented' ? t('documented') : t('synthetic')}</span>
        </div>
      )}

      {report.environment === 'development' && (
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{t('developmentData')}</span>
        </div>
      )}

      {report.apply && (
        <Section title={t('applyResult')}>
          <ApplyResult result={report.apply} />
        </Section>
      )}

      {report.apply_preview && (
        <Section title={t('applyPreview')}>
          <ApplyPreview preview={report.apply_preview} />
        </Section>
      )}

      {(shape.fatal || report.failed_code) && (
        <div role="alert" className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <p>{shape.fatal ? t('fatal') : describeCode(report.failed_code)}</p>
            {shape.fatal && (
              <p className="text-xs">
                <bdi dir="ltr" className="font-mono">{shape.fatal.where} · {shape.fatal.path}</bdi>
                {' — '}
                {t('expectedActual', { expected: shape.fatal.expected, actual: shape.fatal.actual })}
              </p>
            )}
          </div>
        </div>
      )}

      {!report.complete && <p className="rounded-md border bg-zinc-50 px-3 py-2 text-xs text-muted-foreground">{t('partial')}</p>}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>{t('scopeCatalog', { catalog: tcat.has(report.catalog) ? tcat(report.catalog) : report.catalog })}</span>
        {report.environment && <span>{t('scopeEnvironment', { environment: tenv(report.environment) })}</span>}
        {report.langs.length > 0 && <span>{t('scopeLanguages', { languages: report.langs.join(', ') })}</span>}
        {report.catalog_version && <span>{t('scopeVersion', { version: report.catalog_version })}</span>}
        {report.fetch_mode && <span>{t('scopeFetchMode', { mode: tfetch(report.fetch_mode) })}</span>}
        {report.model_limit !== null && <span>{t('scopeLimit', { count: report.model_limit })}</span>}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Tile label={t('models')} value={n(counts.models.detailed)} note={t('listed', { count: counts.models.listed })} />
        <Tile label={t('variants')} value={n(counts.variants.total)} />
        <Tile label={t('categories')} value={n(counts.categories.tree)} />
        <Tile label={t('images')} value={n(counts.images.distinct)} />
        <Tile label={t('zeroPrice')} value={n(counts.zero_price.variants)} />
        <Tile
          label={t('outlet')}
          value={counts.outlet.measured ? n(counts.outlet.models) : '–'}
          note={counts.outlet.measured ? t('outletVariants', { count: counts.outlet.variants }) : t('outletNotMeasured')}
        />
      </div>

      <Section title={t('details')}>
        <Facts
          items={[
            [t('fact.notReturned'), n(counts.models.not_returned)],
            [t('fact.duplicateModels'), n(counts.models.duplicates)],
            [t('fact.duplicateVariants'), n(counts.variants.duplicates)],
            [t('fact.orphanVariants'), n(counts.variants.orphan)],
            [t('fact.variantsPerModel'), `${n(counts.variants.per_model.min)} / ${n(counts.variants.per_model.median)} / ${n(counts.variants.per_model.max)}`],
            [t('fact.eanMissing'), n(counts.variants.ean_missing)],
            [t('fact.modelsWithoutImage'), n(counts.images.models_without_image)],
            [t('fact.modelsAllZero'), n(counts.zero_price.models_all_zero)],
            [t('fact.priceRange'), `${counts.price.min ?? '–'} – ${money(counts.price.max)}`],
            [t('fact.priceUnparsed'), n(counts.price.unparsed + counts.price.missing)],
            [t('fact.unknownCategoryLinks'), n(counts.categories.unknown_links)],
            ...(report.v2 ? [] : ([[t('fact.stockSample'), `${n(counts.stock_sample.returned)} / ${n(counts.stock_sample.asked)}`]] as [string, string][])),
          ]}
        />
      </Section>

      {report.v2 && (
        <>
          <Section title={t('modelFacts')}>
            <Facts
              items={[
                [t('fact.forChildren'), n(report.v2.models.for_children)],
                [t('fact.novelty'), n(report.v2.models.novelty)],
                [t('fact.uncatalog'), n(report.v2.models.uncatalog)],
                [t('fact.byOrigin'), countersText(report.v2.models.by_origin, n)],
                [t('fact.byGender'), countersText(report.v2.models.by_gender, n)],
              ]}
            />
          </Section>

          <Section title={t('priceTitle')}>
            <p className="text-xs text-muted-foreground">{t('priceNote')}</p>
            <Facts
              items={[
                [t('fact.currencies'), report.v2.price.currencies.join(', ') || '–'],
                [t('fact.priceBase'), rangeText(report.v2.price.base)],
                [t('fact.priceCost'), rangeText(report.v2.price.cost)],
                [t('fact.priceKinds'), countersText(report.v2.price.kinds, n)],
                [t('fact.withoutPriceRow'), n(report.v2.price.without_price_row)],
                [t('fact.priceRowsWithoutVariant'), n(report.v2.price.price_rows_without_variant)],
                [t('fact.pvpMismatch'), n(report.v2.price.pvp_mismatch)],
                [t('fact.customerEqualsConf'), shareText(report.v2.price.customer_equals_conf, locale)],
              ]}
            />
          </Section>

          <Section title={t('stockTitle')}>
            {report.v2.stock.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t('none')}</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('stock.warehouse')}</TableHead>
                      <TableHead className="text-end">{t('stock.rows')}</TableHead>
                      <TableHead className="text-end">{t('stock.withOnhand')}</TableHead>
                      <TableHead className="text-end">{t('stock.matched')}</TableHead>
                      <TableHead className="text-end">{t('stock.unmatched')}</TableHead>
                      <TableHead className="text-end">{t('stock.withIncoming')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.v2.stock.map((row) => (
                      <TableRow key={row.warehouse}>
                        <TableCell className="font-medium">
                          {tset.has(`warehouse.${row.warehouse}`) ? tset(`warehouse.${row.warehouse}`) : row.warehouse}
                          <bdi dir="ltr" className="ms-2 font-mono text-[11px] text-muted-foreground">{row.warehouse}</bdi>
                        </TableCell>
                        <TableCell className="text-end tabular-nums">{n(row.rows)}</TableCell>
                        <TableCell className="text-end tabular-nums">{n(row.with_onhand)}</TableCell>
                        <TableCell className="text-end tabular-nums">{n(row.matched)}</TableCell>
                        <TableCell className="text-end tabular-nums">{n(row.unmatched)}</TableCell>
                        <TableCell className="text-end tabular-nums">{n(row.with_incoming)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </Section>
        </>
      )}

      <Section title={t('ledger')}>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead />
                <TableHead className="text-end">{t('new')}</TableHead>
                <TableHead className="text-end">{t('changed')}</TableHead>
                <TableHead className="text-end">{t('unchanged')}</TableHead>
                <TableHead className="text-end">{t('missing')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {diffRow(t('models'), ledger.models)}
              {diffRow(t('variants'), ledger.variants)}
              {diffRow(t('categories'), ledger.categories)}
            </TableBody>
          </Table>
        </div>
      </Section>

      <Section title={t('calls')}>
        <Facts
          items={[
            [t('callsTotal'), n(calls.total)],
            [t('callsRetries'), n(calls.retries)],
            [t('callsFailed'), n(calls.failed)],
          ]}
        />
        {calls.by_endpoint.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {calls.by_endpoint.map((row) => (
              <span key={row.endpoint} className="inline-flex items-center gap-1.5 rounded-md border bg-zinc-50 px-2 py-1 text-xs">
                <bdi dir="ltr" className="font-mono">{row.endpoint}</bdi>
                <span className="font-semibold tabular-nums">{n(row.n)}</span>
              </span>
            ))}
          </div>
        )}
      </Section>

      <Section title={t('shape')}>
        <Facts
          items={[
            [t('rowMismatches'), n(rowMismatches)],
            [t('languageFallback'), n(shape.language_fallback_models)],
          ]}
        />
        {report.v2 && report.v2.shape_facts.length > 0 && (
          <dl className="space-y-1 text-xs">
            {report.v2.shape_facts.map(([key, text]) => (
              <div key={key} className="rounded border bg-zinc-50 px-2 py-1">
                <dt className="text-muted-foreground">{t(`shapeFact.${key}`)}</dt>
                <dd><bdi dir="ltr" className="break-words font-mono">{text}</bdi></dd>
              </div>
            ))}
          </dl>
        )}
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-1.5">
            <p className="text-xs font-medium">{t('unknownFields')}</p>
            {shape.unknown_fields.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t('none')}</p>
            ) : (
              <ul className="max-h-64 space-y-1 overflow-y-auto text-xs">
                {shape.unknown_fields.map((f) => (
                  <li key={`${f.level}.${f.field}`} className="flex items-baseline justify-between gap-3 rounded border bg-zinc-50 px-2 py-1">
                    <bdi dir="ltr" className="truncate font-mono">{f.level}.{f.field}</bdi>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      <bdi dir="ltr">{f.types.join(' | ')}</bdi> · {n(f.count)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-medium">{t('missingFields')}</p>
            {shape.missing_expected_fields.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t('none')}</p>
            ) : (
              <ul className="max-h-64 space-y-1 overflow-y-auto text-xs">
                {shape.missing_expected_fields.map((f) => (
                  <li key={`${f.level}.${f.field}`} className="rounded border bg-zinc-50 px-2 py-1">
                    <bdi dir="ltr" className="font-mono">{f.level}.{f.field}</bdi>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        {samples.mismatches.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium">{t('mismatchSamples')}</p>
            <ul className="space-y-1 text-xs">
              {samples.mismatches.map((m, index) => (
                <li key={`${m.path}-${index}`} className="rounded border bg-zinc-50 px-2 py-1">
                  <bdi dir="ltr" className="font-mono">{m.where} · {m.path}</bdi>
                  {' — '}
                  {t('expectedActual', { expected: m.expected, actual: m.actual })}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      <Section title={t('samples')}>
        {report.trimmed && <p className="text-xs text-muted-foreground">{t('trimmed')}</p>}
        {samples.models.length === 0 && samples.variants.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t('none')}</p>
        ) : (
          <>
            {samples.models.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium">{t('models')}</p>
                {modelTable(samples.models)}
              </div>
            )}
            {samples.variants.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium">{t('variants')}</p>
                {variantTable(samples.variants)}
              </div>
            )}
            {samples.zero_price.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium">{t('zeroPrice')}</p>
                {variantTable(samples.zero_price)}
              </div>
            )}
            {samples.outlet.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium">{t('outlet')}</p>
                {modelTable(samples.outlet)}
              </div>
            )}
          </>
        )}
      </Section>

      <IssuesSection token={token} runId={runId} report={report} />
    </div>
  );
}

/** Issues of the run: level and code filters, paged. */
function IssuesSection({ token, runId, report }: { token: string; runId: string; report: SupplierReport }) {
  const t = useTranslations('supplierSync.report');
  const tl = useTranslations('supplierSync.issueLevel');
  const ti = useTranslations('supplierSync.issueCode');
  const tc = useTranslations('common');
  const locale = useLocale();
  const { describe } = useSupplierError();
  const [level, setLevel] = useState(ALL);
  const [code, setCode] = useState(ALL);
  const [page, setPage] = useState(1);
  const [state, setState] = useState<{ data: SupplierIssuesPage | null; error: string | null; loading: boolean }>({
    data: null,
    error: null,
    loading: true,
  });

  const codeLabel = (value: string) => (ti.has(value) ? ti(value) : value);
  const levelOptions = useMemo(
    () => [{ value: ALL, label: t('allLevels') }, ...ISSUE_LEVELS.map((value) => ({ value, label: tl(value) }))],
    [t, tl],
  );
  const codeOptions = useMemo(
    () => [
      { value: ALL, label: t('allCodes') },
      ...Object.entries(report.issues.by_code)
        .sort((a, b) => b[1] - a[1])
        .map(([value, count]) => ({ value, label: `${ti.has(value) ? ti(value) : value} (${formatCount(count, locale)})` })),
    ],
    [report.issues.by_code, t, ti, locale],
  );

  useEffect(() => {
    if (report.issues.total === 0) return;
    let cancelled = false;
    listSupplierRunIssues(token, runId, { level: level === ALL ? undefined : level, code: code === ALL ? undefined : code, page })
      .then((data) => {
        if (!cancelled) setState({ data, error: null, loading: false });
      })
      .catch((err: unknown) => {
        if (!cancelled) setState((prev) => ({ data: prev.data, error: describe(err), loading: false }));
      });
    return () => {
      cancelled = true;
    };
    // `describe` only reads stable translators.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, runId, level, code, page, report.issues.total]);

  const data = state.data;
  const pages = data ? pageCount(data.total, data.limit) : 1;

  return (
    <Section title={t('issues')}>
      {report.issues.total === 0 ? (
        <p className="text-xs text-muted-foreground">{t('noIssues')}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {ISSUE_LEVELS.filter((l) => (report.issues.by_level[l] ?? 0) > 0).map((l) => (
              <Badge key={l} variant="outline" className={`text-[11px] ${issueBadgeClass(l)}`}>
                {tl(l)} · {formatCount(report.issues.by_level[l], locale)}
              </Badge>
            ))}
            {report.issues.truncated && (
              <span className="text-muted-foreground">
                {t('issuesTruncated', { stored: report.issues.stored, total: report.issues.total })}
              </span>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:max-w-2xl">
            <SearchableSelect
              options={levelOptions}
              value={level}
              onChange={(value) => {
                setLevel(value);
                setPage(1);
              }}
            />
            <SearchableSelect
              options={codeOptions}
              value={code}
              onChange={(value) => {
                setCode(value);
                setPage(1);
              }}
            />
          </div>
          {state.error && <p role="alert" className="text-xs text-red-600">{state.error}</p>}
          {state.loading && !data ? (
            <div className="flex justify-center py-6">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : !data || data.items.length === 0 ? (
            !state.error && <p className="py-4 text-center text-xs text-muted-foreground">{t('noIssuesMatch')}</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('issue.level')}</TableHead>
                    <TableHead>{t('issue.code')}</TableHead>
                    <TableHead>{t('issue.ref')}</TableHead>
                    <TableHead>{t('issue.message')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.items.map((issue) => (
                    <TableRow key={issue.id}>
                      <TableCell>
                        <Badge variant="outline" className={`text-[11px] ${issueBadgeClass(issue.level)}`}>
                          {tl(issueLevelKey(issue.level))}
                        </Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{codeLabel(issue.code)}</TableCell>
                      <TableCell className="font-mono text-xs"><bdi dir="ltr">{issue.supplier_ref ?? '–'}</bdi></TableCell>
                      {/* Technical detail written by the sync, in English. */}
                      <TableCell className="max-w-md whitespace-normal text-xs text-muted-foreground"><bdi dir="ltr">{issue.message}</bdi></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {data && pages > 1 && (
            <div className="flex items-center justify-end gap-2 text-xs">
              <span className="text-muted-foreground">{t('pageOf', { page, pages })}</span>
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                {tc('previous')}
              </Button>
              <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
                {tc('next')}
              </Button>
            </div>
          )}
        </>
      )}
    </Section>
  );
}
