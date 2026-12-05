'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { AlignCenter, AlignLeft, AlignRight, Trash2 } from 'lucide-react';
import { RTE_ALIGNS, RTE_SIZES } from '@multi-stores/core/rich-content';
import type { RteAlign, RteSize } from '@multi-stores/core/rich-content';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import type { RteImageInfo, RteImageValues } from './imageNode';

/** Bare domains get https; anything that is not a web, mail, phone or site-relative link is refused. */
export function normalizeImageHref(raw: string): string | null {
  const value = raw.trim();
  if (!value) return '';
  if (/^(https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i.test(value)) return value;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) || /\s/.test(value)) return null;
  return /^[^/\s]+\.[^/\s]+/.test(value) ? `https://${value}` : null;
}

/**
 * Settings of one image in the rich text editor: alt text, alignment, size
 * preset, caption (image <-> figure) and link. Alignment is start / center /
 * end, so it follows the reading direction of the content.
 */
export function ImageDialog({
  image,
  previewSrc,
  dir,
  onApply,
  onRemove,
  onClose,
}: {
  /** The image being edited; null closes the dialog. */
  image: RteImageInfo | null;
  previewSrc: string;
  dir: 'ltr' | 'rtl';
  onApply: (values: RteImageValues) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={image !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-lg">
        {/* Remounted per image so the fields start from its current values. */}
        {image && (
          <ImageDialogBody
            key={`${image.pos}:${image.src}`}
            image={image}
            previewSrc={previewSrc}
            dir={dir}
            onApply={onApply}
            onRemove={onRemove}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ImageDialogBody({
  image,
  previewSrc,
  dir,
  onApply,
  onRemove,
  onClose,
}: {
  image: RteImageInfo;
  previewSrc: string;
  dir: 'ltr' | 'rtl';
  onApply: (values: RteImageValues) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('components');
  const [alt, setAlt] = useState(image.alt);
  const [align, setAlign] = useState<RteAlign | null>(image.align);
  const [size, setSize] = useState<RteSize | null>(image.size);
  const [caption, setCaption] = useState(image.caption);
  const [href, setHref] = useState(image.href);
  const [hrefError, setHrefError] = useState(false);

  // "start" is the left edge in LTR content and the right edge in RTL content.
  const startIcon = dir === 'rtl' ? AlignRight : AlignLeft;
  const endIcon = dir === 'rtl' ? AlignLeft : AlignRight;
  const alignIcon = { start: startIcon, center: AlignCenter, end: endIcon } as const;
  const alignLabel = { start: t('rteAlignStart'), center: t('rteAlignCenter'), end: t('rteAlignEnd') } as const;

  const apply = () => {
    const link = normalizeImageHref(href);
    if (link === null) {
      setHrefError(true);
      return;
    }
    onApply({ alt: alt.trim(), align, size, caption, href: link });
  };

  const choice = (active: boolean) =>
    cn('h-8 px-2.5 text-xs', active && 'bg-muted text-foreground border-foreground/30');

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('rteImageSettings')}</DialogTitle>
      </DialogHeader>
      <div className="space-y-4 py-1">
        {previewSrc && (
          <div className="flex justify-center rounded-md border bg-muted/30 p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={previewSrc} alt="" className="max-h-32 max-w-full object-contain" />
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="rte-image-alt" className="text-xs">{t('rteImageAlt')}</Label>
          <Input id="rte-image-alt" dir={dir} value={alt} onChange={(e) => setAlt(e.target.value)} maxLength={300} />
          <p className="text-[11px] text-muted-foreground">{t('rteImageAltHint')}</p>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">{t('rteImageAlign')}</Label>
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" variant="outline" className={choice(align === null)} onClick={() => setAlign(null)} aria-pressed={align === null}>
              {t('rteAlignNone')}
            </Button>
            {RTE_ALIGNS.map((value) => {
              const Icon = alignIcon[value];
              return (
                <Button key={value} type="button" variant="outline" className={choice(align === value)} onClick={() => setAlign(value)} aria-pressed={align === value}>
                  <Icon className="w-3.5 h-3.5 me-1.5" />
                  {alignLabel[value]}
                </Button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">{t('rteImageSize')}</Label>
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" variant="outline" className={choice(size === null)} onClick={() => setSize(null)} aria-pressed={size === null}>
              {t('rteSizeOriginal')}
            </Button>
            {RTE_SIZES.map((value) => (
              <Button key={value} type="button" variant="outline" className={choice(size === value)} onClick={() => setSize(value)} aria-pressed={size === value}>
                <span dir="ltr">{value}%</span>
              </Button>
            ))}
          </div>
          <p className="text-[11px] text-muted-foreground">{t('rteImageSizeHint')}</p>
        </div>

        <label className="flex items-start gap-2 text-xs">
          <input type="checkbox" className="mt-0.5" checked={caption} onChange={(e) => setCaption(e.target.checked)} />
          <span>
            <span className="font-medium">{t('rteImageCaption')}</span>
            <span className="block text-[11px] text-muted-foreground">{t('rteImageCaptionHint')}</span>
          </span>
        </label>

        <div className="space-y-1.5">
          <Label htmlFor="rte-image-link" className="text-xs">{t('rteImageLink')}</Label>
          <Input
            id="rte-image-link"
            dir="ltr"
            value={href}
            placeholder="https://"
            onChange={(e) => { setHref(e.target.value); setHrefError(false); }}
            className={hrefError ? 'border-red-400 focus-visible:ring-red-400' : ''}
            aria-invalid={hrefError}
          />
          {hrefError && <p className="text-[11px] text-red-600" role="alert">{t('rteImageLinkInvalid')}</p>}
        </div>
      </div>
      <DialogFooter className="gap-2 sm:justify-between">
        <Button type="button" variant="ghost" className="text-red-600 hover:text-red-700" onClick={onRemove}>
          <Trash2 className="w-3.5 h-3.5 me-1.5" />
          {t('rteImageRemove')}
        </Button>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onClose}>{t('rteCancel')}</Button>
          <Button type="button" onClick={apply}>{t('rteApply')}</Button>
        </div>
      </DialogFooter>
    </>
  );
}
