'use client';

import { useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { ToggleSwitch } from '@/components/common/ToggleSwitch';
import { useTransientFlag } from '@/lib/useTransientFlag';
import {
  languageLabel,
  settingsDirty,
  settingsFromConnection,
  type SettingsForm,
  type SupplierConnectionView,
  type SupplierConnectorView,
} from '@/lib/supplierSync';
import { saveSupplierSettings } from '@/lib/supplierSync.api';
import { useSupplierError } from './useSupplierError';

interface ConnectionSettingsCardProps {
  token: string;
  connector: SupplierConnectorView;
  connection: SupplierConnectionView | null;
  onChange: (connection: SupplierConnectionView) => void;
}

/**
 * Catalog settings of the connection: which catalog, outlet items, source
 * language. The save sends no login field, so it asks for no step-up.
 */
export function ConnectionSettingsCard({ token, connector, connection, onChange }: ConnectionSettingsCardProps) {
  const t = useTranslations('supplierSync.settings');
  const tcat = useTranslations('supplierSync.catalogs');
  const locale = useLocale();
  const { describe } = useSupplierError();
  const stored = useMemo(() => settingsFromConnection(connection, connector), [connection, connector]);
  // Edits on top of the stored values; null = show the stored ones.
  const [draft, setDraft] = useState<SettingsForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, flashSaved] = useTransientFlag();
  const form = draft ?? stored;
  const dirty = settingsDirty(form, stored);

  const catalogOptions = useMemo(
    () => connector.catalogs.map((value) => ({ value, label: tcat.has(value) ? tcat(value) : value })),
    [connector.catalogs, tcat],
  );
  const languageOptions = useMemo(
    () => connector.languages.map((value) => ({ value, label: languageLabel(value, locale) })),
    [connector.languages, locale],
  );

  const patch = (next: Partial<SettingsForm>) => {
    setError(null);
    setDraft({ ...form, ...next });
  };

  const save = async () => {
    if (saving || !dirty) return;
    setSaving(true);
    setError(null);
    try {
      onChange(await saveSupplierSettings(token, connector.key, form));
      setDraft(null);
      flashSaved();
    } catch (err) {
      setError(describe(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">{t('title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="supplier-catalog" className="text-xs">{t('catalog')}</Label>
            <SearchableSelect id="supplier-catalog" options={catalogOptions} value={form.catalog} onChange={(catalog) => patch({ catalog })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="supplier-language" className="text-xs">{t('language')}</Label>
            <SearchableSelect id="supplier-language" options={languageOptions} value={form.language} onChange={(language) => patch({ language })} />
            <p className="text-[11px] text-muted-foreground">{t('languageHint')}</p>
          </div>
        </div>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <label htmlFor="supplier-outlet" className="block text-sm font-medium">{t('outlet')}</label>
            <p className="text-xs text-muted-foreground">{t('outletHint')}</p>
          </div>
          <ToggleSwitch
            id="supplier-outlet"
            checked={form.include_outlet}
            disabled={saving}
            onChange={(include_outlet) => patch({ include_outlet })}
            label={t('outlet')}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" onClick={() => void save()} disabled={saving || !dirty}>
            {saving && <Loader2 className="animate-spin" />}
            {t('save')}
          </Button>
          <div aria-live="polite">
            {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
            {saved && !error && <p className="text-xs font-medium text-emerald-600">{t('saved')}</p>}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
