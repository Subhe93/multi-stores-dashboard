'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { api } from '@/lib/api';
import { resolveMediaUrl } from '@/lib/media';
import { useStoreType } from '@/lib/useStoreType';
import {
  BLOG_LIMITS,
  addProductChip,
  moveItem,
  productChipValue,
  relatedProductOptions,
  type BlogProductChip,
} from '@/lib/blog';

/**
 * Related products of a post (D9): up to 8, ordered. Search over the
 * owner's products and, on a marketplace store, the custom products. The
 * storefront shows them as product cards under the post.
 */
export function BlogRelatedProducts({
  token,
  locale,
  primaryLocale,
  value,
  onChange,
}: {
  token: string;
  locale: string;
  primaryLocale: string;
  value: BlogProductChip[];
  onChange: (next: BlogProductChip[]) => void;
}) {
  const t = useTranslations('blog.editor');
  const { storeType } = useStoreType();
  const includeCustom = storeType === 'MARKETPLACE';
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const key = `${debounced}|${includeCustom ? 1 : 0}|${locale}`;
  const [loaded, setLoaded] = useState<{ key: string; rows: BlogProductChip[] }>({ key: '', rows: [] });
  const full = value.length >= BLOG_LIMITS.products;

  useEffect(() => {
    const h = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(h);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ limit: '20' });
    if (debounced) params.set('search', debounced);
    const qs = params.toString();
    Promise.all([
      api<unknown>(`/products/mine?${qs}`, { token }).catch(() => null),
      includeCustom ? api<unknown>(`/custom-products?${qs}`, { token }).catch(() => null) : Promise.resolve(null),
    ]).then(([products, custom]) => {
      if (!cancelled) setLoaded({ key, rows: relatedProductOptions(products, custom, locale, primaryLocale) });
    });
    return () => {
      cancelled = true;
    };
  }, [token, debounced, includeCustom, locale, primaryLocale, key]);

  const options = useMemo(
    () =>
      loaded.rows
        .filter((r) => !value.some((v) => v.kind === r.kind && v.id === r.id))
        .map((r) => ({ value: productChipValue(r), label: r.title, imageUrl: resolveMediaUrl(r.image_url) ?? '' })),
    [loaded.rows, value],
  );

  return (
    <div className="space-y-2" id="blog-field-products">
      {value.length > 0 && (
        <ul className="space-y-1.5">
          {value.map((p, i) => {
            const image = resolveMediaUrl(p.image_url);
            return (
              <li key={productChipValue(p)} className="flex items-center gap-2 rounded-md border px-2 py-1">
                {image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- remote API-host thumbnail
                  <img src={image} alt="" className="size-8 shrink-0 rounded object-cover" />
                ) : (
                  <span className="size-8 shrink-0 rounded bg-zinc-100" aria-hidden />
                )}
                <span className="min-w-0 flex-1 truncate text-xs" dir="auto">{p.title || p.id}</span>
                <Button type="button" variant="ghost" size="icon" className="size-6" disabled={i === 0} aria-label={`${t('moveUp')}: ${p.title}`} onClick={() => onChange(moveItem(value, i, -1))}>
                  <ArrowUp className="size-3" />
                </Button>
                <Button type="button" variant="ghost" size="icon" className="size-6" disabled={i === value.length - 1} aria-label={`${t('moveDown')}: ${p.title}`} onClick={() => onChange(moveItem(value, i, 1))}>
                  <ArrowDown className="size-3" />
                </Button>
                <Button type="button" variant="ghost" size="icon" className="size-6" aria-label={`${t('removeProduct')}: ${p.title}`} onClick={() => onChange(value.filter((_x, j) => j !== i))}>
                  <X className="size-3" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {!full && (
        <SearchableSelect
          value=""
          options={options}
          onChange={(v) => {
            const row = loaded.rows.find((r) => productChipValue(r) === v);
            if (row) onChange(addProductChip(value, row));
          }}
          onSearchChange={setQuery}
          loading={loaded.key !== key}
          placeholder={t('addRelatedProduct')}
          searchPlaceholder={t('addRelatedProduct')}
        />
      )}
      <p className="text-[11px] text-muted-foreground">{t('relatedHint', { max: BLOG_LIMITS.products })}</p>
    </div>
  );
}
