'use client';

import { useTranslations } from 'next-intl';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ProductLinkPicker } from '@/components/builder/fields/ProductLinkPicker';
import { productRefTitle, productRefSlug, type ProductRefRow } from '@/lib/productRefsBatch';

/**
 * Picks the product of a new product embed (M184, D8). The embed stores the
 * product id and the title in the content locale at insert time.
 */
export function ProductEmbedDialog({
  open,
  onClose,
  token,
  contentLocale,
  onInsert,
}: {
  open: boolean;
  onClose: () => void;
  token: string;
  contentLocale: string;
  onInsert: (product: { id: string; label: string }) => void;
}) {
  const t = useTranslations('components.productEmbed');
  const pick = (row: ProductRefRow) => {
    const label = productRefTitle(row, contentLocale) || productRefSlug(row, contentLocale) || row.id;
    onInsert({ id: row.id, label });
    onClose();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('dialogTitle')}</DialogTitle>
        </DialogHeader>
        {open && (
          <div className="space-y-2 py-1">
            <ProductLinkPicker token={token} contentLocale={contentLocale} onPick={pick} />
            <p className="text-[11px] text-muted-foreground">{t('hint')}</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
