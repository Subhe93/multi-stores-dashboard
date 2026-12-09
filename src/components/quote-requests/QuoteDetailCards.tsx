'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Mail } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  formatQuoteCount,
  formatQuoteDateTime,
  formatQuoteDay,
  formatQuoteMoney,
  formatTierPct,
  quoteEventActorKey,
  quoteEstimateNoteKey,
  quoteEventTextKey,
  quotePrintChoiceKey,
  quoteReplyHref,
  type QuoteDetail,
} from '@/lib/quoteRequests';
import { resolveMediaUrl } from '@/lib/media';

/** Who sent the request and what they wrote. Typed by the visitor: shown as text only. */
export function QuoteContactCard({ detail }: { detail: QuoteDetail }) {
  const tContact = useTranslations('quoteRequests.detail.contact');
  const tp = useTranslations('quoteRequests.detail.printChoice');
  const locale = useLocale();
  const c = detail.contact;
  const printKey = quotePrintChoiceKey(c.print_choice);
  const reply = quoteReplyHref(c.email, detail.number);

  const row = (label: string, value: React.ReactNode, dir?: 'ltr' | 'auto') => (
    <div className="space-y-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd dir={dir} className="break-words text-start text-sm">
        {value || tContact('none')}
      </dd>
    </div>
  );

  return (
    <Card className="shadow-none">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
        <CardTitle className="text-sm font-semibold">{tContact('title')}</CardTitle>
        {reply && (
          <a href={reply} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
            <Mail />
            {tContact('reply')}
          </a>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {row(tContact('company'), c.company, 'auto')}
          {row(tContact('name'), c.name, 'auto')}
          {row(tContact('orgNumber'), c.org_number, 'ltr')}
          {row(tContact('email'), c.email, 'ltr')}
          {row(tContact('phone'), c.phone, 'ltr')}
          {row(tContact('neededBy'), formatQuoteDay(c.needed_by, locale))}
          {row(tContact('printChoice'), printKey ? tp(printKey) : null)}
        </dl>
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">{tContact('message')}</p>
          {c.message ? (
            <p dir="auto" className="whitespace-pre-wrap break-words rounded-md border bg-zinc-50 px-3 py-2 text-sm">
              {c.message}
            </p>
          ) : (
            <p className="text-sm">{tContact('none')}</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/** The requested lines exactly as they were priced by the server when the request arrived. */
export function QuoteLinesCard({ detail }: { detail: QuoteDetail }) {
  const tLines = useTranslations('quoteRequests.detail.lines');
  const locale = useLocale();
  const money = (value: number) => formatQuoteMoney(value, detail.currency, locale);

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">{tLines('title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {detail.lines.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{tLines('empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tLines('product')}</TableHead>
                  <TableHead>{tLines('article')}</TableHead>
                  <TableHead>{tLines('colour')}</TableHead>
                  <TableHead>{tLines('size')}</TableHead>
                  <TableHead className="text-end">{tLines('quantity')}</TableHead>
                  <TableHead className="text-end">{tLines('unitPrice')}</TableHead>
                  <TableHead className="text-end">{tLines('lineTotal')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {detail.lines.map((line) => {
                  const image = resolveMediaUrl(line.image_url);
                  const discounted = line.tier_pct > 0 && line.list_unit_price !== line.unit_price;
                  return (
                    <TableRow key={line.id}>
                      <TableCell>
                        <div className="flex min-w-40 items-center gap-2">
                          {image ? (
                            // eslint-disable-next-line @next/next/no-img-element -- remote API-host thumbnail
                            <img src={image} alt="" className="size-9 shrink-0 rounded border object-cover" loading="lazy" />
                          ) : (
                            <span className="size-9 shrink-0 rounded border bg-zinc-100" aria-hidden />
                          )}
                          <div className="min-w-0">
                            <span dir="auto" className="block max-w-64 truncate text-sm font-medium">{line.title || '–'}</span>
                            {line.model_ref && (
                              <span className="block text-[11px] text-muted-foreground">{tLines('model', { model: line.model_ref })}</span>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell dir="ltr" className="whitespace-nowrap text-start text-xs">{line.supplier_ref ?? '–'}</TableCell>
                      <TableCell dir="auto" className="text-xs">{line.colour ?? '–'}</TableCell>
                      <TableCell dir="auto" className="whitespace-nowrap text-xs">{line.size ?? '–'}</TableCell>
                      <TableCell className="text-end tabular-nums">{formatQuoteCount(line.quantity, locale)}</TableCell>
                      <TableCell className="whitespace-nowrap text-end tabular-nums">
                        {money(line.unit_price)}
                        {discounted && (
                          <span className="block text-[11px] text-muted-foreground">
                            {tLines('discount', {
                              label: line.tier_label ?? '–',
                              pct: formatTierPct(line.tier_pct),
                              price: money(line.list_unit_price),
                            })}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-end font-medium tabular-nums">{money(line.line_total)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
        <dl className="ms-auto max-w-xs space-y-1 border-t pt-3 text-sm">
          <div className="flex items-center justify-between gap-4">
            <dt className="text-muted-foreground">{tLines('totalPieces')}</dt>
            <dd className="tabular-nums">{formatQuoteCount(detail.total_pieces, locale)}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 font-semibold">
            <dt>{tLines('estimatedTotal')}</dt>
            <dd className="tabular-nums">{money(detail.estimated_total)}</dd>
          </div>
          {detail.band && detail.band.label && (
            <div className="flex items-start justify-between gap-4">
              <dt className="text-muted-foreground">{tLines('band')}</dt>
              <dd className="text-end tabular-nums">
                {tLines('bandValue', { label: detail.band.label, pct: formatTierPct(detail.band.pct) })}
                <span className="block text-[11px] text-muted-foreground">{tLines(`bandScope.${detail.band.scope}`)}</span>
              </dd>
            </div>
          )}
          <p className="text-[11px] text-muted-foreground">{tLines(quoteEstimateNoteKey(detail.tax_mode))}</p>
        </dl>
      </CardContent>
    </Card>
  );
}

/** History of the request, oldest first: arrival, mails, state changes, notes. */
export function QuoteEventsCard({ detail }: { detail: QuoteDetail }) {
  const tEvents = useTranslations('quoteRequests.detail.events');
  const ts = useTranslations('quoteRequests.status');
  const locale = useLocale();

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">{tEvents('title')}</CardTitle>
      </CardHeader>
      <CardContent>
        {detail.events.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">{tEvents('empty')}</p>
        ) : (
          <ol className="space-y-3 border-s ps-4">
            {detail.events.map((event) => {
              const failed = event.ok === false;
              return (
                <li key={event.id} className="relative">
                  <span
                    aria-hidden
                    className={`absolute -inset-s-[21px] top-1.5 size-2.5 rounded-full border-2 border-white ${failed ? 'bg-red-500' : 'bg-zinc-400'}`}
                  />
                  <p className={`text-sm ${failed ? 'text-red-700' : ''}`}>
                    {tEvents(`text.${quoteEventTextKey(event)}`, {
                      from: event.from ? ts(event.from) : '',
                      to: event.to ? ts(event.to) : '',
                    })}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {tEvents(`actor.${quoteEventActorKey(event)}`)} · {formatQuoteDateTime(event.created_at, locale) ?? '–'}
                  </p>
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
