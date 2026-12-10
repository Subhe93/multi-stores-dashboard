'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, ClipboardCheck, Loader2, Play, Rocket, Square } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button, buttonVariants } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ToggleSwitch } from '@/components/common/ToggleSwitch';
import { SUPPLIER_SYNC_HREF, formatCount, formatDateTime, isRunActive, showRunnerMissing, type SupplierOverview } from '@/lib/supplierSync';
import {
  APPLY_SOURCES,
  DEFAULT_APPLY_FORM,
  IMAGE_MODES,
  IMAGE_PILOT_MAX_MODELS,
  MAX_MODEL_CODES,
  PUBLISH_MODES,
  SUPPLIER_ORIGINS,
  applyBlocker,
  applyFormIssues,
  applyOptionsFromForm,
  latestPlannedRun,
  parseModelCodes,
  planBlocker,
  plannedWrites,
  type ApplyForm,
  type ApplyOptions,
  type ApplyPreviewBlock,
  type PlannedRun,
} from '@/lib/supplierSyncApply';
import { startSupplierImport } from '@/lib/supplierSyncApply.api';
import { isOpsRunKind } from '@/lib/supplierSyncOps';
import { cancelSupplierRun, getSupplierRunReport, listSupplierRuns } from '@/lib/supplierSync.api';
import { ApplyPreview } from './ApplyPreview';
import { RunProgress, RunStatusBadge } from './RunStatus';
import { useSupplierError } from './useSupplierError';

interface ApplyCardProps {
  token: string;
  overview: SupplierOverview;
  /** Asks the page to read the overview again (after start and cancel). */
  onRefresh: () => void;
}

interface Planned {
  run: PlannedRun;
  preview: ApplyPreviewBlock;
}

/** A row of choice buttons (a small fixed list, so no search box). */
function Choice<T extends string>({
  label,
  values,
  value,
  text,
  disabled,
  onChange,
}: {
  label: string;
  values: readonly T[];
  value: T;
  text: (value: T) => string;
  disabled: boolean;
  onChange: (value: T) => void;
}) {
  return (
    <div className="space-y-2">
      <Label className="text-xs">{label}</Label>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
        {values.map((v) => (
          <Button
            key={v}
            type="button"
            size="sm"
            role="radio"
            aria-checked={value === v}
            variant={value === v ? 'default' : 'outline'}
            disabled={disabled}
            onClick={() => onChange(v)}
          >
            {text(v)}
          </Button>
        ))}
      </div>
    </div>
  );
}

/**
 * The import card: plan the import with a dry run, read the plan, then apply
 * exactly that plan. Nothing is written to the shop before the owner confirms
 * a plan that no guard blocks; products are created as drafts.
 */
export function ApplyCard({ token, overview, onRefresh }: ApplyCardProps) {
  const t = useTranslations('supplierSync.apply');
  const th = useTranslations('supplierSync.history');
  const tc = useTranslations('supplierSync.catalogs');
  const tpr = useTranslations('supplierSync.prices.runKind');
  const tk = useTranslations('supplierSync.kind');
  const locale = useLocale();
  const { describe, describeCode } = useSupplierError();
  const [form, setForm] = useState<ApplyForm>({ ...DEFAULT_APPLY_FORM });
  const [busy, setBusy] = useState<'plan' | 'apply' | 'cancel' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [planned, setPlanned] = useState<Planned | null>(null);
  const [planLoading, setPlanLoading] = useState(true);

  const active = overview.active_run;
  const last = overview.last_finished_run;
  const connection = overview.connection;
  const runActive = isRunActive(active);
  const includeOutlet = connection?.config.include_outlet === true;
  const options = useMemo(() => applyOptionsFromForm(form), [form]);
  const formIssues = applyFormIssues(form);
  const codeCount = parseModelCodes(form.codesText).codes.length;
  const connectionActive = connection?.status === 'ACTIVE' && connection.credentials_saved;
  const planStop = planBlocker({ connectionActive, runActive, options });
  const applyStop = applyBlocker({
    connectionActive,
    runActive,
    environment: connection?.config.environment ?? null,
    platformCategoryId: connection?.config.platform_category_id ?? null,
    preview: planned?.preview ?? null,
  });

  // The newest plan (successful dry run, not older than a day) with its preview.
  // It is read again whenever a run started, finished or was cancelled.
  const version = `${active?.id ?? ''}:${active?.status ?? ''}:${last?.id ?? ''}:${last?.status ?? ''}`;
  useEffect(() => {
    let cancelled = false;
    listSupplierRuns(token, 1)
      .then(async (page) => {
        const run = latestPlannedRun(page.items, Date.now());
        if (!run) return null;
        const report = await getSupplierRunReport(token, run.id);
        return report.apply_preview ? { run, preview: report.apply_preview } : null;
      })
      .then((next) => {
        if (!cancelled) {
          setPlanned(next);
          setPlanLoading(false);
        }
      })
      .catch(() => {
        // The plan is optional: without it the owner plans again.
        if (!cancelled) {
          setPlanned(null);
          setPlanLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token, version]);

  const patch = (next: Partial<ApplyForm>) => {
    setError(null);
    setForm((prev) => ({ ...prev, ...next }));
  };

  const start = async (mode: 'DRY_RUN' | 'APPLY', runOptions: ApplyOptions) => {
    if (busy) return;
    setBusy(mode === 'DRY_RUN' ? 'plan' : 'apply');
    setError(null);
    try {
      await startSupplierImport(token, mode, includeOutlet, runOptions);
      setConfirmOpen(false);
      onRefresh();
    } catch (err) {
      setError(describe(err));
      setConfirmOpen(false);
      // A refused start may mean the state moved on (a run already active).
      onRefresh();
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    if (busy || !active) return;
    setBusy('cancel');
    setError(null);
    try {
      await cancelSupplierRun(token, active.id);
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(null);
      onRefresh();
    }
  };

  const sourceText = (v: ApplyForm['source']) => t(`source.${v}`);
  const originText = (v: ApplyForm['origin']) => (v === '' ? t('origin.all') : tc(v));
  const imageText = (v: ApplyForm['image_mode']) => t(`imageMode.${v}`);
  const publishText = (v: ApplyForm['publish']) => t(`publishMode.${v}`);

  const plan = planned?.preview ?? null;
  const counts = plan?.counts;

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">{t('title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <p className="text-sm text-muted-foreground">{t('intro')}</p>

        {connection?.config.environment === 'development' && (
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>{t('developmentNotice')}</span>
          </div>
        )}
        {!connection?.config.platform_category_id && (
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>{t('categoryNotice')}</span>
          </div>
        )}

        {active ? (
          <div className="space-y-3 rounded-lg border bg-zinc-50/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <RunStatusBadge status={active.status} />
                <span className="text-xs text-muted-foreground">{active.kind === 'REPRICE' ? tpr(active.mode) : isOpsRunKind(active.kind) ? tk(active.kind) : active.mode === 'APPLY' ? t('runKind.APPLY') : t('runKind.DRY_RUN')}</span>
              </div>
              <Button size="sm" variant="outline" className="bg-white" onClick={() => void cancel()} disabled={busy !== null}>
                {busy === 'cancel' ? <Loader2 className="animate-spin" /> : <Square />}
                {t('cancel')}
              </Button>
            </div>
            <RunProgress run={active} />
            {showRunnerMissing(overview) && (
              <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>{t('runnerMissing')}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <Choice label={t('source.label')} values={APPLY_SOURCES} value={form.source} text={sourceText} disabled={busy !== null} onChange={(source) => patch({ source })} />
            <p className="-mt-2 text-[11px] text-muted-foreground">{t(`source.hint.${form.source}`)}</p>

            <div className="space-y-1.5">
              <Label htmlFor="supplier-apply-codes" className="text-xs">{t('codes.label')}</Label>
              <Textarea
                id="supplier-apply-codes"
                dir="ltr"
                spellCheck={false}
                autoCapitalize="none"
                rows={3}
                value={form.codesText}
                onChange={(e) => patch({ codesText: e.target.value })}
                placeholder={t('codes.placeholder')}
                aria-invalid={formIssues.includes('codesTooMany') || formIssues.includes('codesTooLong')}
                disabled={busy !== null}
                className="font-mono text-xs"
              />
              <p
                className={`text-[11px] ${formIssues.includes('codesTooMany') || formIssues.includes('codesTooLong') ? 'text-red-600' : 'text-muted-foreground'}`}
              >
                {formIssues.includes('codesTooMany')
                  ? t('issues.codesTooMany', { max: MAX_MODEL_CODES })
                  : formIssues.includes('codesTooLong')
                    ? t('issues.codesTooLong')
                    : codeCount > 0
                      ? t('codes.count', { count: formatCount(codeCount, locale) })
                      : t('codes.hint')}
              </p>
            </div>

            <Choice label={t('origin.label')} values={['', ...SUPPLIER_ORIGINS] as const} value={form.origin} text={originText} disabled={busy !== null} onChange={(origin) => patch({ origin })} />

            <details className="rounded-lg border bg-zinc-50/60 px-4 py-3">
              <summary className="cursor-pointer text-xs font-medium">{t('advanced')}</summary>
              <div className="mt-3 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <label htmlFor="supplier-apply-refresh" className="block text-sm font-medium">{t('refreshText.label')}</label>
                    <p className="text-xs text-muted-foreground">{t('refreshText.hint')}</p>
                  </div>
                  <ToggleSwitch id="supplier-apply-refresh" checked={form.refresh_text} onChange={(refresh_text) => patch({ refresh_text })} disabled={busy !== null} label={t('refreshText.label')} />
                </div>
                <Choice label={t('imageMode.label')} values={IMAGE_MODES} value={form.image_mode} text={imageText} disabled={busy !== null} onChange={(image_mode) => patch({ image_mode })} />
                <p className={`-mt-2 text-[11px] ${formIssues.includes('imageNeedsAllowlist') ? 'text-red-600' : 'text-muted-foreground'}`}>
                  {formIssues.includes('imageNeedsAllowlist') ? t('issues.imageNeedsAllowlist', { max: IMAGE_PILOT_MAX_MODELS }) : t('imageMode.hint')}
                </p>
                <Choice label={t('publishMode.label')} values={PUBLISH_MODES} value={form.publish} text={publishText} disabled={busy !== null} onChange={(publish) => patch({ publish })} />
                <p className="-mt-2 text-[11px] text-muted-foreground">{t('publishMode.hint')}</p>
              </div>
            </details>

            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm" onClick={() => void start('DRY_RUN', options)} disabled={busy !== null || planStop !== null || formIssues.length > 0}>
                {busy === 'plan' ? <Loader2 className="animate-spin" /> : <ClipboardCheck />}
                {t('plan')}
              </Button>
              {planStop === 'needsVerified' && <p className="text-xs text-amber-700">{t('needsVerified')}</p>}
            </div>
          </div>
        )}

        <div aria-live="polite">{error && <p role="alert" className="text-xs text-red-600">{error}</p>}</div>

        {!active && (
          <div className="space-y-3 border-t pt-4">
            <p className="text-sm font-semibold">{t('planTitle')}</p>
            {planLoading ? (
              <div className="flex justify-center py-6">
                <Loader2 className="size-5 animate-spin text-muted-foreground" />
              </div>
            ) : !plan || !planned ? (
              <p className="text-xs text-muted-foreground">{t('noPlan')}</p>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>{t('planFrom', { date: formatDateTime(planned.run.finished_at, locale) ?? '–' })}</span>
                  <Link href={`${SUPPLIER_SYNC_HREF}/runs/${encodeURIComponent(planned.run.id)}`} className="font-medium text-primary underline underline-offset-2">
                    {th('open')}
                  </Link>
                </div>
                <ApplyPreview preview={plan} />
                <div className="flex flex-wrap items-center gap-3 border-t pt-3">
                  <Button size="sm" onClick={() => setConfirmOpen(true)} disabled={busy !== null || applyStop !== null}>
                    {busy === 'apply' ? <Loader2 className="animate-spin" /> : <Play />}
                    {t('apply')}
                  </Button>
                  {applyStop && <p className={`text-xs ${applyStop === 'planBlocked' ? 'text-red-600' : 'text-amber-700'}`}>{t(`blocker.${applyStop}`)}</p>}
                </div>
              </>
            )}
          </div>
        )}

        {last && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-muted-foreground">{t('lastRun')}</span>
              <RunStatusBadge status={last.status} />
              <span className="text-muted-foreground">{last.kind === 'REPRICE' ? tpr(last.mode) : isOpsRunKind(last.kind) ? tk(last.kind) : last.mode === 'APPLY' ? t('runKind.APPLY') : t('runKind.DRY_RUN')}</span>
              <span className="text-muted-foreground">{formatDateTime(last.finished_at ?? last.created_at, locale) ?? ''}</span>
              {last.status === 'FAILED' && last.error_code && <span className="text-red-600">{describeCode(last.error_code)}</span>}
            </div>
            <Link href={`${SUPPLIER_SYNC_HREF}/runs/${encodeURIComponent(last.id)}`} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
              {th('open')}
            </Link>
          </div>
        )}
      </CardContent>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t('confirm.title')}
        description={t('confirm.description')}
        confirmLabel={
          <span className="inline-flex items-center gap-1.5">
            <Rocket className="size-3.5" aria-hidden="true" />
            {t('confirm.confirm')}
          </span>
        }
        busy={busy === 'apply'}
        onConfirm={() => {
          if (plan) void start('APPLY', plan.options);
        }}
      >
        {counts && (
          <ul className="space-y-1 rounded-md border bg-zinc-50 px-3 py-2 text-xs">
            <li>{t('confirm.create', { count: formatCount(counts.models.CREATE, locale) })}</li>
            <li>{t('confirm.update', { count: formatCount(counts.models.UPDATE, locale) })}</li>
            <li>{t('confirm.archive', { count: formatCount(counts.models.ARCHIVE, locale) })}</li>
            <li>{t('confirm.collections', { count: formatCount(counts.collections.create, locale) })}</li>
            <li className="font-medium">{t('confirm.total', { count: formatCount(plannedWrites(counts), locale) })}</li>
          </ul>
        )}
      </ConfirmDialog>
    </Card>
  );
}
