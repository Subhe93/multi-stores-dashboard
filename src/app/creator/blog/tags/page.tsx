'use client';

import { useTranslations } from 'next-intl';
import { BlogAppGate } from '@/components/blog/BlogAppGate';
import { BlogTags } from '@/components/blog/BlogTags';

/** Blog tags (M184, D18): the store's tags, translated per language. */
export default function BlogTagsPage() {
  const t = useTranslations('blog.tags');
  return (
    <BlogAppGate title={t('title')} subtitle={t('subtitle')}>
      {({ token, readOnly }) => <BlogTags token={token} readOnly={readOnly} />}
    </BlogAppGate>
  );
}
