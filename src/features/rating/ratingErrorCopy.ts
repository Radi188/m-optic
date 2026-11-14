import type { TFunction } from 'i18next';

import type { RatingError } from '../../controller/ratingController';

export type RatingErrorCopy = {
  icon: string;
  title: string;
  body: string;
  /** The code itself is the problem — offer to scan another. */
  scanAgain?: boolean;
  /** Something transient — offer to try the same code again. */
  retry?: boolean;
};

/** What to tell the customer for each failure (section 5 of the API doc). */
export function ratingErrorCopy(t: TFunction, error: RatingError): RatingErrorCopy {
  switch (error.reason) {
    case 'invalid_code':
      return { icon: 'qr-code-outline', title: t('Rating.err_invalid_title'), body: t('Rating.err_invalid_body'), scanAgain: true };
    case 'not_found':
      return { icon: 'search-outline', title: t('Rating.err_not_found_title'), body: t('Rating.err_not_found_body'), scanAgain: true };
    case 'not_your_invoice':
      return { icon: 'person-outline', title: t('Rating.err_not_yours_title'), body: t('Rating.err_not_yours_body'), scanAgain: true };
    case 'rating_disabled':
      return { icon: 'pause-circle-outline', title: t('Rating.err_disabled_title'), body: t('Rating.err_disabled_body') };
    case 'not_customer':
      return { icon: 'briefcase-outline', title: t('Rating.err_not_customer_title'), body: t('Rating.err_not_customer_body') };
    case 'rate_limited':
      return { icon: 'time-outline', title: t('Rating.err_generic_title'), body: t('Rating.err_rate_limited'), retry: true };
    case 'network':
      return { icon: 'cloud-offline-outline', title: t('Rating.err_generic_title'), body: t('Rating.err_network'), retry: true };
    default:
      return { icon: 'alert-circle-outline', title: t('Rating.err_generic_title'), body: error.message, retry: true };
  }
}
