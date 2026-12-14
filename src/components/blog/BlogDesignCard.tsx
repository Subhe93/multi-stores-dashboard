'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { FolderOpen, Loader2, Newspaper, ScrollText, Tag, UserRound } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { BLOG_TEMPLATE_ENSURE_PATH, type BlogTemplateType } from '@/lib/blogTemplates';
import { useBlogError } from './useBlogError';

const ROWS: { type: BlogTemplateType; name: string; desc: string; Icon: typeof Newspaper }[] = [
  { type: 'BLOG_INDEX_TEMPLATE', name: 'index', desc: 'indexDesc', Icon: Newspaper },
  { type: 'BLOG_POST_TEMPLATE', name: 'post', desc: 'postDesc', Icon: ScrollText },
  { type: 'BLOG_CATEGORY_TEMPLATE', name: 'category', desc: 'categoryDesc', Icon: FolderOpen },
  { type: 'BLOG_TAG_TEMPLATE', name: 'tag', desc: 'tagDesc', Icon: Tag },
  // M186: author archive.
  { type: 'BLOG_AUTHOR_TEMPLATE', name: 'author', desc: 'authorDesc', Icon: UserRound },
];

/**
 * "Blog design" (M185): opens the builder templates of the blog pages (five
 * since M186).
 * A click creates the template on first use (ensure endpoint, idempotent)
 * and opens it in the builder. Shown only while the blog app is on.
 * `#design` is the anchor the store pages screen links to.
 */
export function BlogDesignCard({ token }: { token: string }) {
  const t = useTranslations('blog.design');
  const router = useRouter();
  const describeError = useBlogError();
  const [opening, setOpening] = useState<BlogTemplateType | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function open(type: BlogTemplateType) {
    if (opening) return;
    setOpening(type);
    setError(null);
    try {
      const row = await api<{ id?: string }>(BLOG_TEMPLATE_ENSURE_PATH[type], {
        method: 'POST',
        token,
        body: JSON.stringify({}),
      });
      if (!row?.id) throw new Error('missing id');
      router.push(`/builder/${row.id}`);
    } catch (err) {
      setError(describeError(err));
      setOpening(null);
    }
  }

  return (
    <Card id="design" className="shadow-none scroll-mt-20">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">{t('title')}</CardTitle>
        <p className="text-xs text-muted-foreground">{t('hint')}</p>
      </CardHeader>
      <CardContent className="space-y-3">
        <ul className="divide-y rounded-md border">
          {ROWS.map(({ type, name, desc, Icon }) => {
            const busy = opening === type;
            return (
              <li key={type} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-zinc-100 text-zinc-700">
                    <Icon className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{t(name)}</p>
                    <p className="text-xs text-muted-foreground">{t(desc)}</p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="shrink-0"
                  disabled={opening !== null}
                  aria-busy={busy || undefined}
                  onClick={() => void open(type)}
                >
                  {busy ? (
                    <>
                      <Loader2 className="me-1.5 size-3.5 animate-spin" />
                      {t('opening')}
                    </>
                  ) : (
                    t('edit')
                  )}
                </Button>
              </li>
            );
          })}
        </ul>
        {error && (
          <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
