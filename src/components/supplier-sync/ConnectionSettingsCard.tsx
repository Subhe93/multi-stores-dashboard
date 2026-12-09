'use client';

import { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { RowCheckbox } from '@/components/common/RowCheckbox';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { ToggleSwitch } from '@/components/common/ToggleSwitch';
import { useTransientFlag } from '@/lib/useTransientFlag';
import {
  FETCH_MODES,
  LANGUAGE_TAG,
  PRICE_BASES,
  PRICE_TIERS,
  SUPPLIER_ENVIRONMENTS,
  SUPPLIER_WAREHOUSES,
  brandOptions,
  environmentChanged,
  languageLabel,
  settingsDirty,
  settingsFromConnection,
  settingsIssues,
  toggleWarehouse,
  type SettingsForm,
  type SupplierConnectionView,
  type SupplierConnectorView,
} from '@/lib/supplierSync';
import { saveSupplierSettings } from '@/lib/supplierSync.api';
import { platformCategoryOptions } from '@/lib/supplierSyncApply';
import { listPlatformCategories } from '@/lib/supplierSyncApply.api';
import { useSupplierError } from './useSupplierError';

interface ConnectionSettingsCardProps {
  token: string;
  connector: SupplierConnectorView;
  connection: SupplierConnectionView | null;
  onChange: (connection: SupplierConnectionView) => void;
}

/**
 * Connection settings: supplier environment, brand, source language, outlet
 * items, warehouses and the price rules. The save sends no login field, so it
 * asks for no step-up. Changing the environment asks for a confirmation first
 * because the connection must be verified again afterwards.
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
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, flashSaved] = useTransientFlag();
  const [platformCategories, setPlatformCategories] = useState<{ value: string; label: string }[] | null>(null);
  const form = draft ?? stored;
  const dirty = settingsDirty(form, stored);
  const issues = settingsIssues(form);
  const envChanged = environmentChanged(form, stored);

  // The platform category tree for the "file imported products under" select.
  useEffect(() => {
    let cancelled = false;
    listPlatformCategories(token)
      .then((nodes) => {
        if (!cancelled) setPlatformCategories(platformCategoryOptions(nodes, locale));
      })
      .catch(() => {
        // Without the list the select stays empty and the stored choice is kept.
        if (!cancelled) setPlatformCategories([]);
      });
    return () => {
      cancelled = true;
    };
  }, [token, locale]);
  const categoryChoices = useMemo(() => {
    const list = platformCategories ?? [];
    const stored = form.platform_category_id;
    return stored && !list.some((c) => c.value === stored) ? [{ value: stored, label: stored }, ...list] : list;
  }, [platformCategories, form.platform_category_id]);

  const brandChoices = useMemo(
    () => brandOptions(connector).map((value) => ({ value, label: tcat.has(value) ? tcat(value) : value })),
    [connector, tcat],
  );
  const languageChoices = useMemo(
    () => connector.languages.map((value) => ({ value, label: languageLabel(value, locale) })),
    [connector.languages, locale],
  );
  const baseChoices = useMemo(() => PRICE_BASES.map((value) => ({ value, label: t(`priceBases.${value}`) })), [t]);
  const tierChoices = useMemo(() => PRICE_TIERS.map((value) => ({ value, label: t(`priceTiers.${value}`) })), [t]);
  const fetchChoices = useMemo(() => FETCH_MODES.map((value) => ({ value, label: t(`fetchModes.${value}`) })), [t]);

  const patch = (next: Partial<SettingsForm>) => {
    setError(null);
    setDraft({ ...form, ...next });
  };

  const save = async () => {
    setConfirmOpen(false);
    if (saving || !dirty || issues.length > 0) return;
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

  const onSave = () => {
    if (envChanged) setConfirmOpen(true);
    else void save();
  };

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">{t('title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <Label id="supplier-environment-label" className="text-xs">{t('environment')}</Label>
          <div role="radiogroup" aria-labelledby="supplier-environment-label" className="flex flex-wrap gap-2">
            {SUPPLIER_ENVIRONMENTS.map((value) => (
              <Button
                key={value}
                type="button"
                size="sm"
                role="radio"
                aria-checked={form.environment === value}
                variant={form.environment === value ? 'default' : 'outline'}
                disabled={saving}
                onClick={() => patch({ environment: value })}
              >
                {t(`environments.${value}`)}
              </Button>
            ))}
          </div>
          <p className="text-[11px] text-muted-foreground">{t('environmentHint')}</p>
          {form.environment === 'development' && (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>{t('developmentWarning')}</span>
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="supplier-brand" className="text-xs">{t('brand')}</Label>
            <SearchableSelect id="supplier-brand" options={brandChoices} value={form.brand} onChange={(brand) => patch({ brand })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="supplier-language" className="text-xs">{t('language')}</Label>
            {languageChoices.length > 0 ? (
              <SearchableSelect id="supplier-language" options={languageChoices} value={form.language} onChange={(language) => patch({ language })} />
            ) : (
              <Input
                id="supplier-language"
                dir="ltr"
                spellCheck={false}
                autoCapitalize="none"
                maxLength={5}
                value={form.language}
                onChange={(e) => patch({ language: e.target.value.trim() })}
                aria-invalid={!LANGUAGE_TAG.test(form.language)}
                className="h-9"
              />
            )}
            <p className={`text-[11px] ${issues.includes('languageInvalid') ? 'text-red-600' : 'text-muted-foreground'}`}>
              {issues.includes('languageInvalid') ? t('issues.languageInvalid') : t('languageHint')}
            </p>
          </div>
        </div>

        <div className="space-y-1.5 sm:max-w-md">
          <Label htmlFor="supplier-platform-category" className="text-xs">{t('platformCategory')}</Label>
          <SearchableSelect
            id="supplier-platform-category"
            options={categoryChoices}
            value={form.platform_category_id}
            onChange={(platform_category_id) => patch({ platform_category_id })}
            placeholder={t('platformCategoryPlaceholder')}
            searchPlaceholder={t('platformCategorySearch')}
            loading={platformCategories === null}
          />
          <p className="text-[11px] text-muted-foreground">{t('platformCategoryHint')}</p>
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

        <fieldset className="space-y-2">
          <legend className="text-xs font-medium">{t('warehouses')}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {SUPPLIER_WAREHOUSES.map((code) => (
              <label key={code} className="flex cursor-pointer items-center gap-2 rounded-md border bg-white px-3 py-2 text-sm">
                <RowCheckbox
                  checked={form.warehouses.includes(code)}
                  disabled={saving}
                  onChange={() => patch({ warehouses: toggleWarehouse(form.warehouses, code, !form.warehouses.includes(code)) })}
                  aria-label={t(`warehouse.${code}`)}
                />
                <span className="font-medium">{t(`warehouse.${code}`)}</span>
                <bdi dir="ltr" className="ms-auto font-mono text-[11px] text-muted-foreground">{code}</bdi>
              </label>
            ))}
          </div>
          <p className={`text-[11px] ${issues.includes('warehousesRequired') ? 'text-red-600' : 'text-muted-foreground'}`}>
            {issues.includes('warehousesRequired') ? t('issues.warehousesRequired') : t('warehousesHint')}
          </p>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="supplier-price-base" className="text-xs">{t('priceBase')}</Label>
            <SearchableSelect id="supplier-price-base" options={baseChoices} value={form.price_base} onChange={(v) => patch({ price_base: v as SettingsForm['price_base'] })} />
            <p className="text-[11px] text-muted-foreground">{t('priceBaseHint')}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="supplier-price-tier" className="text-xs">{t('priceTier')}</Label>
            <SearchableSelect id="supplier-price-tier" options={tierChoices} value={form.price_tier} onChange={(v) => patch({ price_tier: v as SettingsForm['price_tier'] })} />
            <p className="text-[11px] text-muted-foreground">{t('priceTierHint')}</p>
          </div>
        </div>

        <details className="rounded-lg border bg-zinc-50/60 px-4 py-3">
          <summary className="cursor-pointer text-xs font-medium">{t('advanced')}</summary>
          <div className="mt-3 max-w-sm space-y-1.5">
            <Label htmlFor="supplier-fetch-mode" className="text-xs">{t('fetchMode')}</Label>
            <SearchableSelect id="supplier-fetch-mode" options={fetchChoices} value={form.fetch_mode} onChange={(v) => patch({ fetch_mode: v as SettingsForm['fetch_mode'] })} />
            <p className="text-[11px] text-muted-foreground">{t('fetchModeHint')}</p>
          </div>
        </details>

        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" onClick={onSave} disabled={saving || !dirty || issues.length > 0}>
            {saving && <Loader2 className="animate-spin" />}
            {t('save')}
          </Button>
          <div aria-live="polite">
            {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
            {saved && !error && <p className="text-xs font-medium text-emerald-600">{t('saved')}</p>}
          </div>
        </div>
      </CardContent>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t('environmentConfirm.title')}
        description={t(`environmentConfirm.${form.environment}`)}
        confirmLabel={t('environmentConfirm.confirm')}
        busy={saving}
        onConfirm={() => void save()}
      />
    </Card>
  );
}
