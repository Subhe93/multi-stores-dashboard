'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { blogStatusView, type BlogPostStatus } from '@/lib/blog';

const STYLES: Record<BlogPostStatus, string> = {
  DRAFT: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  SCHEDULED: 'bg-sky-50 text-sky-700 border-sky-200',
  PUBLISHED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

/**
 * Post status pill from `is_public` (a past-due SCHEDULED post shows
 * Published, 9.2); a scheduled post shows its date in the store timezone.
 */
export function BlogStatusBadge({
  status,
  isPublic,
  publishedAt,
  timeZone,
}: {
  status: BlogPostStatus;
  isPublic: boolean;
  publishedAt: string | null;
  timeZone?: string;
}) {
  const t = useTranslations('blog.status');
  const locale = useLocale();
  const view = blogStatusView({ status, is_public: isPublic });
  let date = '';
  if (view === 'SCHEDULED' && publishedAt) {
    const d = new Date(publishedAt);
    if (!Number.isNaN(d.getTime())) {
      date = d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short', ...(timeZone ? { timeZone } : {}) });
    }
  }
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <Badge variant="outline" className={`text-[11px] font-semibold ${STYLES[view]}`}>
        {t(view)}
      </Badge>
      {date && <span className="whitespace-nowrap text-[11px] text-muted-foreground">{t('scheduledFor', { date })}</span>}
    </span>
  );
}
