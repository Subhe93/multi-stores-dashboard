'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ToggleSwitch } from '@/components/common/ToggleSwitch';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { adminSaveStoreSettings } from '@/lib/abTesting.api';
import { useAbError } from './useAbError';

interface ConsentSettingCardProps {
  requireConsent: boolean;
  /** Admin: token + store id make the switch editable. Owner: read-only. */
  admin?: { token: string; storeId: string; onSaved: (requireConsent: boolean) => void };
}

/**
 * Store setting "require statistics consent". Off (default): every visitor
 * takes part. On: a visitor who has not accepted statistics cookies sees A
 * and is not counted. Platform admin only; the owner sees the value.
 */
export function ConsentSettingCard({ requireConsent, admin }: ConsentSettingCardProps) {
  const t = useTranslations('abTesting.consent');
  const abError = useAbError();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = async (next: boolean) => {
    if (!admin || saving) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await adminSaveStoreSettings(admin.token, admin.storeId, next);
      admin.onSaved(saved.settings.require_consent);
    } catch (err) {
      setError(abError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="shadow-none">
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0 pb-3">
        <CardTitle className="text-sm font-semibold">{t('title')}</CardTitle>
        {admin ? (
          <ToggleSwitch checked={requireConsent} disabled={saving} onChange={toggle} label={t('title')} />
        ) : (
          <Badge variant="outline" className="text-[10px]">
            {requireConsent ? t('on') : t('off')}
          </Badge>
        )}
      </CardHeader>
      <CardContent className="space-y-2 text-xs text-muted-foreground">
        <p>{requireConsent ? t('onText') : t('offText')}</p>
        <p>{admin ? t('storeWide') : t('adminOnly')}</p>
        {admin && <p>{t('limitation')}</p>}
        {error && <p className="text-red-600">{error}</p>}
      </CardContent>
    </Card>
  );
}
