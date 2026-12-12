'use client';

import { useTranslations } from 'next-intl';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { BLOG_LIMITS, counterTone, serpPreview, type BlogTranslationForm } from '@/lib/blog';

const TONE: Record<'ok' | 'long' | 'over', string> = {
  ok: 'text-muted-foreground',
  long: 'text-amber-700',
  over: 'text-red-600',
};

/**
 * SEO card of one locale (5.1): meta title / description with counters
 * (guidance 60 / 160, hard 120 / 320), the cover alt text and a Google
 * result preview with the same fallbacks the storefront uses.
 */
export function BlogSeoCard({
  translation,
  slug,
  host,
  dir,
  onChange,
}: {
  translation: BlogTranslationForm;
  slug: string;
  host: string;
  dir: 'ltr' | 'rtl';
  onChange: (patch: Partial<BlogTranslationForm>) => void;
}) {
  const t = useTranslations('blog.editor');
  const preview = serpPreview({
    host,
    slug,
    title: translation.title,
    metaTitle: translation.meta_title,
    metaDesc: translation.meta_desc,
    excerpt: translation.excerpt,
    autoExcerpt: translation.auto_excerpt,
    body: translation.body,
  });
  const titleLen = translation.meta_title.trim().length;
  const descLen = translation.meta_desc.trim().length;

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">{t('seo')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-md border bg-white p-3" aria-label={t('googlePreview')}>
          <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{t('googlePreview')}</p>
          <p className="truncate text-xs text-zinc-600" dir="ltr">{preview.url}</p>
          <p className="truncate text-lg leading-snug text-[#1a0dab]" dir={dir}>{preview.title || t('title')}</p>
          <p className="line-clamp-2 text-sm text-zinc-600" dir={dir}>{preview.description}</p>
        </div>
        <label className="block space-y-1">
          <span className="flex items-center justify-between text-sm font-medium">
            {t('metaTitle')}
            <span className={`text-[11px] tabular-nums ${TONE[counterTone(titleLen, BLOG_LIMITS.metaTitleGuide, BLOG_LIMITS.metaTitle)]}`}>
              {titleLen} / {BLOG_LIMITS.metaTitleGuide}
            </span>
          </span>
          <Input
            id="blog-field-meta_title"
            dir={dir}
            maxLength={BLOG_LIMITS.metaTitle}
            value={translation.meta_title}
            placeholder={translation.title}
            onChange={(e) => onChange({ meta_title: e.target.value })}
          />
        </label>
        <label className="block space-y-1">
          <span className="flex items-center justify-between text-sm font-medium">
            {t('metaDescription')}
            <span className={`text-[11px] tabular-nums ${TONE[counterTone(descLen, BLOG_LIMITS.metaDescGuide, BLOG_LIMITS.metaDesc)]}`}>
              {descLen} / {BLOG_LIMITS.metaDescGuide}
            </span>
          </span>
          <Textarea
            id="blog-field-meta_desc"
            dir={dir}
            rows={3}
            maxLength={BLOG_LIMITS.metaDesc}
            value={translation.meta_desc}
            onChange={(e) => onChange({ meta_desc: e.target.value })}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">{t('coverAlt')}</span>
          <Input
            id="blog-field-cover_alt"
            dir={dir}
            maxLength={BLOG_LIMITS.coverAlt}
            value={translation.cover_alt}
            onChange={(e) => onChange({ cover_alt: e.target.value })}
          />
          <span className="block text-[11px] text-muted-foreground">{t('coverAltHint')}</span>
        </label>
      </CardContent>
    </Card>
  );
}
