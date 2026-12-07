'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, Check, ChevronDown, Copy, ExternalLink, Loader2, Pause, Play, RefreshCw, ShieldAlert, Square, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ReauthDialog, type ReauthAction } from '@/components/security/ReauthDialog';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  AB_EMPTY_FORM,
  AB_NAME_MAX,
  AB_NOTES_MAX,
  AB_SPLIT_MAX,
  AB_SPLIT_MIN,
  abCan,
  abErrorField,
  abFieldEditable,
  abFormDirty,
  abFormFromDetail,
  abFormProblem,
  abLiveCodeWarnings,
  abPatchBody,
  abPreviewUrl,
  abPreselectedStore,
  abStartBlocker,
  abStepUpRequired,
  abTransitionSavesFirst,
  abPreviewOrigin,
  insertAbSnippet,
  type AbExperimentDetail,
  type AbField,
  type AbFormValues,
  type AbProductRef,
  type AbSectionsAnswer,
  type AbStepUpCredentials,
} from '@/lib/abTesting';
import {
  adminGetStoreSettings,
  adminSearchStores,
  type AbAuthoringClient,
  type AbStoreOption,
  type AbTransition,
} from '@/lib/abTesting.api';
import { isReauthError } from '@/lib/twoFactor';
import { useTransientFlag } from '@/lib/useTransientFlag';
import { cn } from '@/lib/utils';
import { CodeBox } from './CodeBox';
import { ConsentSettingCard } from './ConsentSettingCard';
import { ExperimentStatusBadge } from './ExperimentStatusBadge';
import { ProductPicker } from './ProductPicker';
import { SnippetBar } from './SnippetBar';
import { useAbError } from './useAbError';

const WEB_ORIGIN = process.env.NEXT_PUBLIC_WEB_URL || 'http://localhost:3003';
const STORE_SEARCH_DEBOUNCE_MS = 300;

type Confirm = 'start' | 'end' | 'delete' | 'regenerate' | null;
type Busy = 'save' | AbTransition | 'duplicate' | 'delete' | 'regenerate' | null;

/** Rejection of a protected request whose password prompt was closed. */
const STEP_UP_CANCELLED = Symbol('ab-step-up-cancelled');

/** The owner's own store: there is no store picker on the owner side. */
export interface AbOwnStore {
  store_id: string;
  store_name: string;
  store_slug: string;
  app: { available: boolean; enabled: boolean };
  /** Store setting "require statistics consent": shown read-only to the owner. */
  require_consent: boolean;
}

interface ExperimentFormProps {
  /** API of the author: the admin on any store, or the owner on the own store. */
  client: AbAuthoringClient;
  /** Session token, for the admin-only parts (store picker, consent setting). */
  token: string;
  /** Owner side: the session's store. Hides the store picker. */
  ownStore?: AbOwnStore;
  /** Null: a new experiment (the store is picked first). */
  experiment: AbExperimentDetail | null;
  /** New experiment only: store preselected from the list filter. */
  initialStoreId?: string;
  /** After a save or a status change of an existing experiment. */
  onChanged?: (detail: AbExperimentDetail) => void;
  /** After the first save of a new experiment, or a duplicate: open it. */
  onOpen: (detail: AbExperimentDetail) => void;
  onDeleted: () => void;
}

/**
 * Authoring form of an A/B experiment: name, products of one store, split,
 * the CSS and JS of variant B with ready snippets, the rules (never change
 * the displayed price), the private preview link and the status actions.
 *
 * One form for both authors. The platform admin picks the store and owns the
 * consent setting. The owner of an independent store works on the own store
 * only, and is asked for the password when new JS is saved or an experiment
 * is started (the API decides: REAUTH_REQUIRED opens the prompt).
 */
export function ExperimentForm({ client, token, ownStore, experiment, initialStoreId, onChanged, onOpen, onDeleted }: ExperimentFormProps) {
  const t = useTranslations('admin.abTesting.form');
  const to = useTranslations('abTesting.ownerForm');
  const tw = useTranslations('abTesting.codeWarnings');
  const te = useTranslations('errors');
  const tc = useTranslations('common');
  const locale = useLocale();
  const abError = useAbError();

  const role = client.role;
  const isAdmin = role === 'admin';

  const [current, setCurrent] = useState<AbExperimentDetail | null>(experiment);
  const [saved, setSaved] = useState<AbFormValues>(experiment ? abFormFromDetail(experiment) : AB_EMPTY_FORM);
  const [values, setValues] = useState<AbFormValues>(saved);
  const [products, setProducts] = useState<AbProductRef[]>(experiment?.products ?? []);

  // New experiment: the admin picks the store (afterwards it is fixed); the
  // owner's store is the session's own.
  const [storeId, setStoreId] = useState(experiment?.store_id ?? ownStore?.store_id ?? initialStoreId ?? '');
  const [storeQuery, setStoreQuery] = useState('');
  const [stores, setStores] = useState<AbStoreOption[]>([]);
  // The picked store stays in the options while a search no longer lists it.
  const [pickedStore, setPickedStore] = useState<AbStoreOption | null>(null);
  const [storesLoading, setStoresLoading] = useState(false);
  const [app, setApp] = useState<{ available: boolean; enabled: boolean } | null>(experiment?.app ?? ownStore?.app ?? null);
  const [requireConsent, setRequireConsent] = useState<boolean | null>(experiment ? experiment.settings.require_consent : ownStore?.require_consent ?? null);

  const [sections, setSections] = useState<AbSectionsAnswer | null>(null);
  const [sectionsFailed, setSectionsFailed] = useState(false);

  const [busy, setBusy] = useState<Busy>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  // Password prompt of a protected owner request (null: closed).
  const [stepUp, setStepUp] = useState<{ action: ReauthAction; description: string; cancel: () => void } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorField, setErrorField] = useState<AbField | 'store' | null>(null);
  const [savedFlag, flashSaved] = useTransientFlag();
  const [copied, flashCopied] = useTransientFlag(2000);
  const [jsOpen, setJsOpen] = useState(() => (experiment?.js ?? '') !== '');
  const [previewToken, setPreviewToken] = useState(experiment?.preview_token ?? '');
  const [previewProduct, setPreviewProduct] = useState('');

  // True once a password prompt opened (reset per status change): a start
  // that follows a protected save says that a new code is needed.
  const promptedRef = useRef(false);
  const cssRef = useRef<HTMLTextAreaElement>(null);
  const jsRef = useRef<HTMLTextAreaElement>(null);

  const status = current?.status ?? 'DRAFT';
  const isNew = current === null;
  const editable = (field: AbField) => abFieldEditable(status, field);
  const dirty = isNew ? true : abFormDirty(saved, values);
  const liveWarnings = abLiveCodeWarnings(values.css, values.js);
  const referencesPrice = liveWarnings.includes('price_reference');

  // Store picker of a new experiment (remote search). Admin only.
  useEffect(() => {
    if (!isNew || !isAdmin) return;
    const ac = new AbortController();
    setStoresLoading(true);
    const handle = setTimeout(() => {
      adminSearchStores(token, storeQuery, ac.signal)
        .then((list) => {
          if (!ac.signal.aborted) setStores(list);
        })
        .catch(() => {
          if (!ac.signal.aborted) setStores([]);
        })
        .finally(() => {
          if (!ac.signal.aborted) setStoresLoading(false);
        });
    }, STORE_SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(handle);
      ac.abort();
    };
  }, [token, storeQuery, isNew, isAdmin]);

  // Sections of the store's published product template (snippet targets),
  // and for a new admin experiment the app state and the consent setting.
  useEffect(() => {
    if (!storeId) return;
    let cancelled = false;
    setSections(null);
    setSectionsFailed(false);
    client.getSections(storeId)
      .then((answer) => {
        if (!cancelled) setSections(answer);
      })
      .catch(() => {
        if (!cancelled) setSectionsFailed(true);
      });
    if (isNew && isAdmin) {
      setApp(null);
      setRequireConsent(null);
      adminGetStoreSettings(token, storeId)
        .then((s) => {
          if (cancelled) return;
          const preselected = abPreselectedStore(s);
          if (!preselected.keep) {
            // The app is not available for this store (a store preselected
            // from the list filter): nothing can be saved for it.
            setStoreId('');
            setPickedStore(null);
            fail(t('appNotAvailable'), 'store');
            return;
          }
          // A store the picker did not choose itself has no option yet.
          setPickedStore((prev) => (prev && prev.store_id === s.store_id ? prev : preselected.option));
          setApp(s.app);
          setRequireConsent(s.settings.require_consent);
        })
        .catch(() => {
          if (!cancelled) setApp({ available: false, enabled: false });
        });
    }
    return () => {
      cancelled = true;
    };
    // `isNew` only flips when the form is replaced by the opened experiment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, storeId, client]);

  const set = <K extends keyof AbFormValues>(key: K, value: AbFormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (errorField === key) {
      setError(null);
      setErrorField(null);
    }
  };

  const setProductRefs = (next: AbProductRef[]) => {
    setProducts(next);
    set('products', next.map((p) => ({ kind: p.kind, id: p.id })));
  };

  /** Shows the error and jumps to the field it is about. */
  const fail = useCallback((message: string, field: AbField | 'store' | null) => {
    setError(message);
    setErrorField(field);
    if (!field) return;
    if (field === 'js') setJsOpen(true);
    requestAnimationFrame(() => {
      const el = document.getElementById(`ab-${field}`) ?? document.getElementById(`ab-${field}-field`);
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      if (el instanceof HTMLElement) el.focus({ preventScroll: true });
    });
  }, []);

  const failFromApi = (err: unknown) => {
    const e = err as { code?: string; payload?: Record<string, unknown> } | null;
    fail(abError(err), abErrorField(e?.code, e?.payload));
  };

  /** Takes over an API answer: the server's cleaned code becomes the saved state. */
  const adopt = (detail: AbExperimentDetail) => {
    const next = abFormFromDetail(detail);
    setCurrent(detail);
    setSaved(next);
    setValues(next);
    setProducts(detail.products);
    setApp(detail.app);
    setRequireConsent(detail.settings.require_consent);
    if (detail.preview_token) setPreviewToken(detail.preview_token);
    onChanged?.(detail);
  };

  /**
   * Runs a request that the API may protect with the password. Answered with
   * REAUTH_REQUIRED (owner: new JS, start), the same request is repeated from
   * the password prompt. Rejects with STEP_UP_CANCELLED when the prompt is
   * closed. The admin routes never ask, so this is a plain call for the admin.
   */
  const withStepUp = <T,>(run: (credentials?: AbStepUpCredentials) => Promise<T>, description: string): Promise<T> =>
    run().catch((err: unknown) => {
      if (!abStepUpRequired(err)) throw err;
      // One dialog at a time: the confirm question is answered already.
      setConfirm(null);
      promptedRef.current = true;
      return new Promise<T>((resolve, reject) => {
        setStepUp({
          description,
          action: async (credentials) => {
            try {
              resolve(await run(credentials));
            } catch (again) {
              // A wrong password or code is answered inside the prompt.
              if (isReauthError(again)) throw again;
              // Anything else belongs to the form: the prompt closes.
              reject(again);
            }
          },
          // No effect once the request has settled.
          cancel: () => reject(STEP_UP_CANCELLED),
        });
      });
    });

  /** Saves pending changes. Returns the saved experiment, or null when it failed. */
  const save = async (): Promise<AbExperimentDetail | null> => {
    setError(null);
    setErrorField(null);
    if (isNew && !storeId) {
      fail(t('storeRequired'), 'store');
      return null;
    }
    const problem = abFormProblem(values);
    if (problem) {
      fail(te(problem.code), problem.field);
      return null;
    }
    try {
      if (isNew) {
        const created = await withStepUp((credentials) => client.create(storeId, values, credentials), to('reauthCode'));
        onOpen(created);
        return created;
      }
      const body = abPatchBody(saved, values);
      if (!body) return current;
      const updated = await withStepUp((credentials) => client.update(current.id, body, credentials), to('reauthCode'));
      adopt(updated);
      flashSaved();
      return updated;
    } catch (err) {
      if (err !== STEP_UP_CANCELLED) failFromApi(err);
      return null;
    }
  };

  const handleSave = async () => {
    if (busy) return;
    setBusy('save');
    await save();
    setBusy(null);
  };

  const transition = async (action: AbTransition) => {
    if (busy || !current) return;
    setBusy(action);
    try {
      // Start / resume: pending edits are saved first so the status change
      // applies to what is on screen. Pause / end never wait for a save: an
      // invalid edit on screen must not keep the experiment running.
      const savesFirst = abTransitionSavesFirst(action);
      promptedRef.current = false;
      const base = savesFirst && dirty ? await save() : current;
      if (!base) return;
      if (action === 'start') {
        const blocker = abStartBlocker(values, base.app);
        if (blocker) {
          fail(te(blocker), abErrorField(blocker));
          return;
        }
      }
      // The save just asked for the password: a second prompt follows, and a
      // two-step code is single-use, so the text asks for a new one.
      const startPrompt = promptedRef.current ? to('reauthStartAfterSave') : to('reauthStart');
      const next = await withStepUp((credentials) => client.transition(base.id, action, credentials), startPrompt);
      if (savesFirst || !dirty) {
        adopt(next);
      } else {
        // Unsaved edits stay on screen (and stay unsaved); only the status
        // and what the server reports about the experiment are taken over.
        setCurrent(next);
        setApp(next.app);
        onChanged?.(next);
      }
      setError(null);
      setErrorField(null);
    } catch (err) {
      if (err !== STEP_UP_CANCELLED) failFromApi(err);
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  };

  const duplicate = async () => {
    if (busy || !current) return;
    setBusy('duplicate');
    try {
      onOpen(await client.duplicate(current.id));
    } catch (err) {
      failFromApi(err);
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (busy || !current) return;
    setBusy('delete');
    try {
      await client.remove(current.id);
      onDeleted();
    } catch (err) {
      failFromApi(err);
      setConfirm(null);
    } finally {
      setBusy(null);
    }
  };

  const regenerate = async () => {
    if (busy || !current) return;
    setBusy('regenerate');
    try {
      setPreviewToken(await client.regeneratePreviewToken(current.id));
    } catch (err) {
      failFromApi(err);
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  };

  const insertSnippet = (box: 'css' | 'js', text: string) => {
    if (!editable(box)) return;
    const ref = box === 'css' ? cssRef : jsRef;
    const el = ref.current;
    const result = insertAbSnippet(values[box], text, el?.selectionStart, el?.selectionEnd);
    set(box, result.text);
    if (box === 'js') setJsOpen(true);
    requestAnimationFrame(() => {
      const target = ref.current;
      if (!target) return;
      target.focus();
      target.setSelectionRange(result.cursor, result.cursor);
    });
  };

  // Preview link: built here from the store's public host, else its platform address.
  const previewable = (current?.products ?? []).filter((p) => p.slug);
  const previewRef = previewable.find((p) => `${p.kind}:${p.id}` === previewProduct) ?? previewable[0] ?? null;
  const previewUrl = current && status !== 'ENDED'
    ? abPreviewUrl(abPreviewOrigin(WEB_ORIGIN, current.store_slug, current.store_public_host), previewRef?.slug, previewToken)
    : null;

  const copyPreview = async () => {
    if (!previewUrl) return;
    try {
      await navigator.clipboard.writeText(previewUrl);
      flashCopied();
    } catch {
      // Clipboard blocked: the link stays selectable in the field.
    }
  };

  const storeOptions = [...(pickedStore && !stores.some((s) => s.store_id === pickedStore.store_id) ? [pickedStore] : []), ...stores].map((s) => ({
    value: s.store_id,
    label: s.store_name || s.store_slug,
    description: s.available ? s.store_slug : `${s.store_slug} · ${t('storeAppNotAvailable')}`,
    disabled: !s.available,
  }));
  const dateTime = (value: string | null) => {
    if (!value) return '—';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? value : d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  };
  const working = (action: Busy) => busy === action && <Loader2 className="animate-spin" />;
  const codeLocked = !editable('css');

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      {/* Main column: what the experiment is. */}
      <div className="min-w-0 space-y-5">
        {error && (
          <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <Card className="shadow-none">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold">{t('basics')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* The owner works on the own store only: nothing to pick or show. */}
            {isAdmin && (
              <div className="space-y-1.5" id="ab-store-field">
                <Label htmlFor="ab-store">{t('store')}</Label>
                {isNew ? (
                  <>
                    <SearchableSelect
                      id="ab-store"
                      options={storeOptions}
                      value={storeId}
                      onChange={(v) => {
                        setStoreId(v);
                        setPickedStore(stores.find((s) => s.store_id === v) ?? pickedStore);
                        // Products belong to one store: a new store starts empty.
                        setProductRefs([]);
                        if (errorField === 'store') {
                          setError(null);
                          setErrorField(null);
                        }
                      }}
                      onSearchChange={setStoreQuery}
                      loading={storesLoading}
                      placeholder={t('storePlaceholder')}
                      searchPlaceholder={t('storeSearch')}
                      emptyText={t('storeNone')}
                    />
                    <p className="text-xs text-muted-foreground">{t('storeHint')}</p>
                  </>
                ) : (
                  <p className="text-sm">
                    {current.store_name}{' '}
                    <span className="text-xs text-muted-foreground" dir="ltr">
                      {current.store_slug}
                    </span>
                  </p>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="ab-name">{t('name')}</Label>
              <Input
                id="ab-name"
                value={values.name}
                maxLength={AB_NAME_MAX}
                disabled={!editable('name')}
                aria-invalid={errorField === 'name' || undefined}
                onChange={(e) => set('name', e.target.value)}
                placeholder={t('namePlaceholder')}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ab-notes">{t('notes')}</Label>
              <Textarea
                id="ab-notes"
                value={values.notes}
                maxLength={AB_NOTES_MAX}
                disabled={!editable('notes')}
                aria-invalid={errorField === 'notes' || undefined}
                onChange={(e) => set('notes', e.target.value)}
                placeholder={t('notesPlaceholder')}
              />
              <p className="text-xs text-muted-foreground">{isAdmin ? t('notesHint') : to('notesHint')}</p>
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-none" id="ab-products-field">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold">{t('products')}</CardTitle>
            <p className="text-xs text-muted-foreground">{t('productsHint')}</p>
          </CardHeader>
          <CardContent>
            {storeId ? (
              <ProductPicker
                client={client}
                storeId={storeId}
                value={products}
                onChange={setProductRefs}
                experimentId={current?.id}
                readOnly={!editable('products')}
              />
            ) : (
              <p className="text-sm text-muted-foreground">{t('pickStoreFirst')}</p>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold">{t('split')}</CardTitle>
            <p className="text-xs text-muted-foreground">{t('splitHint')}</p>
          </CardHeader>
          <CardContent className="space-y-2">
            <input
              id="ab-split_b"
              type="range"
              min={AB_SPLIT_MIN}
              max={AB_SPLIT_MAX}
              step={1}
              value={values.split_b}
              disabled={!editable('split_b')}
              aria-label={t('split')}
              onChange={(e) => set('split_b', Number(e.target.value))}
              className="w-full accent-zinc-900 disabled:opacity-50"
            />
            <div className="flex items-center justify-between text-sm tabular-nums">
              <span>{t('splitA', { percent: 100 - values.split_b })}</span>
              <span className="font-medium">{t('splitB', { percent: values.split_b })}</span>
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold">{t('variantB')}</CardTitle>
            <p className="text-xs text-muted-foreground">{t('variantBHint')}</p>
          </CardHeader>
          <CardContent className="space-y-4">
            {codeLocked && (
              <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {status === 'ENDED' ? t('lockedEnded') : t('lockedRunning')}
              </p>
            )}

            {!codeLocked && (
              <SnippetBar sections={storeId ? sections : { has_template: true, published_at: null, sections: [] }} loadFailed={sectionsFailed} onInsert={insertSnippet} />
            )}

            <CodeBox
              id="ab-css"
              label={t('css')}
              value={values.css}
              onChange={(v) => set('css', v)}
              readOnly={codeLocked}
              textareaRef={cssRef}
              hint={t('cssHint')}
              placeholder={'[data-section-id="…"] { … }'}
            />

            <div className="rounded-lg border">
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-start text-sm font-medium"
                aria-expanded={jsOpen}
                aria-controls="ab-js-panel"
                onClick={() => setJsOpen((open) => !open)}
              >
                <span>
                  {t('js')}
                  <span className="ms-2 text-xs font-normal text-muted-foreground">{t('jsPreferCss')}</span>
                </span>
                <ChevronDown className={cn('size-4 shrink-0 transition-transform', jsOpen && 'rotate-180')} />
              </button>
              {jsOpen && (
                <div id="ab-js-panel" className="space-y-3 border-t p-3">
                  <CodeBox
                    id="ab-js"
                    label={t('js')}
                    value={values.js}
                    onChange={(v) => set('js', v)}
                    readOnly={codeLocked}
                    textareaRef={jsRef}
                    hint={t('jsHint')}
                    placeholder={"ab.apply(ab.section('…'), (el) => { … });"}
                    rows={8}
                  />
                  <details className="text-xs text-muted-foreground">
                    <summary className="cursor-pointer font-medium text-foreground">{t('helperTitle')}</summary>
                    <p className="mt-2">{t('helperIntro')}</p>
                    <pre dir="ltr" className="mt-2 overflow-x-auto rounded-md bg-zinc-50 p-2 text-start font-mono text-[11px] leading-5 text-zinc-700">
{`ab.section(idOrKey)              // selector of a section
ab.apply(selector, (el) => {})   // now and after every re-render
ab.setText(selector, text)
ab.setAttr(selector, name, value)
ab.moveBefore(selector, beforeSelector)
ab.onCleanup(() => {})
ab.signal                        // AbortSignal, aborted on leave`}
                    </pre>
                  </details>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Side column: status, rules, preview, consent. */}
      <div className="space-y-5">
        <Card className="shadow-none">
          <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0 pb-3">
            <CardTitle className="text-sm font-semibold">{t('statusTitle')}</CardTitle>
            <ExperimentStatusBadge status={status} />
          </CardHeader>
          <CardContent className="space-y-3">
            {app && !app.available && (
              <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {isAdmin ? t('appNotAvailable') : to('appNotAvailable')}
              </p>
            )}
            {app && app.available && !app.enabled && (
              <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {isAdmin ? (
                  t('appNotEnabled')
                ) : (
                  <>
                    {to('appNotEnabled')}{' '}
                    <Link href="/creator/apps" className="font-medium underline">
                      {to('appsLink')}
                    </Link>
                  </>
                )}
              </p>
            )}
            {current && (
              <dl className="space-y-1 text-xs text-muted-foreground">
                <div className="flex justify-between gap-3">
                  <dt>{t('startedAt')}</dt>
                  <dd className="tabular-nums">{dateTime(current.started_at)}</dd>
                </div>
                {current.ended_at && (
                  <div className="flex justify-between gap-3">
                    <dt>{t('endedAt')}</dt>
                    <dd className="tabular-nums">{dateTime(current.ended_at)}</dd>
                  </div>
                )}
                {current.ended_by_role && (
                  <div className="flex justify-between gap-3">
                    <dt>{t('endedBy')}</dt>
                    <dd>{current.ended_by_role === 'CREATOR' ? t('endedByOwner') : t('endedByAdmin')}</dd>
                  </div>
                )}
                {current.code_changed_at && (
                  <div className="flex justify-between gap-3">
                    <dt>{t('codeChangedAt')}</dt>
                    <dd className="tabular-nums">{dateTime(current.code_changed_at)}</dd>
                  </div>
                )}
              </dl>
            )}

            <div className="flex flex-wrap gap-2">
              {abCan(status, role, 'save') && (
                <Button size="sm" onClick={handleSave} disabled={!!busy || !dirty}>
                  {working('save')}
                  {savedFlag && !dirty ? t('saved') : isNew ? t('create') : tc('save')}
                </Button>
              )}
              {!isNew && abCan(status, role, 'start') && (
                <Button size="sm" variant="outline" onClick={() => setConfirm('start')} disabled={!!busy}>
                  <Play />
                  {t('start')}
                </Button>
              )}
              {!isNew && abCan(status, role, 'pause') && (
                <Button size="sm" variant="outline" onClick={() => transition('pause')} disabled={!!busy}>
                  {busy === 'pause' ? <Loader2 className="animate-spin" /> : <Pause />}
                  {t('pause')}
                </Button>
              )}
              {!isNew && abCan(status, role, 'resume') && (
                <Button size="sm" variant="outline" onClick={() => transition('resume')} disabled={!!busy}>
                  {busy === 'resume' ? <Loader2 className="animate-spin" /> : <Play />}
                  {t('resume')}
                </Button>
              )}
              {!isNew && abCan(status, role, 'end') && (
                <Button size="sm" variant="destructive" onClick={() => setConfirm('end')} disabled={!!busy}>
                  <Square />
                  {t('end')}
                </Button>
              )}
            </div>
            {!isNew && (
              <div className="flex flex-wrap gap-2 border-t pt-3">
                <Button size="sm" variant="ghost" onClick={duplicate} disabled={!!busy}>
                  {busy === 'duplicate' ? <Loader2 className="animate-spin" /> : <Copy />}
                  {t('duplicate')}
                </Button>
                {abCan(status, role, 'delete') && (
                  <Button size="sm" variant="ghost" className="text-red-600 hover:text-red-700" onClick={() => setConfirm('delete')} disabled={!!busy}>
                    <Trash2 />
                    {tc('delete')}
                  </Button>
                )}
              </div>
            )}
            {isNew && <p className="text-xs text-muted-foreground">{t('createHint')}</p>}
            {status === 'RUNNING' && <p className="text-xs text-muted-foreground">{t('runningHint')}</p>}
            {!isAdmin && status !== 'ENDED' && <p className="text-xs text-muted-foreground">{to('stepUpNote')}</p>}
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <ShieldAlert className="size-4 text-muted-foreground" />
              {t('rulesTitle')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <ul className="list-disc space-y-1.5 ps-5 text-xs">
              <li className="font-medium text-red-700">{t('rules.price')}</li>
              <li>{t('rules.productPagesOnly')}</li>
              <li>{t('rules.preferCss')}</li>
              <li>{t('rules.targetById')}</li>
              <li>{t('rules.audit')}</li>
            </ul>
            {liveWarnings.length > 0 && (
              <ul className="space-y-2" aria-live="polite">
                {liveWarnings.map((w) => (
                  <li
                    key={w}
                    data-warning={w}
                    className={cn(
                      'flex items-start gap-2 rounded-md border px-3 py-2 text-xs',
                      w === 'price_reference' ? 'border-red-200 bg-red-50 text-red-800' : 'border-amber-200 bg-amber-50 text-amber-900',
                    )}
                  >
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                    <span>{tw(w)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold">{t('previewTitle')}</CardTitle>
            <p className="text-xs text-muted-foreground">{t('previewHint')}</p>
          </CardHeader>
          <CardContent className="space-y-3">
            {isNew ? (
              <p className="text-xs text-muted-foreground">{t('previewSaveFirst')}</p>
            ) : status === 'ENDED' ? (
              <p className="text-xs text-muted-foreground">{t('previewEnded')}</p>
            ) : previewable.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t('previewNoProduct')}</p>
            ) : (
              <>
                {previewable.length > 1 && (
                  <div className="space-y-1.5">
                    <Label htmlFor="ab-preview-product">{t('previewProduct')}</Label>
                    <SearchableSelect
                      id="ab-preview-product"
                      options={previewable.map((p) => ({ value: `${p.kind}:${p.id}`, label: p.title || p.slug || p.id }))}
                      value={previewRef ? `${previewRef.kind}:${previewRef.id}` : ''}
                      onChange={setPreviewProduct}
                    />
                  </div>
                )}
                {previewUrl ? (
                  <>
                    <Input readOnly dir="ltr" value={previewUrl} aria-label={t('previewTitle')} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={copyPreview}>
                        {copied ? <Check /> : <Copy />}
                        {copied ? t('copied') : t('copy')}
                      </Button>
                      <a
                        href={previewUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-[0.8rem] font-medium hover:bg-muted"
                      >
                        <ExternalLink className="size-3.5" />
                        {t('previewOpen')}
                      </a>
                      <Button size="sm" variant="ghost" onClick={() => setConfirm('regenerate')} disabled={!!busy}>
                        <RefreshCw />
                        {t('previewRegenerate')}
                      </Button>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground">{t('previewUnavailable')}</p>
                )}
                {dirty && <p className="text-xs text-amber-700">{t('previewUnsaved')}</p>}
                <p className="text-xs text-muted-foreground">{t('previewLimits')}</p>
              </>
            )}
          </CardContent>
        </Card>

        {/* The consent setting belongs to the platform admin; the owner reads its value. */}
        {isAdmin && storeId && requireConsent !== null && app?.available && (
          <ConsentSettingCard requireConsent={requireConsent} admin={{ token, storeId, onSaved: setRequireConsent }} />
        )}
        {!isAdmin && requireConsent !== null && <ConsentSettingCard requireConsent={requireConsent} />}
      </div>

      <ConfirmDialog
        open={confirm === 'start'}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={t('confirmStart.title')}
        description={t('confirmStart.text', { percent: values.split_b })}
        confirmLabel={t('start')}
        busy={busy === 'start'}
        busyLabel={t('working')}
        onConfirm={() => transition('start')}
      >
        {referencesPrice && (
          <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{tw('price_reference')}</p>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm === 'end'}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={t('confirmEnd.title')}
        description={t('confirmEnd.text')}
        confirmLabel={t('end')}
        destructive
        busy={busy === 'end'}
        busyLabel={t('working')}
        onConfirm={() => transition('end')}
      />
      <ConfirmDialog
        open={confirm === 'delete'}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={t('confirmDelete.title')}
        description={t('confirmDelete.text')}
        destructive
        busy={busy === 'delete'}
        busyLabel={t('working')}
        onConfirm={remove}
      />
      <ConfirmDialog
        open={confirm === 'regenerate'}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={t('confirmRegenerate.title')}
        description={t('confirmRegenerate.text')}
        confirmLabel={t('previewRegenerate')}
        busy={busy === 'regenerate'}
        busyLabel={t('working')}
        onConfirm={regenerate}
      />
      <ReauthDialog
        action={stepUp?.action ?? null}
        description={stepUp?.description}
        onClose={() => {
          stepUp?.cancel();
          setStepUp(null);
        }}
      />
    </div>
  );
}
