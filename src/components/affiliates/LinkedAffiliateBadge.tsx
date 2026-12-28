'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Handshake } from 'lucide-react';
import { affiliatesNavVisible, linkedBadgeName, linkedPromotionMap, type LinkedPromotionInfo } from '@/lib/affiliates';
import { getLinkedPromotions } from '@/lib/affiliates.api';
import { useStoreApps } from '@/lib/useStoreApps';

/**
 * promotion_id -> affiliate link of the store's coupons. Asks the API only
 * while the affiliates app is available or enabled, so every other store's
 * coupon pages make no extra request. A failure just shows no badge.
 */
export function useLinkedAffiliates(token: string | null | undefined): Map<string, LinkedPromotionInfo> {
  const { apps } = useStoreApps();
  const active = affiliatesNavVisible(apps);
  const [links, setLinks] = useState<Map<string, LinkedPromotionInfo>>(() => new Map());

  useEffect(() => {
    if (!token || !active) return;
    let cancelled = false;
    getLinkedPromotions(token)
      .then((res) => {
        if (!cancelled) setLinks(linkedPromotionMap(res));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [token, active]);

  return links;
}

/**
 * Read-only "Linked to affiliate: <name>" pill on a coupon, so the owner
 * does not pause or rename a campaign code by mistake.
 */
export function LinkedAffiliateBadge({ info }: { info: LinkedPromotionInfo | undefined }) {
  const t = useTranslations('creator.affiliates');
  if (!info) return null;
  const name = linkedBadgeName(info);
  return (
    <span
      title={info.status === 'ENDED' ? t('linked.endedHint') : t('linked.hint')}
      className={`inline-flex h-5 max-w-full items-center gap-1 rounded-full border px-2 text-[10px] font-medium ${
        info.status === 'ENDED' ? 'border-zinc-200 bg-zinc-50 text-zinc-600' : 'border-violet-200 bg-violet-50 text-violet-700'
      }`}
    >
      <Handshake aria-hidden className="size-3 shrink-0" />
      <span dir="auto" className="truncate">
        {info.status === 'ENDED' ? t('linked.badgeEnded', { name }) : t('linked.badge', { name })}
      </span>
    </span>
  );
}
