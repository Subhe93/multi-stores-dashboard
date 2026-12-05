'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { AlertCircle, ArrowLeft, Check, ExternalLink, Loader2, RefreshCw, Redo2, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { SaveState } from './BuilderLayout';
import { LocaleSwitcher } from './LocaleSwitcher';
import { VersionsDialog } from './VersionsDialog';
import { SeoDialog } from './SeoDialog';
import { PageSwitcher, type StorePageSummary } from './PageSwitcher';
import type { PageTranslationRow } from './types';

interface PublishBarProps {
  pageId: string;
  pageTitle: string;
  pageType: string;
  /** URL slug of a STATIC / LANDING page (edited in the SEO dialog). */
  pageSlug?: string | null;
  /** The page has a published version (its URL is public). */
  isLive?: boolean;
  status: 'DRAFT' | 'PUBLISHED';
  storeUrl?: string;
  primaryLocale: string;
  secondaryLocales: string[];
  activeLocale: string;
  // All pages in the store — drives the page-switcher dropdown.
  allPages: StorePageSummary[];
  // SEO panel data
  seo: Record<string, unknown>;
  translations: PageTranslationRow[];
  // Autosave chip + undo/redo controls
  saveState?: SaveState;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  // Extra action buttons injected by the builder (e.g. page translation).
  extraActions?: ReactNode;
  onLocaleChange: (l: string) => void;
  onBack: () => void;
  onPublish: () => Promise<void>;
  onRestored: () => Promise<void> | void;
  onSeoSaved: () => Promise<void> | void;
  // Manually clear the storefront cache so the latest publish shows immediately.
  onFlushCache?: () => Promise<void>;
  /**
   * A product's content page (M180): it has no title, URL or SEO of its own
   * (the product has), so the SEO dialog is hidden and the switcher lists
   * this page only.
   */
  productContent?: boolean;
}

export function PublishBar({
  pageId,
  pageTitle,
  pageType,
  pageSlug,
  isLive,
  status,
  storeUrl,
  primaryLocale,
  secondaryLocales,
  activeLocale,
  allPages,
  seo,
  translations,
  saveState = 'idle',
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  extraActions,
  onLocaleChange,
  onBack,
  onPublish,
  onRestored,
  onSeoSaved,
  onFlushCache,
  productContent = false,
}: PublishBarProps) {
  const t = useTranslations();
  const [publishing, setPublishing] = useState(false);
  const [justPublished, setJustPublished] = useState(false);
  const [flushing, setFlushing] = useState(false);
  const [justFlushed, setJustFlushed] = useState(false);

  return (
    <div className="flex items-center justify-between px-3 py-2 border-b bg-white">
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={onBack}
          className="p-1.5 rounded-md hover:bg-zinc-100 text-zinc-500 shrink-0"
          aria-label={t('common.back')}
        >
          <ArrowLeft className="w-4 h-4 rtl:-scale-x-100" />
        </button>
        <PageSwitcher
          currentPageId={pageId}
          currentPageType={pageType}
          currentPageTitle={pageTitle}
          currentStatus={status}
          locale={activeLocale}
          primaryLocale={primaryLocale}
          pages={allPages}
          single={productContent}
        />

        {/* Undo / Redo */}
        {onUndo && onRedo && (
          <div className="flex items-center ms-1 shrink-0">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              className="p-1.5 rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-30 disabled:pointer-events-none transition"
              title={t('builder.undoTooltip')}
              aria-label={t('builder.undoTooltip')}
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              className="p-1.5 rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-30 disabled:pointer-events-none transition"
              title={t('builder.redoTooltip')}
              aria-label={t('builder.redoTooltip')}
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Autosave chip */}
        {saveState !== 'idle' && (
          <span
            className={cn(
              'inline-flex items-center gap-1 text-[11px] shrink-0 ms-1',
              saveState === 'error' ? 'text-red-600' : 'text-zinc-400',
            )}
          >
            {saveState === 'saving' ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" />
                {t('builder.autosaveSaving')}
              </>
            ) : saveState === 'saved' ? (
              <>
                <Check className="w-3 h-3 text-emerald-500" />
                {t('builder.autosaveSaved')}
              </>
            ) : (
              <>
                <AlertCircle className="w-3 h-3" />
                {t('builder.autosaveError')}
              </>
            )}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        <LocaleSwitcher
          primary={primaryLocale}
          secondary={secondaryLocales}
          active={activeLocale}
          onChange={onLocaleChange}
        />
        {extraActions}
        {!productContent && (
          <SeoDialog
            pageId={pageId}
            pageType={pageType}
            pageSlug={pageSlug}
            isLive={isLive}
            initialSeo={seo}
            initialTranslations={translations}
            primaryLocale={primaryLocale}
            secondaryLocales={secondaryLocales}
            activeLocale={activeLocale}
            onSaved={onSeoSaved}
          />
        )}
        <VersionsDialog pageId={pageId} onRestored={onRestored} />
        {onFlushCache && (
          <Button
            variant="outline"
            size="sm"
            disabled={flushing}
            onClick={async () => {
              setFlushing(true);
              setJustFlushed(false);
              try {
                await onFlushCache();
                setJustFlushed(true);
                setTimeout(() => setJustFlushed(false), 2500);
              } finally {
                setFlushing(false);
              }
            }}
            title={t('builder.clearCacheTooltip')}
          >
            {flushing ? (
              <Loader2 className="w-3.5 h-3.5 me-1.5 animate-spin" />
            ) : justFlushed ? (
              <Check className="w-3.5 h-3.5 me-1.5" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 me-1.5" />
            )}
            {justFlushed ? t('builder.cleared') : t('builder.clearCache')}
          </Button>
        )}
        {storeUrl && (
          <a href={storeUrl} target="_blank" rel="noopener noreferrer">
            <Button variant="outline" size="sm">
              <ExternalLink className="w-3.5 h-3.5 me-1.5" />
              {t('builder.view')}
            </Button>
          </a>
        )}
        <Button
          size="sm"
          disabled={publishing}
          onClick={async () => {
            setPublishing(true);
            setJustPublished(false);
            try {
              await onPublish();
              setJustPublished(true);
              setTimeout(() => setJustPublished(false), 2500);
            } catch {
              // The builder shows the reason (a refused publish, e.g. an
              // empty product content page); the button just resets.
            } finally {
              setPublishing(false);
            }
          }}
        >
          {publishing ? (
            <>
              <Loader2 className="w-3.5 h-3.5 me-1.5 animate-spin" />
              {t('builder.publishing')}
            </>
          ) : justPublished ? (
            <>
              <Check className="w-3.5 h-3.5 me-1.5" />
              {t('builder.published')}
            </>
          ) : (
            t('builder.publish')
          )}
        </Button>
      </div>
    </div>
  );
}
