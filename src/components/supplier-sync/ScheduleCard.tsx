'use client';

import { useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { ToggleSwitch } from '@/components/common/ToggleSwitch';
import { useTransientFlag } from '@/lib/useTransientFlag';
import { formatDateTime } from '@/lib/supplierSync';
import {
  CATALOG_PUBLISH_MODES,
  CATALOG_TIME_EARLIEST,
  CATALOG_TIME_LATEST,
  JITTER_MAX,
  JITTER_MIN,
  STALE_AFTER_MAX,
  STALE_AFTER_MIN,
  STOCK_INTERVAL_MAX,
  STOCK_INTERVAL_MIN,
  WEEKDAYS,
  catalogDirty,
  catalogForm,
  catalogIssues,
  stockDirty,
  stockForm,
  stockIssues,
  timezoneChoices,
  toggleDay,
  type CatalogScheduleForm,
  type CatalogSettings,
  type ScheduleIssue,
  type ScheduleItem,
  type StockScheduleForm,
  type StockSettings,
} from '@/lib/supplierSyncOps';
import { saveCatalogSchedule, saveStockSchedule } from '@/lib/supplierSyncOps.api';
import { useSupplierError } from './useSupplierError';

interface CardProps<S> {
  token: string;
  item: ScheduleItem<S> | null;
  /** The platform put this connection on hold: nothing can be switched on. */
  held: boolean;
  onSaved: () => void;
}

/** Short weekday names in the locale, Monday first (ISO 1 to 7). */
function weekdayNames(locale: string): Record<number, string> {
  const out: Record<number, string> = {};
  for (const day of WEEKDAYS) {
    // 2024-01-01 was a Monday.
    const date = new Date(Date.UTC(2024, 0, day));
    try {
      out[day] = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(date);
    } catch {
      out[day] = String(day);
    }
  }
  return out;
}

function ScheduleStatus<S>({ item }: { item: ScheduleItem<S> | null }) {
  const t = useTranslations('supplierSync.schedule');
  const locale = useLocale();
  const { describeCode } = useSupplierError();
  if (!item) return <p className="text-xs text-muted-foreground">{t('notSaved')}</p>;
  const at = (iso: string | null) => formatDateTime(iso, locale) ?? t('never');
  return (
    <div className="space-y-1.5 rounded-lg border bg-zinc-50/60 px-3 py-2.5 text-xs">
      <div className="flex flex-wrap gap-x-6 gap-y-1">
        <span>
          <span className="text-muted-foreground">{t('nextRun')}: </span>
          <span className="font-medium">{item.enabled ? at(item.next_due_at) : t('off')}</span>
        </span>
        <span>
          <span className="text-muted-foreground">{t('lastGood')}: </span>
          <span className="font-medium">{at(item.last_ok_at)}</span>
        </span>
      </div>
      {item.fail_streak > 0 && (
        <p className="flex items-start gap-1.5 text-amber-800">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>
            {t('failing', { count: item.fail_streak })}
            {item.last_error_code ? ` ${describeCode(item.last_error_code)}` : ''}
          </span>
        </p>
      )}
      {item.throttle_level > 0 && <p className="text-muted-foreground">{t('throttled')}</p>}
    </div>
  );
}

function FieldError({ issues, name }: { issues: ScheduleIssue[]; name: ScheduleIssue }) {
  const t = useTranslations('supplierSync.schedule');
  if (!issues.includes(name)) return null;
  return <p className="text-[11px] text-red-600">{t(`issues.${name}`)}</p>;
}

function SaveRow({ busy, disabled, error, saved, onSave }: { busy: boolean; disabled: boolean; error: string | null; saved: boolean; onSave: () => void }) {
  const t = useTranslations('supplierSync.schedule');
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button size="sm" onClick={onSave} disabled={disabled}>
        {busy && <Loader2 className="animate-spin" />}
        {t('save')}
      </Button>
      <div aria-live="polite">
        {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
        {saved && !error && <p className="text-xs font-medium text-emerald-600">{t('saved')}</p>}
      </div>
    </div>
  );
}

/** The nightly import: when it runs, on which days, and whether it publishes what it finds. */
export function CatalogScheduleCard({ token, item, held, onSaved }: CardProps<CatalogSettings>) {
  const t = useTranslations('supplierSync.schedule');
  const tc = useTranslations('supplierSync.schedule.catalog');
  const locale = useLocale();
  const { describe, describeCode } = useSupplierError();
  const stored = useMemo(() => catalogForm(item), [item]);
  const [draft, setDraft] = useState<CatalogScheduleForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, flashSaved] = useTransientFlag();
  const form = draft ?? stored;
  const issues = catalogIssues(form);
  const dirty = catalogDirty(form, stored);
  const names = useMemo(() => weekdayNames(locale), [locale]);
  const zones = useMemo(() => timezoneChoices(form.timezone).map((value) => ({ value, label: value })), [form.timezone]);
  const publishChoices = useMemo(() => CATALOG_PUBLISH_MODES.map((value) => ({ value, label: tc(`publish.${value}`) })), [tc]);
  const blocked = !stored.enabled && !!item?.blocked_by;

  const patch = (next: Partial<CatalogScheduleForm>) => {
    setError(null);
    setDraft({ ...form, ...next });
  };

  const save = async () => {
    if (busy || !dirty || issues.length > 0) return;
    setBusy(true);
    setError(null);
    try {
      await saveCatalogSchedule(token, form);
      setDraft(null);
      flashSaved();
      onSaved();
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">{tc('title')}</CardTitle>
        <p className="text-xs text-muted-foreground">{tc('intro')}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <ScheduleStatus item={item} />
        {blocked && item?.blocked_by && (
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>{describeCode(item.blocked_by)}</span>
          </div>
        )}
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <label htmlFor="schedule-catalog-on" className="block text-sm font-medium">{tc('enabled')}</label>
            <p className="text-xs text-muted-foreground">{tc('enabledHint')}</p>
          </div>
          <ToggleSwitch
            id="schedule-catalog-on"
            checked={form.enabled}
            disabled={busy || (held && !form.enabled) || (blocked && !form.enabled)}
            onChange={(enabled) => patch({ enabled })}
            label={tc('enabled')}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="schedule-catalog-time" className="text-xs">{t('time')}</Label>
            <Input id="schedule-catalog-time" dir="ltr" type="time" min={CATALOG_TIME_EARLIEST} max={CATALOG_TIME_LATEST} value={form.time} onChange={(e) => patch({ time: e.target.value })} className="h-9" />
            <p className="text-[11px] text-muted-foreground">{tc('timeHint', { from: CATALOG_TIME_EARLIEST, to: CATALOG_TIME_LATEST })}</p>
            <FieldError issues={issues} name="timeInvalid" />
            <FieldError issues={issues} name="timeWindow" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="schedule-catalog-zone" className="text-xs">{t('timezone')}</Label>
            <SearchableSelect id="schedule-catalog-zone" options={zones} value={form.timezone} onChange={(timezone) => patch({ timezone })} />
          </div>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-xs font-medium">{tc('days')}</legend>
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map((day) => (
              <Button
                key={day}
                type="button"
                size="sm"
                aria-pressed={form.days.includes(day)}
                variant={form.days.includes(day) ? 'default' : 'outline'}
                disabled={busy}
                onClick={() => patch({ days: toggleDay(form.days, day) })}
              >
                {names[day]}
              </Button>
            ))}
          </div>
          <FieldError issues={issues} name="daysRequired" />
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="schedule-catalog-jitter" className="text-xs">{t('jitter')}</Label>
            <Input id="schedule-catalog-jitter" dir="ltr" inputMode="numeric" value={form.jitter_min} onChange={(e) => patch({ jitter_min: e.target.value.trim() })} aria-invalid={issues.includes('jitterInvalid')} className="h-9" />
            <p className="text-[11px] text-muted-foreground">{t('jitterHint', { min: JITTER_MIN, max: JITTER_MAX })}</p>
            <FieldError issues={issues} name="jitterInvalid" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="schedule-catalog-publish" className="text-xs">{tc('publishLabel')}</Label>
            <SearchableSelect id="schedule-catalog-publish" options={publishChoices} value={form.publish} onChange={(v) => patch({ publish: v as CatalogScheduleForm['publish'] })} />
            <p className="text-[11px] text-muted-foreground">{tc('publishHint')}</p>
          </div>
        </div>

        <SaveRow busy={busy} disabled={busy || !dirty || issues.length > 0} error={error} saved={saved} onSave={() => void save()} />
      </CardContent>
    </Card>
  );
}

/** The stock check: how often, from which hour, and whether the storefront shows the numbers. */
export function StockScheduleCard({ token, item, held, onSaved }: CardProps<StockSettings>) {
  const t = useTranslations('supplierSync.schedule');
  const ts = useTranslations('supplierSync.schedule.stock');
  const { describe, describeCode } = useSupplierError();
  const stored = useMemo(() => stockForm(item), [item]);
  const [draft, setDraft] = useState<StockScheduleForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, flashSaved] = useTransientFlag();
  const form = draft ?? stored;
  const issues = stockIssues(form);
  const dirty = stockDirty(form, stored);
  const zones = useMemo(() => timezoneChoices(form.timezone).map((value) => ({ value, label: value })), [form.timezone]);
  const blocked = !stored.enabled && !!item?.blocked_by;

  const patch = (next: Partial<StockScheduleForm>) => {
    setError(null);
    setDraft({ ...form, ...next });
  };

  const save = async () => {
    if (busy || !dirty || issues.length > 0) return;
    setBusy(true);
    setError(null);
    try {
      await saveStockSchedule(token, form);
      setDraft(null);
      flashSaved();
      onSaved();
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">{ts('title')}</CardTitle>
        <p className="text-xs text-muted-foreground">{ts('intro')}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <ScheduleStatus item={item} />
        {blocked && item?.blocked_by && (
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>{describeCode(item.blocked_by)}</span>
          </div>
        )}
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <label htmlFor="schedule-stock-on" className="block text-sm font-medium">{ts('enabled')}</label>
            <p className="text-xs text-muted-foreground">{ts('overwriteNote')}</p>
          </div>
          <ToggleSwitch
            id="schedule-stock-on"
            checked={form.enabled}
            disabled={busy || (held && !form.enabled) || (blocked && !form.enabled)}
            onChange={(enabled) => patch({ enabled })}
            label={ts('enabled')}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="schedule-stock-interval" className="text-xs">{ts('interval')}</Label>
            <Input id="schedule-stock-interval" dir="ltr" inputMode="numeric" value={form.interval_h} onChange={(e) => patch({ interval_h: e.target.value.trim() })} aria-invalid={issues.includes('intervalInvalid')} className="h-9" />
            <p className="text-[11px] text-muted-foreground">{ts('intervalHint', { min: STOCK_INTERVAL_MIN, max: STOCK_INTERVAL_MAX })}</p>
            <FieldError issues={issues} name="intervalInvalid" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="schedule-stock-time" className="text-xs">{t('time')}</Label>
            <Input id="schedule-stock-time" dir="ltr" type="time" value={form.time} onChange={(e) => patch({ time: e.target.value })} className="h-9" />
            <FieldError issues={issues} name="timeInvalid" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="schedule-stock-jitter" className="text-xs">{t('jitter')}</Label>
            <Input id="schedule-stock-jitter" dir="ltr" inputMode="numeric" value={form.jitter_min} onChange={(e) => patch({ jitter_min: e.target.value.trim() })} aria-invalid={issues.includes('jitterInvalid')} className="h-9" />
            <p className="text-[11px] text-muted-foreground">{t('jitterHint', { min: JITTER_MIN, max: JITTER_MAX })}</p>
            <FieldError issues={issues} name="jitterInvalid" />
          </div>
        </div>

        <div className="space-y-1.5 sm:max-w-md">
          <Label htmlFor="schedule-stock-zone" className="text-xs">{t('timezone')}</Label>
          <SearchableSelect id="schedule-stock-zone" options={zones} value={form.timezone} onChange={(timezone) => patch({ timezone })} />
        </div>

        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <label htmlFor="schedule-stock-publish" className="block text-sm font-medium">{ts('publish')}</label>
            <p className="text-xs text-muted-foreground">{ts('publishHint')}</p>
          </div>
          <ToggleSwitch id="schedule-stock-publish" checked={form.publish} disabled={busy} onChange={(publish) => patch({ publish })} label={ts('publish')} />
        </div>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <label htmlFor="schedule-stock-incoming" className="block text-sm font-medium">{ts('incoming')}</label>
            <p className="text-xs text-muted-foreground">{ts('incomingHint')}</p>
          </div>
          <ToggleSwitch id="schedule-stock-incoming" checked={form.show_incoming} disabled={busy} onChange={(show_incoming) => patch({ show_incoming })} label={ts('incoming')} />
        </div>

        <div className="space-y-1.5 sm:max-w-xs">
          <Label htmlFor="schedule-stock-stale" className="text-xs">{ts('staleAfter')}</Label>
          <Input id="schedule-stock-stale" dir="ltr" inputMode="numeric" value={form.stale_after_h} onChange={(e) => patch({ stale_after_h: e.target.value.trim() })} aria-invalid={issues.includes('staleInvalid')} className="h-9" />
          <p className="text-[11px] text-muted-foreground">{ts('staleHint', { min: STALE_AFTER_MIN, max: STALE_AFTER_MAX })}</p>
          <FieldError issues={issues} name="staleInvalid" />
        </div>

        <SaveRow busy={busy} disabled={busy || !dirty || issues.length > 0} error={error} saved={saved} onSave={() => void save()} />
      </CardContent>
    </Card>
  );
}
