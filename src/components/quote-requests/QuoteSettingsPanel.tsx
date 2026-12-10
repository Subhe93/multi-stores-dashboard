'use client';

import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useTranslations } from 'next-intl';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useStoreAppSettingsForm } from '@/components/apps/useStoreAppSettingsForm';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { ToggleSwitch } from '@/components/common/ToggleSwitch';
import {
  QUOTE_FROM_BASES,
  QUOTE_MAIL_INTRO_MAX,
  QUOTE_MAIL_LOCALES,
  QUOTE_MAIL_SUBJECT_MAX,
  QUOTE_MAIL_TEXT_KEYS,
  QUOTE_PHONE_MODES,
  QUOTE_PRIVACY_PATH_MAX,
  QUOTE_STOCK_DISPLAYS,
  QUOTE_STOCK_NOTE_LOCALES,
  QUOTE_STOCK_NOTE_MAX,
  QUOTE_TIER_SCOPES,
  normalizeQuoteSettings,
  prepareQuoteSettings,
  quoteMailFieldId,
  quoteMailLocaleOf,
  quoteSettingsIssues,
  quoteSettingsTabOf,
  quoteStockNoteFieldId,
  sameQuoteSettings,
  stockNoteForMode,
  stockNoteMode,
  type QuoteFromBasis,
  type QuoteMailLocale,
  type QuoteMailTextKey,
  type QuotePhoneMode,
  type QuoteSettingsForm,
  type QuoteSettingsIssue,
  type QuoteSettingsTab,
  type QuoteStockDisplay,
  type QuoteStockNoteLocale,
  type QuoteTierScope,
  type StockNoteMode,
} from '@/lib/quoteRequests';
import type { MyStoreAppView } from '@/lib/storeApps.registry';
import { cn } from '@/lib/utils';
import { BandsEditor } from './BandsEditor';
import { PaymentMethodWarning } from './PaymentMethodWarning';

/** Small red dot on a tab that holds a field with a problem. */
function IssueDot({ label }: { label: string }) {
  return (
    <>
      <span aria-hidden className="inline-block size-2 shrink-0 rounded-full bg-red-500" />
      <span className="sr-only">{label}</span>
    </>
  );
}

/**
 * Settings of the `catalog_quote` app: what the request form asks for, the
 * request number prefix, the quantity bands, the stock display and the own
 * mail texts (Swedish and English). Split into tabs over one form state, so
 * switching tabs never loses an edit; saved as one object through
 * PUT /stores/my/apps/catalog_quote from a save bar that stays in view.
 * Every field is checked here first, so a problem is named next to its field
 * and the tab holding it is opened.
 */
export function QuoteSettingsPanel({ app, token }: { app: MyStoreAppView; token: string }) {
  const t = useTranslations('quoteRequests.settings');
  const tc = useTranslations('common');
  const { form, update, saving, dirty, save, error, saved } = useStoreAppSettingsForm<QuoteSettingsForm>({
    app,
    token,
    normalize: normalizeQuoteSettings,
    same: sameQuoteSettings,
    prepare: prepareQuoteSettings,
    fallbackError: t('saveFailed'),
  });
  const [issues, setIssues] = useState<QuoteSettingsIssue[]>([]);
  const [tab, setTab] = useState<QuoteSettingsTab>('general');
  const [mailLocale, setMailLocale] = useState<QuoteMailLocale>(QUOTE_MAIL_LOCALES[0]);
  // A band field holds text that cannot be read yet: the save waits.
  const draftInvalid = useRef(false);
  const onDraftInvalid = useCallback((invalid: boolean) => {
    draftInvalid.current = invalid;
  }, []);
  // Own-text mode of the stock note. Kept as screen state because "custom
  // with nothing typed yet" and "built-in text" are the same stored value.
  const [noteMode, setNoteMode] = useState<StockNoteMode>(() => stockNoteMode(form.stock_note));
  const issueOf = (field: string) => issues.find((i) => i.field === field);

  /**
   * Shows a tab (and mail language) at once, then focuses the element: a
   * field in a hidden panel cannot take focus, so the switch is flushed first.
   */
  const showAndFocus = (nextTab: QuoteSettingsTab, locale: QuoteMailLocale | null, selector: string) => {
    flushSync(() => {
      setTab(nextTab);
      if (locale) setMailLocale(locale);
    });
    document.querySelector<HTMLElement>(selector)?.focus();
  };
  /** Opens the tab that shows a field and focuses the field. */
  const focusField = (field: string) => showAndFocus(quoteSettingsTabOf(field), quoteMailLocaleOf(field), `[id="${field}"]`);

  const issueTabs = useMemo(() => new Set(issues.map((i) => quoteSettingsTabOf(i.field))), [issues]);
  const issueLocales = useMemo(() => new Set(issues.map((i) => quoteMailLocaleOf(i.field)).filter(Boolean)), [issues]);

  const change = <K extends keyof QuoteSettingsForm>(key: K, value: QuoteSettingsForm[K]) => {
    setIssues([]);
    update(key, value);
  };

  const setMailText = (locale: QuoteMailLocale, key: QuoteMailTextKey, value: string) =>
    change('mail', { ...form.mail, [locale]: { ...form.mail[locale], [key]: value } });

  const onSave = () => {
    if (draftInvalid.current) {
      // A band field with an unreadable value: its own message is on screen.
      showAndFocus('prices', null, '[aria-invalid="true"][id^="quote-tier-"]');
      return;
    }
    const found = quoteSettingsIssues(form);
    setIssues(found);
    if (found.length > 0) {
      // Jump to the first field with a problem, on its own tab.
      focusField(found[0].field);
      return;
    }
    void save();
  };

  const scopeOptions = useMemo(() => QUOTE_TIER_SCOPES.map((value) => ({ value, label: t(`pricing.scopes.${value}`) })), [t]);
  const basisOptions = useMemo(() => QUOTE_FROM_BASES.map((value) => ({ value, label: t(`pricing.bases.${value}`) })), [t]);
  const stockOptions = useMemo(() => QUOTE_STOCK_DISPLAYS.map((value) => ({ value, label: t(`pricing.stockModes.${value}`) })), [t]);
  const noteOptions = useMemo(
    () => (['builtin', 'custom', 'hidden'] as const).map((value) => ({ value, label: t(`pricing.noteModes.${value}`) })),
    [t],
  );

  const chooseNoteMode = (mode: StockNoteMode) => {
    setNoteMode(mode);
    change('stock_note', stockNoteForMode(mode, form.stock_note));
  };
  const setNoteText = (locale: QuoteStockNoteLocale, value: string) => {
    const next = { ...form.stock_note };
    if (value) next[locale] = value;
    else delete next[locale];
    change('stock_note', next);
  };

  const phoneOptions = useMemo(() => QUOTE_PHONE_MODES.map((value) => ({ value, label: t(`form.phoneModes.${value}`) })), [t]);

  const tabLabels: Record<QuoteSettingsTab, string> = {
    general: t('tabs.general'),
    form: t('tabs.form'),
    prices: t('tabs.prices'),
    stock: t('tabs.stock'),
    mails: t('tabs.mails'),
  };

  const fieldError = (field: string) => {
    const issue = issueOf(field);
    if (!issue) return null;
    return (
      <p id={`${field}-error`} role="alert" className="text-xs text-red-600">
        {t(`issues.${issue.kind}`, {
          max:
            issue.kind === 'introTooLong'
              ? QUOTE_MAIL_INTRO_MAX
              : issue.kind === 'stockNoteTooLong'
                ? QUOTE_STOCK_NOTE_MAX
                : QUOTE_MAIL_SUBJECT_MAX,
        })}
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

  const sectionCard = (title: string, children: ReactNode) => (
    <Card className="shadow-none">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">{children}</CardContent>
    </Card>
  );

  // The save bar shows while there is something to save or to report.
  const showBar = dirty || saving || saved || !!error || issues.length > 0;

  return (
    <div className="space-y-5">
      <PaymentMethodWarning token={token} />

      <Tabs value={tab} onValueChange={(v) => setTab(v as QuoteSettingsTab)}>
        <TabsList aria-label={t('title')} className="h-auto max-w-full flex-wrap justify-start gap-1 p-1">
          {(Object.keys(tabLabels) as QuoteSettingsTab[]).map((value) => (
            <TabsTrigger key={value} value={value} className="flex-none px-3 py-1.5">
              {tabLabels[value]}
              {issueTabs.has(value) && <IssueDot label={t('tabs.hasIssues')} />}
            </TabsTrigger>
          ))}
        </TabsList>

        {/* keepMounted: every panel keeps its fields (and the band drafts) while hidden. */}
        <TabsContent value="general" className="pt-3" keepMounted>
          {sectionCard(
            tabLabels.general,
            <>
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

              <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="quote-privacy-path" className="text-sm">
                    {t('privacyPath.label')}
                  </Label>
                  <Input
                    id="quote-privacy-path"
                    dir="ltr"
                    className="h-10"
                    value={form.privacy_path}
                    maxLength={QUOTE_PRIVACY_PATH_MAX}
                    aria-invalid={!!issueOf('quote-privacy-path')}
                    aria-describedby={issueOf('quote-privacy-path') ? 'quote-privacy-path-error' : undefined}
                    onChange={(e) => change('privacy_path', e.target.value)}
                  />
                  {fieldError('quote-privacy-path') ?? <p className="text-xs text-muted-foreground">{t('privacyPath.hint')}</p>}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="quote-number-prefix" className="text-sm">
                    {t('numberPrefix.label')}
                  </Label>
                  <Input
                    id="quote-number-prefix"
                    dir="ltr"
                    className="h-10 max-w-32 uppercase"
                    value={form.number_prefix}
                    maxLength={6}
                    aria-invalid={!!issueOf('quote-number-prefix')}
                    aria-describedby={issueOf('quote-number-prefix') ? 'quote-number-prefix-error' : undefined}
                    onChange={(e) => change('number_prefix', e.target.value.toUpperCase())}
                  />
                  {fieldError('quote-number-prefix') ?? (
                    <p className="text-xs text-muted-foreground">
                      {t('numberPrefix.hint', { example: `${form.number_prefix || 'OF'}-${new Date().getUTCFullYear()}-0001` })}
                    </p>
                  )}
                </div>
              </div>
            </>,
          )}
        </TabsContent>

        <TabsContent value="form" className="pt-3" keepMounted>
          {sectionCard(
            t('form.title'),
            <>
              <div className="max-w-xs space-y-1.5">
                <Label htmlFor="quote-form-phone" className="text-sm">
                  {t('form.phone')}
                </Label>
                <SearchableSelect
                  id="quote-form-phone"
                  options={phoneOptions}
                  value={form.form.phone}
                  onChange={(phone) => change('form', { ...form.form, phone: phone as QuotePhoneMode })}
                />
              </div>
              <div className="space-y-5 border-t pt-4">
                {toggleRow('quote-form-needed-by', t('form.neededBy'), t('form.neededByHint'), form.form.needed_by, (needed_by) =>
                  change('form', { ...form.form, needed_by }),
                )}
                {toggleRow('quote-form-print-choice', t('form.printChoice'), t('form.printChoiceHint'), form.form.print_choice, (print_choice) =>
                  change('form', { ...form.form, print_choice }),
                )}
              </div>
            </>,
          )}
        </TabsContent>

        <TabsContent value="prices" className="pt-3" keepMounted>
          {sectionCard(
            t('pricing.title'),
            <>
              <BandsEditor
                tiers={form.tiers}
                disabled={saving}
                onDraftInvalid={onDraftInvalid}
                onChange={(tiers) => change('tiers', tiers)}
              />

              <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="quote-tier-scope" className="text-sm">
                    {t('pricing.scope')}
                  </Label>
                  <SearchableSelect
                    id="quote-tier-scope"
                    options={scopeOptions}
                    value={form.tier_scope}
                    onChange={(v) => change('tier_scope', v as QuoteTierScope)}
                  />
                  <p className="text-xs text-muted-foreground">{t('pricing.scopeHint')}</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="quote-from-basis" className="text-sm">
                    {t('pricing.basis')}
                  </Label>
                  <SearchableSelect
                    id="quote-from-basis"
                    options={basisOptions}
                    value={form.from_basis}
                    onChange={(v) => change('from_basis', v as QuoteFromBasis)}
                  />
                  <p className="text-xs text-muted-foreground">{t('pricing.basisHint')}</p>
                </div>
              </div>
            </>,
          )}
        </TabsContent>

        <TabsContent value="stock" className="pt-3" keepMounted>
          {sectionCard(
            tabLabels.stock,
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="quote-stock-display" className="text-sm">
                    {t('pricing.stock')}
                  </Label>
                  <SearchableSelect
                    id="quote-stock-display"
                    options={stockOptions}
                    value={form.stock_display}
                    onChange={(v) => change('stock_display', v as QuoteStockDisplay)}
                  />
                  <p className="text-xs text-muted-foreground">{t('pricing.stockHint')}</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="quote-stock-note-mode" className="text-sm">
                    {t('pricing.note')}
                  </Label>
                  <SearchableSelect
                    id="quote-stock-note-mode"
                    options={noteOptions}
                    value={noteMode}
                    onChange={(v) => chooseNoteMode(v as StockNoteMode)}
                  />
                  <p className="text-xs text-muted-foreground">{t('pricing.noteHint')}</p>
                </div>
              </div>

              {noteMode === 'custom' && (
                <fieldset className="grid gap-4 border-t pt-4 sm:grid-cols-2">
                  <legend className="float-start mb-3 w-full text-sm font-semibold">{t('pricing.noteTexts')}</legend>
                  {QUOTE_STOCK_NOTE_LOCALES.map((locale) => {
                    const id = quoteStockNoteFieldId(locale);
                    const invalid = !!issueOf(id);
                    return (
                      <div key={locale} className="space-y-1.5">
                        <Label htmlFor={id} className="text-sm">
                          {t(`pricing.noteLocale.${locale}`)}
                        </Label>
                        <Input
                          id={id}
                          lang={locale}
                          dir={locale === 'ar' ? 'rtl' : 'ltr'}
                          className="h-10"
                          value={form.stock_note[locale] ?? ''}
                          placeholder={t('mail.builtIn')}
                          maxLength={QUOTE_STOCK_NOTE_MAX}
                          aria-invalid={invalid}
                          aria-describedby={invalid ? `${id}-error` : undefined}
                          onChange={(e) => setNoteText(locale, e.target.value)}
                        />
                        {fieldError(id)}
                      </div>
                    );
                  })}
                </fieldset>
              )}
            </>,
          )}
        </TabsContent>

        <TabsContent value="mails" className="pt-3" keepMounted>
          {sectionCard(
            t('mail.title'),
            <>
              <p className="text-xs text-muted-foreground">
                {t('mail.hint', { number: '{number}', store: '{store}', company: '{company}' })}
              </p>
              <Tabs value={mailLocale} onValueChange={(v) => setMailLocale(v as QuoteMailLocale)}>
                <TabsList variant="line" aria-label={t('mail.title')} className="w-full justify-start rounded-none border-b px-0">
                  {QUOTE_MAIL_LOCALES.map((locale) => (
                    <TabsTrigger key={locale} value={locale} className="flex-none px-3">
                      {t(`mail.locale.${locale}`)}
                      {issueLocales.has(locale) && <IssueDot label={t('tabs.hasIssues')} />}
                    </TabsTrigger>
                  ))}
                </TabsList>
                {QUOTE_MAIL_LOCALES.map((locale) => (
                  <TabsContent key={locale} value={locale} className="pt-4" keepMounted>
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
                            <Label htmlFor={id} className="text-sm">
                              {t(`mail.${key}`)}
                            </Label>
                            {key.endsWith('_subject') ? (
                              <Input
                                {...common}
                                className="h-10"
                                maxLength={QUOTE_MAIL_SUBJECT_MAX}
                                onChange={(e) => setMailText(locale, key, e.target.value)}
                              />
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
                  </TabsContent>
                ))}
              </Tabs>
            </>,
          )}
        </TabsContent>
      </Tabs>

      {showBar && (
        // Sticky to the bottom of the viewport while the panel scrolls under it.
        <div className="sticky bottom-0 z-20 pb-4 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white/95 px-4 py-3 shadow-lg backdrop-blur supports-[backdrop-filter]:bg-white/85">
            <div className="min-w-0 flex-1 text-sm" aria-live="polite">
              {error ? (
                <div className="flex items-start gap-2 text-red-600">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-medium">{error.text}</p>
                    {error.detail && <p className="text-xs text-red-500">{error.detail}</p>}
                  </div>
                </div>
              ) : issues.length > 0 ? (
                <button
                  type="button"
                  className="flex items-center gap-2 text-start font-medium text-red-600 underline-offset-2 hover:underline"
                  onClick={() => focusField(issues[0].field)}
                >
                  <AlertCircle className="size-4 shrink-0" aria-hidden />
                  {t('saveBar.issues')}
                </button>
              ) : saved && !dirty ? (
                <p className="flex items-center gap-2 font-medium text-emerald-600">
                  <CheckCircle2 className="size-4 shrink-0" aria-hidden />
                  {t('saved')}
                </p>
              ) : (
                <p className={cn('flex items-center gap-2 text-zinc-700', !dirty && 'invisible')}>
                  <span aria-hidden className="inline-block size-2 shrink-0 rounded-full bg-amber-500" />
                  {t('saveBar.unsaved')}
                </p>
              )}
            </div>
            <Button type="button" className="min-w-28" disabled={saving || !dirty} onClick={onSave}>
              {saving ? <Loader2 className="animate-spin" /> : null} {tc('save')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
