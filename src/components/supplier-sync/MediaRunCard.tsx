'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { AlertCircle, AlertTriangle, Loader2, Play, Square } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { ToggleSwitch } from '@/components/common/ToggleSwitch';
import {
  SUPPLIER_SYNC_HREF,
  dryRunBlocker,
  formatCount,
  formatDateTime,
  isRunActive,
  showRunnerMissing,
  type SupplierOverview,
  type SupplierRunView,
} from '@/lib/supplierSync';
import { cancelSupplierRun } from '@/lib/supplierSync.api';
import {
  DEFAULT_MEDIA_RUN_FORM,
  MEDIA_MAX_FILES_MAX,
  MEDIA_PURGE_MODES,
  etaMinutes,
  formatBytes,
  mediaRunCodesIssue,
  mediaRunIssue,
  percentOf,
  type MediaRunForm,
  type MediaSummary,
} from '@/lib/supplierSyncOps';
import { IMAGE_PILOT_MAX_MODELS, MAX_MODEL_CODES, parseModelCodes } from '@/lib/supplierSyncApply';
import { startMediaRun } from '@/lib/supplierSyncOps.api';
import { RunProgress, RunStatusBadge } from './RunStatus';
import { useSupplierError } from './useSupplierError';

interface MediaRunCardProps {
  token: string;
  overview: SupplierOverview;
  summary: MediaSummary;
  onRefresh: () => void;
}

function Meter({ label, used, limit, text }: { label: string; used: number; limit: number; text: string }) {
  const percent = percentOf(used, limit);
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums text-muted-foreground">{text}</span>
      </div>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent ?? 0} className="h-1.5 overflow-hidden rounded-full bg-zinc-100">
        <div className={`h-full rounded-full ${percent !== null && percent >= 90 ? 'bg-amber-500' : 'bg-sky-500'}`} style={{ width: `${percent ?? 0}%` }} />
      </div>
    </div>
  );
}

function Counters({ stats, locale, dry }: { stats: Record<string, number>; locale: string; dry: boolean }) {
  const tn = useTranslations('supplierSync.media.counters');
  const n = (key: string) => formatCount(stats[key] ?? 0, locale);
  const rows: [string, string][] = dry
    ? [
        [tn('toDownload'), n('sources.PENDING')],
        [tn('stored'), n('sources.STORED')],
        [tn('toWrite'), n('models.WRITE')],
        [tn('locked'), n('models.LOCKED')],
        [tn('refused'), n('refused')],
      ]
    : [
        [tn('downloaded'), n('files_downloaded')],
        [tn('reused'), formatCount((stats.reused_by_address ?? 0) + (stats.reused_by_content ?? 0), locale)],
        [tn('failed'), n('sources.FAILED')],
        [tn('written'), n('models.WRITE')],
        [tn('remaining'), n('remaining')],
      ];
  return (
    <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
      {rows.map(([label, value]) => (
        <div key={label} className="rounded-lg border bg-white px-3 py-2">
          <dt className="text-[11px] text-muted-foreground">{label}</dt>
          <dd className="text-base font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
      {!dry && typeof stats.bytes_downloaded === 'number' && (
        <div className="col-span-2 rounded-lg border bg-white px-3 py-2 sm:col-span-5">
          <dt className="text-[11px] text-muted-foreground">{tn('bytes')}</dt>
          <dd className="text-base font-semibold tabular-nums">{formatBytes(stats.bytes_downloaded, locale)}</dd>
        </div>
      )}
    </dl>
  );
}

/**
 * Storage use, the media run (a dry run that plans and counts, then the
 * download and write) and the progress of the active run. A budget that ended
 * a run is not an error: the next run continues where it stopped.
 */
export function MediaRunCard({ token, overview, summary, onRefresh }: MediaRunCardProps) {
  const t = useTranslations('supplierSync.media');
  const tr = useTranslations('supplierSync.media.run');
  const tc = useTranslations('common');
  const locale = useLocale();
  const { describe, describeCode } = useSupplierError();
  const [form, setForm] = useState<MediaRunForm>(DEFAULT_MEDIA_RUN_FORM);
  const [busy, setBusy] = useState<'dry' | 'apply' | 'cancel' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const active = overview.active_run?.kind === 'MEDIA' ? overview.active_run : null;
  const otherActive = isRunActive(overview.active_run) && !active;
  const last: SupplierRunView | null = overview.last_finished_run?.kind === 'MEDIA' ? overview.last_finished_run : null;
  const blocker = dryRunBlocker(overview);
  const invalid = mediaRunIssue(form);
  const codesIssue = mediaRunCodesIssue(form);
  const maxInvalid = invalid && codesIssue === null;
  const codeCount = parseModelCodes(form.codesText).codes.length;
  const off = summary.mode === 'off';
  const purgeChoices = useMemo(() => MEDIA_PURGE_MODES.map((value) => ({ value, label: tr(`purge.${value}`) })), [tr]);
  const eta = active?.progress ? etaMinutes(active.started_at, active.progress.done, active.progress.total) : null;
  const dryStats = last && last.mode === 'DRY_RUN' && last.status === 'SUCCEEDED' ? last.ops_stats : null;

  const patch = (next: Partial<MediaRunForm>) => {
    setError(null);
    setForm({ ...form, ...next });
  };

  const start = async (mode: 'DRY_RUN' | 'APPLY') => {
    if (busy || blocker || invalid) return;
    setConfirmOpen(false);
    setBusy(mode === 'APPLY' ? 'apply' : 'dry');
    setError(null);
    try {
      await startMediaRun(token, mode, form);
      onRefresh();
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    if (!active || busy) return;
    setBusy('cancel');
    setError(null);
    try {
      await cancelSupplierRun(token, active.id);
      onRefresh();
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">{tr('title')}</CardTitle>
        <p className="text-xs text-muted-foreground">{tr('intro')}</p>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-3">
          <Meter
            label={t('storage.stored')}
            used={summary.stored.bytes}
            limit={summary.quota_bytes}
            text={t('storage.storedOf', { used: formatBytes(summary.stored.bytes, locale), quota: formatBytes(summary.quota_bytes, locale), files: formatCount(summary.stored.files, locale) })}
          />
          <Meter
            label={t('storage.today')}
            used={summary.fetched_24h_bytes}
            limit={summary.daily_bytes}
            text={t('storage.todayOf', { used: formatBytes(summary.fetched_24h_bytes, locale), limit: formatBytes(summary.daily_bytes, locale) })}
          />
          {summary.reclaimable_bytes > 0 && <p className="text-xs text-muted-foreground">{t('storage.reclaimable', { size: formatBytes(summary.reclaimable_bytes, locale) })}</p>}
        </div>

        {active ? (
          <div className="space-y-3 rounded-lg border bg-zinc-50/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <RunStatusBadge status={active.status} />
                <span className="text-xs text-muted-foreground">{active.mode === 'APPLY' ? tr('applyKind') : tr('dryKind')}</span>
              </div>
              <Button size="sm" variant="outline" className="bg-white" onClick={() => void cancel()} disabled={busy !== null}>
                {busy === 'cancel' ? <Loader2 className="animate-spin" /> : <Square />}
                {tc('cancel')}
              </Button>
            </div>
            <RunProgress run={active} />
            {eta !== null && <p className="text-xs text-muted-foreground">{tr('eta', { minutes: formatCount(eta, locale) })}</p>}
            {active.ops_stats && <Counters stats={active.ops_stats} locale={locale} dry={active.mode === 'DRY_RUN'} />}
            {showRunnerMissing(overview) && (
              <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>{tr('runnerMissing')}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {off && (
              <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>{tr('modeOff')}</span>
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="media-run-max" className="text-xs">{tr('maxFiles')}</Label>
                <Input id="media-run-max" dir="ltr" inputMode="numeric" value={form.max_files} onChange={(e) => patch({ max_files: e.target.value.trim() })} aria-invalid={maxInvalid} className="h-9" />
                <p className={`text-[11px] ${maxInvalid ? 'text-red-600' : 'text-muted-foreground'}`}>{maxInvalid ? tr('maxFilesInvalid', { max: formatCount(MEDIA_MAX_FILES_MAX, locale) }) : tr('maxFilesHint')}</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="media-run-purge" className="text-xs">{tr('purge.label')}</Label>
                <SearchableSelect id="media-run-purge" options={purgeChoices} value={form.purge} onChange={(v) => patch({ purge: v as MediaRunForm['purge'] })} />
                <p className="text-[11px] text-muted-foreground">{tr('purge.hint')}</p>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="media-run-codes" className="text-xs">{tr('codes.label')}</Label>
              <Textarea
                id="media-run-codes"
                dir="ltr"
                spellCheck={false}
                autoCapitalize="none"
                rows={2}
                value={form.codesText}
                onChange={(e) => patch({ codesText: e.target.value })}
                placeholder={tr('codes.placeholder')}
                aria-invalid={codesIssue !== null}
                className="font-mono text-xs"
              />
              <p className={`text-[11px] ${codesIssue ? 'text-red-600' : 'text-muted-foreground'}`}>
                {codesIssue === 'tooMany'
                  ? tr('codes.tooMany', { max: formatCount(MAX_MODEL_CODES, locale) })
                  : codesIssue === 'tooLong'
                    ? tr('codes.tooLong')
                    : codeCount > 0
                      ? tr('codes.count', { count: formatCount(codeCount, locale), max: formatCount(IMAGE_PILOT_MAX_MODELS, locale) })
                      : tr('codes.hint', { max: formatCount(IMAGE_PILOT_MAX_MODELS, locale) })}
              </p>
            </div>
            {([
              ['retry_failed', 'retryFailed'],
              ['recheck', 'recheck'],
              ['sample_check', 'sampleCheck'],
            ] as const).map(([key, name]) => (
              <div key={key} className="flex items-start justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <label htmlFor={`media-run-${key}`} className="block text-sm font-medium">{tr(`options.${name}`)}</label>
                  <p className="text-xs text-muted-foreground">{tr(`options.${name}Hint`)}</p>
                </div>
                <ToggleSwitch id={`media-run-${key}`} checked={form[key]} onChange={(v) => patch({ [key]: v })} label={tr(`options.${name}`)} />
              </div>
            ))}

            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => void start('DRY_RUN')} disabled={busy !== null || blocker !== null || otherActive || invalid || off}>
                {busy === 'dry' ? <Loader2 className="animate-spin" /> : <Play />}
                {tr('dryRun')}
              </Button>
              <Button size="sm" onClick={() => setConfirmOpen(true)} disabled={busy !== null || blocker !== null || otherActive || invalid || off}>
                {busy === 'apply' ? <Loader2 className="animate-spin" /> : <Play />}
                {tr('apply')}
              </Button>
            </div>
            {blocker && <p className="text-xs text-muted-foreground">{tr(`blocker.${blocker}`)}</p>}
            <p className="text-[11px] text-muted-foreground">{tr('pilotNote')}</p>
          </div>
        )}

        {error && (
          <p role="alert" className="text-xs text-red-600">
            {error}
          </p>
        )}

        {last && (
          <div className="space-y-3 border-t pt-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <RunStatusBadge status={last.status} />
              <span className="text-muted-foreground">{last.mode === 'APPLY' ? tr('applyKind') : tr('dryKind')}</span>
              <span className="text-muted-foreground">{formatDateTime(last.finished_at ?? last.created_at, locale) ?? '–'}</span>
              <Link href={`${SUPPLIER_SYNC_HREF}/runs/${encodeURIComponent(last.id)}`} className="font-medium text-primary underline underline-offset-2">
                {last.has_report ? tr('openReport') : tr('openRun')}
              </Link>
            </div>
            {last.status === 'FAILED' && last.error_code && (
              <p role="alert" className="flex items-start gap-1.5 text-xs text-destructive">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                {describeCode(last.error_code)}
              </p>
            )}
            {last.status === 'SUCCEEDED' && last.ops_stats && (last.ops_stats.remaining ?? 0) > 0 && <p className="text-xs text-muted-foreground">{tr('continues', { count: formatCount(last.ops_stats.remaining, locale) })}</p>}
            {last.ops_stats && <Counters stats={last.ops_stats} locale={locale} dry={last.mode === 'DRY_RUN'} />}
          </div>
        )}
      </CardContent>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={tr('confirm.title')}
        description={tr('confirm.description')}
        confirmLabel={tr('confirm.confirm')}
        busy={busy === 'apply'}
        onConfirm={() => void start('APPLY')}
      >
        {dryStats ? (
          <p className="text-xs">{tr('confirm.counts', { download: formatCount(dryStats['sources.PENDING'] ?? 0, locale), write: formatCount(dryStats['models.WRITE'] ?? 0, locale) })}</p>
        ) : (
          <p className="text-xs text-muted-foreground">{tr('confirm.noPlan')}</p>
        )}
        {form.purge !== 'none' && <p className="text-xs font-medium text-amber-800">{tr('confirm.purge')}</p>}
      </ConfirmDialog>
    </Card>
  );
}
