// Invoice rating from the receipt QR — see invoice-rating-api.md.

/** The purchase shown above the rating form (`POST /ratings/scan`). */
export interface RatingInvoice {
  reference: string;
  date: string;
  branch: string | null;
  salesperson: string | null;
  grand_total_usd: number | null;
  items: { name: string; quantity: number }[];
}

export interface RatingOptions {
  price_opinions: string[];
  heard_from: string[];
}

export interface RatingScanResponse {
  invoice: RatingInvoice;
  /** 0 when the shop gives no points for rating. */
  reward_points: number;
  options: RatingOptions;
}

export interface Rating {
  id: number;
  invoice_reference: string;
  branch: string | null;
  rating: number;
  price_opinion: string | null;
  heard_from: string | null;
  comment: string | null;
  points_awarded: number;
  created_at: string;
}

export interface SubmitRatingPayload {
  code: string;
  rating: number;
  price_opinion?: string;
  heard_from?: string;
  comment?: string;
}

export interface SubmitRatingResponse {
  message: string;
  rating: Rating;
  points_awarded: number;
  /** The customer's new balance. */
  loyalty_points: number;
}

/**
 * The server's `reason`s, plus the cases the app has to tell apart itself:
 * a 422 without a reason (field validation), 429, and no response at all.
 */
export type RatingErrorReason =
  | 'invalid_code'
  | 'not_found'
  | 'not_your_invoice'
  | 'already_rated'
  | 'not_customer'
  | 'rating_disabled'
  | 'validation'
  | 'rate_limited'
  | 'network'
  | 'unknown';

export const RATING_COMMENT_MAX = 1000;
