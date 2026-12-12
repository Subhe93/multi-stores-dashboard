'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ToggleSwitch } from '@/components/common/ToggleSwitch';
import { api } from '@/lib/api';
import { useTransientFlag } from '@/lib/useTransientFlag';
import { sanitizeStoreApps, setCachedStoreApps } from '@/lib/useStoreApps';
import {
  normalizeReviewsSettings,
  reviewRequestDelayOptions,
  reviewsSettingsBody,
  type ReviewsSettings,
} from '@/lib/reviews';
import type { MyStoreAppView } from '@/lib/storeApps.registry';
import { useReviewError } from './useReviewError';

/**
 * Settings of the `reviews` app: auto publish, the buyer review-request
 * email (with its delay) and the owner notification email. Each control is
 * saved at once through PUT /stores/my/apps/reviews `{ settings }`, always
 * with all four keys (the API replaces the whole object). The API answers the
 * refreshed app list, which is pushed to the shared cache.
 */
export function ReviewSettingsCard({ app, token }: { app: MyStoreAppView; token: string }) {
  const t = useTranslations('creator.reviews.settings');
  const tToasts = useTranslations('creator.reviews.toasts');
  const describeError = useReviewError();
  const persisted = normalizeReviewsSettings(app.settings);
  // Optimistic settings while a save is in flight; null = show the stored ones.
  const [pending, setPending] = useState<ReviewsSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, flashSaved] = useTransientFlag();
  const current = pending ?? persisted;
  const busy = pending !== null;

  const save = async (patch: Partial<ReviewsSettings>) => {
    if (busy) return;
    const next = reviewsSettingsBody(persisted, patch);
    setPending(next);
    setError(null);
    try {
      const result = await api<MyStoreAppView[]>('/stores/my/apps/reviews', {
        method: 'PUT',
        token,
        body: JSON.stringify({ settings: next }),
      });
      const refreshed = sanitizeStoreApps(result);
      if (refreshed) setCachedStoreApps(refreshed);
      flashSaved();
    } catch (err) {
      setError(describeError(err));
    } finally {
      setPending(null);
    }
  };

  const delayOptions = reviewRequestDelayOptions(current.request_delay_days);

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">{t('title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <label htmlFor="reviews-auto-publish" className="block text-sm font-medium">
              {t('autoPublish')}
            </label>
            <p className="text-xs text-muted-foreground">{t('autoPublishHint')}</p>
          </div>
          <ToggleSwitch
            id="reviews-auto-publish"
            checked={current.auto_publish}
            disabled={busy}
            onChange={(value) => void save({ auto_publish: value })}
            label={t('autoPublish')}
          />
        </div>

        <div className="space-y-2 border-t pt-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <label htmlFor="reviews-request-email" className="block text-sm font-medium">
                {t('requestEmail')}
              </label>
              <p className="text-xs text-muted-foreground">{t('requestEmailHint')}</p>
            </div>
            <ToggleSwitch
              id="reviews-request-email"
              checked={current.request_email}
              disabled={busy}
              onChange={(value) => void save({ request_email: value })}
              label={t('requestEmail')}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="reviews-request-delay" className="text-xs font-medium">
              {t('requestDelay')}
            </label>
            <select
              id="reviews-request-delay"
              className="h-8 rounded-md border bg-background ps-2 pe-7 text-xs disabled:opacity-50"
              value={current.request_delay_days}
              disabled={busy || !current.request_email}
              onChange={(e) => void save({ request_delay_days: Number(e.target.value) })}
            >
              {delayOptions.map((days) => (
                <option key={days} value={days}>
                  {t('requestDelayOption', { days })}
                </option>
              ))}
            </select>
          </div>
          <p className="text-xs text-muted-foreground">{t('requestEmailNote')}</p>
        </div>

        <div className="flex items-start justify-between gap-4 border-t pt-4">
          <div className="min-w-0 space-y-1">
            <label htmlFor="reviews-notify-owner" className="block text-sm font-medium">
              {t('notifyOwner')}
            </label>
            <p className="text-xs text-muted-foreground">{t('notifyOwnerHint')}</p>
          </div>
          <ToggleSwitch
            id="reviews-notify-owner"
            checked={current.notify_owner}
            disabled={busy}
            onChange={(value) => void save({ notify_owner: value })}
            label={t('notifyOwner')}
          />
        </div>

        <p className="rounded-md border border-sky-100 bg-sky-50/60 px-3 py-2 text-xs text-sky-900">{t('policyNote')}</p>
        <div aria-live="polite">
          {error && <p className="text-xs text-red-600">{error}</p>}
          {saved && !error && <p className="text-xs font-medium text-emerald-600">{tToasts('settingsSaved')}</p>}
        </div>
      </CardContent>
    </Card>
  );
}
