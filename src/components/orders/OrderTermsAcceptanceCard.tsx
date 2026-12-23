'use client';

import type { ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ExternalLink, FileCheck2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { readTermsAcceptance, safeLinkHref, type OrderTermsAcceptanceFields } from '@/lib/termsAcceptance';

interface Props {
  order: OrderTermsAcceptanceFields;
  /** Bigger type (creator order page, where the shop owner reads from print). */
  large?: boolean;
}

/**
 * Evidence that the customer accepted the purchase terms at checkout (M190):
 * time, version, links, text shown, where it was ticked, IP and browser.
 * Read-only. An order without one (placed before the feature, or by a store
 * that did not require the checkbox) renders nothing, so stores without the
 * checkbox keep their order page as it was; a stored value that cannot be
 * read shows a one-line note.
 */
export function OrderTermsAcceptanceCard({ order, large = false }: Props) {
  const t = useTranslations('creator.orderDetail.termsAcceptance');
  const uiLocale = useLocale();
  // Absent (not sent to this reader) or null (the order has none, which is
  // every order of a store without the checkbox): no card at all.
  if (order.terms_acceptance == null) return null;
  const acceptance = readTermsAcceptance(order.terms_acceptance);

  const title = (
    <CardHeader className="pb-3">
      <CardTitle className={`flex items-center gap-2 font-semibold ${large ? 'text-base' : 'text-sm'}`}>
        <FileCheck2 className={`size-4 ${acceptance ? 'text-emerald-600' : 'text-muted-foreground'}`} aria-hidden="true" />
        {t('title')}
      </CardTitle>
    </CardHeader>
  );

  if (!acceptance) {
    return (
      <Card className="shadow-none" data-testid="order-terms-acceptance" data-state="none">
        {title}
        <CardContent className={`text-muted-foreground leading-relaxed ${large ? 'text-sm' : 'text-xs'}`}>
          {t('none')}
        </CardContent>
      </Card>
    );
  }

  const acceptedAt = (() => {
    const d = new Date(acceptance.accepted_at);
    if (Number.isNaN(d.getTime())) return acceptance.accepted_at;
    try {
      return d.toLocaleString(uiLocale, { dateStyle: 'medium', timeStyle: 'long' });
    } catch {
      return d.toLocaleString();
    }
  })();

  const languageName = (code: string) => {
    try {
      return new Intl.DisplayNames([uiLocale], { type: 'language' }).of(code) ?? code;
    } catch {
      return code;
    }
  };

  const link = (url: string | null): ReactNode => {
    if (!url) return null;
    const href = safeLinkHref(url);
    if (!href) return <span dir="ltr">{url}</span>;
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        dir="ltr"
        title={url}
        className="inline-flex max-w-full items-center gap-1 text-primary hover:underline"
      >
        <span className="min-w-0 truncate">{url.replace(/^https?:\/\//i, '')}</span>
        <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
      </a>
    );
  };

  const rows: Array<{ key: string; label: string; value: ReactNode; title?: string; ltr?: boolean; mono?: boolean }> = [
    { key: 'accepted', label: t('acceptedAt'), value: <time dateTime={acceptance.accepted_at}>{acceptedAt}</time> },
    { key: 'version', label: t('version'), value: acceptance.terms_version || '—', ltr: true },
    { key: 'terms', label: t('termsLink'), value: link(acceptance.terms_url) ?? '—' },
    { key: 'privacy', label: t('privacyLink'), value: link(acceptance.privacy_url) ?? '—' },
  ];
  if (acceptance.refund_url) rows.push({ key: 'refund', label: t('refundLink'), value: link(acceptance.refund_url) });
  if (acceptance.source) {
    rows.push({
      key: 'source',
      label: t('source'),
      value: acceptance.source === 'kustom' ? t('sourceKustom') : t('sourceCheckbox'),
    });
  }
  if (acceptance.locale) rows.push({ key: 'language', label: t('language'), value: languageName(acceptance.locale) });
  rows.push({ key: 'ip', label: t('ip'), value: acceptance.ip ?? t('notRecorded'), ltr: !!acceptance.ip, mono: !!acceptance.ip });
  rows.push({
    key: 'browser',
    label: t('browser'),
    value: acceptance.user_agent ? <span className="line-clamp-2">{acceptance.user_agent}</span> : t('notRecorded'),
    title: acceptance.user_agent ?? undefined,
    ltr: !!acceptance.user_agent,
  });
  if (acceptance.hash) {
    rows.push({
      key: 'hash',
      label: t('fingerprint'),
      value: `${acceptance.hash.slice(0, 16)}…`,
      title: acceptance.hash,
      ltr: true,
      mono: true,
    });
  }

  return (
    <Card className="shadow-none border-emerald-100" data-testid="order-terms-acceptance" data-state="accepted">
      {title}
      <CardContent className={`space-y-2 ${large ? 'text-sm' : 'text-xs'}`}>
        <p className="text-muted-foreground leading-relaxed">{t('summary')}</p>
        {acceptance.text && (
          <div className="space-y-0.5 border-t pt-2">
            <p className="text-muted-foreground">{t('text')}</p>
            <p dir="auto" lang={acceptance.locale ?? undefined} className="text-start wrap-break-word">
              {acceptance.text}
            </p>
          </div>
        )}
        <div className="space-y-1 border-t pt-2">
          {rows.map((row) => (
            <p key={row.key} className="flex justify-between gap-3">
              <span className="shrink-0 text-muted-foreground">{row.label}</span>
              <span
                dir={row.ltr ? 'ltr' : undefined}
                title={row.title}
                className={`min-w-0 text-end wrap-break-word ${row.mono ? 'font-mono' : ''}`}
              >
                {row.value}
              </span>
            </p>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
