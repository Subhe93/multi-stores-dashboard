'use client';

import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, Info } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  abDailyPairs,
  abRatePercent,
  abSampleProgress,
  abVerdict,
  abWarningTone,
  type AbProgress,
  type AbResultWarning,
  type AbResults,
  type AbVariantTotals,
} from '@/lib/abTesting';
import { cn } from '@/lib/utils';

const TONES = {
  danger: 'border-red-200 bg-red-50 text-red-800',
  warn: 'border-amber-200 bg-amber-50 text-amber-900',
  info: 'border-sky-200 bg-sky-50 text-sky-900',
} as const;

function ProgressRow({ label, progress, text }: { label: string; progress: AbProgress; text: string }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums text-muted-foreground">{text}</span>
      </div>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-zinc-100"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={progress.target}
        aria-valuenow={Math.min(progress.value, progress.target)}
      >
        <div className={cn('h-full rounded-full', progress.done ? 'bg-emerald-500' : 'bg-zinc-400')} style={{ width: `${progress.percent}%` }} />
      </div>
    </div>
  );
}

/**
 * Results of one experiment, shared by the admin and the store owner page.
 * Neutral on purpose: numbers per variant, the sample progress, and either
 * "not enough data yet" or one probability line. Never a winner, never an
 * automatic action.
 */
export function ExperimentResults({ results }: { results: AbResults }) {
  const t = useTranslations('abTesting.results');
  const locale = useLocale();
  const nf = new Intl.NumberFormat(locale);
  const pf = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 2 });
  const money = (value: number) => {
    try {
      return new Intl.NumberFormat(locale, { style: 'currency', currency: results.currency || 'EUR' }).format(value);
    } catch {
      return `${nf.format(value)} ${results.currency}`.trim();
    }
  };
  const day = (value: string) => {
    const d = new Date(`${value}T00:00:00Z`);
    return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString(locale, { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' });
  };
  const dateTime = (value: string) => {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? value : d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  };
  const rate = (value: number | null) => {
    const percent = abRatePercent(value);
    return percent === null ? '—' : `${pf.format(percent)} %`;
  };

  const progress = abSampleProgress(results);
  const verdict = abVerdict(results);
  const pairs = abDailyPairs(results.daily);

  const warningText = (w: AbResultWarning): string => {
    switch (w.code) {
      case 'target_missing':
        return t('warnings.target_missing', { variant: w.variant, count: w.count });
      case 'js_errors':
        return t('warnings.js_errors', { count: w.count });
      case 'template_changed':
        return t('warnings.template_changed', { date: dateTime(w.at) });
      case 'code_changed':
        return t('warnings.code_changed', { date: dateTime(w.at) });
      case 'capped':
        return t('warnings.capped', { date: day(w.day) });
      case 'app_off':
        return t('warnings.app_off');
      default:
        return t('warnings.no_template');
    }
  };

  const rows: Array<{ key: string; label: string; value: (v: AbVariantTotals) => string; strong?: boolean }> = [
    { key: 'visitors', label: t('metrics.visitors'), value: (v) => nf.format(v.visitors) },
    { key: 'add_to_cart', label: t('metrics.addToCart'), value: (v) => nf.format(v.add_to_cart) },
    { key: 'rate', label: t('metrics.addToCartRate'), value: (v) => rate(v.add_to_cart_rate), strong: true },
    { key: 'checkout', label: t('metrics.checkoutStarted'), value: (v) => nf.format(v.checkout_started) },
    { key: 'orders', label: t('metrics.orders'), value: (v) => nf.format(v.orders) },
    { key: 'revenue', label: t('metrics.revenue'), value: (v) => money(v.revenue) },
  ];

  return (
    <div className="space-y-5" data-testid="ab-results">
      {results.warnings.length > 0 && (
        <ul className="space-y-2" aria-label={t('warningsTitle')}>
          {results.warnings.map((w, i) => (
            <li key={`${w.code}-${i}`} className={cn('flex items-start gap-2 rounded-md border px-3 py-2 text-xs', TONES[abWarningTone(w)])}>
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              <span>{warningText(w)}</span>
            </li>
          ))}
        </ul>
      )}

      <Card className="shadow-none">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">{t('stateTitle')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {verdict.kind === 'probability' ? (
            <div className="rounded-md border bg-zinc-50 px-3 py-3" data-state="probability">
              <p className="text-sm font-medium">{t('probability', { percent: pf.format(verdict.percent) })}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t('probabilityNote')}</p>
            </div>
          ) : (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-3 text-amber-900" data-state="not-enough">
              <p className="text-sm font-medium">{t('notEnough')}</p>
              <ul className="mt-1 list-disc space-y-0.5 ps-5 text-xs">
                {verdict.reasons.includes('days') && (
                  <li>{t('needDays', { days: progress.days.value, min: progress.days.target })}</li>
                )}
                {verdict.reasons.includes('sample') && <li>{t('needSample', { min: progress.A.target })}</li>}
              </ul>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <ProgressRow
              label={t('progress.days')}
              progress={progress.days}
              text={t('progress.daysValue', { value: progress.days.value, target: progress.days.target })}
            />
            <ProgressRow
              label={t('progress.visitorsA')}
              progress={progress.A}
              text={t('progress.visitorsValue', { value: nf.format(progress.A.value), target: nf.format(progress.A.target) })}
            />
            <ProgressRow
              label={t('progress.visitorsB')}
              progress={progress.B}
              text={t('progress.visitorsValue', { value: nf.format(progress.B.value), target: nf.format(progress.B.target) })}
            />
          </div>
        </CardContent>
      </Card>

      <Card className="shadow-none">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">{t('variantsTitle')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('metric')}</TableHead>
                <TableHead className="text-end">{t('variantA')}</TableHead>
                <TableHead className="text-end">{t('variantB')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.key}>
                  <TableCell className={cn('text-sm', row.strong && 'font-medium')}>{row.label}</TableCell>
                  <TableCell className={cn('text-end text-sm tabular-nums', row.strong && 'font-semibold')}>{row.value(results.variants.A)}</TableCell>
                  <TableCell className={cn('text-end text-sm tabular-nums', row.strong && 'font-semibold')}>{row.value(results.variants.B)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="flex items-start gap-2 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            <div className="space-y-0.5">
              <p>{t('notes.orders')}</p>
              <p>{t('notes.refunds')}</p>
              <p>{t('notes.noWinner')}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="shadow-none">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">{t('dailyTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          {pairs.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('dailyEmpty')}</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('daily.day')}</TableHead>
                    <TableHead className="text-end">{t('daily.visitors', { variant: 'A' })}</TableHead>
                    <TableHead className="text-end">{t('daily.visitors', { variant: 'B' })}</TableHead>
                    <TableHead className="text-end">{t('daily.addToCart', { variant: 'A' })}</TableHead>
                    <TableHead className="text-end">{t('daily.addToCart', { variant: 'B' })}</TableHead>
                    <TableHead className="text-end">{t('daily.orders', { variant: 'A' })}</TableHead>
                    <TableHead className="text-end">{t('daily.orders', { variant: 'B' })}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pairs.map((pair) => (
                    <TableRow key={pair.day}>
                      <TableCell className="whitespace-nowrap text-sm">{day(pair.day)}</TableCell>
                      <TableCell className="text-end text-sm tabular-nums">{nf.format(pair.A.visitors)}</TableCell>
                      <TableCell className="text-end text-sm tabular-nums">{nf.format(pair.B.visitors)}</TableCell>
                      <TableCell className="text-end text-sm tabular-nums">{nf.format(pair.A.add_to_cart)}</TableCell>
                      <TableCell className="text-end text-sm tabular-nums">{nf.format(pair.B.add_to_cart)}</TableCell>
                      <TableCell className="text-end text-sm tabular-nums">{nf.format(pair.A.orders)}</TableCell>
                      <TableCell className="text-end text-sm tabular-nums">{nf.format(pair.B.orders)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <p className="mt-2 text-[11px] text-muted-foreground">{t('dailyUtc')}</p>
        </CardContent>
      </Card>
    </div>
  );
}
