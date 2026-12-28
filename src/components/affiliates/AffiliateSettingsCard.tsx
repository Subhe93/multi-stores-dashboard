'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AppSettingsFooter } from '@/components/apps/AppSettingsFooter';
import { useStoreAppSettingsForm } from '@/components/apps/useStoreAppSettingsForm';
import {
  bpToPercentText,
  isDefaultRateBp,
  normalizeAffiliatesSettings,
  parseHoldDays,
  percentTextToBp,
  prepareAffiliatesSettings,
  sameAffiliatesSettings,
} from '@/lib/affiliates';
import {
  AFFILIATE_HOLD_DAYS_MAX,
  AFFILIATE_HOLD_DAYS_MIN,
  type AffiliateSelfPurchase,
  type AffiliatesSettings,
} from '@/lib/affiliates.types';
import type { MyStoreAppView } from '@/lib/storeApps.registry';

/**
 * Settings of the `affiliates` app: the hold after delivery, what happens
 * when an affiliate buys with their own code, and the rate that pre-fills a
 * new code. Saved as one object (all three keys) through
 * PUT /stores/my/apps/affiliates.
 */
export function AffiliateSettingsCard({ app, token }: { app: MyStoreAppView; token: string }) {
  const t = useTranslations('creator.affiliates');
  const { form, update, saving, dirty, save, error, saved } = useStoreAppSettingsForm<AffiliatesSettings>({
    app,
    token,
    normalize: normalizeAffiliatesSettings,
    same: sameAffiliatesSettings,
    prepare: prepareAffiliatesSettings,
    fallbackError: t('errors.generic'),
  });
  // Text drafts: a half-typed value ("1," / "") is kept on screen while the
  // form holds the last valid number; the save waits until both are valid.
  const [holdText, setHoldText] = useState(() => String(form.hold_days));
  const [rateText, setRateText] = useState(() => bpToPercentText(form.default_rate_bp));
  const holdValid = parseHoldDays(holdText) !== null;
  const rateValid = isDefaultRateBp(percentTextToBp(rateText));

  // Re-seed the drafts when the form is re-seeded from the server.
  useEffect(() => {
    if (parseHoldDays(holdText) !== form.hold_days) setHoldText(String(form.hold_days));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- follow the stored number only
  }, [form.hold_days]);
  useEffect(() => {
    if (percentTextToBp(rateText) !== form.default_rate_bp) setRateText(bpToPercentText(form.default_rate_bp));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- follow the stored number only
  }, [form.default_rate_bp]);

  const onHold = (text: string) => {
    setHoldText(text);
    const days = parseHoldDays(text);
    if (days !== null) update('hold_days', days);
  };
  const onRate = (text: string) => {
    setRateText(text);
    const bp = percentTextToBp(text);
    if (isDefaultRateBp(bp)) update('default_rate_bp', bp);
  };

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">{t('settings.title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="affiliates-hold-days" className="text-xs">
              {t('settings.holdDays')}
            </Label>
            <Input
              id="affiliates-hold-days"
              inputMode="numeric"
              dir="ltr"
              className="h-9 w-28"
              value={holdText}
              aria-invalid={holdValid ? undefined : true}
              onChange={(e) => onHold(e.target.value)}
            />
            <p className={`text-xs ${holdValid ? 'text-muted-foreground' : 'text-red-600'}`}>
              {holdValid
                ? t('settings.holdDaysHint')
                : t('settings.holdDaysInvalid', { min: AFFILIATE_HOLD_DAYS_MIN, max: AFFILIATE_HOLD_DAYS_MAX })}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="affiliates-default-rate" className="text-xs">
              {t('settings.defaultRate')}
            </Label>
            <div className="flex items-center gap-1.5">
              <Input
                id="affiliates-default-rate"
                inputMode="decimal"
                dir="ltr"
                className="h-9 w-28"
                value={rateText}
                aria-invalid={rateValid ? undefined : true}
                onChange={(e) => onRate(e.target.value)}
              />
              <span className="text-sm text-muted-foreground">%</span>
            </div>
            <p className={`text-xs ${rateValid ? 'text-muted-foreground' : 'text-red-600'}`}>
              {rateValid ? t('settings.defaultRateHint') : t('settings.defaultRateInvalid')}
            </p>
          </div>
        </div>
        <div className="space-y-1.5 border-t pt-4">
          <Label htmlFor="affiliates-self-purchase" className="text-xs">
            {t('settings.selfPurchase')}
          </Label>
          <select
            id="affiliates-self-purchase"
            className="h-9 w-full max-w-md rounded-md border bg-background ps-2 pe-7 text-sm"
            value={form.self_purchase}
            onChange={(e) => update('self_purchase', e.target.value as AffiliateSelfPurchase)}
          >
            <option value="void">{t('settings.selfPurchaseVoid')}</option>
            <option value="count">{t('settings.selfPurchaseCount')}</option>
          </select>
          <p className="text-xs text-muted-foreground">{t('settings.selfPurchaseHint')}</p>
        </div>
        <AppSettingsFooter
          error={error}
          saved={saved}
          savedLabel={t('toasts.settingsSaved')}
          saving={saving}
          dirty={dirty && holdValid && rateValid}
          onSave={() => {
            if (holdValid && rateValid) void save();
          }}
        />
      </CardContent>
    </Card>
  );
}
