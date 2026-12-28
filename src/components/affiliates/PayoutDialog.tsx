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
import {
  AFFILIATE_NOTE_MAX,
  changedTotal,
  formatAffiliateMoney,
  isBalanceChanged,
  isPayoutDate,
  isReferenceValid,
  localToday,
} from '@/lib/affiliates';
import { createPayout } from '@/lib/affiliates.api';
import { AFFILIATE_REFERENCE_MAX } from '@/lib/affiliates.types';
import { useAffiliateError } from './useAffiliateError';

export interface PayoutTarget {
  customerId: string;
  name: string;
  /** The available balance the owner sees (wire text). */
  available: string;
  currency: string;
}

interface PayoutDialogProps {
  target: PayoutTarget | null;
  token: string;
  onClose: () => void;
  onPaid: (text: string) => void;
  /** The balance moved on the server: reload the list. */
  onStale: () => void;
}

/**
 * "Mark as paid": records a payout the store made outside the platform. The
 * amount is always the full available balance (read only); the owner adds
 * the date, a reference and a note. The amount seen is sent as
 * `expected_total`, so a balance that moved meanwhile is refused.
 */
export function PayoutDialog({ target, token, onClose, onPaid, onStale }: PayoutDialogProps) {
  const t = useTranslations('creator.affiliates');
  const tc = useTranslations('common');
  const locale = useLocale();
  const describeError = useAffiliateError();
  const [paidAt, setPaidAt] = useState(localToday());
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [expected, setExpected] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setPaidAt(localToday());
    setReference('');
    setNote('');
    setExpected(target.available);
    setError(null);
  }, [target]);

  const today = localToday();
  const dateOk = isPayoutDate(paidAt, today);
  const referenceOk = isReferenceValid(reference);
  const noteOk = note.trim().length <= AFFILIATE_NOTE_MAX;

  const submit = async () => {
    if (!target || saving || !dateOk || !referenceOk || !noteOk) return;
    setSaving(true);
    setError(null);
    try {
      await createPayout(token, target.customerId, {
        paid_at: paidAt,
        ...(reference.trim() ? { reference: reference.trim() } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
        expected_total: expected,
      });
      onPaid(t('toasts.paid'));
    } catch (err) {
      if (isBalanceChanged(err)) {
        // Show the new amount; the owner confirms again on purpose.
        const fresh = changedTotal(err);
        if (fresh) setExpected(fresh);
        onStale();
      }
      setError(describeError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!target} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('payout.title')}</DialogTitle>
          <DialogDescription>{t('payout.description', { name: target?.name ?? '' })}</DialogDescription>
        </DialogHeader>
        {target && (
          <div className="space-y-4">
            <div className="rounded-lg border bg-zinc-50 px-4 py-3">
              <p className="text-xs text-muted-foreground">{t('payout.amount')}</p>
              <p className="text-lg font-semibold tabular-nums">{formatAffiliateMoney(expected, target.currency, locale)}</p>
              <p className="text-xs text-muted-foreground">{t('payout.amountHint')}</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="affiliate-payout-date" className="text-xs">
                  {t('payout.date')}
                </Label>
                <Input
                  id="affiliate-payout-date"
                  type="date"
                  max={today}
                  value={paidAt}
                  aria-invalid={dateOk ? undefined : true}
                  onChange={(e) => setPaidAt(e.target.value)}
                />
                {!dateOk && <p className="text-xs text-red-600">{t('payout.dateInvalid')}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="affiliate-payout-reference" className="text-xs">
                  {t('payout.reference')}
                </Label>
                <Input
                  id="affiliate-payout-reference"
                  dir="auto"
                  maxLength={AFFILIATE_REFERENCE_MAX}
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">{t('payout.referenceHint')}</p>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="affiliate-payout-note" className="text-xs">
                {t('add.note')}
              </Label>
              <Textarea id="affiliate-payout-note" dir="auto" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
              {!noteOk && <p className="text-xs text-red-600">{t('add.issues.noteTooLong')}</p>}
            </div>
            <p className="text-xs text-muted-foreground">{t('payout.outsideNote')}</p>
          </div>
        )}
        {error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            {tc('cancel')}
          </Button>
          <Button type="button" disabled={saving || !dateOk || !referenceOk || !noteOk} onClick={() => void submit()}>
            {saving && <Loader2 className="animate-spin" />}
            {t('payout.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
