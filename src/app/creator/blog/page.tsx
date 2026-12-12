'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { FolderTree, Plus, Tags } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { BlogAppGate } from '@/components/blog/BlogAppGate';
import { BlogPostList } from '@/components/blog/BlogPostList';
import { BlogSettingsCard } from '@/components/blog/BlogSettingsCard';
import { useBlogStore } from '@/components/blog/useBlogStore';

/**
 * Blog app (M184): the post list, links to the categories and tags screens
 * and the blog settings card (shown while the app is on).
 */
export default function CreatorBlogPage() {
  const t = useTranslations('blog.list');
  const { locales, primaryLocale, ready } = useBlogStore();
  return (
    <BlogAppGate
      title={t('title')}
      subtitle={t('subtitle')}
      actions={({ readOnly }) => (
        <>
          <Link href="/creator/blog/categories" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            <FolderTree className="me-1 size-4" />
            {t('categories')}
          </Link>
          <Link href="/creator/blog/tags" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            <Tags className="me-1 size-4" />
            {t('tags')}
          </Link>
          {!readOnly && (
            <Link href="/creator/blog/new" className={buttonVariants({ size: 'sm' })}>
              <Plus className="me-1 size-4" />
              {t('newPost')}
            </Link>
          )}
        </>
      )}
    >
      {({ token, readOnly, app }) => (
        <>
          {/* useSearchParams (URL filter state) needs a Suspense boundary. */}
          <Suspense>
            <BlogPostList token={token} readOnly={readOnly} />
          </Suspense>
          {!readOnly && ready && (
            <BlogSettingsCard key={JSON.stringify(app.settings ?? {})} app={app} token={token} locales={locales} primaryLocale={primaryLocale} />
          )}
        </>
      )}
    </BlogAppGate>
  );
}
