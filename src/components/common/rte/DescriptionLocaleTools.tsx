'use client';

import { useTranslations } from 'next-intl';
import { Copy, Info, X } from 'lucide-react';

/**
 * Helpers under a per-locale description editor (M176):
 * - "Copy from <primary language>" while this locale has no description. It
 *   copies the HTML as it is, images and videos included, so the merchant
 *   translates the text in place instead of rebuilding the layout.
 * - The reason an auto-translation left the description untranslated.
 */
export function DescriptionLocaleTools({
  canCopy,
  primaryLabel,
  onCopy,
  notice,
  onDismissNotice,
}: {
  /** Secondary locale, empty description here, content in the primary one. */
  canCopy: boolean;
  primaryLabel: string;
  onCopy: () => void;
  notice?: string | null;
  onDismissNotice?: () => void;
}) {
  const t = useTranslations('components');
  if (!canCopy && !notice) return null;
  return (
    <div className="space-y-1.5">
      {notice && (
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-amber-900" role="status">
          <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span className="flex-1 text-start">{notice}</span>
          {onDismissNotice && (
            <button
              type="button"
              className="shrink-0 rounded p-0.5 hover:bg-amber-100"
              title={t('rteDismiss')}
              aria-label={t('rteDismiss')}
              onClick={onDismissNotice}
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      )}
      {canCopy && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed bg-zinc-50 p-2.5">
          <span className="text-xs text-muted-foreground text-start">{t('rteCopyFromPrimaryHint', { locale: primaryLabel })}</span>
          <button
            type="button"
            onClick={onCopy}
            className="flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            <Copy className="w-3 h-3" /> {t('rteCopyFromPrimary', { locale: primaryLabel })}
          </button>
        </div>
      )}
    </div>
  );
}
