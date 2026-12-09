'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { AppSettingsFooter } from '@/components/apps/AppSettingsFooter';
import { useStoreAppSettingsForm } from '@/components/apps/useStoreAppSettingsForm';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { ToggleSwitch } from '@/components/common/ToggleSwitch';
import {
  QUOTE_MAIL_INTRO_MAX,
  QUOTE_MAIL_LOCALES,
  QUOTE_MAIL_SUBJECT_MAX,
  QUOTE_MAIL_TEXT_KEYS,
  QUOTE_PHONE_MODES,
  QUOTE_PRIVACY_PATH_MAX,
  normalizeQuoteSettings,
  prepareQuoteSettings,
  quoteMailFieldId,
  quoteSettingsIssues,
  sameQuoteSettings,
  type QuoteMailLocale,
  type QuoteMailTextKey,
  type QuotePhoneMode,
  type QuoteSettingsForm,
  type QuoteSettingsIssue,
} from '@/lib/quoteRequests';
import type { MyStoreAppView } from '@/lib/storeApps.registry';
import { PaymentMethodWarning } from './PaymentMethodWarning';

/**
 * Settings of the `catalog_quote` app: what the request form asks for, the
 * request number prefix and the own mail texts (Swedish and English). Saved
 * as one object through PUT /stores/my/apps/catalog_quote. Every field is
 * checked here first, so a problem is named next to its field.
 */
export function QuoteSettingsPanel({ app, token }: { app: MyStoreAppView; token: string }) {
  const t = useTranslations('quoteRequests.settings');
  const { form, update, saving, dirty, save, error, saved } = useStoreAppSettingsForm<QuoteSettingsForm>({
    app,
    token,
    normalize: normalizeQuoteSettings,
    same: sameQuoteSettings,
    prepare: prepareQuoteSettings,
    fallbackError: t('saveFailed'),
  });
  const [issues, setIssues] = useState<QuoteSettingsIssue[]>([]);
  const issueOf = (field: string) => issues.find((i) => i.field === field);

  const change = <K extends keyof QuoteSettingsForm>(key: K, value: QuoteSettingsForm[K]) => {
    setIssues([]);
    update(key, value);
  };

  const setMailText = (locale: QuoteMailLocale, key: QuoteMailTextKey, value: string) =>
    change('mail', { ...form.mail, [locale]: { ...form.mail[locale], [key]: value } });

  const onSave = () => {
    const found = quoteSettingsIssues(form);
    setIssues(found);
    if (found.length > 0) {
      // Jump to the first field with a problem.
      document.getElementById(found[0].field)?.focus();
      return;
    }
    void save();
  };

  const phoneOptions = useMemo(() => QUOTE_PHONE_MODES.map((value) => ({ value, label: t(`form.phoneModes.${value}`) })), [t]);

  const fieldError = (field: string) => {
    const issue = issueOf(field);
    if (!issue) return null;
    return (
      <p id={`${field}-error`} role="alert" className="text-[11px] text-red-600">
        {t(`issues.${issue.kind}`, { max: issue.kind === 'introTooLong' ? QUOTE_MAIL_INTRO_MAX : QUOTE_MAIL_SUBJECT_MAX })}
      </p>
    );
  };

  const toggleRow = (id: string, label: string, hint: string, checked: boolean, onChange: (next: boolean) => void) => (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0 space-y-1">
        <label htmlFor={id} className="block text-sm font-medium">
          {label}
        </label>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <ToggleSwitch id={id} checked={checked} disabled={saving} onChange={onChange} label={label} />
    </div>
  );

  return (
    <div className="space-y-5">
      <PaymentMethodWarning token={token} />

      <Card className="shadow-none">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">{t('title')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <dl className="grid gap-4 rounded-md border bg-zinc-50 px-3 py-3 text-sm sm:grid-cols-2">
            <div className="space-y-0.5">
              <dt className="text-xs text-muted-foreground">{t('mode.label')}</dt>
              <dd className="font-medium">{t('mode.value')}</dd>
              <dd className="text-xs text-muted-foreground">{t('mode.hint')}</dd>
            </div>
            <div className="space-y-0.5">
              <dt className="text-xs text-muted-foreground">{t('priceVisibility.label')}</dt>
              <dd className="font-medium">{t('priceVisibility.public')}</dd>
              <dd className="text-xs text-muted-foreground">{t('priceVisibility.loginOnly')}</dd>
            </div>
          </dl>

          {toggleRow('quote-org-number-required', t('orgNumber.label'), t('orgNumber.hint'), form.org_number_required, (next) =>
            change('org_number_required', next),
          )}

          <div className="space-y-4 border-t pt-4">
            <p className="text-sm font-semibold">{t('form.title')}</p>
            <div className="max-w-xs space-y-1.5">
              <Label htmlFor="quote-form-phone" className="text-xs">
                {t('form.phone')}
              </Label>
              <SearchableSelect
                id="quote-form-phone"
                options={phoneOptions}
                value={form.form.phone}
                onChange={(phone) => change('form', { ...form.form, phone: phone as QuotePhoneMode })}
              />
            </div>
            {toggleRow('quote-form-needed-by', t('form.neededBy'), t('form.neededByHint'), form.form.needed_by, (needed_by) =>
              change('form', { ...form.form, needed_by }),
            )}
            {toggleRow('quote-form-print-choice', t('form.printChoice'), t('form.printChoiceHint'), form.form.print_choice, (print_choice) =>
              change('form', { ...form.form, print_choice }),
            )}
          </div>

          <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="quote-privacy-path" className="text-xs">
                {t('privacyPath.label')}
              </Label>
              <Input
                id="quote-privacy-path"
                dir="ltr"
                value={form.privacy_path}
                maxLength={QUOTE_PRIVACY_PATH_MAX}
                aria-invalid={!!issueOf('quote-privacy-path')}
                aria-describedby={issueOf('quote-privacy-path') ? 'quote-privacy-path-error' : undefined}
                onChange={(e) => change('privacy_path', e.target.value)}
              />
              {fieldError('quote-privacy-path') ?? <p className="text-[11px] text-muted-foreground">{t('privacyPath.hint')}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="quote-number-prefix" className="text-xs">
                {t('numberPrefix.label')}
              </Label>
              <Input
                id="quote-number-prefix"
                dir="ltr"
                className="max-w-32 uppercase"
                value={form.number_prefix}
                maxLength={6}
                aria-invalid={!!issueOf('quote-number-prefix')}
                aria-describedby={issueOf('quote-number-prefix') ? 'quote-number-prefix-error' : undefined}
                onChange={(e) => change('number_prefix', e.target.value.toUpperCase())}
              />
              {fieldError('quote-number-prefix') ?? (
                <p className="text-[11px] text-muted-foreground">
                  {t('numberPrefix.hint', { example: `${form.number_prefix || 'OF'}-${new Date().getUTCFullYear()}-0001` })}
                </p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="shadow-none">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">{t('mail.title')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <p className="text-xs text-muted-foreground">
            {t('mail.hint', { number: '{number}', store: '{store}', company: '{company}' })}
          </p>
          {QUOTE_MAIL_LOCALES.map((locale) => (
            <fieldset key={locale} className="space-y-3 border-t pt-4">
              <legend className="float-start mb-3 w-full text-sm font-semibold">{t(`mail.locale.${locale}`)}</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                {QUOTE_MAIL_TEXT_KEYS.map((key) => {
                  const id = quoteMailFieldId(locale, key);
                  const invalid = !!issueOf(id);
                  const common = {
                    id,
                    lang: locale,
                    value: form.mail[locale][key],
                    placeholder: t('mail.builtIn'),
                    'aria-invalid': invalid,
                    'aria-describedby': invalid ? `${id}-error` : undefined,
                  };
                  return (
                    <div key={key} className="space-y-1.5">
                      <Label htmlFor={id} className="text-xs">
                        {t(`mail.${key}`)}
                      </Label>
                      {key.endsWith('_subject') ? (
                        <Input {...common} maxLength={QUOTE_MAIL_SUBJECT_MAX} onChange={(e) => setMailText(locale, key, e.target.value)} />
                      ) : (
                        <Textarea
                          {...common}
                          rows={4}
                          maxLength={QUOTE_MAIL_INTRO_MAX}
                          onChange={(e) => setMailText(locale, key, e.target.value)}
                        />
                      )}
                      {fieldError(id)}
                    </div>
                  );
                })}
              </div>
            </fieldset>
          ))}
          <AppSettingsFooter error={error} saved={saved} savedLabel={t('saved')} saving={saving} dirty={dirty} onSave={onSave} />
        </CardContent>
      </Card>
    </div>
  );
}
