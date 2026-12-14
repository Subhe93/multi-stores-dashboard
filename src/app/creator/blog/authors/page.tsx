'use client';

import { useTranslations } from 'next-intl';
import { BlogAppGate } from '@/components/blog/BlogAppGate';
import { BlogAuthors } from '@/components/blog/BlogAuthors';

/** Blog authors (M186): people shown on posts, each with an author page. */
export default function BlogAuthorsPage() {
  const t = useTranslations('blog.authors');
  return (
    <BlogAppGate title={t('title')} subtitle={t('subtitle')}>
      {({ token, readOnly }) => <BlogAuthors token={token} readOnly={readOnly} />}
    </BlogAppGate>
  );
}
