'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Plus, Settings2, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { resolveMediaUrl } from '@/lib/media';
import {
  BLOG_LIMITS,
  authorDisplayName,
  authorFormFromOwner,
  authorJobTitle,
  authorWriteBody,
  blogAuthorListQuery,
  findAuthorByName,
  type OwnerAuthor,
  type OwnerPostAuthor,
} from '@/lib/blog';
import { createBlogAuthor, listBlogAuthors } from '@/lib/blog.api';
import { BlogAuthorDialog } from './BlogAuthorDialog';
import { useBlogError } from './useBlogError';

export const BLOG_AUTHORS_HREF = '/creator/blog/authors';

/**
 * Author of a post (M186 8.1): "Your store (no author)" or one of the
 * store's authors, plus "New author" (dialog, the created author is
 * selected) and "Manage authors". A post that still carries an M184 typed
 * name and no author shows it with a one-click conversion that reuses an
 * author of the same name before creating one.
 */
export function BlogAuthorPicker({
  token,
  value,
  current,
  legacyName,
  locales,
  primaryLocale,
  disabled,
  onChange,
}: {
  token: string;
  /** Selected author id (null = the store). */
  value: string | null;
  /** The post's stored author (label while the list loads or misses it). */
  current: OwnerPostAuthor | null;
  /** M184 typed name of the post (shown only while no author is chosen). */
  legacyName: string;
  locales: string[];
  primaryLocale: string;
  disabled?: boolean;
  onChange: (authorId: string | null) => void;
}) {
  const t = useTranslations('blog.editor');
  const describeError = useBlogError();
  const [authors, setAuthors] = useState<OwnerAuthor[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [legacyBusy, setLegacyBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    listBlogAuthors(token, blogAuthorListQuery({ limit: BLOG_LIMITS.authorsPerStore }))
      .then((list) => {
        if (!cancelled) setAuthors(list.items);
      })
      .catch(() => {
        if (!cancelled) setAuthors([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const options = useMemo(() => {
    const list = [
      { value: '', label: t('authorNone') },
      ...authors.map((a) => ({
        value: a.id,
        label: authorDisplayName(a, primaryLocale) || a.slug,
        description: authorJobTitle(a, primaryLocale, primaryLocale) || undefined,
        imageUrl: resolveMediaUrl(a.avatar_url),
      })),
    ];
    if (value && !list.some((o) => o.value === value)) {
      list.push({ value, label: current?.id === value ? current.name : t('authorPick'), description: undefined, imageUrl: resolveMediaUrl(current?.avatar_url) });
    }
    return list;
  }, [authors, primaryLocale, value, current, t]);

  const legacy = !value ? legacyName.trim() : '';
  const legacyMatch = legacy ? findAuthorByName(authors, legacy, primaryLocale) : null;

  const convertLegacy = async () => {
    if (!legacy || legacyBusy) return;
    setError(null);
    if (legacyMatch) {
      onChange(legacyMatch.id);
      return;
    }
    setLegacyBusy(true);
    try {
      const created = await createBlogAuthor(token, authorWriteBody(authorFormFromOwner(null, locales, legacy.slice(0, BLOG_LIMITS.author)), null, locales));
      setAuthors((list) => [...list, created]);
      onChange(created.id);
    } catch (err) {
      setError(describeError(err));
    } finally {
      setLegacyBusy(false);
    }
  };

  return (
    <div className="space-y-1.5" id="blog-field-author">
      <span className="text-sm font-medium">{t('author')}</span>
      {disabled ? (
        <div className="flex h-9 items-center gap-2 rounded-md border bg-muted/40 px-3 text-sm text-muted-foreground">
          <UserRound className="size-4" aria-hidden />
          <span dir="auto" className="truncate">
            {options.find((o) => o.value === (value ?? ''))?.label ?? t('authorNone')}
          </span>
        </div>
      ) : (
        <SearchableSelect
          value={value ?? ''}
          onChange={(v) => {
            setError(null);
            onChange(v || null);
          }}
          placeholder={t('authorPick')}
          options={options}
          loading={loading}
        />
      )}
      <span className="block text-[11px] text-muted-foreground">{t('authorHint')}</span>

      {legacy && (
        <div className="space-y-1.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <p className="font-medium" dir="auto">{t('authorLegacy', { name: legacy })}</p>
          <p>{t('authorLegacyHint')}</p>
          {!disabled && (
            <Button type="button" variant="outline" size="sm" className="h-7 bg-white text-xs" disabled={legacyBusy || loading} onClick={() => void convertLegacy()}>
              {legacyMatch
                ? t('authorUseExisting', { name: authorDisplayName(legacyMatch, primaryLocale) })
                : t('authorFromLegacy', { name: legacy })}
            </Button>
          )}
        </div>
      )}

      {error && <p className="text-xs text-red-600">{error}</p>}

      {!disabled && (
        <div className="flex flex-wrap items-center gap-3 pt-0.5">
          <button
            type="button"
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
            onClick={() => setDialogOpen(true)}
          >
            <Plus className="size-3" />
            {t('authorNew')}
          </button>
          <Link href={BLOG_AUTHORS_HREF} className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground hover:underline">
            <Settings2 className="size-3" />
            {t('authorManage')}
          </Link>
        </div>
      )}

      <BlogAuthorDialog
        key={dialogOpen ? 'open' : 'closed'}
        open={dialogOpen}
        token={token}
        author={null}
        locales={locales}
        primaryLocale={primaryLocale}
        onClose={() => setDialogOpen(false)}
        onSaved={(created) => {
          setDialogOpen(false);
          setAuthors((list) => [...list, created]);
          onChange(created.id);
        }}
      />
    </div>
  );
}
