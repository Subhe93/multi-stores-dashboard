'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Check, ClipboardCopy, Copy, ExternalLink, MessageSquareText, TriangleAlert, Truck, X } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button, buttonVariants } from '@/components/ui/button';
import { careOfValue, isRecipientDifferent, sameAddress, type ComparableAddress } from '@/lib/orderRecipient';
import { countryName } from '@/lib/taxCountries';

/** The order fields this panel reads (GET /orders/:id). */
export interface ShippingPanelOrder {
  buyer_name?: string | null;
  company_name?: string | null;
  // Customer's note from checkout.
  notes?: string | null;
  customer?: {
    first_name?: string | null;
    last_name?: string | null;
    email?: string | null;
    phone?: string | null;
    user?: { email?: string | null } | null;
  } | null;
  address?: {
    full_name?: string | null;
    care_of?: string | null;
    street?: string | null;
    line1?: string | null;
    line2?: string | null;
    apartment?: string | null;
    zip?: string | null;
    postal_code?: string | null;
    city?: string | null;
    country?: string | null;
    country_code?: string | null;
    phone?: string | null;
  } | null;
}

// Legacy copy for non-secure contexts (http on a LAN IP), where
// navigator.clipboard is undefined: a hidden textarea + execCommand.
function legacyCopy(value: string): boolean {
  if (typeof document === 'undefined') return false;
  const ta = document.createElement('textarea');
  ta.value = value;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.top = '-1000px';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

/** Copies `value` and shows a check icon (or a failure mark) for ~1.5 s. */
function useCopy() {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const copy = async (key: string, value: string) => {
    let ok = false;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(value);
        ok = true;
      } catch {
        ok = false;
      }
    }
    if (!ok) ok = legacyCopy(value);
    if (ok) {
      setFailedKey(null);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((k) => (k === key ? null : k)), 1500);
    } else {
      setCopiedKey(null);
      setFailedKey(key);
      setTimeout(() => setFailedKey((k) => (k === key ? null : k)), 2500);
    }
  };
  return { copiedKey, failedKey, copy };
}

// hitta.se is a Swedish people / address directory. An address without a
// stored country still gets the button: a non-Swedish query does no harm.
function hittaApplies(code: string | null | undefined): boolean {
  const c = (code ?? '').trim().toLowerCase();
  return c === '' || c === 'se' || c === 'sweden' || c === 'sverige';
}

interface Row {
  key: string;
  label: string;
  value: string;
  ltr?: boolean;
  href?: string;
}

/**
 * Full-width "Ship to" panel at the top of the order page: one row per field
 * in the order the PostNord business portal asks for them, each with its own
 * copy button (copying one line makes PostNord guess among many cities),
 * plus "Copy all", a hitta.se lookup and a red alert when the parcel goes to
 * someone other than the buyer. The customer's checkout note sits beside it.
 */
export function OrderShippingPanel({
  order,
  billingAddress,
}: {
  order: ShippingPanelOrder;
  /** Kustom billing address once loaded by the customer card; null/undefined otherwise. */
  billingAddress?: ComparableAddress | null;
}) {
  const t = useTranslations('creator.orderDetail');
  const tp = useTranslations('creator.orderDetail.shippingPanel');
  const uiLocale = useLocale();
  const { copiedKey, failedKey, copy } = useCopy();

  const a = order.address;
  const customerName = `${order.customer?.first_name ?? ''} ${order.customer?.last_name ?? ''}`.trim();
  const buyer = (order.buyer_name ?? '').trim() || customerName;
  const email = order.customer?.user?.email ?? order.customer?.email ?? '';
  const phone = a?.phone ?? order.customer?.phone ?? '';

  const name = (a?.full_name ?? '').trim();
  const careOf = careOfValue(a?.care_of);
  const street = (a?.street ?? a?.line1 ?? '').trim();
  const line2 = (a?.line2 ?? a?.apartment ?? '').trim();
  const postcode = (a?.zip ?? a?.postal_code ?? '').trim();
  const city = (a?.city ?? '').trim();
  const countryCode = a?.country_code ?? a?.country ?? '';
  const country = countryCode ? countryName(countryCode, uiLocale) : '';

  const recipientDiffers = isRecipientDifferent({
    needsShipping: true,
    recipientName: a?.full_name,
    buyerName: order.buyer_name,
    buyerFirstName: order.customer?.first_name,
    buyerLastName: order.customer?.last_name,
    buyerEmail: email || null,
    companyName: order.company_name,
  });
  // Kustom billing address (loaded on demand) at another destination, e.g.
  // the buyer sends the parcel to a sibling. Names are compared above.
  const billingDiffers =
    !!billingAddress && !!a && !sameAddress({ ...billingAddress, full_name: null }, a);
  const billingText = billingAddress
    ? [
        billingAddress.line1 ?? billingAddress.street,
        billingAddress.line2 ?? billingAddress.apartment,
        [billingAddress.postal_code ?? billingAddress.zip, billingAddress.city].filter(Boolean).join(' '),
      ]
        .map((v) => (v ?? '').trim())
        .filter(Boolean)
        .join(', ')
    : '';
  const showAlert = recipientDiffers || billingDiffers;

  const rows: Row[] = [
    { key: 'name', label: tp('fieldName'), value: name },
    { key: 'careOf', label: tp('fieldCareOf'), value: careOf },
    { key: 'street', label: tp('fieldStreet'), value: street },
    { key: 'line2', label: tp('fieldLine2'), value: line2 },
    { key: 'postcode', label: tp('fieldPostcode'), value: postcode, ltr: true },
    { key: 'city', label: tp('fieldCity'), value: city },
    { key: 'country', label: tp('fieldCountry'), value: country },
    { key: 'phone', label: tp('fieldPhone'), value: phone, ltr: true, href: phone ? `tel:${phone.replace(/[^\d+]/g, '')}` : undefined },
    { key: 'email', label: tp('fieldEmail'), value: email, ltr: true, href: email ? `mailto:${email}` : undefined },
  ].filter((r) => r.value);

  const allText = rows.map((r) => (r.key === 'careOf' ? t('careOf', { name: r.value }) : r.value)).join('\n');
  const hittaQuery = [name, street, city].filter(Boolean).join(' ');
  const hittaUrl = `https://www.hitta.se/s%C3%B6k?vad=${encodeURIComponent(hittaQuery)}`;
  const customerNote = (order.notes ?? '').trim();

  return (
    <div className={`grid grid-cols-1 gap-4 ${customerNote ? 'lg:grid-cols-3' : ''}`}>
      <Card className={`shadow-none border-2 ${showAlert ? 'border-red-300' : 'border-sky-200'} ${customerNote ? 'lg:col-span-2' : ''}`}>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <Truck aria-hidden className="size-5 text-sky-600" />
              {t('shippingAddress')}
            </CardTitle>
            {rows.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {a && hittaApplies(countryCode) && hittaQuery && (
                  <a
                    href={hittaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={buttonVariants({ variant: 'outline', size: 'lg' })}
                  >
                    <ExternalLink aria-hidden className="size-4" />
                    {tp('checkHitta')}
                  </a>
                )}
                <Button
                  type="button"
                  size="lg"
                  variant={failedKey === 'all' ? 'destructive' : 'default'}
                  onClick={() => void copy('all', allText)}
                >
                  {copiedKey === 'all' ? (
                    <Check aria-hidden className="size-4" />
                  ) : failedKey === 'all' ? (
                    <X aria-hidden className="size-4" />
                  ) : (
                    <ClipboardCopy aria-hidden className="size-4" />
                  )}
                  {copiedKey === 'all' ? t('copied') : failedKey === 'all' ? tp('copyFailed') : tp('copyAll')}
                </Button>
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {showAlert && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-sm text-red-800">
              <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-red-600" />
              <div className="space-y-1">
                {recipientDiffers && (
                  <>
                    <p className="font-semibold">{t('recipientOtherPerson')}</p>
                    <p>{tp('recipientDiffers', { buyer: buyer || '—', recipient: name })}</p>
                  </>
                )}
                {billingDiffers && (
                  <>
                    <p className="font-semibold">{tp('billingDiffersTitle')}</p>
                    <p>{tp('billingDiffers', { billing: billingText || '—' })}</p>
                  </>
                )}
              </div>
            </div>
          )}
          {!a && <p className="text-sm text-muted-foreground">{t('noAddress')}</p>}
          {rows.length > 0 && (
            <dl className="divide-y rounded-lg border">
              {rows.map((r) => {
                const copied = copiedKey === r.key;
                const failed = failedKey === r.key;
                const buttonLabel = copied ? t('copied') : failed ? tp('copyFailed') : tp('copyField', { field: r.label });
                return (
                  <div key={r.key} className="flex items-center gap-3 px-3 py-2">
                    <dt className="w-28 shrink-0 text-sm text-muted-foreground sm:w-36">{r.label}</dt>
                    <dd className="min-w-0 flex-1 text-base font-medium break-words">
                      {r.href ? (
                        <a href={r.href} dir={r.ltr ? 'ltr' : undefined} className="inline-block hover:underline">
                          {r.value}
                        </a>
                      ) : (
                        <span dir={r.ltr ? 'ltr' : undefined} className={r.ltr ? 'inline-block' : undefined}>
                          {r.value}
                        </span>
                      )}
                    </dd>
                    <button
                      type="button"
                      onClick={() => void copy(r.key, r.value)}
                      title={buttonLabel}
                      aria-label={buttonLabel}
                      className={`inline-flex size-9 shrink-0 items-center justify-center rounded-md border transition hover:bg-muted hover:text-foreground ${
                        failed ? 'border-red-300 text-red-600' : 'text-muted-foreground'
                      }`}
                    >
                      {copied ? (
                        <Check className="size-4 text-emerald-600" />
                      ) : failed ? (
                        <X className="size-4" />
                      ) : (
                        <Copy className="size-4" />
                      )}
                    </button>
                  </div>
                );
              })}
            </dl>
          )}
        </CardContent>
      </Card>

      {customerNote && (
        <Card className="shadow-none border-2 border-amber-300 bg-amber-50">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base font-semibold text-amber-900">
              <MessageSquareText aria-hidden className="size-5" />
              {tp('customerNote')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap break-words text-base text-amber-950" dir="auto">
              {customerNote}
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
