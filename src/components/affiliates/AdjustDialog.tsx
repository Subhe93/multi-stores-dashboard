'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { currencyDecimals, formatAffiliateMoney, isReasonValid, parseMoneyInput } from '@/lib/affiliates';
import { adjustCommission } from '@/lib/affiliates.api';
import { AFFILIATE_REASON_MAX } from '@/lib/affiliates.types';
import { useAffiliateError } from './useAffiliateError';

export interface AffiliateChoice {
  value: string;
  label: string;
}

interface AdjustDialogProps {
  open: boolean;
  /** Preselected affiliate (Customer.id); '' lets the owner pick. */
  customerId: string;
  choices: AffiliateChoice[];
  currency: string;
  token: string;
  onClose: () => void;
  onSaved: (text: string) => void;
}

/**
 * Manual adjustment: a positive or negative amount in the store currency
 * with a required reason (e.g. a cash refund or a refund made in the Kustom
 * portal that never reached the platform). It counts as available at once.
 */
export function AdjustDialog({ open, customerId, choices, currency, token, onClose, onSaved }: AdjustDialogProps) {
  const t = useTranslations('creator.affiliates');
  const tc = useTranslations('common');
  const locale = useLocale();
  const describeError = useAffiliateError();
  const decimals = currencyDecimals(currency);
  const [customer, setCustomer] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setCustomer(customerId);
    setAmount('');
    setReason('');
    setTouched(false);
    setError(null);
  }, [open, customerId]);

  const parsed = parseMoneyInput(amount, decimals, true);
  const reasonOk = isReasonValid(reason);
  const ready = !!customer && parsed !== null && reasonOk;

  const submit = async () => {
    setTouched(true);
    if (!ready || saving || parsed === null) return;
    setSaving(true);
    setError(null);
    try {
      await adjustCommission(token, { customer_id: customer, amount: parsed, reason: reason.trim() });
      onSaved(t('toasts.adjusted'));
    } catch (err) {
      setError(describeError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('adjust.title')}</DialogTitle>
          <DialogDescription>{t('adjust.description')}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="affiliate-adjust-customer" className="text-xs">
              {t('adjust.affiliate')}
            </Label>
            <SearchableSelect
              id="affiliate-adjust-customer"
              value={customer}
              onChange={setCustomer}
              placeholder={t('adjust.affiliatePlaceholder')}
              options={choices}
            />
            {touched && !customer && <p className="text-xs text-red-600">{t('add.issues.customerRequired')}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="affiliate-adjust-amount" className="text-xs">
              {t('adjust.amount', { currency })}
            </Label>
            <Input
              id="affiliate-adjust-amount"
              inputMode="decimal"
              dir="ltr"
              className="h-9 w-40"
              value={amount}
              aria-invalid={touched && parsed === null ? true : undefined}
              onChange={(e) => setAmount(e.target.value)}
            />
            <p className={`text-xs ${touched && parsed === null ? 'text-red-600' : 'text-muted-foreground'}`}>
              {touched && parsed === null
                ? t('adjust.amountInvalid')
                : parsed
                  ? t('adjust.amountPreview', { amount: formatAffiliateMoney(parsed, currency, locale) })
                  : t('adjust.amountHint')}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="affiliate-adjust-reason" className="text-xs">
              {t('adjust.reason')}
            </Label>
            <Textarea
              id="affiliate-adjust-reason"
              dir="auto"
              rows={3}
              maxLength={AFFILIATE_REASON_MAX}
              value={reason}
              aria-invalid={touched && !reasonOk ? true : undefined}
              onChange={(e) => setReason(e.target.value)}
            />
            {touched && !reasonOk && <p className="text-xs text-red-600">{t('adjust.reasonRequired')}</p>}
          </div>
        </div>
        {error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            {tc('cancel')}
          </Button>
          <Button type="button" disabled={saving} onClick={() => void submit()}>
            {saving && <Loader2 className="animate-spin" />}
            {t('adjust.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
