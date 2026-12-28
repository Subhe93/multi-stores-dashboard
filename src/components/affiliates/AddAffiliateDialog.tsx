'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { AlertTriangle, Check, CheckCircle2, Copy, Loader2, UserPlus, XCircle } from 'lucide-react';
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
import { NewCustomerDialog } from '@/components/customers/NewCustomerDialog';
import { api } from '@/lib/api';
import { customerName, normalizeCustomerDetail } from '@/lib/customers';
import { getCustomer, listCustomers } from '@/lib/customers.api';
import {
  COUPON_LINK_SETTINGS_HREF,
  addAffiliateIssues,
  affiliateShareLink,
  codeShapeIssue,
  createAffiliateBody,
  currencyDecimals,
  emptyAddAffiliateForm,
  normalizeAffiliateCode,
  suggestCode,
  type AddAffiliateField,
  type AddAffiliateForm,
  type AddAffiliateIssue,
} from '@/lib/affiliates';
import { checkCodeAvailable, createAffiliateCode } from '@/lib/affiliates.api';
import { AFFILIATE_CODE_MAX, AFFILIATE_LABEL_MAX, type OwnerAffiliateCode, type OwnerAffiliateListResponse } from '@/lib/affiliates.types';
import { useStorefrontUrl } from '@/lib/useStorefrontUrl';
import { cn } from '@/lib/utils';
import { useAffiliateError } from './useAffiliateError';

interface Option {
  value: string;
  label: string;
  description?: string;
}

interface PromotionRow {
  id: string;
  type?: string;
  level?: string;
  coupon_code?: string | null;
  status?: string;
}

type Availability =
  | { code: string; state: 'checking' }
  | { code: string; state: 'available' }
  | { code: string; state: 'taken' | 'invalid' }
  | { code: string; state: 'error' };

interface AddAffiliateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  token: string;
  list: OwnerAffiliateListResponse;
  /** Promotions that already have a link (never offered again). */
  linkedPromotionIds: ReadonlySet<string>;
  onCreated: () => void;
}

/**
 * "Add affiliate": pick a customer of the store (or create one), name the
 * affiliate, give them a new coupon code (live availability check, buyer
 * discount 0 allowed, percent or amount) or link an existing coupon, and set
 * the commission rate (pre-filled with the store default). After saving it
 * shows the share link to hand out.
 */
export function AddAffiliateDialog({ open, onOpenChange, token, list, linkedPromotionIds, onCreated }: AddAffiliateDialogProps) {
  const t = useTranslations('creator.affiliates');
  const tc = useTranslations('common');
  const describeError = useAffiliateError();
  const { baseUrl } = useStorefrontUrl();
  const decimals = currencyDecimals(list.currency);

  const [form, setForm] = useState<AddAffiliateForm>(() => emptyAddAffiliateForm(list.settings));
  const [issues, setIssues] = useState<AddAffiliateIssue[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<OwnerAffiliateCode | null>(null);
  const [copied, setCopied] = useState(false);
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  // The owner typed the label or code: suggestions from the customer stop.
  const labelTouched = useRef(false);
  const codeTouched = useRef(false);

  useEffect(() => {
    if (!open) return;
    setForm(emptyAddAffiliateForm(list.settings));
    setIssues([]);
    setError(null);
    setCreated(null);
    setCopied(false);
    labelTouched.current = false;
    codeTouched.current = false;
    // Seed once per opening; later list reloads keep the owner's input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = <K extends keyof AddAffiliateForm>(key: K, value: AddAffiliateForm[K]) => {
    setIssues([]);
    setError(null);
    setForm((f) => ({ ...f, [key]: value }));
  };
  const issueOf = (field: AddAffiliateField) => issues.find((i) => i.field === field);

  // ── Customer picker (remote search over the store's customers) ─────────
  const [customerQuery, setCustomerQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [customerOptions, setCustomerOptions] = useState<{ key: string; options: Option[] }>({ key: '', options: [] });
  const [pickedCustomer, setPickedCustomer] = useState<Option | null>(null);

  useEffect(() => {
    const h = setTimeout(() => setDebouncedQuery(customerQuery.trim()), 300);
    return () => clearTimeout(h);
  }, [customerQuery]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const sp = new URLSearchParams({ page: '1', limit: '20' });
    if (debouncedQuery) sp.set('search', debouncedQuery);
    listCustomers(token, 'creator', `?${sp.toString()}`)
      .then((res) => {
        if (cancelled) return;
        const options = (res?.data ?? []).map((c) => ({ value: c.id, label: customerName(c) || c.email, description: c.email }));
        setCustomerOptions({ key: debouncedQuery, options });
      })
      .catch(() => {
        if (!cancelled) setCustomerOptions({ key: debouncedQuery, options: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [open, token, debouncedQuery]);

  const shownCustomerOptions = useMemo(() => {
    const options = customerOptions.options;
    if (pickedCustomer && !options.some((o) => o.value === pickedCustomer.value)) return [pickedCustomer, ...options];
    return options;
  }, [customerOptions.options, pickedCustomer]);

  const pickCustomer = (option: Option | null) => {
    setPickedCustomer(option);
    set('customer_id', option?.value ?? '');
    if (!option) return;
    const name = option.label;
    if (!labelTouched.current) setForm((f) => ({ ...f, label: name.slice(0, AFFILIATE_LABEL_MAX) }));
    if (!codeTouched.current) setForm((f) => ({ ...f, code: suggestCode(name) }));
  };

  const onCustomerCreated = async (customerId: string | null) => {
    setNewCustomerOpen(false);
    if (!customerId) return;
    try {
      const detail = normalizeCustomerDetail(await getCustomer(token, 'creator', customerId));
      const label = customerName(detail) || detail.email || customerId;
      pickCustomer({ value: customerId, label, description: detail.email });
    } catch {
      pickCustomer({ value: customerId, label: customerId });
    }
  };

  // ── Live code availability ─────────────────────────────────────────────
  const code = normalizeAffiliateCode(form.code);
  const [availability, setAvailability] = useState<Availability | null>(null);
  useEffect(() => {
    if (!open || form.source !== 'new' || codeShapeIssue(code)) {
      setAvailability(null);
      return;
    }
    const controller = new AbortController();
    setAvailability({ code, state: 'checking' });
    const h = setTimeout(() => {
      checkCodeAvailable(token, code, controller.signal)
        .then((res) => {
          if (controller.signal.aborted) return;
          if (res?.available) setAvailability({ code, state: 'available' });
          else setAvailability({ code, state: res?.reason === 'TAKEN' ? 'taken' : 'invalid' });
        })
        .catch(() => {
          if (!controller.signal.aborted) setAvailability({ code, state: 'error' });
        });
    }, 350);
    return () => {
      clearTimeout(h);
      controller.abort();
    };
  }, [open, token, code, form.source]);
  const codeTaken = availability?.code === code && (availability.state === 'taken' || availability.state === 'invalid');

  // ── Existing coupons (store's own COUPON promotions without a link) ────
  const [coupons, setCoupons] = useState<Option[] | null>(null);
  useEffect(() => {
    if (!open || form.source !== 'existing' || coupons) return;
    let cancelled = false;
    api<{ data?: PromotionRow[] }>('/promotions?page=1&limit=100', { token })
      .then((res) => {
        if (cancelled) return;
        const rows = (res?.data ?? []).filter(
          (p) => p.type === 'COUPON' && p.level !== 'PROVIDER_TO_CREATOR' && p.coupon_code && !linkedPromotionIds.has(p.id),
        );
        setCoupons(rows.map((p) => ({ value: p.id, label: p.coupon_code as string, description: p.status })));
      })
      .catch(() => {
        if (!cancelled) setCoupons([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, token, form.source, coupons, linkedPromotionIds]);

  // ── Submit ─────────────────────────────────────────────────────────────
  const submit = async () => {
    if (saving) return;
    const found = addAffiliateIssues(form, decimals);
    if (form.source === 'new' && codeTaken && !found.some((i) => i.field === 'code')) {
      found.push({ field: 'code', key: 'codeTaken' });
    }
    setIssues(found);
    if (found.length > 0) {
      document.querySelector<HTMLElement>(`[id="affiliate-add-${found[0].field}"]`)?.focus();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const result = await createAffiliateCode(token, createAffiliateBody(form, decimals));
      setCreated(result);
      onCreated();
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'PROMOTION_COUPON_CODE_TAKEN') {
        setAvailability({ code: normalizeAffiliateCode(form.code), state: 'taken' });
        setIssues([{ field: 'code', key: 'codeTaken' }]);
      }
      setError(describeError(err));
    } finally {
      setSaving(false);
    }
  };

  const shareLink = created ? affiliateShareLink(baseUrl, created.code, list.coupon_param) : null;
  const copy = async () => {
    if (!shareLink) return;
    try {
      await navigator.clipboard.writeText(shareLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the link stays selectable on screen.
    }
  };

  const fieldError = (field: AddAffiliateField) => {
    const issue = issueOf(field);
    return issue ? <p className="text-xs text-red-600">{t(`add.issues.${issue.key}`)}</p> : null;
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{created ? t('add.doneTitle') : t('add.title')}</DialogTitle>
            <DialogDescription>{created ? t('add.doneText') : t('add.description')}</DialogDescription>
          </DialogHeader>

          {created ? (
            <div className="space-y-4">
              <div className="space-y-1">
                <Label className="text-xs">{t('add.code')}</Label>
                <p dir="ltr" className="font-mono text-sm tracking-widest">{created.code}</p>
              </div>
              {shareLink && (
                <div className="space-y-1.5">
                  <Label className="text-xs">{t('add.shareLink')}</Label>
                  <div className="flex items-center gap-2">
                    <Input readOnly dir="ltr" value={shareLink} className="h-9 font-mono text-xs" onFocus={(e) => e.target.select()} />
                    <Button type="button" variant="outline" size="sm" onClick={() => void copy()} className="shrink-0">
                      {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                      {copied ? t('copied') : t('copy')}
                    </Button>
                  </div>
                </div>
              )}
              {!list.coupon_autoapply && (
                <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                  <span>
                    {t('add.autoapplyOff')}{' '}
                    <Link href={COUPON_LINK_SETTINGS_HREF} className="font-medium underline">
                      {t('add.autoapplyLink')}
                    </Link>
                  </span>
                </div>
              )}
              <DialogFooter>
                <Button type="button" onClick={() => onOpenChange(false)}>
                  {tc('close')}
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form
              className="space-y-5"
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              {/* Customer */}
              <div className="space-y-1.5">
                <Label htmlFor="affiliate-add-customer_id" className="text-xs">
                  {t('add.customer')}
                </Label>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <SearchableSelect
                      id="affiliate-add-customer_id"
                      value={form.customer_id}
                      onChange={(v) => pickCustomer(shownCustomerOptions.find((o) => o.value === v) ?? null)}
                      placeholder={t('add.customerPlaceholder')}
                      options={shownCustomerOptions}
                      onSearchChange={setCustomerQuery}
                      loading={customerOptions.key !== debouncedQuery}
                      emptyText={t('add.customerEmpty')}
                    />
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={() => setNewCustomerOpen(true)}>
                    <UserPlus className="size-3.5" />
                    {t('add.newCustomer')}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">{t('add.customerHint')}</p>
                {fieldError('customer_id')}
              </div>

              {/* Label */}
              <div className="space-y-1.5">
                <Label htmlFor="affiliate-add-label" className="text-xs">
                  {t('add.label')}
                </Label>
                <Input
                  id="affiliate-add-label"
                  dir="auto"
                  maxLength={AFFILIATE_LABEL_MAX}
                  value={form.label}
                  aria-invalid={issueOf('label') ? true : undefined}
                  onChange={(e) => {
                    labelTouched.current = true;
                    set('label', e.target.value);
                  }}
                />
                {fieldError('label')}
              </div>

              {/* Code source */}
              <div className="space-y-3 rounded-lg border p-4">
                <div role="radiogroup" aria-label={t('add.codeSource')} className="inline-flex rounded-md border p-0.5">
                  {(['new', 'existing'] as const).map((source) => (
                    <button
                      key={source}
                      type="button"
                      role="radio"
                      aria-checked={form.source === source}
                      onClick={() => set('source', source)}
                      className={cn(
                        'rounded px-3 py-1 text-xs font-medium transition-colors',
                        form.source === source ? 'bg-zinc-900 text-white' : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {source === 'new' ? t('add.sourceNew') : t('add.sourceExisting')}
                    </button>
                  ))}
                </div>

                {form.source === 'new' ? (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="affiliate-add-code" className="text-xs">
                        {t('add.code')}
                      </Label>
                      <Input
                        id="affiliate-add-code"
                        dir="ltr"
                        className="font-mono uppercase tracking-widest"
                        maxLength={AFFILIATE_CODE_MAX}
                        value={form.code}
                        aria-invalid={issueOf('code') || codeTaken ? true : undefined}
                        onChange={(e) => {
                          codeTouched.current = true;
                          set('code', normalizeAffiliateCode(e.target.value));
                        }}
                      />
                      <div aria-live="polite" className="min-h-4 text-xs">
                        {availability?.code === code && availability.state === 'checking' && (
                          <span className="inline-flex items-center gap-1 text-muted-foreground">
                            <Loader2 className="size-3 animate-spin" />
                            {t('add.codeChecking')}
                          </span>
                        )}
                        {availability?.code === code && availability.state === 'available' && (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <CheckCircle2 className="size-3" />
                            {t('add.codeAvailable')}
                          </span>
                        )}
                        {codeTaken && (
                          <span className="inline-flex items-center gap-1 text-red-600">
                            <XCircle className="size-3" />
                            {t('add.codeUnavailable')}
                          </span>
                        )}
                        {availability?.code === code && availability.state === 'error' && (
                          <span className="text-muted-foreground">{t('add.codeCheckFailed')}</span>
                        )}
                      </div>
                      {!codeTaken && fieldError('code')}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="affiliate-add-discount_value" className="text-xs">
                        {t('add.discount')}
                      </Label>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label={t('add.discountKind')}
                          className="h-9 rounded-md border bg-background ps-2 pe-7 text-sm"
                          value={form.discount_kind}
                          onChange={(e) => set('discount_kind', e.target.value === 'fixed' ? 'fixed' : 'percentage')}
                        >
                          <option value="percentage">{t('add.discountPercent')}</option>
                          <option value="fixed">{t('add.discountFixed', { currency: list.currency })}</option>
                        </select>
                        <Input
                          id="affiliate-add-discount_value"
                          inputMode="decimal"
                          dir="ltr"
                          className="h-9 w-32"
                          value={form.discount_value}
                          aria-invalid={issueOf('discount_value') ? true : undefined}
                          onChange={(e) => set('discount_value', e.target.value)}
                        />
                        <span className="text-sm text-muted-foreground">
                          {form.discount_kind === 'percentage' ? '%' : list.currency}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">{t('add.discountHint')}</p>
                      {fieldError('discount_value')}
                    </div>
                  </>
                ) : (
                  <div className="space-y-1.5">
                    <Label htmlFor="affiliate-add-promotion_id" className="text-xs">
                      {t('add.existingCoupon')}
                    </Label>
                    <SearchableSelect
                      id="affiliate-add-promotion_id"
                      value={form.promotion_id}
                      onChange={(v) => set('promotion_id', v)}
                      placeholder={t('add.existingCouponPlaceholder')}
                      options={coupons ?? []}
                      loading={coupons === null}
                      emptyText={t('add.existingCouponEmpty')}
                    />
                    <p className="text-xs text-muted-foreground">{t('add.existingCouponHint')}</p>
                    {fieldError('promotion_id')}
                  </div>
                )}
              </div>

              {/* Rate */}
              <div className="space-y-1.5">
                <Label htmlFor="affiliate-add-rate" className="text-xs">
                  {t('add.rate')}
                </Label>
                <div className="flex items-center gap-1.5">
                  <Input
                    id="affiliate-add-rate"
                    inputMode="decimal"
                    dir="ltr"
                    className="h-9 w-28"
                    value={form.rate}
                    aria-invalid={issueOf('rate') ? true : undefined}
                    onChange={(e) => set('rate', e.target.value)}
                  />
                  <span className="text-sm text-muted-foreground">%</span>
                </div>
                <p className="text-xs text-muted-foreground">{t('add.rateHint')}</p>
                {fieldError('rate')}
              </div>

              {/* Note */}
              <div className="space-y-1.5">
                <Label htmlFor="affiliate-add-note" className="text-xs">
                  {t('add.note')}
                </Label>
                <Textarea
                  id="affiliate-add-note"
                  dir="auto"
                  rows={2}
                  value={form.note}
                  onChange={(e) => set('note', e.target.value)}
                />
                {fieldError('note')}
              </div>

              {error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
                  {tc('cancel')}
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving && <Loader2 className="animate-spin" />}
                  {t('add.submit')}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <NewCustomerDialog
        open={newCustomerOpen}
        onOpenChange={setNewCustomerOpen}
        token={token}
        scope="creator"
        onCreated={(customerId) => void onCustomerCreated(customerId)}
      />
    </>
  );
}
