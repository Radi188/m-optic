import api from '../services/api';
import type {
  Rating,
  RatingErrorReason,
  RatingScanResponse,
  SubmitRatingPayload,
  SubmitRatingResponse,
} from '../types/rating';

const SERVER_REASONS: RatingErrorReason[] = [
  'invalid_code',
  'not_found',
  'not_your_invoice',
  'already_rated',
  'not_customer',
  'rating_disabled',
];

/** A failed scan or submit, already sorted into what the screen switches on. */
export class RatingError extends Error {
  reason: RatingErrorReason;
  status?: number;
  /** The existing rating, on `already_rated`. */
  rating?: Rating;
  /** Laravel's `errors` bag, on a field validation 422. */
  fieldErrors?: Record<string, string[]>;

  constructor(
    reason: RatingErrorReason,
    message: string,
    extra: Partial<Pick<RatingError, 'status' | 'rating' | 'fieldErrors'>> = {},
  ) {
    super(message);
    this.name = 'RatingError';
    this.reason = reason;
    Object.assign(this, extra);
  }
}

/**
 * api.ts rejects with `Error & { status, data }`. Every rating error carries a
 * `reason`; a 422 without one is Laravel's field validation.
 */
export function toRatingError(err: any): RatingError {
  if (err instanceof RatingError) return err;

  const status: number | undefined = err?.status;
  const data = err?.data;
  const message: string = err?.message || 'Something went wrong';

  const reason = data?.reason;
  if (typeof reason === 'string' && SERVER_REASONS.includes(reason as any)) {
    return new RatingError(reason as RatingErrorReason, data?.message || message, {
      status,
      rating: data?.rating ?? undefined,
    });
  }
  if (status === 422) {
    const bag = data?.errors;
    return new RatingError('validation', message, {
      status,
      fieldErrors: bag && typeof bag === 'object' ? bag : undefined,
    });
  }
  if (status === 429) return new RatingError('rate_limited', message, { status });
  if (status === undefined) return new RatingError('network', message);
  return new RatingError('unknown', message, { status });
}

export const ratingController = {
  /** Checks a scanned code; returns the invoice to show above the form. */
  async scan(code: string): Promise<RatingScanResponse> {
    try {
      const res = await api.post<RatingScanResponse>('/ratings/scan', { code });
      return res.data;
    } catch (err) {
      throw toRatingError(err);
    }
  },

  async submit(payload: SubmitRatingPayload): Promise<SubmitRatingResponse> {
    try {
      const res = await api.post<SubmitRatingResponse>('/ratings', payload);
      return res.data;
    } catch (err) {
      throw toRatingError(err);
    }
  },
};
