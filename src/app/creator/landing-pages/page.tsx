'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  AlertCircle,
  ExternalLink,
  FileText,
  Gift,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { api } from '@/lib/api';
import { presetSections } from '@/lib/section-presets';
import { useAuth } from '@/lib/auth';
import { slugHref, slugWasAdjusted } from '@/lib/slug';
import { announceSlugAdjusted } from '@/lib/slugNotice';
import { useSlugField } from '@/lib/useSlugField';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { DataTable } from '@/components/common/DataTable';
import { useBulkAction } from '@/components/common/useBulkAction';

interface PageRow {
  id: string;
  type: 'HOME' | 'STATIC' | 'LANDING' | 'PRODUCT_TEMPLATE' | 'CATALOG_TEMPLATE' | 'COLLECTION_TEMPLATE' | 'BLOG_INDEX_TEMPLATE' | 'BLOG_POST_TEMPLATE' | 'BLOG_CATEGORY_TEMPLATE' | 'BLOG_TAG_TEMPLATE' | 'BLOG_AUTHOR_TEMPLATE';
  slug: string | null;
  status: 'DRAFT' | 'PUBLISHED';
  created_at: string;
  translations: { locale: string; title?: string | null }[];
}

interface StoreLite {
  slug: string;
  language_config?: { primary_locale?: string } | null;
}

const WEB_ORIGIN = process.env.NEXT_PUBLIC_WEB_URL || 'http://localhost:3003';

function formatDate(s: string) {
  return new Date(s).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function titleOf(translations: { locale: string; title?: string | null }[], primaryLocale: string, fallback: string) {
  return (
    translations.find((t) => t.locale === primaryLocale)?.title ||
    translations.find((t) => t.locale === 'en')?.title ||
    translations[0]?.title ||
    fallback
  );
}

export default function LandingPagesPage() {
  const { token } = useAuth();
  const router = useRouter();
  const t = useTranslations('creator');
  const tc = useTranslations('common');
  const tb = useTranslations('bulk');
  const bulk = useBulkAction();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [pages, setPages] = useState<PageRow[]>([]);
  const [store, setStore] = useState<StoreLite | null>(null);
  const [search, setSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<PageRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const fetchAll = async () => {
    if (!token) return;
    setLoading(true);
    setLoadError(false);
    try {
      const [pagesRes, storeRes] = await Promise.all([
        api<PageRow[]>('/v2/pages/mine', { token }),
        api<StoreLite>('/stores/my/store', { token }),
      ]);
      setPages(pagesRes);
      setStore(storeRes);
    } catch (err) {
      console.error('Failed to load landing pages:', err);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const landings = pages.filter((p) => p.type === 'LANDING');
  const primaryLocale = store?.language_config?.primary_locale || 'en';

  const handleDelete = async () => {
    if (!deleteTarget || !token) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await api(`/v2/pages/${deleteTarget.id}`, { method: 'DELETE', token });
      setPages((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      console.error('Failed to delete landing page:', err);
      setDeleteError((err instanceof Error && err.message) || t('landingPages.deleteFailed'));
    } finally {
      setDeleting(false);
    }
  };

  const columns = [
    {
      key: 'title',
      label: t('landingPages.colTitle'),
      render: (item: PageRow) => (
        <Link href={`/builder/${item.id}`} className="text-sm font-medium hover:underline">
          {titleOf(item.translations, primaryLocale, item.slug || '—')}
        </Link>
      ),
    },
    {
      key: 'slug',
      label: t('landingPages.colUrl'),
      render: (item: PageRow) => (
        <span className="font-mono text-[10px] text-muted-foreground">/{item.slug}</span>
      ),
    },
    {
      key: 'status',
      label: tc('status'),
      render: (item: PageRow) =>
        item.status === 'PUBLISHED' ? (
          <span className="inline-flex h-5 items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 text-[10px] font-medium text-emerald-700">
            {t('landingPages.published')}
          </span>
        ) : (
          <span className="inline-flex h-5 items-center rounded-full border border-zinc-200 bg-zinc-100 px-2 text-[10px] font-medium text-zinc-600">
            {t('landingPages.draft')}
          </span>
        ),
    },
    {
      key: 'created_at',
      label: t('landingPages.colCreated'),
      render: (item: PageRow) => (
        <span className="text-xs text-muted-foreground">{formatDate(item.created_at)}</span>
      ),
    },
    {
      key: 'actions',
      label: '',
      render: (item: PageRow) => (
        <div className="flex items-center justify-end gap-1">
          {item.status === 'PUBLISHED' && store && (
            <a
              href={slugHref(`${WEB_ORIGIN}/store/${store.slug}`, item.slug || '')}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Button size="icon-sm" variant="ghost" title={t('landingPages.openPublished')}>
                <ExternalLink className="size-3.5" />
              </Button>
            </a>
          )}
          <Button
            size="icon-sm"
            variant="ghost"
            title={t('landingPages.openInBuilder')}
            onClick={() => router.push(`/builder/${item.id}`)}
          >
            <Wand2 className="size-3.5" />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            title={tc('delete')}
            onClick={() => setDeleteTarget(item)}
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t('landingPages.title')}</h1>
          <p className="text-sm text-muted-foreground">
            {t('landingPages.subtitle')}
          </p>
        </div>
        <CreateLandingDialog
          primaryLocale={primaryLocale}
          onCreated={(p) => {
            setPages((prev) => [...prev, p]);
            router.push(`/builder/${p.id}`);
          }}
        />
      </div>

      {bulk.notice}
      {bulk.dialog}

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="size-5 text-zinc-400 animate-spin" />
        </div>
      ) : loadError ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border py-16 text-center">
          <p className="text-sm text-destructive">{t('landingPages.loadFailed')}</p>
          <Button variant="outline" size="sm" onClick={fetchAll}>
            {t('landingPages.retry')}
          </Button>
        </div>
      ) : landings.length === 0 ? (
        <Card className="shadow-none">
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-100 text-zinc-400">
              <Sparkles className="size-6" />
            </div>
            <p className="text-sm font-medium">{t('landingPages.emptyTitle')}</p>
            <p className="mt-1 text-xs text-muted-foreground max-w-md">
              {t('landingPages.emptyDesc')}
            </p>
          </CardContent>
        </Card>
      ) : (
        <DataTable
          columns={columns}
          data={landings.filter((p) => {
            const q = search.trim().toLowerCase();
            if (!q) return true;
            return (
              titleOf(p.translations, primaryLocale, p.slug || '').toLowerCase().includes(q) ||
              (p.slug || '').toLowerCase().includes(q)
            );
          })}
          searchPlaceholder={t('landingPages.searchPlaceholder')}
          onSearch={setSearch}
          emptyMessage=""
          selectable
          rowHref={(item: PageRow) => `/builder/${item.id}`}
          bulkActions={(rows, clear) => (
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs text-destructive hover:text-destructive"
              disabled={bulk.busy}
              onClick={() => bulk.ask({
                rows,
                fn: (p) => api(`/v2/pages/${p.id}`, { method: 'DELETE', token: token ?? undefined }),
                done: (count) => tb('deletedCount', { count }),
                clear,
                after: fetchAll,
                title: tb('deleteTitle', { count: rows.length }),
                description: tb('deleteDescription'),
                destructive: true,
              })}
            >
              <Trash2 className="size-3.5" />
              {tb('deleteCount', { count: rows.length })}
            </Button>
          )}
        />
      )}

      <Dialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
            setDeleteError('');
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('landingPages.deleteTitle')}</DialogTitle>
            <DialogDescription>
              {deleteTarget && (
                <>
                  {t('landingPages.deleteConfirmPrefix')}{' '}
                  <span className="font-medium text-foreground">
                    {titleOf(deleteTarget.translations, primaryLocale, deleteTarget.slug || '')}
                  </span>
                  {t('landingPages.deleteConfirmSuffix')}
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          {deleteError && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {deleteError}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => { setDeleteTarget(null); setDeleteError(''); }} disabled={deleting}>
              {tc('cancel')}
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
              {deleting ? t('landingPages.deleting') : tc('delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── Create dialog ─────────────────────────────────────────

function CreateLandingDialog({
  primaryLocale,
  onCreated,
}: {
  primaryLocale: string;
  onCreated: (page: PageRow) => void;
}) {
  const { token } = useAuth();
  const t = useTranslations('creator');
  const tc = useTranslations('common');
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  // "Start from": a blank page, or the occasion-page preset (M6.5) whose
  // sections are created right after the page itself.
  const [startFrom, setStartFrom] = useState<'blank' | 'occasion-page'>('blank');

  // WP-style slug: derived from the title until the user types their own,
  // sanitized on blur and on create. Duplicates and reserved words get a
  // suffix on the server, which returns the final slug.
  const slugField = useSlugField({ title, locale: primaryLocale });
  const slugError = slugField.problem === 'unusable' ? tc('slug.errUnusable') : null;

  const canSubmit = !!title.trim() && !slugField.problem && !creating;

  async function handleCreate() {
    if (!token || !canSubmit) return;
    const slug = slugField.finalize();
    if (!slug) return;
    setCreating(true);
    setError(null);
    try {
      const created = await api<PageRow>('/v2/pages', {
        method: 'POST',
        token,
        body: JSON.stringify({
          type: 'LANDING',
          slug,
          translations: [{ locale: primaryLocale, title }],
        }),
      });
      if (startFrom !== 'blank') {
        // Same body shape as the builder's addSection; sequential so the
        // server assigns consecutive positions.
        for (const body of presetSections(startFrom, primaryLocale)) {
          await api(`/v2/pages/${created.id}/sections`, {
            method: 'POST',
            token,
            body: JSON.stringify({
              section_key: body.section_key,
              settings: body.settings,
              translations: [{ locale: primaryLocale, content: body.content }],
            }),
          });
        }
      }
      // The builder opens next: hand it the notice when the slug changed.
      if (created?.slug && slugWasAdjusted(slug, created.slug)) {
        announceSlugAdjusted(created.slug, { nextScreen: true });
      }
      onCreated(created);
      setOpen(false);
      setTitle('');
      slugField.regenerate();
      setStartFrom('blank');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('landingPages.failedCreate'));
    } finally {
      setCreating(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size="sm">
            <Plus className="size-3.5" />
            {t('landingPages.newLandingPage')}
          </Button>
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('landingPages.newLandingPage')}</DialogTitle>
          <DialogDescription>
            {t('landingPages.newDialogDesc')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="lp-title" className="text-xs">{t('landingPages.titleLabel', { locale: primaryLocale })}</Label>
            <Input
              id="lp-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('landingPages.titlePlaceholder')}
              autoFocus
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lp-slug" className="text-xs">{t('landingPages.urlLabel')}</Label>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground font-mono">/</span>
              <Input
                id="lp-slug"
                dir="auto"
                {...slugField.inputProps}
                placeholder="eid-sale"
                className="font-mono"
              />
            </div>
            {slugError ? (
              <p className="text-[11px] text-red-500">{slugError}</p>
            ) : (
              <p className="text-[11px] text-muted-foreground">{tc('slug.hint')}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">{t('landingPages.startFrom')}</Label>
            <div className="grid grid-cols-2 gap-2">
              {([
                { id: 'blank', label: t('landingPages.startFromBlank'), desc: null, Icon: FileText },
                { id: 'occasion-page', label: t('landingPages.startFromOccasion'), desc: t('landingPages.startFromOccasionDesc'), Icon: Gift },
              ] as const).map((opt) => (
                <label
                  key={opt.id}
                  className={`flex items-start gap-2 rounded-md border p-2.5 cursor-pointer transition ${
                    startFrom === opt.id ? 'border-zinc-900 bg-zinc-50/60' : 'border-zinc-200 hover:bg-zinc-50/40'
                  }`}
                >
                  <input
                    type="radio"
                    name="lp-start-from"
                    className="mt-0.5"
                    checked={startFrom === opt.id}
                    onChange={() => setStartFrom(opt.id)}
                    disabled={creating}
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <opt.Icon className="size-3.5 text-zinc-500 shrink-0" />
                      <span className="text-sm font-medium">{opt.label}</span>
                    </div>
                    {opt.desc && <p className="text-[11px] text-muted-foreground">{opt.desc}</p>}
                  </div>
                </label>
              ))}
            </div>
          </div>
          {error && <p className="text-xs text-red-500">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={creating}>
            {tc('cancel')}
          </Button>
          <Button onClick={handleCreate} disabled={!canSubmit}>
            {creating ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                {t('landingPages.creating')}
              </>
            ) : (
              t('landingPages.createAndOpen')
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
