'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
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
import { AFFILIATE_NOTE_MAX, bpToPercentText, isCodeRateBp, percentTextToBp } from '@/lib/affiliates';
import { updateAffiliateCode } from '@/lib/affiliates.api';
import { AFFILIATE_LABEL_MAX, type OwnerAffiliateCode, type UpdateAffiliateCodeInput } from '@/lib/affiliates.types';
import { useAffiliateError } from './useAffiliateError';

interface EditCodeDialogProps {
  code: OwnerAffiliateCode | null;
  /** "edit" changes label / rate / note; "end" ends the link for good. */
  mode: 'edit' | 'end';
  token: string;
  onClose: () => void;
  onSaved: (text: string) => void;
}

/**
 * Edit an affiliate code (name, rate for later orders, note) or end it.
 * Ending is final: the code earns nothing on orders after it, and by
 * default the coupon itself is paused too ("Also pause the coupon").
 */
export function EditCodeDialog({ code, mode, token, onClose, onSaved }: EditCodeDialogProps) {
  const t = useTranslations('creator.affiliates');
  const tc = useTranslations('common');
  const describeError = useAffiliateError();
  const [label, setLabel] = useState('');
  const [rate, setRate] = useState('');
  const [note, setNote] = useState('');
  const [disableCoupon, setDisableCoupon] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!code) return;
    setLabel(code.label);
    setRate(bpToPercentText(code.rate_bp));
    setNote(code.note ?? '');
    setDisableCoupon(true);
    setError(null);
  }, [code, mode]);

  const rateBp = percentTextToBp(rate);
  const labelOk = label.trim().length > 0 && label.trim().length <= AFFILIATE_LABEL_MAX;
  const rateOk = isCodeRateBp(rateBp);
  const noteOk = note.trim().length <= AFFILIATE_NOTE_MAX;

  const submit = async () => {
    if (!code || saving) return;
    let body: UpdateAffiliateCodeInput;
    if (mode === 'end') {
      body = { status: 'ENDED', disable_coupon: disableCoupon };
    } else {
      if (!labelOk || !rateOk || !noteOk) return;
      body = {};
      if (label.trim() !== code.label) body.label = label.trim();
      if (rateBp !== code.rate_bp) body.rate_bp = rateBp as number;
      const nextNote = note.trim() || null;
      if (nextNote !== (code.note ?? null)) body.note = nextNote;
      if (Object.keys(body).length === 0) {
        onClose();
        return;
      }
    }
    setSaving(true);
    setError(null);
    try {
      await updateAffiliateCode(token, code.id, body);
      onSaved(mode === 'end' ? t('toasts.codeEnded') : t('toasts.codeSaved'));
    } catch (err) {
      setError(describeError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!code} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{mode === 'end' ? t('end.title') : t('edit.title')}</DialogTitle>
          <DialogDescription>
            {mode === 'end' ? t('end.text', { code: code?.code ?? '' }) : t('edit.description')}
          </DialogDescription>
        </DialogHeader>

        {mode === 'end' ? (
          <label className="flex items-start gap-2 rounded-md border p-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4"
              checked={disableCoupon}
              onChange={(e) => setDisableCoupon(e.target.checked)}
            />
            <span className="space-y-0.5">
              <span className="block font-medium">{t('end.disableCoupon')}</span>
              <span className="block text-xs text-muted-foreground">{t('end.disableCouponHint')}</span>
            </span>
          </label>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="affiliate-edit-label" className="text-xs">
                {t('add.label')}
              </Label>
              <Input
                id="affiliate-edit-label"
                dir="auto"
                maxLength={AFFILIATE_LABEL_MAX}
                value={label}
                aria-invalid={labelOk ? undefined : true}
                onChange={(e) => setLabel(e.target.value)}
              />
              {!labelOk && <p className="text-xs text-red-600">{t('add.issues.labelRequired')}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="affiliate-edit-rate" className="text-xs">
                {t('add.rate')}
              </Label>
              <div className="flex items-center gap-1.5">
                <Input
                  id="affiliate-edit-rate"
                  inputMode="decimal"
                  dir="ltr"
                  className="h-9 w-28"
                  value={rate}
                  aria-invalid={rateOk ? undefined : true}
                  onChange={(e) => setRate(e.target.value)}
                />
                <span className="text-sm text-muted-foreground">%</span>
              </div>
              <p className={`text-xs ${rateOk ? 'text-muted-foreground' : 'text-red-600'}`}>
                {rateOk ? t('edit.rateHint') : t('add.issues.rateRange')}
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="affiliate-edit-note" className="text-xs">
                {t('add.note')}
              </Label>
              <Textarea id="affiliate-edit-note" dir="auto" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
              {!noteOk && <p className="text-xs text-red-600">{t('add.issues.noteTooLong')}</p>}
            </div>
          </div>
        )}

        {error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            {tc('cancel')}
          </Button>
          <Button
            type="button"
            variant={mode === 'end' ? 'destructive' : 'default'}
            disabled={saving || (mode === 'edit' && (!labelOk || !rateOk || !noteOk))}
            onClick={() => void submit()}
          >
            {saving && <Loader2 className="animate-spin" />}
            {mode === 'end' ? t('end.confirm') : tc('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
