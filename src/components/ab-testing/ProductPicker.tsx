'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { X } from 'lucide-react';
import { AB_MAX_PRODUCTS } from '@multi-stores/core/ab-testing';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import type { AbAuthoringClient } from '@/lib/abTesting.api';
import type { AbPickerProduct, AbProductRef } from '@/lib/abTesting';
import { resolveMediaUrl } from '@/lib/media';

const SEARCH_DEBOUNCE_MS = 300;
const keyOf = (p: Pick<AbProductRef, 'kind' | 'id'>) => `${p.kind}:${p.id}`;

interface ProductPickerProps {
  /** API of the author (admin or store owner); keep it stable (`useMemo`). */
  client: AbAuthoringClient;
  /** Store of the experiment. The owner's client searches the own store only. */
  storeId: string;
  value: AbProductRef[];
  onChange: (next: AbProductRef[]) => void;
  /** Experiment being edited: its own products are not "busy". */
  experimentId?: string;
  /** Locked (running or ended): chips only, no add / remove. */
  readOnly?: boolean;
}

/**
 * Products of ONE store for an experiment: search-driven select plus chips.
 * A product that already belongs to another active experiment is listed but
 * cannot be picked, with that experiment's name.
 */
export function ProductPicker({ client, storeId, value, onChange, experimentId, readOnly }: ProductPickerProps) {
  const t = useTranslations('abTesting.products');
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<AbPickerProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const requestId = useRef(0);

  useEffect(() => {
    if (readOnly || !storeId) return;
    const current = ++requestId.current;
    const ac = new AbortController();
    const handle = setTimeout(() => {
      setLoading(true);
      client.searchProducts(storeId, query, ac.signal)
        .then((items) => {
          if (current !== requestId.current) return;
          setFound(items);
          setFailed(false);
        })
        .catch(() => {
          if (current !== requestId.current || ac.signal.aborted) return;
          setFound([]);
          setFailed(true);
        })
        .finally(() => {
          if (current === requestId.current) setLoading(false);
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(handle);
      ac.abort();
    };
  }, [client, storeId, query, readOnly]);

  const onSearchChange = useCallback((q: string) => setQuery(q), []);

  const picked = new Set(value.map(keyOf));
  const full = value.length >= AB_MAX_PRODUCTS;
  const options = found.map((p) => {
    const busyElsewhere = p.busy_experiment && p.busy_experiment.id !== experimentId ? p.busy_experiment : null;
    const already = picked.has(keyOf(p));
    return {
      value: keyOf(p),
      label: p.title || t('untitled'),
      description: busyElsewhere
        ? t('busy', { name: busyElsewhere.name })
        : already
          ? t('alreadyPicked')
          : p.kind === 'custom_product'
            ? t('kindCustom')
            : undefined,
      disabled: !!busyElsewhere || already || full,
      imageUrl: resolveMediaUrl(p.image_url),
    };
  });

  const add = (optionKey: string) => {
    const product = found.find((p) => keyOf(p) === optionKey);
    if (!product || picked.has(optionKey) || full) return;
    onChange([...value, { kind: product.kind, id: product.id, title: product.title, slug: product.slug, image_url: product.image_url, status: product.status }]);
  };

  return (
    <div className="space-y-3">
      {!readOnly && (
        <SearchableSelect
          id="ab-products"
          options={options}
          value=""
          onChange={add}
          onSearchChange={onSearchChange}
          loading={loading}
          placeholder={t('add')}
          searchPlaceholder={t('search')}
          emptyText={failed ? t('loadFailed') : t('none')}
        />
      )}
      {value.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t('empty')}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {value.map((p) => (
            <li key={keyOf(p)} className="inline-flex max-w-full items-center gap-1.5 rounded-full border bg-white py-1 ps-3 pe-1.5 text-xs">
              <span className="truncate">{p.title || t('untitled')}</span>
              {!readOnly && (
                <button
                  type="button"
                  className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                  aria-label={t('remove', { title: p.title || t('untitled') })}
                  onClick={() => onChange(value.filter((v) => keyOf(v) !== keyOf(p)))}
                >
                  <X className="size-3" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-[11px] text-muted-foreground">{t('count', { count: value.length, max: AB_MAX_PRODUCTS })}</p>
    </div>
  );
}
