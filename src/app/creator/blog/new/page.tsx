'use client';

import { useTranslations } from 'next-intl';
import { BlogAppGate } from '@/components/blog/BlogAppGate';
import { BlogPostEditor } from '@/components/blog/BlogPostEditor';

/** New blog post (M184): created as a draft on the first save. */
export default function NewBlogPostPage() {
  const t = useTranslations('blog.list');
  return (
    <BlogAppGate title={t('title')} subtitle={t('subtitle')} showHeader={false}>
      {({ token, readOnly }) => <BlogPostEditor token={token} postId={null} readOnly={readOnly} />}
    </BlogAppGate>
  );
}
