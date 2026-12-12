'use client';

import { useTranslations } from 'next-intl';
import { BlogAppGate } from '@/components/blog/BlogAppGate';
import { BlogCategories } from '@/components/blog/BlogCategories';

/** Blog categories (M184, D19): the category tree of the store. */
export default function BlogCategoriesPage() {
  const t = useTranslations('blog.categories');
  return (
    <BlogAppGate title={t('title')} subtitle={t('subtitle')}>
      {({ token, readOnly }) => <BlogCategories token={token} readOnly={readOnly} />}
    </BlogAppGate>
  );
}
