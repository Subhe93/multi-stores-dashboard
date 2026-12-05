'use client';

// "Page content" card of the product form (M180). A product can own one
// content page built in the page builder; its published sections appear on
// this product's storefront page, inside the shared product template.
//
// The card is its own component so the product form only mounts it. Every
// state comes from the pure `contentCardState` (lib/productContentCard.ts):
// a store with the app off sees nothing here unless the product already has
// content, which must stay removable.

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, EyeOff, Info, LayoutList, Loader2, PencilRuler, RefreshCw, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useApiError } from '@/lib/useApiError';
import {
  deleteProductContent,
  ensureProductContent,
  getProductContentStatus,
  unpublishProductContent,
} from '@/lib/productContent.api';
import {
  NO_CONTENT_MESSAGE,
  contentCardShown,
  contentCardState,
  contentMessageFor,
  contentPageGone,
  statusAfterDelete,
  statusAfterUnpublish,
  type ProductContentStatus,
} from '@/lib/productContentCard';
import { PRODUCT_CONTENT_CARD_ANCHOR, contentBuilderHref } from '@/lib/productContentBuilder';

interface ProductContentCardProps {
  mode: 'create' | 'edit';
  productId?: string;
  token?: string | null;
  /**
   * Whether the store app `product_content` is on, as the form already knows
   * it from the store-apps list (false while that list loads). Only a hint:
   * the status read of the product is authoritative.
   */
  appEnabled: boolean;
  /** The form has unsaved edits: opening the builder asks before leaving. */
  dirty: boolean;
  /** Reports whether the card is on screen, so the form can show its header shortcut. */
  onVisibleChange?: (visible: boolean) => void;
}

type Pending = 'open' | 'unpublish' | 'delete' | null;

export function ProductContentCard({ mode, productId, token, appEnabled, dirty, onVisibleChange }: ProductContentCardProps) {
  const t = useTranslations('product.pageContent');
  const tProduct = useTranslations('product');
  const tc = useTranslations('common');
  const apiError = useApiError();
  const locale = useLocale();
  const router = useRouter();
  const appEnabledHint = appEnabled;

  // The answer is keyed by product so another product never shows this one's.
  const [loaded, setLoaded] = useState<{ key: string; status: ProductContentStatus | null; failed: boolean } | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [pending, setPending] = useState<Pending>(null);
  const [confirm, setConfirm] = useState<'unpublish' | 'delete' | null>(null);
  // Result of the last action, kept per product like the answer above.
  const [message, setMessage] = useState(NO_CONTENT_MESSAGE);

  const loadKey = mode === 'edit' && token && productId ? productId : '';
  const { error: actionError, notice } = contentMessageFor(message, loadKey);
  const showMessage = (error: string, text = '') => setMessage({ key: loadKey, error, notice: text });
  const clearMessage = () => setMessage(NO_CONTENT_MESSAGE);
  const current = loadKey && loaded?.key === loadKey ? loaded : null;

  useEffect(() => {
    if (!loadKey || !token) return;
    let cancelled = false;
    getProductContentStatus(token, loadKey)
      .then((status) => {
        if (!cancelled) setLoaded({ key: loadKey, status, failed: false });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ key: loadKey, status: null, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [loadKey, token, reloadTick]);

  const state = contentCardState({
    mode,
    appEnabledHint,
    loading: !!loadKey && !current,
    failed: !!current?.failed,
    status: current?.status ?? null,
  });
  // A hidden state stays on screen while an action result is still to be
  // read: "the app is off" and "the content was deleted" are the answers
  // that hide the card.
  const visible = contentCardShown(state, { error: actionError, notice });

  useEffect(() => {
    onVisibleChange?.(visible);
  }, [visible, onVisibleChange]);

  // Coming back from the builder lands on `#product-page-content`; the form
  // loads after the browser tried the anchor, so scroll once the card exists.
  useEffect(() => {
    if (visible && window.location.hash === `#${PRODUCT_CONTENT_CARD_ANCHOR}`) {
      document.getElementById(PRODUCT_CONTENT_CARD_ANCHOR)?.scrollIntoView({ block: 'start' });
    }
  }, [visible]);

  const retry = useCallback(() => {
    setLoaded(null);
    setReloadTick((n) => n + 1);
  }, []);

  if (!visible) return null;

  const page = state.page;
  const busy = pending !== null;

  // Find-or-create the page, then open the builder on it. Unsaved form edits
  // are not part of the builder, so a dirty form asks first (same question as
  // every other way out of the form).
  const openBuilder = async () => {
    if (!token || !productId || busy) return;
    if (dirty && !window.confirm(tProduct('unsavedLeaveConfirm'))) return;
    setPending('open');
    clearMessage();
    try {
      const pageId = await ensureProductContent(token, productId);
      router.push(contentBuilderHref(pageId));
    } catch (err) {
      showMessage(apiError(err));
      setPending(null);
      // The app may have been switched off meanwhile: read the state again.
      // The message stays on screen even when that read hides the card.
      retry();
    }
  };

  const runConfirmed = async () => {
    if (!token || !page || !current?.status || !confirm || busy) return;
    const action = confirm;
    setPending(action);
    clearMessage();
    try {
      if (action === 'unpublish') {
        const summary = await unpublishProductContent(token, page.id);
        setLoaded({ key: loadKey, status: statusAfterUnpublish(current.status, summary), failed: false });
        showMessage('', t('unpublished'));
      } else {
        await deleteProductContent(token, page.id);
        setLoaded({ key: loadKey, status: statusAfterDelete(current.status), failed: false });
        showMessage('', t('deleted'));
      }
      setConfirm(null);
    } catch (err) {
      if (contentPageGone(err)) {
        // The page no longer exists (another tab, or its product went):
        // leave the dialog and read the real state instead of keeping a
        // page id that can only fail again.
        setConfirm(null);
        showMessage(t('gone'));
        retry();
      } else {
        showMessage(apiError(err));
      }
    } finally {
      setPending(null);
    }
  };

  const publishedDate = (() => {
    if (!page?.published_at) return '';
    const date = new Date(page.published_at);
    if (Number.isNaN(date.getTime())) return '';
    try {
      return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
    } catch {
      return date.toLocaleString();
    }
  })();

  const isLive = state.kind === 'published' || (state.kind === 'app-off' && page?.status === 'PUBLISHED');

  return (
    <Card id={PRODUCT_CONTENT_CARD_ANCHOR} className="shadow-none scroll-mt-4">
      <CardContent className="pt-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <LayoutList className="size-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold">{t('title')}</h3>
              {state.kind === 'published' && (
                <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700">
                  {t('statusPublished')}
                </Badge>
              )}
              {state.kind === 'draft' && <Badge variant="secondary">{t('statusDraft')}</Badge>}
              {state.kind === 'app-off' && <Badge variant="secondary">{t('statusAppOff')}</Badge>}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t('description')}</p>
          </div>
        </div>

        {state.kind === 'create' && (
          <p className="flex items-start gap-2 rounded-md border border-dashed px-3 py-2.5 text-xs text-muted-foreground">
            <Info className="mt-px size-3.5 shrink-0" />
            <span>{t('saveFirst')}</span>
          </p>
        )}

        {state.kind === 'loading' && (
          <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
            <Loader2 className="size-3.5 animate-spin" />
            {t('loading')}
          </p>
        )}

        {state.kind === 'error' && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700"
          >
            <span className="flex items-start gap-2">
              <AlertTriangle className="mt-px size-3.5 shrink-0" />
              {t('loadFailed')}
            </span>
            <Button type="button" variant="outline" size="sm" className="gap-1" onClick={retry}>
              <RefreshCw className="size-3.5" />
              {tc('retry')}
            </Button>
          </div>
        )}

        {state.kind === 'app-off' && (
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
            <AlertTriangle className="mt-px size-3.5 shrink-0 text-amber-600" />
            <span>
              {t('appOffNotice')}{' '}
              <Link href="/creator/apps" className="font-medium underline underline-offset-2">
                {t('appsLink')}
              </Link>
            </span>
          </div>
        )}

        {state.needsTemplate && (
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
            <AlertTriangle className="mt-px size-3.5 shrink-0 text-amber-600" />
            <span>
              {t('noTemplateNotice')}{' '}
              <Link href="/creator/pages" className="font-medium underline underline-offset-2">
                {t('templateLink')}
              </Link>
            </span>
          </div>
        )}

        {(state.kind === 'none' || state.kind === 'draft' || state.kind === 'published' || state.kind === 'app-off') && (
          <div className="space-y-1 text-xs text-muted-foreground">
            {state.kind === 'none' && <p>{t('noneHint')}</p>}
            {page && <p>{t('sectionCount', { count: page.section_count })}</p>}
            {state.kind === 'draft' && <p>{t('draftHint')}</p>}
            {isLive && publishedDate && <p>{t('publishedAt', { date: publishedDate })}</p>}
            {state.kind !== 'app-off' && !state.needsTemplate && <p>{t('positionHint')}</p>}
          </div>
        )}

        {notice && (
          <p role="status" className="text-xs font-medium text-emerald-600">
            {notice}
          </p>
        )}
        {actionError && !confirm && (
          <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {actionError}
          </p>
        )}

        {(state.actions.open || state.actions.unpublish || state.actions.remove) && (
          <div className="flex flex-wrap items-center gap-2">
            {state.actions.open && (
              <Button type="button" size="sm" className="gap-1.5" onClick={openBuilder} disabled={busy}>
                {pending === 'open' ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <PencilRuler className="size-3.5" />
                )}
                {pending === 'open' ? t('opening') : page ? t('edit') : t('build')}
              </Button>
            )}
            {state.actions.unpublish && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => {
                  clearMessage();
                  setConfirm('unpublish');
                }}
                disabled={busy}
              >
                <EyeOff className="size-3.5" />
                {t('unpublish')}
              </Button>
            )}
            {state.actions.remove && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5 text-red-600 hover:text-red-700"
                onClick={() => {
                  clearMessage();
                  setConfirm('delete');
                }}
                disabled={busy}
              >
                <Trash2 className="size-3.5" />
                {t('delete')}
              </Button>
            )}
          </div>
        )}
      </CardContent>

      <ConfirmDialog
        open={confirm === 'unpublish'}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
        title={t('confirmUnpublish.title')}
        description={t('confirmUnpublish.text')}
        confirmLabel={t('confirmUnpublish.confirm')}
        busy={pending === 'unpublish'}
        busyLabel={t('working')}
        error={confirm === 'unpublish' ? actionError || undefined : undefined}
        onConfirm={runConfirmed}
      />
      <ConfirmDialog
        open={confirm === 'delete'}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
        title={t('confirmDelete.title')}
        description={isLive ? t('confirmDelete.textLive') : t('confirmDelete.text')}
        confirmLabel={t('confirmDelete.confirm')}
        destructive
        busy={pending === 'delete'}
        busyLabel={t('working')}
        error={confirm === 'delete' ? actionError || undefined : undefined}
        onConfirm={runConfirmed}
      />
    </Card>
  );
}
