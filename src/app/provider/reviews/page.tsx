'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, CheckSquare, Clock, Package } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { api, API_ORIGIN } from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useLocale, useTranslations } from 'next-intl';
import { formatProviderDate } from '@/lib/providerReviews';

const API_BASE = API_ORIGIN;
function resolveUrl(url?: string | null): string {
  if (!url) return '';
  if (url.startsWith('http')) return url;
  return `${API_BASE}${url}`;
}

interface PendingCustomProduct {
  id: string;
  submitted_at: string | null;
  pricing_type: string;
  final_price: number;
  margin_amount: number | null;
  product: {
    id: string;
    base_price: number;
    translations: { locale: string; title: string }[];
    images: { url: string }[];
  };
  creator: { display_name: string };
  translations: { locale: string; title: string }[];
  mockup_images: { url: string }[];
}

export default function ProviderReviewsPage() {
  const { token } = useAuth();
  const router = useRouter();
  const t = useTranslations('provider');
  const tc = useTranslations('common');
  const [items, setItems] = useState<PendingCustomProduct[]>([]);
  const locale = useLocale();
  const [loading, setLoading] = useState(true);
  // A failed load shows an error with retry, never the "all up to date" state.
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  // The first load starts in the loading state; a retry resets it here, not in the effect.
  const retry = useCallback(() => {
    setLoading(true);
    setError(false);
    setReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    api<{ data: PendingCustomProduct[] }>('/custom-products/pending-reviews', { token })
      .then((res) => {
        if (!cancelled) setItems(res?.data ?? []);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, reloadKey]);

  const formatDate = (s?: string | null) => formatProviderDate(s, locale);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t('customProductReviews')}</h1>
        <p className="text-sm text-muted-foreground">
          {t('customProductReviewsSubtitle')}
        </p>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground py-12 text-center">{tc('loading')}</p>
      ) : error ? (
        <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-500">
            <AlertCircle className="size-6" />
          </div>
          <p className="text-sm text-destructive">{t('reviewsLoadError')}</p>
          <Button variant="outline" size="sm" onClick={retry}>
            {tc('retry')}
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-100 text-zinc-400">
            <CheckSquare className="size-6" />
          </div>
          <p className="text-sm font-medium">{t('noPendingReviews')}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {t('allCustomProductsUpToDate')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item) => {
            const title = item.translations?.find((t) => t.locale === 'en')?.title
              || item.translations?.[0]?.title
              || t('untitled');
            const baseTitle = item.product.translations?.find((t) => t.locale === 'en')?.title
              || item.product.translations?.[0]?.title;
            const imgUrl = item.mockup_images?.[0]?.url || item.product.images?.[0]?.url;

            return (
              <Card
                key={item.id}
                className="shadow-none cursor-pointer hover:shadow-md transition-shadow"
                onClick={() => router.push(`/provider/reviews/${item.id}`)}
              >
                <CardContent className="p-3">
                  <div className="aspect-square w-full rounded-lg overflow-hidden bg-zinc-100 mb-3">
                    {imgUrl ? (
                      <img
                        src={resolveUrl(imgUrl)}
                        alt={title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-zinc-300">
                        <Package className="w-12 h-12" />
                      </div>
                    )}
                  </div>
                  <p className="text-sm font-semibold truncate">{title}</p>
                  <p className="text-xs text-muted-foreground truncate mt-0.5">
                    {t('byCreator', { name: item.creator.display_name })}
                  </p>
                  {baseTitle && (
                    <p className="text-[10px] text-muted-foreground truncate mt-1">
                      {t('baseLabel', { title: baseTitle })}
                    </p>
                  )}
                  <div className="flex items-center gap-1 mt-2 text-[10px] text-muted-foreground">
                    <Clock className="w-3 h-3" />
                    {t('submittedDate', { date: formatDate(item.submitted_at) })}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}