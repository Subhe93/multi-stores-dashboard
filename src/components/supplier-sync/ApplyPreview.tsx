'use client';

import { type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCount } from '@/lib/supplierSync';
import {
  APPLY_STAGES,
  LAST_APPLY_ACTIONS,
  MODEL_ACTIONS,
  actionBadgeClass,
  type ApplyPreviewBlock,
  type ApplyReportBlock,
  type GuardResult,
  type ModelSnapshot,
} from '@/lib/supplierSyncApply';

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

/** Guard verdicts: a blocking one stops the import, any other is a warning. */
function GuardList({ guards }: { guards: GuardResult[] }) {
  const t = useTranslations('supplierSync.apply.preview');
  const ti = useTranslations('supplierSync.issueCode');
  if (guards.length === 0) {
    return (
      <div className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
        <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span>{t('noGuards')}</span>
      </div>
    );
  }
  return (
    <ul className="space-y-1.5">
      {guards.map((g) => (
        <li
          key={g.code}
          className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs ${
            g.blocking ? 'border-red-200 bg-red-50 text-red-800' : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">{ti.has(g.code) ? ti(g.code) : t('guardUnknown')}</span>
          <Badge variant="outline" className="shrink-0 bg-white text-[11px]">
            {g.blocking ? t('guardBlocking') : t('guardWarning')}
          </Badge>
        </li>
      ))}
    </ul>
  );
}

function Snapshot({ value }: { value: ModelSnapshot | null }) {
  const t = useTranslations('supplierSync.apply.preview');
  const tp = useTranslations('supplierSync.apply.productStatus');
  const locale = useLocale();
  if (!value) return <span className="text-muted-foreground">{t('noProduct')}</span>;
  return (
    <div className="space-y-0.5 text-xs">
      <p className="font-medium">{value.title ?? '–'}</p>
      <p className="text-muted-foreground">
        {tp.has(value.status) ? tp(value.status) : '–'} · {t('variantsActive', { active: formatCount(value.active_variants, locale), total: formatCount(value.variants, locale) })}
      </p>
      {value.colors.length > 0 && <p className="text-muted-foreground">{t('colors', { values: value.colors.join(', ') })}</p>}
      {value.sizes.length > 0 && <p className="text-muted-foreground">{t('sizes', { values: value.sizes.join(', ') })}</p>}
    </div>
  );
}

/**
 * The plan of an import as a dry run reports it: what would be created,
 * changed, archived or left alone, the guards, and a few models before and
 * after. Counts and texts only; nothing here shows a price.
 */
export function ApplyPreview({ preview }: { preview: ApplyPreviewBlock }) {
  const t = useTranslations('supplierSync.apply.preview');
  const ta = useTranslations('supplierSync.apply.action');
  const tf = useTranslations('supplierSync.apply.field');
  const ti = useTranslations('supplierSync.issueCode');
  const locale = useLocale();
  const n = (value: number) => formatCount(value, locale);
  const { counts } = preview;
  const label = (code: string) => (ti.has(code) ? ti(code) : code);
  const skipped = Object.entries(counts.skipped).filter(([, v]) => v > 0);
  const issues = Object.entries(preview.issues).filter(([, v]) => v > 0);
  const locks = Object.entries(counts.locks).filter(([, v]) => v > 0);

  return (
    <div className="space-y-4">
      {!preview.text_lang_is_primary && (
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>{t('notPrimary', { lang: preview.text_lang || '–' })}</span>
        </div>
      )}

      <Block title={t('guards')}>
        <GuardList guards={preview.guards} />
      </Block>

      <Block title={t('models')}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {MODEL_ACTIONS.map((action) => (
            <Tile key={action} label={ta(action)} value={n(counts.models[action])} />
          ))}
        </div>
      </Block>

      <Block title={t('details')}>
        <Facts
          items={[
            [t('variantsCreate'), n(counts.variants.create)],
            [t('variantsActivate'), n(counts.variants.activate)],
            [t('variantsDeactivate'), n(counts.variants.deactivate)],
            [t('variantsRelink'), n(counts.variants.relink)],
            [t('collectionsCreate'), n(counts.collections.create)],
            [t('collectionsUpdate'), n(counts.collections.update)],
            [t('linksAdd'), n(counts.links.add)],
            [t('linksRemove'), n(counts.links.remove)],
            [t('publish'), n(counts.publish)],
          ]}
        />
      </Block>

      {locks.length > 0 && (
        <Block title={t('locks')}>
          <p className="text-xs text-muted-foreground">{t('locksHint')}</p>
          <Facts items={locks.map(([field, count]) => [tf.has(field) ? tf(field) : field, n(count)])} />
        </Block>
      )}

      {skipped.length > 0 && (
        <Block title={t('skipped')}>
          <Facts items={skipped.map(([code, count]) => [label(code), n(count)])} />
        </Block>
      )}

      {issues.length > 0 && (
        <Block title={t('issues')}>
          <Facts items={issues.map(([code, count]) => [label(code), n(count)])} />
        </Block>
      )}

      {preview.samples.length > 0 && (
        <Block title={t('samples')}>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('sample.code')}</TableHead>
                  <TableHead>{t('sample.action')}</TableHead>
                  <TableHead>{t('sample.before')}</TableHead>
                  <TableHead>{t('sample.after')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {preview.samples.map((s) => (
                  <TableRow key={s.supplier_code}>
                    <TableCell className="align-top font-mono text-xs">
                      <bdi dir="ltr">{s.supplier_code}</bdi>
                    </TableCell>
                    <TableCell className="align-top">
                      <Badge variant="outline" className={`text-[11px] ${actionBadgeClass(s.action)}`}>
                        {ta(s.action)}
                      </Badge>
                      {s.skip_reason && <p className="mt-1 whitespace-normal text-[11px] text-muted-foreground">{label(s.skip_reason)}</p>}
                    </TableCell>
                    <TableCell className="max-w-xs whitespace-normal align-top">
                      <Snapshot value={s.before} />
                    </TableCell>
                    <TableCell className="max-w-xs whitespace-normal align-top">
                      <Snapshot value={s.after} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Block>
      )}
    </div>
  );
}

/** Milliseconds as a short time: "820 ms", "4.2 s", "3.1 min". */
export function durationText(ms: number, locale: string): string {
  const f = (value: number, digits: number) => {
    try {
      return new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value);
    } catch {
      return String(value);
    }
  };
  if (ms < 1000) return `${f(ms, 0)} ms`;
  if (ms < 60_000) return `${f(ms / 1000, 1)} s`;
  return `${f(ms / 60_000, 1)} min`;
}

/**
 * What an import run did, from the `apply` block of its report: models by
 * outcome, variants, collections, links, the guards and the timings.
 */
export function ApplyResult({ result }: { result: ApplyReportBlock }) {
  const tr = useTranslations('supplierSync.apply.result');
  const ta = useTranslations('supplierSync.apply.action');
  const tf = useTranslations('supplierSync.apply.field');
  const ts = useTranslations('supplierSync.stage');
  const locale = useLocale();
  const n = (value: number) => formatCount(value, locale);
  const d = (ms: number) => durationText(ms, locale);
  const locks = Object.entries(result.locks).filter(([, v]) => v > 0);
  const stages = APPLY_STAGES.filter((stage) => typeof result.stage_ms[stage] === 'number');

  return (
    <div className="space-y-4">
      <GuardList guards={result.guards} />

      <Block title={tr('models')}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {LAST_APPLY_ACTIONS.map((action) => (
            <Tile key={action} label={ta(action)} value={n(result.models[action])} tone={action === 'ERROR' && result.models.ERROR > 0 ? 'border-red-200' : undefined} />
          ))}
        </div>
      </Block>

      <Block title={tr('details')}>
        <Facts
          items={[
            [tr('variantsCreate'), n(result.variants.create)],
            [tr('variantsActivate'), n(result.variants.activate)],
            [tr('variantsDeactivate'), n(result.variants.deactivate)],
            [tr('collectionsCreated'), n(result.collections.created)],
            [tr('collectionsUpdated'), n(result.collections.updated)],
            [tr('collectionsAdopted'), n(result.collections.adopted)],
            [tr('linksAdded'), n(result.links.added)],
            [tr('linksRemoved'), n(result.links.removed)],
            [tr('published'), n(result.published)],
          ]}
        />
      </Block>

      {locks.length > 0 && (
        <Block title={tr('locks')}>
          <Facts items={locks.map(([field, count]) => [tf.has(field) ? tf(field) : field, n(count)])} />
        </Block>
      )}

      <Block title={tr('timings')}>
        <Facts
          items={[
            [tr('txMedian'), d(result.tx_ms.p50)],
            [tr('txSlow'), d(result.tx_ms.p95)],
            [tr('txMax'), d(result.tx_ms.max)],
            [tr('lockTimeouts'), n(result.lock_timeouts)],
            [tr('retries'), n(result.retries)],
            [tr('revalidations'), n(result.revalidations)],
            [tr('indexRebuilds'), n(result.index.rebuild_calls)],
            [tr('rankRefreshes'), n(result.index.rank_refreshes)],
            ...stages.map((stage): [string, string] => [ts(stage), d(result.stage_ms[stage] ?? 0)]),
          ]}
        />
      </Block>
    </div>
  );
}
