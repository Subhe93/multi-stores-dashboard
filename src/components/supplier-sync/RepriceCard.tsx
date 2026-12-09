'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, ClipboardCheck, Loader2, Play, Rocket, Square } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { RowCheckbox } from '@/components/common/RowCheckbox';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { SUPPLIER_SYNC_HREF, formatCount, formatDateTime, isRunActive, showRunnerMissing, type SupplierOverview } from '@/lib/supplierSync';
import { MAX_MODEL_CODES, parseModelCodes } from '@/lib/supplierSyncApply';
import {
  PRICE_ORIGINS,
  allAccepted,
  applyOptionsOfPreview,
  defaultVersion,
  latestRepricePlan,
  plannedPriceWrites,
  priceApplyBlocker,
  repriceOptionsFromForm,
  typedNameMatches,
  versionOptions,
  type PlannedReprice,
  type PriceOrigin,
  type PriceRulesAnswer,
  type RepricePreviewBlock,
} from '@/lib/supplierSyncPrices';
import { startReprice } from '@/lib/supplierSyncPrices.api';
import { cancelSupplierRun, getSupplierRunReport, listSupplierRuns } from '@/lib/supplierSync.api';
import { useMyStore } from '@/lib/useMyStore';
import { ModelPriceLookup } from './ModelPriceLookup';
import { PriceChoice } from './PricePolicyCard';
import { RepricePreview } from './RepricePreview';
import { RunProgress, RunStatusBadge } from './RunStatus';
import { useSupplierError } from './useSupplierError';

interface RepriceCardProps {
  token: string;
  overview: SupplierOverview;
  answer: PriceRulesAnswer;
  /** The rule form has changes that are not saved: the preview would not show them. */
  dirty: boolean;
  /** Asks the page to read the overview again (after start and cancel). */
  onRefresh: () => void;
  /** Tells the tab that rule sets or pending rows may have changed (after an apply). */
  onChanged: () => void;
}

interface Planned {
  run: PlannedReprice;
  preview: RepricePreviewBlock;
}

/**
 * Sale prices: preview what a rule set would do to the prices (a dry run that
 * writes nothing), read the plan, then apply exactly that plan. Applying asks
 * for every warning the plan raised and for the store's name.
 */
export function RepriceCard({ token, overview, answer, dirty, onRefresh, onChanged }: RepriceCardProps) {
  const t = useTranslations('supplierSync.prices.preview');
  const ta = useTranslations('supplierSync.prices.apply');
  const tp = useTranslations('supplierSync.prices');
  const tc = useTranslations('supplierSync.prices.change');
  const tb = useTranslations('supplierSync.catalogs');
  const th = useTranslations('supplierSync.history');
  const ts = useTranslations('supplierSync.prices.ruleStatus');
  const tco = useTranslations('common');
  const locale = useLocale();
  const { describe, describeCode } = useSupplierError();
  const { store } = useMyStore();
  const [version, setVersion] = useState<number | null>(null);
  const [codesText, setCodesText] = useState('');
  const [origin, setOrigin] = useState<'' | PriceOrigin>('');
  const [busy, setBusy] = useState<'plan' | 'apply' | 'cancel' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [planned, setPlanned] = useState<Planned | null>(null);
  const [planLoading, setPlanLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [accepted, setAccepted] = useState<string[]>([]);
  const [typed, setTyped] = useState('');

  const active = overview.active_run;
  const last = overview.last_finished_run;
  const runActive = isRunActive(active);
  const options = versionOptions(answer);
  const chosen = version ?? defaultVersion(answer);
  const parsed = parseModelCodes(codesText);
  const codeIssue = parsed.issue !== null;
  const plan = planned?.preview ?? null;
  const applyStop = priceApplyBlocker({ runActive, preview: plan, currentVersion: chosen });
  const planStop = runActive ? 'runActive' : chosen === null ? 'noVersion' : dirty ? 'unsaved' : codeIssue ? 'codes' : null;
  const gate = useMemo(() => (plan ? allAccepted(plan, accepted) : false), [plan, accepted]);

  // The newest price plan (successful dry run, not older than a day) with its preview.
  const runVersion = `${active?.id ?? ''}:${active?.status ?? ''}:${last?.id ?? ''}:${last?.status ?? ''}`;
  useEffect(() => {
    let cancelled = false;
    listSupplierRuns(token, 1)
      .then(async (page) => {
        const run = latestRepricePlan(page.items, Date.now());
        if (!run) return null;
        const report = await getSupplierRunReport(token, run.id);
        return report.reprice_preview ? { run, preview: report.reprice_preview } : null;
      })
      .then((next) => {
        if (!cancelled) {
          setPlanned(next);
          setPlanLoading(false);
        }
      })
      .catch(() => {
        // The plan is optional: without it the owner previews again.
        if (!cancelled) {
          setPlanned(null);
          setPlanLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token, runVersion]);

  // A finished price run may have changed the applied set or the pending list.
  const lastKey = last?.kind === 'REPRICE' && last.mode === 'APPLY' ? `${last.id}:${last.status}` : '';
  useEffect(() => {
    if (lastKey) onChanged();
    // `onChanged` is the tab's reload; only a new finished apply should call it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastKey]);

  const startPlan = async (approveHeld: boolean) => {
    if (busy || chosen === null) return;
    setBusy('plan');
    setError(null);
    try {
      await startReprice(token, 'DRY_RUN', repriceOptionsFromForm({ version: chosen, codes: parsed.codes, origin, approve_held: approveHeld }));
      onRefresh();
    } catch (err) {
      setError(describe(err));
      onRefresh();
    } finally {
      setBusy(null);
    }
  };

  const startApply = async () => {
    if (busy || !plan) return;
    setBusy('apply');
    setError(null);
    try {
      await startReprice(token, 'APPLY', applyOptionsOfPreview(plan, accepted));
      setDialogOpen(false);
      onRefresh();
    } catch (err) {
      setError(describe(err));
      setDialogOpen(false);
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

  const openDialog = () => {
    setAccepted([]);
    setTyped('');
    setDialogOpen(true);
  };
  const toggleAccept = (code: string) => setAccepted((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));

  const originText = (v: '' | PriceOrigin) => (v === '' ? tp('apply.allBrands') : tb(v));
  const runKindText = (run: { kind: string; mode: string }) =>
    run.kind === 'REPRICE' ? tp(`runKind.${run.mode === 'APPLY' ? 'APPLY' : 'DRY_RUN'}`) : tp(`runKind.IMPORT_${run.mode === 'APPLY' ? 'APPLY' : 'DRY_RUN'}`);
  const n = (value: number) => formatCount(value, locale);
  const held = plan?.counts.variants.held ?? 0;

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">{t('title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <p className="text-sm text-muted-foreground">{t('intro')}</p>

        {active ? (
          <div className="space-y-3 rounded-lg border bg-zinc-50/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <RunStatusBadge status={active.status} />
                <span className="text-xs text-muted-foreground">{runKindText(active)}</span>
              </div>
              <Button size="sm" variant="outline" className="bg-white" onClick={() => void cancel()} disabled={busy !== null}>
                {busy === 'cancel' ? <Loader2 className="animate-spin" /> : <Square />}
                {tco('cancel')}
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
            <div className="space-y-1.5">
              <Label htmlFor="price-version" className="text-xs">{t('version.label')}</Label>
              <div className="max-w-xs">
                <SearchableSelect
                  id="price-version"
                  options={options.map((o) => ({ value: String(o.version), label: t('version.option', { version: o.version, status: ts(o.status) }) }))}
                  value={chosen === null ? undefined : String(chosen)}
                  onChange={(v) => setVersion(Number(v))}
                  placeholder={t('version.placeholder')}
                />
              </div>
              <p className="text-[11px] text-muted-foreground">{t('version.hint')}</p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="price-codes" className="text-xs">{t('codes.label')}</Label>
              <Textarea
                id="price-codes"
                dir="ltr"
                spellCheck={false}
                autoCapitalize="none"
                rows={2}
                value={codesText}
                onChange={(e) => setCodesText(e.target.value)}
                placeholder={t('codes.placeholder')}
                aria-invalid={codeIssue}
                disabled={busy !== null}
                className="font-mono text-xs"
              />
              <p className={`text-[11px] ${codeIssue ? 'text-red-600' : 'text-muted-foreground'}`}>
                {parsed.issue === 'tooMany'
                  ? t('codes.tooMany', { max: MAX_MODEL_CODES })
                  : parsed.issue === 'tooLong'
                    ? t('codes.tooLong')
                    : parsed.codes.length > 0
                      ? t('codes.count', { count: n(parsed.codes.length) })
                      : t('codes.hint')}
              </p>
            </div>

            <PriceChoice label={t('origin')} values={['', ...PRICE_ORIGINS] as const} value={origin} text={originText} disabled={busy !== null} onChange={setOrigin} />

            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm" onClick={() => void startPlan(false)} disabled={busy !== null || planStop !== null}>
                {busy === 'plan' ? <Loader2 className="animate-spin" /> : <ClipboardCheck />}
                {t('plan')}
              </Button>
              {planStop && <p className="text-xs text-amber-700">{t(`planBlocker.${planStop}`)}</p>}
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
                <RepricePreview preview={plan} />
                {held > 0 && !plan.options.approve_held && (
                  <div className="flex flex-wrap items-center gap-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <span className="min-w-0 flex-1">{t('heldChoice', { count: n(held) })}</span>
                    <Button size="sm" variant="outline" className="bg-white" disabled={busy !== null || planStop !== null} onClick={() => void startPlan(true)}>
                      {t('heldInclude')}
                    </Button>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-3 border-t pt-3">
                  <Button size="sm" onClick={openDialog} disabled={busy !== null || applyStop !== null}>
                    {busy === 'apply' ? <Loader2 className="animate-spin" /> : <Play />}
                    {t('apply')}
                  </Button>
                  {applyStop && <p className={`text-xs ${applyStop === 'planBlocked' ? 'text-red-600' : 'text-amber-700'}`}>{t(`blocker.${applyStop}`, { version: plan.rule_set.version })}</p>}
                </div>
              </>
            )}
          </div>
        )}

        {!active && <ModelPriceLookup token={token} version={chosen} runActive={runActive} />}

        {last && last.kind === 'REPRICE' && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-muted-foreground">{t('lastRun')}</span>
              <RunStatusBadge status={last.status} />
              <span className="text-muted-foreground">{runKindText(last)}</span>
              <span className="text-muted-foreground">{formatDateTime(last.finished_at ?? last.created_at, locale) ?? ''}</span>
              {last.status === 'FAILED' && last.error_code && <span className="text-red-600">{describeCode(last.error_code)}</span>}
            </div>
            <Link href={`${SUPPLIER_SYNC_HREF}/runs/${encodeURIComponent(last.id)}`} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
              {th('open')}
            </Link>
          </div>
        )}
      </CardContent>

      <Dialog open={dialogOpen} onOpenChange={(open) => { if (busy !== 'apply') setDialogOpen(open); }}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{ta('title')}</DialogTitle>
            <DialogDescription>{ta('description')}</DialogDescription>
          </DialogHeader>
          {plan && (
            <div className="space-y-4">
              <ul className="space-y-1 rounded-md border bg-zinc-50 px-3 py-2 text-xs">
                {(['first_price', 'up', 'down', 'hidden', 'unhidden'] as const).map((c) => (
                  <li key={c} className="flex justify-between gap-3">
                    <span>{tc(c)}</span>
                    <span className="font-medium tabular-nums">{n(plan.counts.variants[c])}</span>
                  </li>
                ))}
                {plan.counts.variants.held > 0 && (
                  <li className="flex justify-between gap-3">
                    <span>{plan.options.approve_held ? ta('heldIncluded') : ta('heldWaiting')}</span>
                    <span className="font-medium tabular-nums">{n(plan.counts.variants.held)}</span>
                  </li>
                )}
                <li className="flex justify-between gap-3 border-t pt-1 font-medium">
                  <span>{ta('total')}</span>
                  <span className="tabular-nums">{n(plannedPriceWrites(plan.counts))}</span>
                </li>
              </ul>

              {plan.needs_accept.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold">{ta('acceptTitle')}</p>
                  {plan.needs_accept.map((code) => (
                    <label key={code} className="flex cursor-pointer items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      <RowCheckbox checked={accepted.includes(code)} disabled={busy !== null} aria-label={ta('acceptBox')} onChange={() => toggleAccept(code)} className="mt-0.5" />
                      <span className="min-w-0 flex-1">{ta.has(`accept.${code}`) ? ta(`accept.${code}`) : ta('acceptUnknown')}</span>
                    </label>
                  ))}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="price-confirm-name" className="text-xs">{ta('typeName', { name: store?.name ?? '' })}</Label>
                <Input
                  id="price-confirm-name"
                  autoComplete="off"
                  value={typed}
                  onChange={(e) => setTyped(e.target.value.slice(0, 200))}
                  disabled={busy !== null || !store?.name}
                  className="h-9"
                />
              </div>
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setDialogOpen(false)} disabled={busy === 'apply'}>
              {tco('cancel')}
            </Button>
            <Button size="sm" onClick={() => void startApply()} disabled={busy !== null || !gate || !typedNameMatches(typed, store?.name)}>
              {busy === 'apply' ? <Loader2 className="animate-spin" /> : <Rocket />}
              {ta('confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

