'use client';

import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { BlogAppGate } from '@/components/blog/BlogAppGate';
import { BlogPostEditor } from '@/components/blog/BlogPostEditor';

/** Edit one blog post (M184). Read-only while the app is switched off. */
export default function EditBlogPostPage() {
  const t = useTranslations('blog.list');
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === 'string' ? params.id : '';
  return (
    <BlogAppGate title={t('title')} subtitle={t('subtitle')} showHeader={false}>
      {({ token, readOnly }) => <BlogPostEditor key={id} token={token} postId={id} readOnly={readOnly} />}
    </BlogAppGate>
  );
}
