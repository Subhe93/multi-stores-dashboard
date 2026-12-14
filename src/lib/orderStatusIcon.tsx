import { createElement } from 'react';
import {
  CircleCheck,
  CircleX,
  Clock,
  Cog,
  FileMinus,
  FileText,
  Hammer,
  ListChecks,
  PackageCheck,
  PackageX,
  ShieldCheck,
  StickyNote,
  Truck,
  Undo2,
  type LucideIcon,
} from 'lucide-react';

// One icon per order / fulfillment status, so a status reads at a glance in
// badges and the timeline. Timeline-only rows (invoices, production) too.
const ORDER_STATUS_ICONS: Record<string, LucideIcon> = {
  PENDING: Clock,
  CONFIRMED: CircleCheck,
  PROCESSING: Cog,
  MANUFACTURING: Hammer,
  QUALITY_CHECK: ShieldCheck,
  SHIPPED: Truck,
  DELIVERED: PackageCheck,
  RETURNED: PackageX,
  CANCELLED: CircleX,
  REFUNDED: Undo2,
  INVOICE_ISSUED: FileText,
  CREDIT_NOTE_ISSUED: FileMinus,
  PRODUCTION_COMPLETED: ListChecks,
  // Internal staff note (M187).
  INTERNAL_NOTE: StickyNote,
};

/** Icon of a status; unknown statuses fall back to a clock. */
export function orderStatusIcon(status: string | null | undefined): LucideIcon {
  return (status && ORDER_STATUS_ICONS[status]) || Clock;
}

/** The status icon as an element (decorative: aria-hidden). */
export function OrderStatusIcon({ status, className }: { status: string | null | undefined; className?: string }) {
  return createElement(orderStatusIcon(status), { 'aria-hidden': true, className });
}
