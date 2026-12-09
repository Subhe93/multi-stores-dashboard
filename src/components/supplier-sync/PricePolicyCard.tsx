'use client';

import { useTranslations } from 'next-intl';
import { Lock } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToggleSwitch } from '@/components/common/ToggleSwitch';
import {
  MANUAL_PRICE_MODES,
  UPDATE_MODES,
  type IssueTargets,
  type PolicyForm,
} from '@/lib/supplierSyncPrices';

/** A row of choice buttons (a small fixed list, so no search box). */
export function PriceChoice<T extends string>({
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

interface PricePolicyCardProps {
  policy: PolicyForm;
  onChange: (policy: PolicyForm) => void;
  disabled: boolean;
  issues: IssueTargets['policy'];
}

/**
 * The policy of a rule set: when a supplier-side change waits for approval,
 * what happens to a price the owner typed by hand, and the fixed rule for a
 * variant without a price (it is hidden, never shown as 0).
 */
export function PricePolicyCard({ policy, onChange, disabled, issues }: PricePolicyCardProps) {
  const t = useTranslations('supplierSync.prices.policy');
  const ti = useTranslations('supplierSync.prices.ruleIssue');
  const patch = (next: Partial<PolicyForm>) => onChange({ ...policy, ...next });
  const holdIssue = issues.hold_pct?.[0];
  const reminderIssue = issues.fx_reminder_days?.[0];

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">{t('title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <p className="text-sm text-muted-foreground">{t('intro')}</p>

        <div className="space-y-1.5">
          <Label htmlFor="price-hold-pct" className="text-xs">{t('hold.label')}</Label>
          <div className="flex items-center gap-2">
            <Input
              id="price-hold-pct"
              dir="ltr"
              inputMode="numeric"
              value={policy.hold_pct}
              onChange={(e) => patch({ hold_pct: e.target.value.replace(/[^\d]/g, '').slice(0, 3) })}
              aria-invalid={!!holdIssue}
              disabled={disabled}
              className="h-9 w-24"
            />
            <span className="text-sm text-muted-foreground">%</span>
          </div>
          <p className={`text-[11px] ${holdIssue ? 'text-red-600' : 'text-muted-foreground'}`}>
            {holdIssue ? ti('HOLD_PCT') : t('hold.hint')}
          </p>
        </div>

        <PriceChoice
          label={t('manual.label')}
          values={MANUAL_PRICE_MODES}
          value={policy.manual_prices}
          text={(v) => t(`manual.${v}`)}
          disabled={disabled}
          onChange={(manual_prices) => patch({ manual_prices })}
        />
        <p className="-mt-2 text-[11px] text-muted-foreground">{t(`manual.hint.${policy.manual_prices}`)}</p>

        <PriceChoice
          label={t('update.label')}
          values={UPDATE_MODES}
          value={policy.update_mode}
          text={(v) => t(`update.${v}`)}
          disabled={disabled}
          onChange={(update_mode) => patch({ update_mode })}
        />
        <p className="-mt-2 text-[11px] text-muted-foreground">{t(`update.hint.${policy.update_mode}`)}</p>

        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <label htmlFor="price-below-cost" className="block text-sm font-medium">{t('belowCost.label')}</label>
            <p className="text-xs text-muted-foreground">{t('belowCost.hint')}</p>
          </div>
          <ToggleSwitch
            id="price-below-cost"
            checked={policy.allow_below_cost}
            onChange={(allow_below_cost) => patch({ allow_below_cost })}
            disabled={disabled}
            label={t('belowCost.label')}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="price-fx-reminder" className="text-xs">{t('reminder.label')}</Label>
          <div className="flex items-center gap-2">
            <Input
              id="price-fx-reminder"
              dir="ltr"
              inputMode="numeric"
              value={policy.fx_reminder_days}
              onChange={(e) => patch({ fx_reminder_days: e.target.value.replace(/[^\d]/g, '').slice(0, 3) })}
              aria-invalid={!!reminderIssue}
              disabled={disabled}
              className="h-9 w-24"
            />
            <span className="text-sm text-muted-foreground">{t('reminder.unit')}</span>
          </div>
          <p className={`text-[11px] ${reminderIssue ? 'text-red-600' : 'text-muted-foreground'}`}>
            {reminderIssue ? ti('FX_REMINDER_DAYS') : t('reminder.hint')}
          </p>
        </div>

        <div className="flex items-start gap-2 rounded-md border bg-zinc-50 px-3 py-2 text-xs">
          <Lock className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>
            <span className="font-medium">{t('zero.label')}: </span>
            {t('zero.value')}
            <span className="block text-muted-foreground">{t('zero.hint')}</span>
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
