'use client';

import { useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToggleSwitch } from '@/components/common/ToggleSwitch';
import { useTransientFlag } from '@/lib/useTransientFlag';
import { formatCount, settingsFromConnection, type SupplierConnectionView, type SupplierConnectorView } from '@/lib/supplierSync';
import { CALLS_PER_DAY_MAX, CALLS_PER_DAY_MIN, limitsDirty, limitsForm, limitsInvalid, type LimitsForm } from '@/lib/supplierSyncOps';
import { saveSupplierLimits } from '@/lib/supplierSyncOps.api';
import { useSupplierError } from './useSupplierError';

interface LimitsCardProps {
  token: string;
  connector: SupplierConnectorView;
  connection: SupplierConnectionView | null;
  /** Calls used in the last 24 h and the cap, when the schedule route sent them. */
  calls: { used: number; cap: number } | null;
  onChange: (connection: SupplierConnectionView) => void;
}

/**
 * The failure mail switch and the daily supplier call cap. The mail goes to
 * the store's notification address when a scheduled run fails; the platform
 * team always gets its own copy.
 */
export function LimitsCard({ token, connector, connection, calls, onChange }: LimitsCardProps) {
  const t = useTranslations('supplierSync.limits');
  const locale = useLocale();
  const { describe } = useSupplierError();
  const stored = useMemo(() => limitsForm(connection?.config), [connection]);
  const [draft, setDraft] = useState<LimitsForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, flashSaved] = useTransientFlag();
  const form = draft ?? stored;
  const invalid = limitsInvalid(form);
  const dirty = limitsDirty(form, stored);

  const patch = (next: Partial<LimitsForm>) => {
    setError(null);
    setDraft({ ...form, ...next });
  };

  const save = async () => {
    if (busy || !dirty || invalid || !connection) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await saveSupplierLimits(token, connector.key, settingsFromConnection(connection, connector), form));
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
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <label htmlFor="limits-failure-mail" className="block text-sm font-medium">{t('failureMail')}</label>
            <p className="text-xs text-muted-foreground">{t('failureMailHint')}</p>
          </div>
          <ToggleSwitch id="limits-failure-mail" checked={form.failure_mail} disabled={busy || !connection} onChange={(failure_mail) => patch({ failure_mail })} label={t('failureMail')} />
        </div>

        <div className="space-y-1.5 sm:max-w-xs">
          <Label htmlFor="limits-calls" className="text-xs">{t('callsPerDay')}</Label>
          <Input id="limits-calls" dir="ltr" inputMode="numeric" value={form.calls_per_day} disabled={!connection} onChange={(e) => patch({ calls_per_day: e.target.value.trim() })} aria-invalid={invalid} className="h-9" />
          <p className={`text-[11px] ${invalid ? 'text-red-600' : 'text-muted-foreground'}`}>
            {invalid ? t('callsInvalid', { min: CALLS_PER_DAY_MIN, max: CALLS_PER_DAY_MAX }) : t('callsHint', { min: CALLS_PER_DAY_MIN, max: CALLS_PER_DAY_MAX })}
          </p>
          {calls && <p className="text-[11px] text-muted-foreground">{t('callsUsed', { used: formatCount(calls.used, locale), cap: formatCount(calls.cap, locale) })}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" onClick={() => void save()} disabled={busy || !dirty || invalid || !connection}>
            {busy && <Loader2 className="animate-spin" />}
            {t('save')}
          </Button>
          <div aria-live="polite">
            {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
            {saved && !error && <p className="text-xs font-medium text-emerald-600">{t('saved')}</p>}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
