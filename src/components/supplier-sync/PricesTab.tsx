'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AlertTriangle, Loader2, RefreshCw, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { isRunActive, type SupplierOverview } from '@/lib/supplierSync';
import {
  RULE_NOTE_MAX,
  formIsUnchanged,
  issueTargets,
  ruleFormIssues,
  ruleSetToForm,
  saveFailure,
  startingSet,
  type IssueTargets,
  type PriceRulesAnswer,
  type PricesForm,
  type RuleSetView,
} from '@/lib/supplierSyncPrices';
import { copyRuleSet, discardRuleSetDraft, getPriceRules, saveRuleSetDraft } from '@/lib/supplierSyncPrices.api';
import { PendingPricesTable } from './PendingPricesTable';
import { PricePolicyCard } from './PricePolicyCard';
import { PriceRulesCard } from './PriceRulesCard';
import { RepriceCard } from './RepriceCard';
import { RuleHistory } from './RuleHistory';
import { useSupplierError } from './useSupplierError';

interface PricesTabProps {
  token: string;
  overview: SupplierOverview;
  /** Changes whenever a run started, finished or was cancelled. */
  runVersion: string;
  onRefresh: () => void;
}

const NO_ISSUES: IssueTargets = { rows: {}, policy: {}, general: [] };

/**
 * The "Prices" tab: the rule set the sale prices are computed from (rules and
 * policy, saved as a draft), the preview and apply of a price run, the large
 * supplier-side changes waiting for approval, and the history of rule sets.
 * Nothing here changes a price until a previewed plan is applied.
 */
export function PricesTab({ token, overview, runVersion, onRefresh }: PricesTabProps) {
  const t = useTranslations('supplierSync.prices');
  const tw = useTranslations('supplierSync.prices.warning');
  const { describe } = useSupplierError();
  const [answer, setAnswer] = useState<PriceRulesAnswer | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [form, setForm] = useState<PricesForm | null>(null);
  const [base, setBase] = useState<ReturnType<typeof startingSet> | null>(null);
  const [busy, setBusy] = useState<'save' | 'discard' | null>(null);
  const [copying, setCopying] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [showIssues, setShowIssues] = useState(false);
  const [serverIssues, setServerIssues] = useState<IssueTargets>(NO_ISSUES);
  const [warnings, setWarnings] = useState<string[] | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const alive = useRef(true);
  // The latest form and starting set, for the background read (it must not throw away typing).
  const formRef = useRef<PricesForm | null>(null);
  const baseRef = useRef<ReturnType<typeof startingSet> | null>(null);
  useEffect(() => {
    formRef.current = form;
    baseRef.current = base;
  });

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const runActive = isRunActive(overview.active_run);
  const dirty = !!form && !!base && !formIsUnchanged(form, base.set, base.note);

  /** Puts the form back on a saved set (or on what the screen starts from). */
  const resetForm = useCallback((next: PriceRulesAnswer) => {
    const start = startingSet(next);
    setBase(start);
    setForm(ruleSetToForm(start.set, start.note));
    setServerIssues(NO_ISSUES);
    setShowIssues(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    getPriceRules(token)
      .then((next) => {
        if (cancelled || !alive.current) return;
        setAnswer(next);
        setLoadError(null);
        // A background read never throws away what the owner is typing.
        const current = formRef.current;
        const start = baseRef.current;
        if (!current || !start || formIsUnchanged(current, start.set, start.note)) resetForm(next);
      })
      .catch((err: unknown) => {
        if (!cancelled && alive.current) setLoadError(describe(err));
      });
    return () => {
      cancelled = true;
    };
    // `describe` only turns an error into a sentence; `resetForm` is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, attempt, runVersion, resetForm]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  const localIssues = useMemo(
    () => (form && answer ? issueTargets(ruleFormIssues(form, { storeCurrency: answer.store_currency, bandSteps: answer.band_steps })) : NO_ISSUES),
    [form, answer],
  );
  const shown: IssueTargets = useMemo(() => {
    const merge = (a: IssueTargets, b: IssueTargets): IssueTargets => {
      const rows: IssueTargets['rows'] = {};
      for (const src of [a.rows, b.rows]) {
        for (const [i, fields] of Object.entries(src)) {
          const row = (rows[Number(i)] ??= {});
          for (const [field, codes] of Object.entries(fields)) row[field] = [...new Set([...(row[field] ?? []), ...codes])];
        }
      }
      const policy: IssueTargets['policy'] = { ...a.policy };
      for (const [k, codes] of Object.entries(b.policy)) policy[k] = [...new Set([...(policy[k] ?? []), ...codes])];
      return { rows, policy, general: [...new Set([...a.general, ...b.general])] };
    };
    return merge(showIssues ? localIssues : NO_ISSUES, serverIssues);
  }, [showIssues, localIssues, serverIssues]);

  const save = async (confirm: readonly string[]) => {
    if (!form || busy) return;
    setShowIssues(true);
    setError(null);
    setServerIssues(NO_ISSUES);
    if (ruleFormIssues(form, { storeCurrency: answer?.store_currency ?? '', bandSteps: answer?.band_steps ?? {} }).length > 0) return;
    setBusy('save');
    try {
      const saved = await saveRuleSetDraft(token, form, confirm);
      if (!alive.current) return;
      setWarnings(null);
      setSavedAt(Date.now());
      applySavedDraft(saved.draft);
      reload();
    } catch (err) {
      if (!alive.current) return;
      const failure = saveFailure(err);
      if (failure.code === 'PRICE_RULES_CONFIRM_REQUIRED' && failure.warnings.length > 0) {
        setWarnings(failure.warnings);
      } else {
        setWarnings(null);
        if (failure.issues.length > 0) setServerIssues(issueTargets(failure.issues));
        setError(describe(err));
      }
    } finally {
      if (alive.current) setBusy(null);
    }
  };

  /** The form follows the draft the API just stored. */
  const applySavedDraft = (draft: RuleSetView) => {
    if (!draft.rules) return;
    setBase({ set: draft.rules, note: draft.note ?? '', from: 'draft' });
    setForm(ruleSetToForm(draft.rules, draft.note ?? ''));
    setShowIssues(false);
    setServerIssues(NO_ISSUES);
  };

  const discard = async () => {
    if (busy) return;
    setBusy('discard');
    setError(null);
    try {
      await discardRuleSetDraft(token);
      if (!alive.current) return;
      setDiscardOpen(false);
      setSavedAt(null);
      // The form starts again from the applied set (or the defaults): drop the edits too.
      setForm(null);
      setBase(null);
      reload();
    } catch (err) {
      if (alive.current) {
        setError(describe(err));
        setDiscardOpen(false);
      }
    } finally {
      if (alive.current) setBusy(null);
    }
  };

  const useAgain = async (version: number) => {
    if (copying !== null) return;
    setCopying(version);
    setError(null);
    try {
      const copied = await copyRuleSet(token, version);
      if (!alive.current) return;
      applySavedDraft(copied.draft);
      setSavedAt(null);
      reload();
    } catch (err) {
      if (alive.current) setError(describe(err));
    } finally {
      if (alive.current) setCopying(null);
    }
  };

  if (loadError && !answer) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
        <span>{loadError}</span>
        <Button size="sm" variant="outline" className="bg-white" onClick={reload}>
          <RefreshCw />
          {t('retry')}
        </Button>
      </div>
    );
  }
  if (!answer || !form || !base) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const draft = answer.draft;
  const history: RuleSetView[] = [];
  for (const v of [answer.applied, ...answer.history]) if (v && !history.some((h) => h.version === v.version)) history.push(v);
  const fieldsOff = runActive || busy !== null;
  const canSave = !fieldsOff && (dirty || base.from !== 'draft');

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">{t('intro')}</p>

      {answer.unfinished_version !== null && (
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>{t('unfinished', { version: answer.unfinished_version })}</span>
        </div>
      )}
      {answer.applied === null && (
        <div className="rounded-md border bg-zinc-50 px-3 py-2 text-xs text-muted-foreground">{t('neverApplied')}</div>
      )}
      {runActive && <p className="text-xs text-amber-700">{t('runActive')}</p>}

      <PriceRulesCard form={form} onChange={setForm} disabled={fieldsOff} bandSteps={answer.band_steps} issues={shown} />
      <PricePolicyCard policy={form.policy} onChange={(policy) => setForm({ ...form, policy })} disabled={fieldsOff} issues={shown.policy} />

      <Card className="shadow-none">
        <CardContent className="space-y-3 pt-4">
          <p className="text-xs text-muted-foreground">{t(`startFrom.${base.from}`, { version: base.from === 'draft' ? (draft?.version ?? 0) : (answer.applied?.version ?? 0) })}</p>
          {draft?.frozen && <p className="text-xs text-amber-700">{t('frozen')}</p>}
          <div className="space-y-1.5">
            <Label htmlFor="price-note" className="text-xs">{t('note.label')}</Label>
            <Input
              id="price-note"
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value.slice(0, RULE_NOTE_MAX) })}
              placeholder={t('note.placeholder')}
              disabled={fieldsOff}
              className="h-9"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" onClick={() => void save([])} disabled={!canSave}>
              {busy === 'save' ? <Loader2 className="animate-spin" /> : <Save />}
              {t('save')}
            </Button>
            {draft && (
              <Button size="sm" variant="outline" onClick={() => setDiscardOpen(true)} disabled={fieldsOff}>
                <Trash2 />
                {t('discard')}
              </Button>
            )}
            {dirty && <span className="text-xs text-amber-700">{t('unsaved')}</span>}
            {!dirty && savedAt !== null && <span className="text-xs text-emerald-700" role="status">{t('saved')}</span>}
          </div>
          <div aria-live="polite">{error && <p role="alert" className="text-xs text-red-600">{error}</p>}</div>
        </CardContent>
      </Card>

      <RepriceCard token={token} overview={overview} answer={answer} dirty={dirty} onRefresh={onRefresh} onChanged={reload} />

      <PendingPricesTable token={token} runActive={runActive} version={`${runVersion}:${answer.pending_count}`} onChanged={reload} />

      <RuleHistory versions={history} busyVersion={copying} disabled={fieldsOff || dirty} onUseAgain={(v) => void useAgain(v)} />

      <ConfirmDialog
        open={warnings !== null}
        onOpenChange={(open) => {
          if (!open) setWarnings(null);
        }}
        title={t('warning.title')}
        description={t('warning.description')}
        confirmLabel={t('warning.confirm')}
        busy={busy === 'save'}
        onConfirm={() => void save(warnings ?? [])}
      >
        <ul className="space-y-1.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {(warnings ?? []).map((code) => (
            <li key={code}>{tw.has(code) ? tw(code) : tw('UNKNOWN')}</li>
          ))}
        </ul>
      </ConfirmDialog>

      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        title={t('discardConfirm.title')}
        description={t('discardConfirm.description')}
        confirmLabel={t('discard')}
        destructive
        busy={busy === 'discard'}
        onConfirm={() => void discard()}
      />
    </div>
  );
}
