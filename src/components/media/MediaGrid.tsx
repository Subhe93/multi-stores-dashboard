'use client';

/**
 * Tile grid of the media library dialog (M179).
 *
 * Accessibility: the grid is a listbox with a roving tabindex. Arrow keys
 * move the focus (left / right follow the reading direction), Home / End
 * jump, Space toggles the focused tile, Enter confirms.
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Check } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { altSuggestion, gridNavIndex, sourceGroupOfFolder, type LibraryItem } from '@/lib/mediaLibrary';
import { MediaThumb } from './MediaThumb';

const GRID_CLASS = 'grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5';

/** Placeholder tiles while a page loads. */
export function MediaGridSkeleton({ count = 10 }: { count?: number }) {
  return (
    <div className={GRID_CLASS} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="space-y-1.5">
          <Skeleton className="aspect-square w-full rounded-lg" />
          <Skeleton className="h-3 w-3/4" />
          <Skeleton className="h-2.5 w-1/2" />
        </div>
      ))}
    </div>
  );
}

interface MediaGridProps {
  items: LibraryItem[];
  /** Selected keys in click order. */
  selected: readonly string[];
  multiple: boolean;
  /** Keys shown with the "in this product" badge. */
  productKeys?: ReadonlySet<string>;
  /** Keys the caller already has (gallery): shown, but they cannot be picked. */
  disabledKeys?: ReadonlySet<string>;
  /** Click or Space on a tile. */
  onToggle: (item: LibraryItem) => void;
  /** Enter on a tile. */
  onConfirm: (item: LibraryItem) => void;
}

export function MediaGrid({ items, selected, multiple, productKeys, disabledKeys, onToggle, onConfirm }: MediaGridProps) {
  const t = useTranslations('media');
  const locale = useLocale();
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState(0);
  // Clamped, so the roving tab stop stays inside the list when it shrinks (a new search).
  const activeIndex = Math.min(active, Math.max(0, items.length - 1));

  const dateFormat = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
    } catch {
      return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
    }
  }, [locale]);

  const titleOf = useCallback(
    (item: LibraryItem): string => {
      const productTitle = item.products?.find((p) => p.title)?.title;
      if (productTitle) return productTitle;
      if (item.name) return item.name;
      const group = item.source ?? sourceGroupOfFolder(item.folder);
      const sourceLabel = group && t.has(`source.${group}`) ? t(`source.${group}`) : t('source.all');
      const created = item.createdAt ? new Date(item.createdAt) : null;
      if (created && !Number.isNaN(created.getTime())) {
        return t('caption.noName', { source: sourceLabel, date: dateFormat.format(created) });
      }
      return sourceLabel;
    },
    [t, dateFormat],
  );

  const focusTile = (index: number) => {
    setActive(index);
    const el = gridRef.current?.querySelector<HTMLElement>(`[data-index="${index}"]`);
    el?.focus();
  };

  /** Tiles of the first row, read from the layout (the column count is responsive). */
  const columnCount = (): number => {
    const tiles = gridRef.current?.querySelectorAll<HTMLElement>('[data-index]');
    if (!tiles?.length) return 1;
    const top = tiles[0]!.offsetTop;
    let count = 0;
    for (const tile of tiles) {
      if (tile.offsetTop !== top) break;
      count += 1;
    }
    return Math.max(1, count);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>, index: number, item: LibraryItem, disabled: boolean) => {
    if (event.key === ' ' || event.key === 'Spacebar') {
      event.preventDefault();
      if (!disabled) onToggle(item);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!disabled) onConfirm(item);
      return;
    }
    const grid = gridRef.current;
    const rtl = grid ? getComputedStyle(grid).direction === 'rtl' : false;
    const next = gridNavIndex(event.key, index, items.length, columnCount(), rtl);
    if (next === null) return;
    event.preventDefault();
    if (next !== index) focusTile(next);
  };

  return (
    <div
      ref={gridRef}
      role="listbox"
      aria-label={t('a11y.grid')}
      aria-multiselectable={multiple || undefined}
      className={GRID_CLASS}
    >
      {items.map((item, index) => {
        const order = selected.indexOf(item.key);
        const isSelected = order >= 0;
        const disabled = disabledKeys?.has(item.key) === true;
        const title = titleOf(item);
        const moreProducts = (item.productCount ?? 0) > 1 && item.products?.[0]?.title ? (item.productCount ?? 0) - 1 : 0;
        const size = item.width && item.height ? t('size.pixels', { width: String(item.width), height: String(item.height) }) : '';
        return (
          <div
            key={item.key}
            role="option"
            data-index={index}
            aria-selected={isSelected}
            aria-disabled={disabled || undefined}
            aria-label={size ? t('a11y.tile', { name: title, size }) : title}
            tabIndex={index === activeIndex ? 0 : -1}
            onFocus={() => setActive(index)}
            onClick={() => {
              setActive(index);
              if (!disabled) onToggle(item);
            }}
            onKeyDown={(event) => onKeyDown(event, index, item, disabled)}
            className={cn(
              'group/tile min-w-0 cursor-pointer rounded-lg text-start outline-none',
              disabled && 'cursor-not-allowed',
            )}
          >
            <div
              className={cn(
                'relative aspect-square overflow-hidden rounded-lg border bg-muted/40 transition',
                'group-focus-visible/tile:ring-3 group-focus-visible/tile:ring-ring/50',
                isSelected ? 'border-primary ring-2 ring-primary' : 'group-hover/tile:border-foreground/30',
                disabled && 'opacity-50',
              )}
            >
              <MediaThumb url={item.url} alt={altSuggestion(item.name)} />
              {isSelected && (
                <span className="absolute top-1.5 inset-s-1.5 flex size-5 items-center justify-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground tabular-nums">
                  {multiple ? order + 1 : <Check className="size-3" aria-hidden="true" />}
                </span>
              )}
              {(disabled || productKeys?.has(item.key)) && (
                <span className="absolute bottom-1.5 inset-s-1.5 max-w-[calc(100%-0.75rem)] truncate rounded bg-background/90 px-1.5 py-0.5 text-[10px] font-medium text-foreground shadow-xs">
                  {disabled ? t('badge.inGallery') : t('badge.inProduct')}
                </span>
              )}
            </div>
            <div className="mt-1.5 min-w-0 px-0.5">
              <p className="truncate text-xs font-medium" dir="auto" title={title}>
                {title}
                {moreProducts > 0 && <span className="text-muted-foreground" dir="ltr"> +{moreProducts}</span>}
              </p>
              <p className="h-4 truncate text-[11px] text-muted-foreground tabular-nums">
                <bdi dir="ltr">{size}</bdi>
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
