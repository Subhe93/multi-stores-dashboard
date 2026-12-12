'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { ProductLinkPicker } from '@/components/builder/fields/ProductLinkPicker';
import { productRefTitle } from '@/lib/productRefsBatch';
import { categorySelectOptions, type OwnerCategory, type RemovalRedirect } from '@/lib/blog';

type Choice = RemovalRedirect['kind'];

/**
 * Confirm dialog for deleting or unpublishing a post (D17). For a public
 * post the owner picks where its old URLs go: the blog index (default), a
 * category, a product or nowhere. For a draft it is a plain confirm.
 */
export function RemovalRedirectDialog({
  open,
  onOpenChange,
  mode,
  isPublic,
  title,
  categories,
  token,
  contentLocale,
  primaryLocale,
  busy,
  error,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'delete' | 'unpublish';
  isPublic: boolean;
  title: string;
  categories: OwnerCategory[];
  token: string;
  contentLocale: string;
  primaryLocale: string;
  busy: boolean;
  error: string | null;
  onConfirm: (redirect: RemovalRedirect | undefined) => void;
}) {
  const t = useTranslations('blog.removeRedirect');
  const [choice, setChoice] = useState<Choice>('blog');
  const [categoryId, setCategoryId] = useState('');
  const [product, setProduct] = useState<{ id: string; title: string } | null>(null);

  const target: RemovalRedirect | null =
    choice === 'category'
      ? categoryId
        ? { kind: 'category', id: categoryId }
        : null
      : choice === 'product'
        ? product
          ? { kind: 'product', id: product.id }
          : null
        : { kind: choice };

  const options: Choice[] = ['blog', 'category', 'product', 'none'];

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={mode === 'delete' ? t('deleteTitle') : t('unpublishTitle')}
      description={
        <>
          <span className="font-medium" dir="auto">{title}</span>
          {' — '}
          {mode === 'delete' ? t('deleteText') : t('unpublishText')}
        </>
      }
      confirmLabel={mode === 'delete' ? t('deleteConfirm') : t('unpublishConfirm')}
      destructive={mode === 'delete'}
      busy={busy}
      error={error}
      onConfirm={() => {
        if (!isPublic) onConfirm(undefined);
        else if (target) onConfirm(target);
      }}
    >
      {isPublic && (
        <fieldset className="space-y-2 rounded-md border p-3">
          <legend className="px-1 text-xs font-medium">{t('title')}</legend>
          {options.map((kind) => (
            <label key={kind} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="blog-removal-redirect"
                checked={choice === kind}
                onChange={() => setChoice(kind)}
                className="size-3.5"
              />
              {t(kind)}
            </label>
          ))}
          {choice === 'category' && (
            <SearchableSelect
              value={categoryId}
              onChange={setCategoryId}
              placeholder={t('pickCategory')}
              options={categorySelectOptions(categories, contentLocale, primaryLocale).map((o) => ({ value: o.value, label: o.label }))}
            />
          )}
          {choice === 'product' &&
            (product ? (
              <div className="flex items-center justify-between gap-2 rounded border px-2 py-1 text-xs">
                <span className="truncate" dir="auto">{product.title}</span>
                <button type="button" className="text-muted-foreground underline" onClick={() => setProduct(null)}>
                  {t('change')}
                </button>
              </div>
            ) : (
              <ProductLinkPicker
                token={token}
                contentLocale={contentLocale}
                onPick={(row) => setProduct({ id: row.id, title: productRefTitle(row, contentLocale) || row.id })}
              />
            ))}
          <p className="text-[11px] text-muted-foreground">{t('hint')}</p>
        </fieldset>
      )}
    </ConfirmDialog>
  );
}
