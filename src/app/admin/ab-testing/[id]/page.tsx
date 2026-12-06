'use client';

import { Suspense, useMemo } from 'react';
import { useParams } from 'next/navigation';
import { ExperimentEditor } from '@/components/ab-testing/ExperimentEditor';
import { useAuth } from '@/lib/auth';
import { adminAbClient } from '@/lib/abTesting.api';

function ExperimentPage() {
  const { id } = useParams<{ id: string }>();
  const { token } = useAuth();
  const client = useMemo(() => (token ? adminAbClient(token) : null), [token]);

  if (!token || !client) return null;

  return <ExperimentEditor client={client} token={token} experimentId={id} basePath="/admin/ab-testing" />;
}

/** Platform admin: one A/B experiment (setup and results). */
export default function AdminAbTestingExperimentPage() {
  // The editor reads the search params (useUrlTab): keep it inside a Suspense boundary.
  return (
    <Suspense>
      <ExperimentPage />
    </Suspense>
  );
}
