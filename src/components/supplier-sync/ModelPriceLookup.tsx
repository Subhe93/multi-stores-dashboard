'use client';

import { useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowRight, Loader2, RotateCcw, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  MODEL_CODE_QUERY_MAX,
  changeBadgeClass,
  formatMoney,
  formatPct,
  modelSearchCode,
  type ModelPriceView,
} from '@/lib/supplierSyncPrices';
import { getModelPrice, releaseModelPrice } from '@/lib/supplierSyncPrices.api';
import { useSupplierError } from './useSupplierError';

interface ModelPriceLookupProps {
  token: string;
  /** The rule set version the look-up computes with; null = the draft, else the applied set. */
  version: number | null;
  /** A run is queued or running: releasing a manual price is refused meanwhile. */
  runActive: boolean;
}

/**
 * One model before and after: the sale price of every variant now and under
 * the chosen rule set, computed by the API on demand (it writes nothing).
 * A model whose price the owner typed by hand can be given back to the rules.
 */
export function ModelPriceLookup({ token, version, runActive }: ModelPriceLookupProps) {
  const t = useTranslations('supplierSync.prices.lookup');
  const tm = useTranslations('supplierSync.prices.modelAction');
  const ts = useTranslations('supplierSync.prices.saleState');
  const tc = useTranslations('supplierSync.prices.change');
  const locale = useLocale();
  const { describe } = useSupplierError();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState<'load' | 'release' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ModelPriceView | null>(null);

  const load = async (code: string) => {
    setBusy('load');
    setError(null);
    try {
      setResult(await getModelPrice(token, code, version));
    } catch (err) {
      setResult(null);
      setError(describe(err));
    } finally {
      setBusy(null);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const code = modelSearchCode(input);
    if (code && busy === null) void load(code);
  };

  const release = async () => {
    if (!result || busy !== null) return;
    setBusy('release');
    setError(null);
    try {
      await releaseModelPrice(token, result.code);
      setResult(await getModelPrice(token, result.code, version));
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(null);
    }
  };

  const money = (amount: string | null) => (result ? formatMoney(amount, result.currency, locale) : '–');

  return (
    <div className="space-y-3 rounded-lg border bg-zinc-50/60 p-4">
      <p className="text-sm font-semibold">{t('title')}</p>
      <p className="text-xs text-muted-foreground">{t('hint')}</p>
      <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
        <Input
          dir="ltr"
          autoComplete="off"
          spellCheck={false}
          value={input}
          onChange={(e) => setInput(e.target.value.slice(0, MODEL_CODE_QUERY_MAX))}
          placeholder={t('placeholder')}
          aria-label={t('label')}
          className="h-9 w-56 bg-white"
        />
        <Button type="submit" size="sm" variant="outline" className="bg-white" disabled={busy !== null || modelSearchCode(input) === null}>
          {busy === 'load' ? <Loader2 className="animate-spin" /> : <Search />}
          {t('show')}
        </Button>
      </form>

      <div aria-live="polite">{error && <p role="alert" className="text-xs text-red-600">{error}</p>}</div>

      {result && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <bdi dir="ltr" className="font-mono text-sm font-semibold">{result.code}</bdi>
            <Badge variant="outline" className="text-[11px]">{tm(result.action)}</Badge>
            <span className="text-muted-foreground">{t('version', { version: result.version })}</span>
            <span className="tabular-nums">
              {t('fromPrice', { before: money(result.base_price_before), after: money(result.base_price_after) })}
            </span>
          </div>
          {result.zero_guard && <p className="text-xs text-amber-800">{t('zeroGuard')}</p>}
          {result.manual && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <span>{t('manual')}</span>
              <Button size="sm" variant="outline" className="bg-white" disabled={busy !== null || runActive} onClick={() => void release()}>
                {busy === 'release' ? <Loader2 className="animate-spin" /> : <RotateCcw />}
                {t('release')}
              </Button>
            </div>
          )}
          <div className="overflow-x-auto rounded-md border bg-white">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('col.item')}</TableHead>
                  <TableHead>{t('col.state')}</TableHead>
                  <TableHead>{t('col.change')}</TableHead>
                  <TableHead className="text-end">{t('col.before')}</TableHead>
                  <TableHead className="text-end">{t('col.after')}</TableHead>
                  <TableHead className="text-end">{t('col.pct')}</TableHead>
                  <TableHead>{t('col.shown')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.variants.map((v) => (
                  <TableRow key={v.supplier_sku}>
                    <TableCell><bdi dir="ltr" className="font-mono text-xs">{v.supplier_sku}</bdi></TableCell>
                    <TableCell className="text-xs">{ts(v.state)}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={`text-[11px] ${changeBadgeClass(v.change)}`}>{tc(v.change)}</Badge>
                    </TableCell>
                    <TableCell className="text-end tabular-nums">{money(v.old_amount)}</TableCell>
                    <TableCell className="text-end font-medium tabular-nums">{money(v.new_amount)}</TableCell>
                    <TableCell className="text-end tabular-nums">{v.change_pct ? formatPct(v.change_pct, locale) : '–'}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {v.active_before === null ? '–' : v.active_before ? t('shown') : t('hidden')}
                      <ArrowRight className="mx-1 inline size-3 rtl:rotate-180" aria-hidden="true" />
                      {v.active_after === null ? '–' : v.active_after ? t('shown') : t('hidden')}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </div>
  );
}
