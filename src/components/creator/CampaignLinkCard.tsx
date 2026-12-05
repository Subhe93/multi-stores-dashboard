'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { AlertTriangle, Check, Copy, Link2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { buildCampaignLink, campaignAutoApplyOn } from '@/lib/campaignLink';
import { storefrontBaseUrl, type MyStoreSummary } from '@/lib/useStorefrontUrl';

/** The slice of `GET /stores/my/store` the campaign link is built from. */
export type CampaignLinkStore = Pick<MyStoreSummary, 'slug' | 'custom_domain' | 'public_host'> & {
  checkout_settings?: unknown;
};

/**
 * The private campaign link of a promotion that has a coupon code
 * (`<store URL>/?<param>=<CODE>`) with a copy button, plus a hint when the
 * store does not apply codes from links yet. Renders nothing until both the
 * store and a saved code are known.
 */
export function CampaignLinkCard({
  code,
  store,
  inactive = false,
}: {
  code: string;
  store: CampaignLinkStore | null;
  /** The code is not usable now (disabled, expired, not started, used up): the link applies nothing. */
  inactive?: boolean;
}) {
  const t = useTranslations('creator');
  const [copied, setCopied] = useState(false);

  const link = store?.slug
    ? buildCampaignLink(storefrontBaseUrl(store), code, store.checkout_settings)
    : null;
  if (!link) return null;
  const autoApplyOn = campaignAutoApplyOn(store?.checkout_settings);

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard may be unavailable (insecure context); the link stays selectable.
    }
  };

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          <Link2 className="size-4 text-muted-foreground" />
          {t('promotionForm.campaignLinkTitle')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">{t('promotionForm.campaignLinkDesc')}</p>
        <div className="flex items-center gap-2">
          {/* URLs always read left to right, also in an RTL interface. */}
          <code
            dir="ltr"
            className="min-w-0 flex-1 select-all break-all rounded-md border bg-muted/50 px-3 py-1.5 text-start font-mono text-xs"
          >
            {link}
          </code>
          <Button type="button" variant="outline" size="sm" onClick={onCopy} className="shrink-0">
            {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
            <span aria-live="polite">
              {copied ? t('promotionForm.campaignLinkCopied') : t('promotionForm.campaignLinkCopy')}
            </span>
          </Button>
        </div>

        {!autoApplyOn && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            <p>
              {t('promotionForm.campaignLinkAutoApplyOff')}{' '}
              <Link href="/creator/settings?tab=store" className="font-medium underline underline-offset-2">
                {t('promotionForm.campaignLinkOpenSettings')}
              </Link>
            </p>
          </div>
        )}

        {inactive && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
          >
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            <p>{t('promotionForm.campaignLinkInactive')}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
