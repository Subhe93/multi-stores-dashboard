'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Copy, Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime } from '@/lib/supplierSync';
import type { RuleSetStatus, RuleSetView } from '@/lib/supplierSyncPrices';

interface RuleHistoryProps {
  /** The applied set first, then the earlier ones (newest first). */
  versions: RuleSetView[];
  /** The version being copied into a draft right now. */
  busyVersion: number | null;
  /** A copy is refused while a run is active or the form has unsaved changes. */
  disabled: boolean;
  onUseAgain: (version: number) => void;
}

const statusClass = (status: RuleSetStatus): string => {
  switch (status) {
    case 'APPLIED':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'DRAFT':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    default:
      return 'bg-zinc-50 text-zinc-600 border-zinc-200';
  }
};

/**
 * The saved rule sets with who made them and when. "Use again" copies an old
 * set into a new draft: previewing and applying it brings every price back to
 * what that set gave (the supplier's price is never overwritten, so any
 * earlier price can be computed again).
 */
export function RuleHistory({ versions, busyVersion, disabled, onUseAgain }: RuleHistoryProps) {
  const t = useTranslations('supplierSync.prices.history');
  const ts = useTranslations('supplierSync.prices.ruleStatus');
  const locale = useLocale();

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">{t('title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">{t('intro')}</p>
        {versions.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">{t('empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('col.version')}</TableHead>
                  <TableHead>{t('col.status')}</TableHead>
                  <TableHead>{t('col.created')}</TableHead>
                  <TableHead>{t('col.applied')}</TableHead>
                  <TableHead>{t('col.note')}</TableHead>
                  <TableHead className="text-end" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {versions.map((v) => (
                  <TableRow key={v.version}>
                    <TableCell className="font-medium tabular-nums">{v.version}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={`text-[11px] ${statusClass(v.status)}`}>{ts(v.status)}</Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      <p>{formatDateTime(v.created_at, locale) ?? '–'}</p>
                      {v.created_by && <p className="text-muted-foreground">{t('by', { user: v.created_by.slice(0, 8) })}</p>}
                    </TableCell>
                    <TableCell className="text-xs">{formatDateTime(v.applied_at, locale) ?? '–'}</TableCell>
                    <TableCell className="max-w-xs whitespace-normal text-xs text-muted-foreground">{v.note ?? '–'}</TableCell>
                    <TableCell className="text-end">
                      <Button size="sm" variant="outline" disabled={disabled || busyVersion !== null || !v.valid} onClick={() => onUseAgain(v.version)} title={v.valid ? undefined : t('invalid')}>
                        {busyVersion === v.version ? <Loader2 className="animate-spin" /> : <Copy />}
                        {t('useAgain')}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
