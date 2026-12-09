'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  QUOTE_MAX_RESENDS,
  QUOTE_RESEND_TARGETS,
  defaultResendTarget,
  resendBlocker,
  type QuoteDetail,
  type QuoteResendTarget,
} from '@/lib/quoteRequests';
import { QuoteMailBadge } from './QuoteBadges';

interface ResendMailDialogProps {
  open: boolean;
  detail: QuoteDetail;
  onOpenChange: (open: boolean) => void;
  /** Sends the chosen mail; resolves with an error sentence, or null on success. */
  onSend: (target: QuoteResendTarget) => Promise<string | null>;
}

/**
 * "Send again": which mail (to the store, to the customer, or both). A
 * target is not offered once its limit is reached, and the customer of a
 * request marked as spam gets no mail.
 */
export function ResendMailDialog({ open, detail, onOpenChange, onSend }: ResendMailDialogProps) {
  const t = useTranslations('quoteRequests.detail.resendDialog');
  const tm = useTranslations('quoteRequests.detail.mail');
  const tc = useTranslations('common');
  // The owner's pick; until then the first target that may be sent.
  const [picked, setPicked] = useState<QuoteResendTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const target = picked && resendBlocker(detail, picked) === null ? picked : defaultResendTarget(detail);

  const close = (next: boolean) => {
    if (busy) return;
    if (!next) {
      setPicked(null);
      setError(null);
    }
    onOpenChange(next);
  };

  const send = async () => {
    if (!target || busy) return;
    setBusy(true);
    setError(null);
    const failure = await onSend(target);
    setBusy(false);
    if (failure) {
      setError(failure);
      return;
    }
    setPicked(null);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('body', { max: QUOTE_MAX_RESENDS })}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          {(['owner', 'customer'] as const).map((who) => (
            <div key={who} className="space-y-1.5 rounded-md border px-3 py-2.5">
              <p className="text-sm font-medium">{tm(who)}</p>
              <QuoteMailBadge state={detail.mail[who].state} />
              <p className="text-xs text-muted-foreground">{tm('resends', { count: detail.mail[who].resends, max: QUOTE_MAX_RESENDS })}</p>
            </div>
          ))}
        </div>

        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">{t('choose')}</legend>
          {QUOTE_RESEND_TARGETS.map((option) => {
            const blocker = resendBlocker(detail, option);
            const id = `quote-resend-${option}`;
            return (
              <label
                key={option}
                htmlFor={id}
                className={`flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-sm ${
                  blocker ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-zinc-50'
                }`}
              >
                <input
                  id={id}
                  type="radio"
                  name="quote-resend-target"
                  className="mt-1"
                  checked={target === option}
                  disabled={!!blocker || busy}
                  onChange={() => {
                    setPicked(option);
                    setError(null);
                  }}
                />
                <span className="min-w-0 space-y-0.5">
                  <span className="block font-medium">{t(`target.${option}`)}</span>
                  {blocker && <span className="block text-xs text-muted-foreground">{t(`blocked.${blocker}`)}</span>}
                </span>
              </label>
            );
          })}
        </fieldset>

        {!target && <p className="text-xs text-muted-foreground">{t('none')}</p>}
        {error && (
          <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" onClick={() => close(false)} disabled={busy}>
            {tc('cancel')}
          </Button>
          <Button size="sm" onClick={() => void send()} disabled={busy || !target}>
            {busy ? <Loader2 className="animate-spin" /> : <Send />}
            {t('send')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
