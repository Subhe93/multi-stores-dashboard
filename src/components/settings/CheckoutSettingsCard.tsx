'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ExternalLink, Loader2, Lock } from 'lucide-react';
import { api } from '@/lib/api';
import { useApiError } from '@/lib/useApiError';
import {
  AFTER_ADD_TO_CART,
  CHECKOUT_BADGES,
  FOCUS_PRODUCT_LAYOUTS,
  MAX_CHECKOUT_NOTE,
  MAX_PAY_BUTTON_LABEL,
  MAX_TERMS_URL_LENGTH,
  MAX_TERMS_VERSION_LENGTH,
  NAMEZ_RECOMMENDED,
  RETURN_MODES,
  checkoutFormErrors,
  externalSiteNeedsReauth,
  externalUrlRejection,
  termsSettingsRejection,
  toCheckoutBody,
  toCheckoutForm,
  sameCheckoutForm,
  withCheckoutBadge,
  withCheckoutLegalLinks,
  withCheckoutNote,
  withExternalFocus,
  withExternalRevalidateUrl,
  withFocusProductLayout,
  withNoCustomerAccounts,
  withShippingEarly,
  withReturnLabel,
  withTermsCheckbox,
  withTermsField,
  type AfterAddToCart,
  type CheckoutSettings,
  type CheckoutSettingsForm,
  type ExternalUrlField,
  type ExternalUrlReason,
  type FocusProductLayout,
  type ReturnMode,
  type TermsFieldReason,
  type TermsTextField,
} from '@/lib/checkoutSettings';
import type { ReauthAction } from '@/components/security/ReauthDialog';
import type { ReauthCredentials } from '@/lib/twoFactor';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { ToggleSwitch } from '@/components/common/ToggleSwitch';

// ── Checkout behaviour card (M5 W2-A, M5.1) ──────────────────────────────────
// Store settings → Store tab. Edits `Store.checkout_settings` as one form
// saved explicitly (PUT /stores/my/store { checkout_settings }). Every value
// defaults to today's behaviour; the help text lists the values Namez used
// with the iWings plugin so the merchant can reproduce them.

interface Props {
  token: string;
  /** Stored value (`null` = defaults). */
  value: unknown;
  /** Store content locales: the pay button label is editable per locale. */
  locales: string[];
  onSaved: (settings: CheckoutSettings | null) => void;
  /** Opens the page's re-auth dialog (useReauth().request): setting or
   *  replacing the external site URL needs the password (+ 2FA code). */
  requestReauth?: (action: ReauthAction, description?: string) => void;
}

/** Default pay button text of the storefront per locale (mirror of web `checkout.payAndPlaceOrder`). */
const DEFAULT_PAY_LABEL: Record<string, string> = {
  en: 'Pay & Place Order',
  sv: 'Betala och lägg beställning',
  de: 'Bezahlen & Bestellen',
  fr: 'Payer et commander',
  tr: 'Öde ve Sipariş Ver',
  ar: 'ادفع وأكّد الطلب',
};

/** Default "back to site" text of the storefront (mirror of web `checkout.returnToSite`). */
const DEFAULT_BACK_LABEL: Record<string, string> = {
  en: 'Back to {site}',
  sv: 'Tillbaka till {site}',
  de: 'Zurück zu {site}',
  fr: 'Retour sur {site}',
  tr: '{site} sitesine dön',
  ar: 'العودة إلى {site}',
};

// Messages that mention the placeholders render them literally ({order_number}
// and {locale} are ICU arguments in the message catalog).
const ORDER_PLACEHOLDER_VALUES = { order_number: '{order_number}', locale: '{locale}' };

/** Inputs of the terms checkbox block: field, message key, placeholder. */
const TERMS_INPUTS: readonly { field: TermsTextField; key: string; placeholder: string; optional?: boolean }[] = [
  { field: 'terms_url', key: 'termsUrl', placeholder: 'https://example.se/kopvillkor' },
  { field: 'privacy_url', key: 'privacyUrl', placeholder: 'https://example.se/integritetspolicy' },
  { field: 'refund_url', key: 'refundUrl', placeholder: '/legal/returns', optional: true },
  { field: 'terms_version', key: 'version', placeholder: '2026-12' },
];

/** Host shown in the default label preview ("example.se"), '' when unknown. */
function siteHostForPreview(raw: string): string {
  try {
    const host = new URL(raw.trim()).hostname;
    return host.startsWith('www.') ? host.slice(4) : host;
  } catch {
    return '';
  }
}

export function CheckoutSettingsCard({ token, value, locales, onSaved, requestReauth }: Props) {
  const t = useTranslations('creator.settings.checkout');
  const uiLocale = useLocale();
  const describeError = useApiError();
  const [form, setForm] = useState<CheckoutSettingsForm>(() => toCheckoutForm(value));
  const [saved, setSaved] = useState<CheckoutSettingsForm>(() => toCheckoutForm(value));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  // The API refused an external URL (P3): shown under that field.
  const [urlRejection, setUrlRejection] = useState<{ field: ExternalUrlField; reason: ExternalUrlReason } | null>(null);

  // The API refused a terms checkbox value (M190): shown under that field.
  const [termsRejection, setTermsRejection] = useState<{ field: TermsTextField; reason: TermsFieldReason } | null>(null);

  const dirty = !sameCheckoutForm(form, saved);

  // A fresh store payload (e.g. after another card saved) re-seeds the form,
  // but only when the stored settings actually changed and never over
  // unsaved edits (same rule as useStoreAppSettingsForm).
  const lastSeeded = useRef(JSON.stringify(toCheckoutForm(value)));
  useEffect(() => {
    const next = toCheckoutForm(value);
    const json = JSON.stringify(next);
    if (json === lastSeeded.current) return;
    lastSeeded.current = json;
    if (dirty) return;
    setForm(next);
    setSaved(next);
  }, [value, dirty]);
  const errors = checkoutFormErrors(form);
  const hasErrors = Object.keys(errors).length > 0;

  const localeNames = useMemo(() => {
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames([uiLocale, 'en'], { type: 'language' });
    } catch {
      names = null;
    }
    return (code: string) => {
      try {
        return names?.of(code) || code;
      } catch {
        return code;
      }
    };
  }, [uiLocale]);

  const afterAddOptions = AFTER_ADD_TO_CART.map((key) => ({
    value: key,
    label: t(`afterAdd.${key}`),
    description: t(`afterAdd.${key}Hint`),
  }));

  const returnModeOptions = RETURN_MODES.map((key) => ({
    value: key,
    label: t(`external.mode.${key}`),
    description: t(`external.mode.${key}Hint`),
  }));

  const focusLayoutOptions = FOCUS_PRODUCT_LAYOUTS.map((key) => ({
    value: key,
    label: t(`external.focusLayout.${key}`),
    description: t(`external.focusLayout.${key}Hint`),
  }));

  const update = (patch: Partial<CheckoutSettingsForm>) => {
    setMsg(null);
    setUrlRejection(null);
    setForm((f) => {
      const next = { ...f, ...patch };
      // The focused storefront, its product page look and the after-payment
      // button text need a website address: emptying it drops them too.
      if (next.external_site_url.trim()) return next;
      const unfocused =
        next.external_focus || next.focus_product_layout
          ? withFocusProductLayout(withExternalFocus(next, false), 'booking')
          : next;
      return unfocused.return_label ? withReturnLabel(unfocused, null) : unfocused;
    });
  };

  /** Friendly text of a terms checkbox problem (links and version differ). */
  const termsReasonText = (field: TermsTextField, reason: TermsFieldReason): string => {
    if (field === 'terms_version') {
      return reason === 'required'
        ? t('terms.reasons.versionRequired')
        : t('terms.reasons.versionInvalid', { max: MAX_TERMS_VERSION_LENGTH });
    }
    if (reason === 'required') return t('terms.reasons.linkRequired');
    if (reason === 'https_required') return t('terms.reasons.httpsRequired');
    if (reason === 'too_long') return t('terms.reasons.linkTooLong', { max: MAX_TERMS_URL_LENGTH });
    return t('terms.reasons.linkInvalid');
  };

  /** Friendly text of a cache notification address problem: the host and
   *  placeholder rules of this field differ from the page after payment. */
  const revalidateReasonText = (reason: ExternalUrlReason): string => {
    if (reason === 'host_not_allowed') return t('external.revalidateHostNotAllowed');
    if (reason === 'placeholder_not_allowed') return t('external.revalidatePlaceholderNotAllowed');
    return t(`external.reasons.${reason}`, ORDER_PLACEHOLDER_VALUES);
  };

  /** Edits one terms checkbox field. */
  const setTermsField = (field: TermsTextField, text: string) => {
    setMsg(null);
    setTermsRejection(null);
    setForm((f) => withTermsField(f, field, text));
  };

  // PUT the form; with credentials when the external site URL changes.
  const persist = async (credentials?: ReauthCredentials) => {
    const body = toCheckoutBody(form, saved.external_site_url.trim() !== '', saved.external_focus === true, {
      noCustomerAccounts: saved.no_customer_accounts === true,
      shippingEarly: saved.show_shipping_early === true,
      returnLabel: Boolean(saved.return_label),
      focusProductLayout: Boolean(saved.focus_product_layout),
      legalLinks: saved.checkout_legal_links === true,
      termsCheckbox: saved.terms_checkbox === true,
      termsUrl: Boolean(saved.terms_url),
      privacyUrl: Boolean(saved.privacy_url),
      refundUrl: Boolean(saved.refund_url),
      termsVersion: Boolean(saved.terms_version),
      checkoutBadge: Boolean(saved.checkout_badge),
      checkoutNote: Boolean(saved.checkout_note),
      externalRevalidateUrl: Boolean(saved.external_revalidate_url),
    });
    await api('/stores/my/store', {
      method: 'PUT',
      token,
      body: JSON.stringify({ checkout_settings: body, ...(credentials ?? {}) }),
    });
    setSaved(form);
    setMsg({ type: 'success', text: t('saved') });
    onSaved(body);
  };

  /** A refused external URL becomes a message under its field; true if handled. */
  const showUrlRejection = (err: unknown): boolean => {
    const rejection = externalUrlRejection(err);
    if (!rejection) return false;
    setUrlRejection(rejection);
    setMsg({
      type: 'error',
      text:
        rejection.field === 'external_revalidate_url'
          ? revalidateReasonText(rejection.reason)
          : t(`external.reasons.${rejection.reason}`, ORDER_PLACEHOLDER_VALUES),
    });
    return true;
  };

  /** A refused terms checkbox value becomes a message under its field; true if handled. */
  const showTermsRejection = (err: unknown): boolean => {
    const rejection = termsSettingsRejection(err);
    if (!rejection) return false;
    setTermsRejection(rejection);
    setMsg({ type: 'error', text: termsReasonText(rejection.field, rejection.reason) });
    return true;
  };

  const handleSave = async () => {
    if (saving || hasErrors) return;
    setMsg(null);
    setUrlRejection(null);
    setTermsRejection(null);
    if (requestReauth && externalSiteNeedsReauth(form, saved)) {
      // Password errors stay in the dialog; a refused URL closes it and is
      // shown on the field instead.
      requestReauth(async (credentials) => {
        setSaving(true);
        try {
          await persist(credentials);
        } catch (err) {
          if (!showUrlRejection(err) && !showTermsRejection(err)) throw err;
        } finally {
          setSaving(false);
        }
      }, t('external.reauthDescription'));
      return;
    }
    setSaving(true);
    try {
      await persist();
    } catch (err) {
      if (!showUrlRejection(err) && !showTermsRejection(err)) setMsg({ type: 'error', text: describeError(err) });
    } finally {
      setSaving(false);
    }
  };

  const siteError = errors.external_site_url ?? (urlRejection?.field === 'external_site_url' ? urlRejection.reason : undefined);
  const returnError = errors.return_url ?? (urlRejection?.field === 'return_url' ? urlRejection.reason : undefined);
  const revalidateError =
    errors.external_revalidate_url ?? (urlRejection?.field === 'external_revalidate_url' ? urlRejection.reason : undefined);
  const hasSite = form.external_site_url.trim() !== '';
  const previewHost = siteHostForPreview(form.external_site_url) || 'example.se';

  const applyNamez = () => {
    setMsg(null);
    // The Namez preset covers the M5.1 keys only; the external site, the
    // after-payment button text, the cache notification address, the
    // no-accounts option and the terms checkbox stay.
    setForm((f) => ({
      ...toCheckoutForm(NAMEZ_RECOMMENDED),
      external_site_url: f.external_site_url,
      return_url: f.return_url,
      return_mode: f.return_mode,
      back_label: f.back_label,
      ...(f.external_focus ? { external_focus: true } : {}),
      ...(f.focus_product_layout ? { focus_product_layout: f.focus_product_layout } : {}),
      ...(f.no_customer_accounts ? { no_customer_accounts: true } : {}),
      ...(f.show_shipping_early ? { show_shipping_early: true } : {}),
      ...(f.checkout_legal_links ? { checkout_legal_links: true } : {}),
      ...(f.terms_checkbox ? { terms_checkbox: true } : {}),
      ...(f.terms_url ? { terms_url: f.terms_url } : {}),
      ...(f.privacy_url ? { privacy_url: f.privacy_url } : {}),
      ...(f.refund_url ? { refund_url: f.refund_url } : {}),
      ...(f.terms_version ? { terms_version: f.terms_version } : {}),
      ...(f.return_label ? { return_label: f.return_label } : {}),
      ...(f.external_revalidate_url ? { external_revalidate_url: f.external_revalidate_url } : {}),
      ...(f.checkout_badge ? { checkout_badge: f.checkout_badge } : {}),
      ...(f.checkout_note ? { checkout_note: f.checkout_note } : {}),
    }));
  };

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">{t('title')}</CardTitle>
        <p className="text-[11px] text-muted-foreground">{t('subtitle')}</p>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* After add to cart */}
        <div className="space-y-1.5">
          <Label htmlFor="ck_after_add">{t('afterAdd.label')}</Label>
          <SearchableSelect
            id="ck_after_add"
            options={afterAddOptions}
            value={form.after_add_to_cart}
            onChange={(v) => update({ after_add_to_cart: v as AfterAddToCart })}
          />
        </div>

        {/* Phone required */}
        <div className="flex items-center justify-between border-t pt-4">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">{t('phoneRequired')}</p>
            <p className="text-[11px] text-muted-foreground">
              {form.phone_required ? t('phoneRequiredOn') : t('phoneRequiredOff')}
            </p>
          </div>
          <ToggleSwitch
            checked={form.phone_required}
            onChange={(checked) => update({ phone_required: checked })}
            label={t('phoneRequired')}
          />
        </div>

        {/* Store without customer accounts: no account email, no "view your
            order" link. The customer record is still saved. */}
        <div className="flex items-center justify-between gap-4 border-t pt-4">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">{t('noAccounts')}</p>
            <p className="text-[11px] text-muted-foreground">{t('noAccountsHint')}</p>
          </div>
          <ToggleSwitch
            id="ck_no_customer_accounts"
            checked={form.no_customer_accounts === true}
            onChange={(checked) => {
              setMsg(null);
              setUrlRejection(null);
              setForm((f) => withNoCustomerAccounts(f, checked));
            }}
            label={t('noAccounts')}
          />
        </div>

        {/* Shipping cost on the product page ("+ shipping X" / "Free shipping"). */}
        <div className="flex items-center justify-between gap-4 border-t pt-4">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">{t('shippingEarly')}</p>
            <p className="text-[11px] text-muted-foreground">{t('shippingEarlyHint')}</p>
          </div>
          <ToggleSwitch
            id="ck_show_shipping_early"
            checked={form.show_shipping_early === true}
            onChange={(checked) => {
              setMsg(null);
              setUrlRejection(null);
              setForm((f) => withShippingEarly(f, checked));
            }}
            label={t('shippingEarly')}
          />
        </div>

        {/* Terms, returns and privacy links next to the pay button. */}
        <div className="flex items-center justify-between gap-4 border-t pt-4">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">{t('legalLinks')}</p>
            <p className="text-[11px] text-muted-foreground">{t('legalLinksHint')}</p>
          </div>
          <ToggleSwitch
            id="ck_checkout_legal_links"
            checked={form.checkout_legal_links === true}
            onChange={(checked) => {
              setMsg(null);
              setUrlRejection(null);
              setForm((f) => withCheckoutLegalLinks(f, checked));
            }}
            label={t('legalLinks')}
          />
        </div>

        {/* Mandatory terms checkbox (M190): the shopper must tick it to pay.
            Its links and version are stored on every order as evidence. */}
        <div className="space-y-3 border-t pt-4">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-sm font-medium">{t('terms.toggle')}</p>
              <p className="text-[11px] text-muted-foreground">{t('terms.toggleHint')}</p>
            </div>
            <ToggleSwitch
              id="ck_terms_checkbox"
              checked={form.terms_checkbox === true}
              onChange={(checked) => {
                setMsg(null);
                setTermsRejection(null);
                setForm((f) => withTermsCheckbox(f, checked));
              }}
              label={t('terms.toggle')}
            />
          </div>
          {(form.terms_checkbox === true || TERMS_INPUTS.some(({ field }) => form[field] || saved[field])) && (
            <div className="space-y-3 rounded-md border bg-zinc-50/60 p-3">
              {TERMS_INPUTS.map(({ field, key, placeholder, optional }) => {
                const isVersion = field === 'terms_version';
                const reason = errors[field] ?? (termsRejection?.field === field ? termsRejection.reason : undefined);
                return (
                  <div key={field} className="space-y-1">
                    <Label htmlFor={`ck_${field}`} className="text-xs">
                      {t(`terms.${key}`)}
                      {optional && <span className="ms-1 font-normal text-muted-foreground">{t('terms.optional')}</span>}
                    </Label>
                    <Input
                      id={`ck_${field}`}
                      dir="ltr"
                      inputMode={isVersion ? undefined : 'url'}
                      autoComplete="off"
                      spellCheck={false}
                      value={form[field] ?? ''}
                      maxLength={isVersion ? MAX_TERMS_VERSION_LENGTH + 20 : MAX_TERMS_URL_LENGTH + 20}
                      placeholder={placeholder}
                      onChange={(e) => setTermsField(field, e.target.value)}
                      aria-invalid={reason ? true : undefined}
                      aria-describedby={`ck_${field}_help`}
                      className={isVersion ? 'sm:max-w-xs' : undefined}
                    />
                    <p id={`ck_${field}_help`} className={`text-[11px] ${reason ? 'text-red-600' : 'text-muted-foreground'}`}>
                      {reason ? termsReasonText(field, reason) : t(`terms.${key}Hint`)}
                    </p>
                  </div>
                );
              })}
              {form.terms_checkbox === true ? (
                <ul className="list-disc space-y-0.5 ps-4 text-[11px] text-muted-foreground">
                  <li>{t('terms.noticeLegalLine')}</li>
                  <li>{t('terms.noticeKustom')}</li>
                  <li>{t('terms.noticeEvidence')}</li>
                </ul>
              ) : (
                <p className="text-[11px] text-muted-foreground">{t('terms.keptWhileOff')}</p>
              )}
            </div>
          )}
        </div>

        {/* Kustom checkout heading: Klarna logo (default), Swish logo, or the
            plain word "Betalning", plus an optional line under it. */}
        <div className="space-y-3 border-t pt-4">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">{t('heading.label')}</p>
            <p className="text-[11px] text-muted-foreground">{t('heading.hint')}</p>
          </div>
          <div role="radiogroup" aria-label={t('heading.label')} className="grid gap-2 sm:grid-cols-3">
            {CHECKOUT_BADGES.map((badge) => {
              const active = (form.checkout_badge ?? 'klarna') === badge;
              return (
                <button
                  key={badge}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setMsg(null);
                    setForm((f) => withCheckoutBadge(f, badge));
                  }}
                  className={`flex min-h-16 flex-col items-start justify-center gap-1.5 rounded-lg border px-3 py-2.5 text-start transition ${
                    active ? 'border-primary ring-1 ring-primary bg-primary/5' : 'hover:bg-muted/50'
                  }`}
                >
                  <span className="flex h-6 items-center gap-1.5 text-sm font-semibold text-gray-900">
                    {badge === 'none' ? (
                      t('heading.plainPreview')
                    ) : (
                      <>
                        {t('heading.withPreview')}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`/payment-badges/${badge}.svg`}
                          alt={badge === 'swish' ? 'Swish' : 'Klarna'}
                          className="h-5 w-auto"
                        />
                      </>
                    )}
                  </span>
                  <span className="text-[11px] text-muted-foreground">{t(`heading.${badge}`)}</span>
                </button>
              );
            })}
          </div>
          <div className="space-y-2">
            <div className="space-y-0.5">
              <p className="text-xs font-medium">{t('heading.noteLabel')}</p>
              <p className="text-[11px] text-muted-foreground">{t('heading.noteHint', { max: MAX_CHECKOUT_NOTE })}</p>
            </div>
            {locales.map((locale) => (
              <div key={locale} className="space-y-1">
                <Label htmlFor={`ck_note_${locale}`} className="text-xs">
                  {locale.toUpperCase()}
                </Label>
                <Input
                  id={`ck_note_${locale}`}
                  value={form.checkout_note?.[locale] ?? ''}
                  maxLength={MAX_CHECKOUT_NOTE}
                  placeholder={t('heading.notePlaceholder')}
                  onChange={(e) => {
                    const text = e.target.value;
                    setMsg(null);
                    setForm((f) => withCheckoutNote(f, locale, text));
                  }}
                />
              </div>
            ))}
          </div>
        </div>

        {/* Pay button label per locale, with a preview */}
        <div className="space-y-2 border-t pt-4">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">{t('payLabel')}</p>
            <p className="text-[11px] text-muted-foreground">{t('payLabelHint', { max: MAX_PAY_BUTTON_LABEL })}</p>
          </div>
          <div className="space-y-3">
            {locales.map((locale) => {
              const current = form.pay_button_label[locale] ?? '';
              const preview = current.trim() || DEFAULT_PAY_LABEL[locale] || DEFAULT_PAY_LABEL.en;
              const tooLong = errors.pay_button_label === locale;
              return (
                <div key={locale} className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
                  <div className="space-y-1">
                    <Label htmlFor={`ck_pay_${locale}`} className="text-xs">
                      {localeNames(locale)} <span className="font-mono text-muted-foreground">({locale})</span>
                    </Label>
                    <Input
                      id={`ck_pay_${locale}`}
                      value={current}
                      maxLength={MAX_PAY_BUTTON_LABEL + 20}
                      placeholder={DEFAULT_PAY_LABEL[locale] || DEFAULT_PAY_LABEL.en}
                      onChange={(e) => update({ pay_button_label: { ...form.pay_button_label, [locale]: e.target.value } })}
                      aria-invalid={tooLong || undefined}
                    />
                    {tooLong && <p className="text-[11px] text-red-600">{t('payLabelTooLong', { max: MAX_PAY_BUTTON_LABEL })}</p>}
                  </div>
                  {/* Preview: how the storefront pay button reads in this locale. */}
                  <div
                    dir={locale === 'ar' ? 'rtl' : 'ltr'}
                    aria-label={t('payLabelPreview')}
                    className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-zinc-900 px-4 text-xs font-bold text-white"
                  >
                    <Lock className="size-3" />
                    <span className="max-w-[220px] truncate">{preview}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Coupon links */}
        <div className="space-y-3 border-t pt-4">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <p className="text-sm font-medium">{t('couponAutoapply')}</p>
              <p className="text-[11px] text-muted-foreground">
                {form.coupon_autoapply ? t('couponAutoapplyOn') : t('couponAutoapplyOff')}
              </p>
            </div>
            <ToggleSwitch
              checked={form.coupon_autoapply}
              onChange={(checked) => update({ coupon_autoapply: checked })}
              label={t('couponAutoapply')}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ck_coupon_param" className="text-xs">{t('couponParam')}</Label>
            <Input
              id="ck_coupon_param"
              value={form.coupon_param_text}
              placeholder="coupon, coupon1"
              onChange={(e) => update({ coupon_param_text: e.target.value })}
              aria-invalid={errors.coupon_param ? true : undefined}
              disabled={!form.coupon_autoapply}
            />
            {errors.coupon_param ? (
              <p className="text-[11px] text-red-600">{t('couponParamInvalid', { key: errors.coupon_param })}</p>
            ) : (
              <p className="text-[11px] text-muted-foreground">{t('couponParamHint')}</p>
            )}
          </div>
        </div>

        {/* External website (headless booking P3): where the shopper goes
            back to after paying. Empty = today's behaviour. */}
        <div className="space-y-3 border-t pt-4">
          <div className="space-y-0.5">
            <p className="flex items-center gap-1.5 text-sm font-medium">
              <ExternalLink className="size-3.5" aria-hidden="true" />
              {t('external.title')}
            </p>
            <p className="text-[11px] text-muted-foreground">{t('external.subtitle')}</p>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ck_external_site" className="text-xs">{t('external.siteUrl')}</Label>
            <Input
              id="ck_external_site"
              dir="ltr"
              type="url"
              inputMode="url"
              value={form.external_site_url}
              placeholder="https://example.se"
              onChange={(e) => update({ external_site_url: e.target.value })}
              aria-invalid={siteError ? true : undefined}
            />
            {siteError ? (
              <p className="text-[11px] text-red-600">{t(`external.reasons.${siteError}`, ORDER_PLACEHOLDER_VALUES)}</p>
            ) : (
              <p className="text-[11px] text-muted-foreground">{t('external.siteUrlHint')}</p>
            )}
          </div>
          <div className="space-y-1">
            <Label htmlFor="ck_return_url" className="text-xs">{t('external.returnUrl')}</Label>
            <Input
              id="ck_return_url"
              dir="ltr"
              value={form.return_url}
              placeholder="https://example.se/tack?order={order_number}"
              onChange={(e) => update({ return_url: e.target.value })}
              aria-invalid={returnError ? true : undefined}
              disabled={!hasSite && !form.return_url}
            />
            {returnError ? (
              <p className="text-[11px] text-red-600">{t(`external.reasons.${returnError}`, ORDER_PLACEHOLDER_VALUES)}</p>
            ) : (
              <p className="text-[11px] text-muted-foreground">{t('external.returnUrlHint', ORDER_PLACEHOLDER_VALUES)}</p>
            )}
          </div>
          {/* Cache notification address: the platform tells the website to drop
              its cached store data after every change. Empty = off. */}
          <div className="space-y-1">
            <Label htmlFor="ck_external_revalidate" className="text-xs">{t('external.revalidateUrl')}</Label>
            <Input
              id="ck_external_revalidate"
              dir="ltr"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              value={form.external_revalidate_url ?? ''}
              placeholder="https://example.se/api/revalidate"
              onChange={(e) => {
                const text = e.target.value;
                setMsg(null);
                setUrlRejection(null);
                setForm((f) => withExternalRevalidateUrl(f, text));
              }}
              aria-invalid={revalidateError ? true : undefined}
              aria-describedby="ck_external_revalidate_help"
              disabled={!hasSite && !form.external_revalidate_url}
            />
            <p
              id="ck_external_revalidate_help"
              className={`text-[11px] ${revalidateError ? 'text-red-600' : 'text-muted-foreground'}`}
            >
              {revalidateError ? revalidateReasonText(revalidateError) : t('external.revalidateUrlHint')}
            </p>
          </div>
          {/* Focused storefront: the store becomes a purchase step of the
              website. Needs a website address; off = today's storefront. */}
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className={`text-xs font-medium ${hasSite ? '' : 'text-muted-foreground'}`}>{t('external.focus')}</p>
              <p className="text-[11px] text-muted-foreground">
                {hasSite ? t('external.focusHint') : t('external.focusNeedsSite')}
              </p>
            </div>
            <ToggleSwitch
              id="ck_external_focus"
              checked={hasSite && form.external_focus === true}
              disabled={!hasSite}
              onChange={(checked) => {
                setMsg(null);
                setUrlRejection(null);
                setForm((f) => withExternalFocus(f, checked));
              }}
              label={t('external.focus')}
            />
          </div>
          {/* Look of the focused product page: only with the focused storefront on. */}
          {hasSite && form.external_focus === true && (
            <div className="space-y-1.5">
              <Label htmlFor="ck_focus_product_layout" className="text-xs">{t('external.focusLayout.label')}</Label>
              <SearchableSelect
                id="ck_focus_product_layout"
                options={focusLayoutOptions}
                value={form.focus_product_layout ?? 'booking'}
                onChange={(v) => {
                  setMsg(null);
                  setUrlRejection(null);
                  setForm((f) => withFocusProductLayout(f, v as FocusProductLayout));
                }}
              />
            </div>
          )}
          {hasSite && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="ck_return_mode" className="text-xs">{t('external.returnMode')}</Label>
                <SearchableSelect
                  id="ck_return_mode"
                  options={returnModeOptions}
                  value={form.return_mode}
                  onChange={(v) => update({ return_mode: v as ReturnMode })}
                />
              </div>
              <div className="space-y-2">
                <div className="space-y-0.5">
                  <p className="text-xs font-medium">{t('external.backLabel')}</p>
                  <p className="text-[11px] text-muted-foreground">{t('external.backLabelHint', { max: MAX_PAY_BUTTON_LABEL })}</p>
                </div>
                {locales.map((locale) => {
                  const current = form.back_label[locale] ?? '';
                  const fallback = (DEFAULT_BACK_LABEL[locale] || DEFAULT_BACK_LABEL.en).replace('{site}', previewHost);
                  const tooLong = errors.back_label === locale;
                  return (
                    <div key={locale} className="space-y-1">
                      <Label htmlFor={`ck_back_${locale}`} className="text-xs">
                        {localeNames(locale)} <span className="font-mono text-muted-foreground">({locale})</span>
                      </Label>
                      <Input
                        id={`ck_back_${locale}`}
                        dir={locale === 'ar' ? 'rtl' : 'ltr'}
                        value={current}
                        maxLength={MAX_PAY_BUTTON_LABEL + 20}
                        placeholder={fallback}
                        onChange={(e) => update({ back_label: { ...form.back_label, [locale]: e.target.value } })}
                        aria-invalid={tooLong || undefined}
                      />
                      {tooLong && <p className="text-[11px] text-red-600">{t('payLabelTooLong', { max: MAX_PAY_BUTTON_LABEL })}</p>}
                    </div>
                  );
                })}
              </div>
              {/* Text of the return button on the paid confirmation page only;
                  empty = the button text above (or the standard text). */}
              <div className="space-y-2">
                <div className="space-y-0.5">
                  <p className="text-xs font-medium">{t('external.returnLabel')}</p>
                  <p className="text-[11px] text-muted-foreground">{t('external.returnLabelHint', { max: MAX_PAY_BUTTON_LABEL })}</p>
                </div>
                {locales.map((locale) => {
                  const current = form.return_label?.[locale] ?? '';
                  const fallback =
                    (form.back_label[locale] ?? '').trim() ||
                    (DEFAULT_BACK_LABEL[locale] || DEFAULT_BACK_LABEL.en).replace('{site}', previewHost);
                  const tooLong = errors.return_label === locale;
                  return (
                    <div key={locale} className="space-y-1">
                      <Label htmlFor={`ck_return_label_${locale}`} className="text-xs">
                        {localeNames(locale)} <span className="font-mono text-muted-foreground">({locale})</span>
                      </Label>
                      <Input
                        id={`ck_return_label_${locale}`}
                        dir={locale === 'ar' ? 'rtl' : 'ltr'}
                        value={current}
                        maxLength={MAX_PAY_BUTTON_LABEL + 20}
                        placeholder={fallback}
                        onChange={(e) => {
                          setMsg(null);
                          setUrlRejection(null);
                          setForm((f) => withReturnLabel(f, locale, e.target.value));
                        }}
                        aria-invalid={tooLong || undefined}
                      />
                      {tooLong && <p className="text-[11px] text-red-600">{t('payLabelTooLong', { max: MAX_PAY_BUTTON_LABEL })}</p>}
                    </div>
                  );
                })}
              </div>
            </>
          )}
          <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
            <Lock className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
            {t('external.reauthNote')}
          </p>
        </div>

        {/* Namez recommendation */}
        <div className="rounded-md border border-dashed bg-zinc-50 p-3 text-[11px] text-muted-foreground">
          <p className="font-medium text-foreground">{t('namez.title')}</p>
          <p className="mt-1">{t('namez.body')}</p>
          <ul className="mt-1 list-disc ps-4 space-y-0.5">
            <li>{t('namez.afterAdd')}</li>
            <li>{t('namez.phone')}</li>
            <li>{t('namez.payLabel')}</li>
            <li>{t('namez.coupon')}</li>
          </ul>
          <Button type="button" size="sm" variant="outline" className="mt-2" onClick={applyNamez} disabled={saving}>
            {t('namez.apply')}
          </Button>
        </div>

        <div className="flex items-center justify-between gap-3 border-t pt-3">
          {msg ? (
            <p className={`text-[11px] ${msg.type === 'success' ? 'text-emerald-600' : 'text-red-600'}`}>{msg.text}</p>
          ) : (
            <span className="text-[11px] text-muted-foreground">{dirty ? t('unsaved') : ''}</span>
          )}
          <Button size="sm" onClick={handleSave} disabled={saving || !dirty || hasErrors}>
            {saving && <Loader2 className="size-3.5 animate-spin" />}
            {t('save')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
