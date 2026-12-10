'use client';

import { useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, Loader2, ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { RowCheckbox } from '@/components/common/RowCheckbox';
import { useTransientFlag } from '@/lib/useTransientFlag';
import { formatDateTime } from '@/lib/supplierSync';
import {
  GALLERY_CAP_MAX,
  GALLERY_CAP_MIN,
  MEDIA_DAILY_MB_MAX,
  MEDIA_DAILY_MB_MIN,
  MEDIA_MODES,
  MEDIA_PAUSE_MAX,
  MEDIA_PAUSE_MIN,
  MEDIA_PERMISSION_ALLOWS,
  MEDIA_PERMISSION_REFERENCE_MAX,
  MEDIA_QUOTA_MB_MIN,
  MEDIA_QUOTA_MB_OWNER_MAX,
  MEDIA_RECHECK_MAX,
  mediaSettingsBody,
  mediaSettingsForm,
  mediaSettingsIssues,
  modeAllowed,
  permissionFormValid,
  type MediaMode,
  type MediaSettingsForm,
  type MediaSummary,
  type PermissionForm,
} from '@/lib/supplierSyncOps';
import { removeMediaPermission, saveMediaMode, saveMediaPermission, saveMediaSettings } from '@/lib/supplierSyncOps.api';
import { useSupplierError } from './useSupplierError';

interface MediaSettingsCardProps {
  token: string;
  summary: MediaSummary;
  /** A run is queued or running: the API refuses a change now, so the card does not offer one. */
  runActive: boolean;
  onSaved: (summary: MediaSummary) => void;
}

/**
 * How the product pictures reach the store: off (the supplier's pictures are
 * not used), link (shown from the supplier's own address) or copy (stored in
 * the store's own storage). Link and copy need the owner's record that the
 * supplier gave written permission; the record is dated and kept.
 */
export function MediaSettingsCard({ token, summary, runActive, onSaved }: MediaSettingsCardProps) {
  const t = useTranslations('supplierSync.media');
  const tp = useTranslations('supplierSync.media.permission');
  const locale = useLocale();
  const { describe } = useSupplierError();
  const [busy, setBusy] = useState<'mode' | 'permission' | 'settings' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [form, setForm] = useState<PermissionForm>({ allows: 'link', reference: '', confirm: false });
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [draft, setDraft] = useState<MediaSettingsForm | null>(null);
  const [saved, flashSaved] = useTransientFlag();

  const stored = useMemo(() => mediaSettingsForm(summary.settings), [summary.settings]);
  const values = draft ?? stored;
  const issues = mediaSettingsIssues(values);
  const dirty = Object.keys(mediaSettingsBody(values, summary.settings)).length > 0;
  const permission = summary.permission;

  const changeMode = async (mode: MediaMode) => {
    if (busy || runActive || mode === summary.mode) return;
    setBusy('mode');
    setError(null);
    try {
      onSaved(await saveMediaMode(token, mode));
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(null);
    }
  };

  const savePermission = async () => {
    if (busy || !permissionFormValid(form)) return;
    setBusy('permission');
    setDialogError(null);
    try {
      onSaved(await saveMediaPermission(token, form));
      setDialogOpen(false);
      setForm({ allows: 'link', reference: '', confirm: false });
    } catch (err) {
      setDialogError(describe(err));
    } finally {
      setBusy(null);
    }
  };

  const removePermission = async () => {
    if (busy) return;
    setBusy('permission');
    setError(null);
    try {
      onSaved(await removeMediaPermission(token));
      setRemoveOpen(false);
    } catch (err) {
      setError(describe(err));
      setRemoveOpen(false);
    } finally {
      setBusy(null);
    }
  };

  const saveValues = async () => {
    if (busy || !dirty || issues.length > 0) return;
    setBusy('settings');
    setError(null);
    try {
      onSaved(await saveMediaSettings(token, values, summary.settings));
      setDraft(null);
      flashSaved();
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(null);
    }
  };

  const patch = (next: Partial<MediaSettingsForm>) => {
    setError(null);
    setDraft({ ...values, ...next });
  };

  const number = (id: string, key: keyof MediaSettingsForm, label: string, hint: string, bad: boolean) => (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs">{label}</Label>
      <Input id={id} dir="ltr" inputMode="numeric" value={values[key]} disabled={busy !== null || runActive} onChange={(e) => patch({ [key]: e.target.value.trim() })} aria-invalid={bad} className="h-9" />
      <p className={`text-[11px] ${bad ? 'text-red-600' : 'text-muted-foreground'}`}>{hint}</p>
    </div>
  );

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">{t('mode.title')}</CardTitle>
        <p className="text-xs text-muted-foreground">{t('mode.intro')}</p>
      </CardHeader>
      <CardContent className="space-y-5">
        <div role="radiogroup" aria-label={t('mode.title')} className="grid gap-2 sm:grid-cols-3">
          {MEDIA_MODES.map((mode) => {
            const allowed = modeAllowed(mode, permission);
            const selected = summary.mode === mode;
            return (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={busy !== null || runActive || (!allowed && !selected)}
                onClick={() => void changeMode(mode)}
                className={`rounded-lg border p-3 text-start text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${selected ? 'border-primary bg-primary/5' : 'bg-white hover:bg-zinc-50'}`}
              >
                <span className="block text-sm font-semibold">{t(`mode.${mode}.label`)}</span>
                <span className="mt-1 block text-muted-foreground">{t(`mode.${mode}.text`)}</span>
              </button>
            );
          })}
        </div>
        {runActive && <p className="text-xs text-muted-foreground">{t('mode.runActive')}</p>}

        {!summary.hosts_verified && (
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>{t('hostsUnverified')}</span>
          </div>
        )}

        <div className="space-y-2 rounded-lg border bg-zinc-50/60 p-3">
          <div className="flex items-start gap-2">
            <ShieldCheck className={`mt-0.5 size-4 shrink-0 ${permission ? 'text-emerald-600' : 'text-muted-foreground'}`} aria-hidden="true" />
            <div className="min-w-0 space-y-0.5 text-xs">
              <p className="text-sm font-medium">{tp('title')}</p>
              {permission ? (
                <>
                  <p>{tp(`allows.${permission.allows}`)}</p>
                  <p className="text-muted-foreground">{tp('reference', { text: permission.reference })}</p>
                  <p className="text-muted-foreground">{tp('confirmedAt', { date: formatDateTime(permission.confirmed_at, locale) ?? '–' })}</p>
                </>
              ) : (
                <p className="text-muted-foreground">{tp('none')}</p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" className="bg-white" disabled={busy !== null || runActive} onClick={() => { setDialogError(null); setDialogOpen(true); }}>
              {permission ? tp('replace') : tp('confirmButton')}
            </Button>
            {permission && (
              <Button size="sm" variant="outline" className="bg-white" disabled={busy !== null || runActive || summary.mode !== 'off'} onClick={() => setRemoveOpen(true)}>
                {tp('remove')}
              </Button>
            )}
          </div>
          {permission && summary.mode !== 'off' && <p className="text-[11px] text-muted-foreground">{tp('removeNeedsOff')}</p>}
        </div>

        <details className="rounded-lg border bg-zinc-50/60 px-4 py-3">
          <summary className="cursor-pointer text-xs font-medium">{t('limits.title')}</summary>
          <div className="mt-3 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {number('media-gallery-cap', 'gallery_cap', t('limits.galleryCap'), t('limits.galleryCapHint', { min: GALLERY_CAP_MIN, max: GALLERY_CAP_MAX }), issues.includes('galleryCap'))}
              {number('media-pause', 'pause_ms', t('limits.pause'), t('limits.pauseHint', { min: MEDIA_PAUSE_MIN, max: MEDIA_PAUSE_MAX }), issues.includes('pause'))}
              {number('media-daily', 'daily_mb', t('limits.daily'), t('limits.dailyHint', { min: MEDIA_DAILY_MB_MIN, max: MEDIA_DAILY_MB_MAX }), issues.includes('daily'))}
              {number('media-quota', 'quota_mb', t('limits.quota'), t('limits.quotaHint', { min: MEDIA_QUOTA_MB_MIN, max: MEDIA_QUOTA_MB_OWNER_MAX }), issues.includes('quota'))}
              {number('media-recheck', 'recheck_days', t('limits.recheck'), t('limits.recheckHint', { max: MEDIA_RECHECK_MAX }), issues.includes('recheck'))}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm" onClick={() => void saveValues()} disabled={busy !== null || runActive || !dirty || issues.length > 0}>
                {busy === 'settings' && <Loader2 className="animate-spin" />}
                {t('limits.save')}
              </Button>
              <div aria-live="polite">{saved && !error && <p className="text-xs font-medium text-emerald-600">{t('limits.saved')}</p>}</div>
            </div>
          </div>
        </details>

        {error && (
          <p role="alert" className="text-xs text-red-600">
            {error}
          </p>
        )}
      </CardContent>

      <Dialog open={dialogOpen} onOpenChange={(open) => { if (busy === null) setDialogOpen(open); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{tp('dialog.title')}</DialogTitle>
            <DialogDescription>{tp('dialog.description')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div role="radiogroup" aria-label={tp('dialog.allowsLabel')} className="grid gap-2 sm:grid-cols-2">
              {MEDIA_PERMISSION_ALLOWS.map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={form.allows === value}
                  onClick={() => setForm({ ...form, allows: value })}
                  className={`rounded-lg border p-3 text-start text-xs ${form.allows === value ? 'border-primary bg-primary/5' : 'bg-white hover:bg-zinc-50'}`}
                >
                  <span className="block text-sm font-semibold">{tp(`dialog.${value}.label`)}</span>
                  <span className="mt-1 block text-muted-foreground">{tp(`dialog.${value}.text`)}</span>
                </button>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="media-permission-reference" className="text-xs">{tp('dialog.reference')}</Label>
              <Input id="media-permission-reference" maxLength={MEDIA_PERMISSION_REFERENCE_MAX} value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} className="h-9" />
              <p className="text-[11px] text-muted-foreground">{tp('dialog.referenceHint')}</p>
            </div>
            <label className="flex cursor-pointer items-start gap-2 text-xs">
              <RowCheckbox checked={form.confirm} onChange={() => setForm({ ...form, confirm: !form.confirm })} aria-label={tp('dialog.statement')} className="mt-0.5" />
              <span className="font-medium">{tp('dialog.statement')}</span>
            </label>
            {dialogError && <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{dialogError}</p>}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setDialogOpen(false)} disabled={busy !== null}>
              {tp('dialog.cancel')}
            </Button>
            <Button size="sm" onClick={() => void savePermission()} disabled={busy !== null || !permissionFormValid(form)}>
              {busy === 'permission' && <Loader2 className="animate-spin" />}
              {tp('dialog.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={removeOpen}
        onOpenChange={setRemoveOpen}
        title={tp('removeConfirm.title')}
        description={tp('removeConfirm.description')}
        confirmLabel={tp('removeConfirm.confirm')}
        destructive
        busy={busy === 'permission'}
        onConfirm={() => void removePermission()}
      />
    </Card>
  );
}
