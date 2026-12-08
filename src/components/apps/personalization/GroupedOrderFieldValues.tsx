'use client';

import { useTranslations } from 'next-intl';
import { OrderFieldValues } from '@/components/common/OrderFieldValues';
import { snapshotLabel, sortValueRows, isFileValueRow } from '@/lib/customFields';
import { readableTextOn } from '@/lib/variantCards';
import {
  buildPersonalizationGroups,
  hasGroupedRows,
  snapshotGroupLabel,
  type PersonalizationOrderRow,
} from '@/lib/personalization';

export interface GroupedOrderFieldValuesProps {
  /** `custom_field_values` of one order item (M4.0 snapshot + M4.1 group columns). */
  values?: readonly PersonalizationOrderRow[] | null;
  /** Locale to show labels in (dashboard UI locale). */
  locale: string;
  /** Store primary locale (second choice in the snapshot chain). */
  primaryLocale: string;
  /** Needed for the "Download original" button of customer files. */
  token?: string | null;
  className?: string;
  /**
   * Start offset of the grouped block, lining it up with the item title next
   * to the thumbnail. Default `ms-17` (56px thumbnail + 12px gap).
   */
  indentClassName?: string;
}

// Field types whose value is the text the packer matches to the piece's
// color (the name to print). Other entries (font, size, notes) stay plain.
const CHIP_FIELD_TYPES = new Set(['TEXT', 'TEXTAREA']);

/**
 * Personalization values of an order item, grouped by repeater instance
 * ("Artikel 2: ● KARIN · Röd") when the rows carry `group_index` (written only
 * while the personalization app is on). Rows without a group are rendered by
 * the M4.0 `OrderFieldValues` unchanged, so orders without groups look exactly
 * as before; `source='OPTION'` rows only appear inside their group.
 *
 * Drop-in replacement for `OrderFieldValues` on the creator, admin and
 * provider order pages (same props).
 */
export function GroupedOrderFieldValues({
  values,
  locale,
  primaryLocale,
  token,
  className,
  indentClassName = 'ms-17',
}: GroupedOrderFieldValuesProps) {
  const t = useTranslations('creator.personalization.order');

  if (!hasGroupedRows(values)) {
    return (
      <OrderFieldValues
        values={values}
        locale={locale}
        primaryLocale={primaryLocale}
        token={token}
        className={className}
        indentClassName={indentClassName}
      />
    );
  }

  const rows = sortValueRows(values);
  const { groups, flat } = buildPersonalizationGroups(
    rows,
    (row) => snapshotLabel(row, locale, primaryLocale),
    (row) => snapshotGroupLabel(row, locale, primaryLocale, t('itemN', { i: '{i}' })),
  );

  return (
    <div className={`space-y-1 ${className ?? ''}`}>
      {flat.length > 0 && (
        <OrderFieldValues
          values={flat}
          locale={locale}
          primaryLocale={primaryLocale}
          token={token}
          indentClassName={indentClassName}
        />
      )}
      <div className={`${indentClassName} ps-3 border-s-2 border-muted space-y-1.5`}>
        {groups.map((group) => {
          const textEntries = group.entries.filter((e) => !isFileValueRow(e.row) && e.value);
          const fileRows = group.entries.filter((e) => isFileValueRow(e.row)).map((e) => e.row);
          // The color picked in this group (e.g. the piece's color): its text
          // values (the name to print) are shown on a chip in that color, so
          // the packer can match name and piece at a glance. The chip text is
          // black or white by contrast, so very light colors stay readable.
          const groupHex = group.entries.find((e) => e.hex)?.hex;
          // Only TEXT / TEXTAREA entries get the chip. Snapshots without a
          // field type fall back to the first plain text entry of the group.
          const plain = textEntries.filter((e) => !e.hex);
          let chipEntries = plain.filter((e) => CHIP_FIELD_TYPES.has((e.row.field_type ?? '').toUpperCase()));
          if (chipEntries.length === 0 && plain.length > 0 && plain.every((e) => !e.row.field_type)) {
            chipEntries = [plain[0]];
          }
          return (
            <div key={group.key} className="text-sm">
              <p className="font-semibold text-foreground">{group.label}</p>
              {textEntries.length > 0 && (
                <ul className="mt-1 space-y-1">
                  {textEntries.map((entry, i) => (
                    <li key={entry.row.id ?? `${group.key}-${i}`} className="flex items-center gap-1.5 text-muted-foreground">
                      {entry.hex && (
                        <span
                          aria-hidden
                          className="inline-block size-3.5 shrink-0 rounded-full border border-zinc-300"
                          style={{ backgroundColor: entry.hex }}
                        />
                      )}
                      <span className="font-medium text-foreground">{entry.label}:</span>
                      {groupHex && chipEntries.includes(entry) ? (
                        <span
                          className="whitespace-pre-wrap break-words rounded-md border border-black/15 px-2 py-0.5 text-base font-bold"
                          style={{ backgroundColor: groupHex, color: readableTextOn(groupHex) }}
                          dir="auto"
                        >
                          {entry.value}
                        </span>
                      ) : (
                        <span className="whitespace-pre-wrap break-words" dir="auto">{entry.value}</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {fileRows.length > 0 && (
                <OrderFieldValues
                  values={fileRows}
                  locale={locale}
                  primaryLocale={primaryLocale}
                  token={token}
                  className="ms-0! ps-0! border-s-0! mt-1"
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
