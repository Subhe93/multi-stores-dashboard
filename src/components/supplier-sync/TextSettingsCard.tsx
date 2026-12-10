'use client';

import { useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Loader2, RefreshCw } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { ToggleSwitch } from '@/components/common/ToggleSwitch';
import { useTransientFlag } from '@/lib/useTransientFlag';
import { formatCount, languageLabel, isRunActive, type SupplierOverview } from '@/lib/supplierSync';
import { UNTRANSLATED_POLICIES, textDirty, textIssue, type TextSettingsData } from '@/lib/supplierSyncOps';
import { getTextSettings, saveTextSettings } from '@/lib/supplierSyncOps.api';
import { useOpsData } from './useOpsData';
import { useSupplierError } from './useSupplierError';

interface TextSettingsCardProps {
  token: string;
  overview: SupplierOverview;
}

/**
 * Which supplier language is written into the store. The supplier answers in
 * Swedish and English: the Swedish text is used as it is, and the English text
 * only fills in what the Swedish text lacks. Nothing is translated by machine.
 */
export function TextSettingsCard({ token, overview }: TextSettingsCardProps) {
  const t = useTranslations('supplierSync.text');
  const tc = useTranslations('common');
  const locale = useLocale();
  const { describe } = useSupplierError();
  const loaded = useOpsData(() => getTextSettings(token), '');
  const [draft, setDraft] = useState<TextSettingsData | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, flashSaved] = useTransientFlag();

  const data = loaded.data;
  const form = draft ?? data?.settings ?? null;
  const dirty = !!form && !!data && textDirty(form, data.settings);
  const issue = form ? textIssue(form) : null;
  const runActive = isRunActive(overview.active_run);
  const langs = useMemo(() => {
    const set = new Set<string>(data?.source_langs ?? []);
    if (form) {
      set.add(form.target_lang);
      set.add(form.source_lang);
    }
    return [...set].map((value) => ({ value, label: languageLabel(value, locale) }));
  }, [data, form, locale]);
  const policyChoices = useMemo(() => UNTRANSLATED_POLICIES.map((value) => ({ value, label: t(`policy.${value}`) })), [t]);

  const patch = (next: Partial<TextSettingsData>) => {
    if (!form) return;
    setError(null);
    setDraft({ ...form, ...next });
  };

  const save = async () => {
    if (!form || busy || !dirty || issue) return;
    setBusy(true);
    setError(null);
    try {
      loaded.setData(await saveTextSettings(token, form));
      setDraft(null);
      flashSaved();
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">{t('title')}</CardTitle>
        <p className="text-xs text-muted-foreground">{t('intro')}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        {!!loaded.error && !data && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            <span>{describe(loaded.error)}</span>
            <Button size="sm" variant="outline" className="bg-white" onClick={loaded.reload}>
              <RefreshCw />
              {tc('retry')}
            </Button>
          </div>
        )}
        {loaded.loading && !data && (
          <div className="flex justify-center py-4">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        )}
        {data && form && (
          <>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <label htmlFor="text-enabled" className="block text-sm font-medium">{t('enabled')}</label>
                <p className="text-xs text-muted-foreground">{t('enabledHint')}</p>
              </div>
              <ToggleSwitch id="text-enabled" checked={form.enabled} disabled={busy || runActive} onChange={(enabled) => patch({ enabled })} label={t('enabled')} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="text-target" className="text-xs">{t('target')}</Label>
                <SearchableSelect id="text-target" options={langs} value={form.target_lang} onChange={(target_lang) => patch({ target_lang })} />
                <p className="text-[11px] text-muted-foreground">{t('targetHint')}</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="text-source" className="text-xs">{t('source')}</Label>
                <SearchableSelect id="text-source" options={langs} value={form.source_lang} onChange={(source_lang) => patch({ source_lang })} />
                <p className="text-[11px] text-muted-foreground">{t('sourceHint')}</p>
              </div>
            </div>
            {issue && <p className="text-[11px] text-red-600">{t(`issues.${issue}`)}</p>}

            <div className="space-y-1.5 sm:max-w-md">
              <Label htmlFor="text-policy" className="text-xs">{t('policyLabel')}</Label>
              <SearchableSelect id="text-policy" options={policyChoices} value={form.untranslated} onChange={(v) => patch({ untranslated: v as TextSettingsData['untranslated'] })} />
              <p className="text-[11px] text-muted-foreground">{t('policyHint')}</p>
            </div>

            {runActive && <p className="text-xs text-muted-foreground">{t('runActive')}</p>}

            {data.last && (
              <p className="text-xs text-muted-foreground">
                {t('last', {
                  complete: formatCount(data.last.complete, locale),
                  held: formatCount(data.last.held, locale),
                  untranslated: formatCount(data.last.untranslated, locale),
                })}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm" onClick={() => void save()} disabled={busy || runActive || !dirty || !!issue}>
                {busy && <Loader2 className="animate-spin" />}
                {t('save')}
              </Button>
              <div aria-live="polite">
                {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
                {saved && !error && <p className="text-xs font-medium text-emerald-600">{t('saved')}</p>}
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
