'use client';

import { Suspense, useMemo } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowLeft, FlaskConical } from 'lucide-react';
import { AppPageHeader } from '@/components/apps/AppPageHeader';
import { ExperimentForm } from '@/components/ab-testing/ExperimentForm';
import { useAuth } from '@/lib/auth';
import { adminAbClient } from '@/lib/abTesting.api';

function NewExperiment() {
  const t = useTranslations('admin.abTesting');
  const router = useRouter();
  const { token } = useAuth();
  const client = useMemo(() => (token ? adminAbClient(token) : null), [token]);
  // Store preselected by the list's store filter.
  const store = useSearchParams().get('store') ?? '';

  if (!token || !client) return null;

  return (
    <div className="space-y-5">
      <Link href="/admin/ab-testing" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5 rtl:-scale-x-100" />
        {t('back')}
      </Link>
      <AppPageHeader icon={FlaskConical} title={t('newTitle')} subtitle={t('newSubtitle')} />
      <ExperimentForm
        client={client}
        token={token}
        experiment={null}
        initialStoreId={/^[0-9a-f-]{36}$/i.test(store) ? store : undefined}
        onOpen={(detail) => router.replace(`/admin/ab-testing/${detail.id}`)}
        onDeleted={() => router.replace('/admin/ab-testing')}
      />
    </div>
  );
}

/** Platform admin: create an A/B experiment (saved as a draft). */
export default function AdminAbTestingNewPage() {
  // useSearchParams needs a Suspense boundary.
  return (
    <Suspense>
      <NewExperiment />
    </Suspense>
  );
}
