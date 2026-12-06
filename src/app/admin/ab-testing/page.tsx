'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { FlaskConical, Plus } from 'lucide-react';
import { AppPageHeader } from '@/components/apps/AppPageHeader';
import { ExperimentList } from '@/components/ab-testing/ExperimentList';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { adminAbClient, adminSearchStores, type AbStoreOption } from '@/lib/abTesting.api';

const SEARCH_DEBOUNCE_MS = 300;
const ALL = 'ALL';

/**
 * Platform admin: every A/B experiment, filtered by store and status. The
 * admin authors on any store; the owner of an independent store authors on
 * the own store from the creator area (same table and form).
 */
export default function AdminAbTestingPage() {
  const t = useTranslations('admin.abTesting');
  const { token } = useAuth();
  const client = useMemo(() => (token ? adminAbClient(token) : null), [token]);

  const [storeId, setStoreId] = useState<string>(ALL);
  const [stores, setStores] = useState<AbStoreOption[]>([]);
  // The picked store stays in the options while a search no longer lists it.
  const [pickedStore, setPickedStore] = useState<AbStoreOption | null>(null);
  const [storeQuery, setStoreQuery] = useState('');
  const [storesLoading, setStoresLoading] = useState(false);

  // Store filter (remote search): only stores that have the app available.
  useEffect(() => {
    if (!token) return;
    const ac = new AbortController();
    const handle = setTimeout(() => {
      setStoresLoading(true);
      adminSearchStores(token, storeQuery, ac.signal)
        .then((list) => {
          if (!ac.signal.aborted) setStores(list.filter((s) => s.available));
        })
        .catch(() => {
          if (!ac.signal.aborted) setStores([]);
        })
        .finally(() => {
          if (!ac.signal.aborted) setStoresLoading(false);
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(handle);
      ac.abort();
    };
  }, [token, storeQuery]);

  // A new function per store filter: the table starts again from page 1.
  const list = useCallback(
    (params: { status?: string; search?: string; page: number; limit: number }) => {
      if (!client) return Promise.reject(new Error('Not signed in'));
      return client.list({ ...params, store_id: storeId === ALL ? undefined : storeId });
    },
    [client, storeId],
  );

  if (!client) return null;

  const newHref = storeId === ALL ? '/admin/ab-testing/new' : `/admin/ab-testing/new?store=${encodeURIComponent(storeId)}`;

  return (
    <div className="space-y-5">
      <AppPageHeader
        icon={FlaskConical}
        title={t('title')}
        subtitle={t('subtitle')}
        actions={
          <Link href={newHref} className={buttonVariants({ size: 'sm' })}>
            <Plus />
            {t('new')}
          </Link>
        }
      />

      <ExperimentList
        basePath="/admin/ab-testing"
        list={list}
        client={client}
        showStore
        filters={
          <div className="w-56">
            <SearchableSelect
              value={storeId}
              onChange={(v) => {
                setStoreId(v);
                setPickedStore(stores.find((s) => s.store_id === v) ?? (v === pickedStore?.store_id ? pickedStore : null));
              }}
              onSearchChange={setStoreQuery}
              loading={storesLoading}
              options={[
                { value: ALL, label: t('allStores') },
                ...[...(pickedStore && !stores.some((s) => s.store_id === pickedStore.store_id) ? [pickedStore] : []), ...stores].map((s) => ({
                  value: s.store_id,
                  label: s.store_name || s.store_slug,
                  description: s.store_slug,
                })),
              ]}
              searchPlaceholder={t('storeSearch')}
            />
          </div>
        }
      />
    </div>
  );
}
