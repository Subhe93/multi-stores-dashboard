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
import { currencyDecimals, formatAffiliateMoney, isReasonValid, parseMoneyInput } from '@/lib/affiliates';
import { setCommissionStoreAmount, voidCommission } from '@/lib/affiliates.api';
import { AFFILIATE_REASON_MAX, type OwnerCommissionRow } from '@/lib/affiliates.types';
import { useAffiliateError } from './useAffiliateError';

export type CommissionAction = 'void' | 'storeAmount';

interface CommissionActionDialogProps {
  row: OwnerCommissionRow | null;
  action: CommissionAction;
  token: string;
  onClose: () => void;
  onSaved: (text: string) => void;
}

/**
 * One commission line: void it by hand (with a reason; the reconcile then
 * leaves it alone), or enter its amount in the store currency when the
 * exchange rate was missing (the line counts nowhere until then).
 */
export function CommissionActionDialog({ row, action, token, onClose, onSaved }: CommissionActionDialogProps) {
  const t = useTranslations('creator.affiliates');
  const tc = useTranslations('common');
  const locale = useLocale();
  const describeError = useAffiliateError();
  const [reason, setReason] = useState('');
  const [amount, setAmount] = useState('');
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setReason('');
    setAmount('');
    setTouched(false);
    setError(null);
  }, [row, action]);

  const storeCurrency = row?.store_currency ?? '';
  const parsed = row ? parseMoneyInput(amount, currencyDecimals(storeCurrency), false) : null;
  const valid = action === 'void' ? isReasonValid(reason) : parsed !== null;

  const submit = async () => {
    setTouched(true);
    if (!row || saving || !valid) return;
    setSaving(true);
    setError(null);
    try {
      if (action === 'void') {
        await voidCommission(token, row.id, reason.trim());
        onSaved(t('toasts.voided'));
      } else {
        await setCommissionStoreAmount(token, row.id, parsed as string);
        onSaved(t('toasts.storeAmountSaved'));
      }
    } catch (err) {
      setError(describeError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!row} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{action === 'void' ? t('void.title') : t('storeAmount.title')}</DialogTitle>
          <DialogDescription>
            {action === 'void'
              ? t('void.description')
              : t('storeAmount.description', {
                  amount: row ? formatAffiliateMoney(row.amount, row.order_currency, locale) : '',
                  currency: storeCurrency,
                })}
          </DialogDescription>
        </DialogHeader>
        {action === 'void' ? (
          <div className="space-y-1.5">
            <Label htmlFor="affiliate-void-reason" className="text-xs">
              {t('void.reason')}
            </Label>
            <Textarea
              id="affiliate-void-reason"
              dir="auto"
              rows={3}
              maxLength={AFFILIATE_REASON_MAX}
              value={reason}
              aria-invalid={touched && !valid ? true : undefined}
              onChange={(e) => setReason(e.target.value)}
            />
            {touched && !valid && <p className="text-xs text-red-600">{t('adjust.reasonRequired')}</p>}
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="affiliate-store-amount" className="text-xs">
              {t('storeAmount.amount', { currency: storeCurrency })}
            </Label>
            <Input
              id="affiliate-store-amount"
              inputMode="decimal"
              dir="ltr"
              className="h-9 w-40"
              value={amount}
              aria-invalid={touched && !valid ? true : undefined}
              onChange={(e) => setAmount(e.target.value)}
            />
            {touched && !valid && <p className="text-xs text-red-600">{t('storeAmount.invalid')}</p>}
          </div>
        )}
        {error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            {tc('cancel')}
          </Button>
          <Button
            type="button"
            variant={action === 'void' ? 'destructive' : 'default'}
            disabled={saving}
            onClick={() => void submit()}
          >
            {saving && <Loader2 className="animate-spin" />}
            {action === 'void' ? t('void.confirm') : tc('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
