'use client';

// Header chip + dropdown that lists every page in the store. Tapping the
// current-page chip opens the list; tapping a row navigates the builder to
// that page without leaving the workspace. Lives in the PublishBar where the
// static "page type + title" used to sit.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  Check,
  ChevronDown,
  Columns,
  FileText,
  FolderOpen,
  FolderTree,
  Home,
  LayoutList,
  Info,
  LayoutGrid,
  LayoutPanelTop,
  Loader2,
  Newspaper,
  Package,
  Phone,
  Plus,
  ReceiptText,
  RotateCcw,
  Scale,
  ScrollText,
  Search,
  ShieldCheck,
  Sparkles,
  Tag,
  Truck,
  UserRound,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { BLOG_TEMPLATE_ENSURE_PATH, isBlogTemplateType, type BlogTemplateType } from '@/lib/blogTemplates';
import { useBlogError } from '@/components/blog/useBlogError';

export interface StorePageSummary {
  id: string;
  slug: string;
  status: 'DRAFT' | 'PUBLISHED';
  type: string;
  translations: { locale: string; title: string }[];
  /**
   * M185: a blog template that does not exist yet. Clicking it creates the
   * template (ensure endpoint) and opens it; nothing is created before.
   */
  virtual?: boolean;
}

interface PageSwitcherProps {
  currentPageId: string;
  currentPageType: string;
  currentPageTitle: string;
  currentStatus: 'DRAFT' | 'PUBLISHED';
  locale: string;
  primaryLocale: string;
  pages: StorePageSummary[];
  /**
   * The list holds this page only (a product's content page, M180): no
   * search box and no "Manage pages" link, since there is nothing to switch to.
   */
  single?: boolean;
}

// Stable type sort order so the home page sits at the top, followed by the
// other section-builder kinds, then the legacy page types. Pages of unknown
// type land after these. HEADER/FOOTER sit at the bottom — they're chrome,
// edited less often than content pages.
const TYPE_SORT = [
  'HOME',
  'LANDING',
  'PRODUCT_TEMPLATE',
  'CATALOG_TEMPLATE',
  'COLLECTION_TEMPLATE',
  'BLOG_INDEX_TEMPLATE',
  'BLOG_POST_TEMPLATE',
  'BLOG_CATEGORY_TEMPLATE',
  'BLOG_TAG_TEMPLATE',
  'BLOG_AUTHOR_TEMPLATE',
  'ABOUT',
  'CONTACT',
  'PRIVACY_POLICY',
  'TERMS',
  'SHIPPING_POLICY',
  'RETURN_POLICY',
  'CUSTOM',
  'STATIC',
  'HEADER',
  'FOOTER',
];

function pageUrlFor(p: { id: string }): string {
  return `/builder/${p.id}`;
}

// Type → icon mapping. Covers both v2 builder types and the canonical
// legacy content-page templates seen in /creator/pages.
const TYPE_ICON: Record<string, typeof Home> = {
  HOME: Home,
  STATIC: FileText,
  LANDING: Sparkles,
  PRODUCT_TEMPLATE: Package,
  CATALOG_TEMPLATE: LayoutGrid,
  COLLECTION_TEMPLATE: FolderTree,
  // M180: a product's own content page.
  PRODUCT_CONTENT: LayoutList,
  // M185: blog templates.
  BLOG_INDEX_TEMPLATE: Newspaper,
  BLOG_POST_TEMPLATE: ScrollText,
  BLOG_CATEGORY_TEMPLATE: FolderOpen,
  BLOG_TAG_TEMPLATE: Tag,
  // M186: author archive template.
  BLOG_AUTHOR_TEMPLATE: UserRound,
  ABOUT: Info,
  CONTACT: Phone,
  PRIVACY_POLICY: ShieldCheck,
  TERMS: Scale,
  SHIPPING_POLICY: Truck,
  RETURN_POLICY: RotateCcw,
  CUSTOM: ReceiptText,
  HEADER: LayoutPanelTop,
  FOOTER: Columns,
};

type Translator = ReturnType<typeof useTranslations>;

// Page-type identifiers that have a translated chrome label. Anything outside
// this set falls back to a humanized form of the raw type key.
const KNOWN_PAGE_TYPES = new Set([
  'HOME', 'STATIC', 'LANDING', 'PRODUCT_TEMPLATE', 'CATALOG_TEMPLATE', 'COLLECTION_TEMPLATE',
  'PRODUCT_CONTENT',
  'ABOUT', 'CONTACT',
  'PRIVACY_POLICY', 'TERMS', 'SHIPPING_POLICY', 'RETURN_POLICY',
  'CUSTOM', 'HEADER', 'FOOTER',
  'BLOG_INDEX_TEMPLATE', 'BLOG_POST_TEMPLATE', 'BLOG_CATEGORY_TEMPLATE', 'BLOG_TAG_TEMPLATE', 'BLOG_AUTHOR_TEMPLATE',
]);

function labelOfType(type: string, t: Translator): string {
  const k = type.toUpperCase();
  return KNOWN_PAGE_TYPES.has(k) ? t(`pageType.${k}`) : type.toLowerCase().replace(/_/g, ' ');
}

function titleOf(p: StorePageSummary, locale: string, primaryLocale: string, t: Translator): string {
  return (
    p.translations.find((tr) => tr.locale === locale)?.title ||
    p.translations.find((tr) => tr.locale === primaryLocale)?.title ||
    p.translations[0]?.title ||
    // Untitled pages fall back to their translated type label ("Home",
    // "Header", …) instead of a hardcoded English literal.
    (KNOWN_PAGE_TYPES.has(p.type?.toUpperCase?.() || '')
      ? labelOfType(p.type, t)
      : p.slug || t('untitledPage'))
  );
}

export function PageSwitcher({
  currentPageId,
  currentPageType,
  currentPageTitle,
  currentStatus,
  locale,
  primaryLocale,
  pages,
  single = false,
}: PageSwitcherProps) {
  const t = useTranslations('builder');
  const router = useRouter();
  const { token } = useAuth();
  const describeError = useBlogError();
  const [open, setOpen] = useState(false);
  // M185: the virtual blog entry being created, and the last failure.
  const [creating, setCreating] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);

  // Creates a missing blog template through its ensure endpoint and opens it.
  async function openVirtual(type: BlogTemplateType) {
    if (!token || creating) return;
    setCreating(type);
    setCreateError(null);
    try {
      const row = await api<{ id?: string }>(BLOG_TEMPLATE_ENSURE_PATH[type], {
        method: 'POST',
        token,
        body: JSON.stringify({}),
      });
      if (!row?.id) throw new Error('missing id');
      setOpen(false);
      router.push(pageUrlFor({ id: row.id }));
    } catch (err) {
      setCreateError(describeError(err));
    } finally {
      setCreating(null);
    }
  }
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Single flat list — all pages now open in the same section-based builder.
  // Sorted by type so the home page bubbles to the top.
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = pages.filter((p) => {
      if (!q) return true;
      const title = titleOf(p, locale, primaryLocale, t).toLowerCase();
      return title.includes(q) || (p.slug || '').toLowerCase().includes(q);
    });
    return matches.slice().sort((a, b) => {
      const ia = TYPE_SORT.indexOf(a.type.toUpperCase());
      const ib = TYPE_SORT.indexOf(b.type.toUpperCase());
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    });
  }, [pages, query, locale, primaryLocale, t]);

  const CurrentIcon = TYPE_ICON[currentPageType.toUpperCase()] || FileText;

  return (
    <div ref={wrapRef} className="relative min-w-0">
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        className={cn(
          'group flex items-center gap-2 px-2 py-1 -mx-1 rounded-md transition min-w-0',
          'hover:bg-zinc-100 focus-visible:bg-zinc-100 outline-none',
          open && 'bg-zinc-100',
        )}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <div className="size-7 rounded-md bg-zinc-100 group-hover:bg-white border border-zinc-200/80 flex items-center justify-center shrink-0 transition">
          <CurrentIcon className="size-3.5 text-zinc-600" />
        </div>
        <div className="min-w-0 text-start">
          <div className="text-[9.5px] uppercase tracking-wide text-zinc-400 leading-none">
            {labelOfType(currentPageType, t)}
          </div>
          <div className="flex items-center gap-1.5 mt-0.5">
            <span className="text-[13px] font-semibold text-zinc-900 leading-tight truncate max-w-50">
              {currentPageTitle}
            </span>
            <span
              className={cn(
                'text-[9px] uppercase tracking-wide font-semibold px-1 py-0.5 rounded leading-none shrink-0',
                currentStatus === 'PUBLISHED'
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-zinc-200/70 text-zinc-600',
              )}
            >
              {currentStatus === 'PUBLISHED' ? t('published') : t('draft')}
            </span>
          </div>
        </div>
        <ChevronDown
          className={cn('size-3.5 text-zinc-400 shrink-0 transition-transform ms-1', open && 'rotate-180')}
        />
      </button>

      {open && (
        <div className="absolute z-30 mt-1 inset-s-0 w-80 rounded-xl border border-zinc-200 bg-white shadow-xl overflow-hidden">
          {/* Search */}
          <div className={cn('p-2 border-b border-zinc-200/80 bg-zinc-50/50', single && 'hidden')}>
            <div className="relative">
              <Search className="size-3.5 text-zinc-400 absolute inset-s-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                autoFocus={!single}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('searchPages')}
                className="w-full h-8 ps-7 pe-2 text-[12px] rounded-md bg-white border border-zinc-200 outline-none focus:border-indigo-400 focus:ring-3 focus:ring-indigo-100"
              />
            </div>
          </div>

          {/* List */}
          <div className="max-h-96 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <div className="px-3 py-6 text-center text-[11.5px] text-zinc-500">
                {t('noMatchingPages')}
              </div>
            ) : (
              filtered.map((p) => {
                const Icon = TYPE_ICON[p.type.toUpperCase()] || FileText;
                const title = titleOf(p, locale, primaryLocale, t);
                const isCurrent = p.id === currentPageId;
                const pType = p.type.toUpperCase();
                const isVirtual = !!p.virtual && isBlogTemplateType(pType);
                const isBlog = isBlogTemplateType(pType);
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={isVirtual && creating !== null}
                    aria-busy={isVirtual && creating === pType ? true : undefined}
                    onClick={() => {
                      if (isVirtual) {
                        void openVirtual(pType as BlogTemplateType);
                        return;
                      }
                      setOpen(false);
                      if (!isCurrent) router.push(pageUrlFor(p));
                    }}
                    className={cn(
                      'w-full flex items-center gap-2 px-3 py-1.5 text-start transition',
                      isCurrent ? 'bg-indigo-50/70' : 'hover:bg-zinc-50',
                    )}
                  >
                    <div className="size-6 rounded bg-zinc-100 flex items-center justify-center shrink-0">
                      <Icon className="size-3 text-zinc-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div
                        className={cn(
                          'text-[12px] truncate leading-tight',
                          isCurrent ? 'font-semibold text-indigo-700' : 'font-medium text-zinc-800',
                        )}
                      >
                        {title}
                      </div>
                      <div className="text-[10px] text-zinc-400 font-mono truncate leading-tight">
                        {/* A product's content page has no URL of its own; a
                            blog template serves every page of its kind. */}
                        {isVirtual
                          ? t('blogTemplate.notCreated')
                          : isBlog
                          ? `${labelOfType(p.type, t)} · /blog`
                          : p.type.toUpperCase() === 'PRODUCT_CONTENT'
                          ? labelOfType(p.type, t)
                          : `${labelOfType(p.type, t)} · /${p.slug || (p.type.toUpperCase() === 'HOME' ? '' : '—')}`}
                      </div>
                    </div>
                    {p.status === 'PUBLISHED' && (
                      <span className="size-1.5 rounded-full bg-emerald-500 shrink-0" title={t('published')} />
                    )}
                    {isVirtual && creating === pType && (
                      <Loader2 className="size-3.5 text-zinc-400 animate-spin shrink-0" />
                    )}
                    {isCurrent && <Check className="size-3.5 text-indigo-600 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>

          {createError && (
            <div role="alert" className="mx-2 mb-2 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11.5px] text-red-700">
              {createError}
            </div>
          )}

          {/* Footer action */}
          {!single && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                router.push('/creator/pages');
              }}
              className="w-full flex items-center gap-2 px-3 py-2 border-t border-zinc-200/80 bg-zinc-50/60 hover:bg-zinc-100 text-[11.5px] font-medium text-zinc-700 transition"
            >
              <Plus className="size-3.5 text-zinc-500" />
              {t('managePages')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

