// Mirror of multi-stores-shared/src/types/affiliate.ts — keep in sync.

// Affiliates store app (plans/affiliate/PHASE1-PLAN.md, CONTRACT.md).
// Wire shapes of the owner routes (stores/my/affiliates), the customer routes
// (storefront/:slug/affiliate/mine) and the app settings. Source of truth for
// the mirrors in api / dashboard / web — keep in sync.
//
// Money on the wire: a decimal string in major units with exactly the
// currency's stored decimals ("72.00", "926" for a zero-decimal currency),
// never a float. Amounts are stored as Decimal(10,2) like Order; every
// calculation runs on integer minor units.

export const AFFILIATES_APP_KEY = 'affiliates';

/** Decimal string in major units, e.g. "72.00" or "-14.40". */
export type AffiliateMoney = string;

// -- Settings (StoreApp.settings of the `affiliates` app) ---------------------

export type AffiliateSelfPurchase = 'void' | 'count';

export interface AffiliatesSettings {
  /** Days after DELIVERED before a commission becomes available (0..90). */
  hold_days: number;
  /** An order of the affiliate with their own code: void (default) or count. */
  self_purchase: AffiliateSelfPurchase;
  /** Rate that pre-fills a new code, in basis points (0..AFFILIATE_RATE_BP_MAX). */
  default_rate_bp: number;
}

export const AFFILIATE_HOLD_DAYS_MIN = 0;
export const AFFILIATE_HOLD_DAYS_MAX = 90;
export const AFFILIATE_HOLD_DAYS_DEFAULT = 14;
/** Hard cap of a commission rate: 50 %. */
export const AFFILIATE_RATE_BP_MAX = 5000;
export const AFFILIATE_DEFAULT_RATE_BP = 1000;
/** An order not counted (unpaid) for this many days is voided as ABANDONED. */
export const AFFILIATE_UNPAID_ABANDON_DAYS = 30;
/** A PENDING line older than this without delivery is flagged to the owner. */
export const AFFILIATE_STALE_PENDING_DAYS = 30;
export const AFFILIATE_LABEL_MAX = 120;
export const AFFILIATE_CODE_MAX = 100;
export const AFFILIATE_REASON_MAX = 500;
export const AFFILIATE_REFERENCE_MAX = 140;

export const DEFAULT_AFFILIATES_SETTINGS: Readonly<AffiliatesSettings> = Object.freeze({
  hold_days: AFFILIATE_HOLD_DAYS_DEFAULT,
  self_purchase: 'void',
  default_rate_bp: AFFILIATE_DEFAULT_RATE_BP,
});

// -- Status vocabularies --------------------------------------------------------

export type AffiliateCodeStatus = 'ACTIVE' | 'ENDED';

export type AffiliateCommissionStatus = 'UNPAID' | 'PENDING' | 'APPROVED' | 'PAID' | 'VOID';

export type AffiliateCommissionSource = 'ORDER' | 'MANUAL';

export type AffiliateVoidReason =
  | 'ORDER_GONE'
  | 'TEST'
  | 'TRASHED'
  | 'CANCELLED'
  | 'REFUNDED'
  | 'RETURNED'
  | 'ABANDONED'
  | 'SELF'
  | 'MANUAL';

export type AffiliatePayoutStatus = 'PAID' | 'CANCELLED';

/** Buyer discount of the linked coupon (Promotion type COUPON). */
export type AffiliateDiscountKind = 'percentage' | 'fixed';

/** Balance in the store currency. `available` may be negative. */
export interface AffiliateTotals {
  pending: AffiliateMoney;
  available: AffiliateMoney;
  paid: AffiliateMoney;
}

// -- Owner routes (stores/my/affiliates) --------------------------------------

export interface AffiliateCustomerRef {
  /** Customer.id (not User.id). */
  id: string;
  name: string;
  email: string | null;
}

export interface OwnerAffiliateCode {
  id: string;
  /** Live coupon code of the linked promotion; the snapshot when the coupon is gone. */
  code: string;
  code_snapshot: string;
  label: string;
  rate_bp: number;
  status: AffiliateCodeStatus;
  note: string | null;
  promotion_id: string | null;
  /** Promotion.status of the linked coupon; null when the coupon was deleted. */
  promotion_status: 'ACTIVE' | 'EXPIRED' | 'DISABLED' | null;
  discount_kind: AffiliateDiscountKind | null;
  /** Coupon value: a percentage ("10") or an amount in the store currency. */
  discount_value: string | null;
  created_at: string;
  ended_at: string | null;
}

export interface OwnerAffiliateRow {
  /** Customer.id, or `code:<AffiliateCode.id>` when the customer was deleted. */
  key: string;
  customer: AffiliateCustomerRef | null;
  /** Newest first; phase 1 UI shows one code per person. */
  codes: OwnerAffiliateCode[];
  totals: AffiliateTotals;
  /** Order lines that are not VOID. */
  orders_count: number;
  /** PENDING lines older than AFFILIATE_STALE_PENDING_DAYS without delivery. */
  stale_pending_count: number;
  /** Lines in a foreign currency without a usable rate (amount_store null). */
  missing_fx_count: number;
}

/** GET /stores/my/affiliates */
export interface OwnerAffiliateListResponse {
  /** Store currency of every total. */
  currency: string;
  /** The app is in effect (available and enabled). Reads work either way. */
  app_enabled: boolean;
  /** checkout_settings.coupon_autoapply: share links only work when true. */
  coupon_autoapply: boolean;
  /** First checkout_settings.coupon_param key, for the share link. */
  coupon_param: string;
  settings: AffiliatesSettings;
  /** Unpaid balance exists (warning before switching the app off). */
  has_unpaid_balance: boolean;
  items: OwnerAffiliateRow[];
}

/** GET /stores/my/affiliates/code-available?code= */
export interface AffiliateCodeAvailability {
  /** The code as it would be stored (no whitespace, upper case). */
  code: string;
  available: boolean;
  reason: 'EMPTY' | 'TOO_LONG' | 'TAKEN' | null;
}

export interface NewAffiliateCouponInput {
  code: string;
  discount_kind: AffiliateDiscountKind;
  /** >= 0; at most 100 for percentage. 0 = attribution only. */
  value: number;
}

/** POST /stores/my/affiliates/codes — exactly one of promotion_id / new_coupon. */
export interface CreateAffiliateCodeInput {
  customer_id: string;
  label: string;
  rate_bp: number;
  note?: string;
  promotion_id?: string;
  new_coupon?: NewAffiliateCouponInput;
}

/** PATCH /stores/my/affiliates/codes/:id */
export interface UpdateAffiliateCodeInput {
  label?: string;
  /** Applies to orders created after the change only. */
  rate_bp?: number;
  note?: string | null;
  /** ACTIVE -> ENDED only; an ended code is never reactivated. */
  status?: 'ENDED';
  /** With status ENDED: also set the coupon DISABLED (default true). */
  disable_coupon?: boolean;
}

export interface OwnerCommissionRow {
  id: string;
  source: AffiliateCommissionSource;
  status: AffiliateCommissionStatus;
  void_reason: AffiliateVoidReason | null;
  affiliate_code_id: string | null;
  customer_id: string | null;
  customer_name: string | null;
  order_id: string | null;
  order_number: string | null;
  order_created_at: string | null;
  code_snapshot: string | null;
  order_currency: string;
  base_amount: AffiliateMoney;
  rate_bp: number;
  amount: AffiliateMoney;
  fx_rate: string | null;
  store_currency: string;
  /** null = missing exchange rate; excluded from every total until set. */
  amount_store: AffiliateMoney | null;
  refunded_cumulative: AffiliateMoney;
  reversed: AffiliateMoney;
  reversed_store: AffiliateMoney;
  /** amount_store - reversed_store; null while amount_store is null. */
  net_store: AffiliateMoney | null;
  manual_lock: boolean;
  delivered_at: string | null;
  approved_at: string | null;
  payout_id: string | null;
  /** Reason of a MANUAL line or of a manual void. */
  reason: string | null;
  created_at: string;
}

/** GET /stores/my/affiliates/commissions */
export interface OwnerCommissionQuery {
  customer_id?: string;
  code_id?: string;
  status?: AffiliateCommissionStatus;
  /** ISO dates (YYYY-MM-DD), on order_created_at (created_at for MANUAL). */
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface AffiliatePaged<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
}

export type OwnerCommissionListResponse = AffiliatePaged<OwnerCommissionRow>;

/** PATCH /stores/my/affiliates/commissions/:id/store-amount */
export interface SetCommissionStoreAmountInput {
  amount_store: AffiliateMoney;
}

/** POST /stores/my/affiliates/commissions/adjust */
export interface AdjustCommissionInput {
  customer_id: string;
  /** Non-zero, store currency, may be negative. */
  amount: AffiliateMoney;
  reason: string;
}

/** POST /stores/my/affiliates/commissions/:id/void */
export interface VoidCommissionInput {
  reason: string;
}

export interface OwnerPayoutRow {
  id: string;
  customer_id: string | null;
  customer_name: string | null;
  currency: string;
  total: AffiliateMoney;
  /** Date the owner entered (YYYY-MM-DD). */
  paid_at: string;
  reference: string | null;
  note: string | null;
  status: AffiliatePayoutStatus;
  marked_by_user_id: string | null;
  commission_count: number;
  created_at: string;
}

export type OwnerPayoutListResponse = AffiliatePaged<OwnerPayoutRow>;

/** POST /stores/my/affiliates/:customerId/payouts */
export interface CreatePayoutInput {
  /** YYYY-MM-DD, not in the future. */
  paid_at: string;
  reference?: string;
  note?: string;
  /** The `available` total the owner saw; 409 when it changed. */
  expected_total: AffiliateMoney;
}

/** GET /stores/my/affiliates/linked-promotions */
export interface LinkedPromotionsResponse {
  items: {
    promotion_id: string;
    code_id: string;
    label: string;
    customer_name: string | null;
    status: AffiliateCodeStatus;
  }[];
}

/** GET /stores/my/affiliates/order/:orderId */
export interface OrderAffiliateResponse {
  commission: {
    id: string;
    code_snapshot: string | null;
    label: string | null;
    customer_name: string | null;
    status: AffiliateCommissionStatus;
    void_reason: AffiliateVoidReason | null;
    order_currency: string;
    amount: AffiliateMoney;
    store_currency: string;
    net_store: AffiliateMoney | null;
  } | null;
}

// -- Customer routes (storefront/:slug/affiliate/mine) -------------------------
// Never carry an order id, order number, buyer or line data.

/** Statuses a customer can see (UNPAID and VOID lines are never returned). */
export type CustomerAffiliateStatus = 'PENDING' | 'APPROVED' | 'PAID';

/** GET /storefront/:slug/affiliate/mine/summary (404 AFFILIATE_NOT_FOUND without a link) */
export interface CustomerAffiliateSummary {
  /** Live coupon code (null when the coupon was deleted). */
  code: string | null;
  /** The link is ACTIVE and the coupon is ACTIVE. */
  code_active: boolean;
  discount_kind: AffiliateDiscountKind | null;
  discount_value: string | null;
  rate_bp: number;
  currency: string;
  totals: AffiliateTotals;
}

export interface CustomerAffiliateCommission {
  id: string;
  /** Day only (YYYY-MM-DD, UTC) of the order, or of a manual line. */
  date: string;
  /** Net amount in the store currency (amount_store - reversed_store). */
  amount: AffiliateMoney;
  status: CustomerAffiliateStatus;
}

/** GET /storefront/:slug/affiliate/mine/commissions?page= (20 per page) */
export type CustomerAffiliateCommissionsResponse = AffiliatePaged<CustomerAffiliateCommission>;

// -- Admin -----------------------------------------------------------------------

/** Retention task key: POST /admin/retention/run?task=affiliates-reconcile[&dry_run=1] */
export const AFFILIATES_RECONCILE_TASK = 'affiliates-reconcile';
