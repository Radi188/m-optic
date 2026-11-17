import {
  parseRatingDeepLink,
  useRatingIntent,
} from '../src/features/rating/ratingIntent';
import {
  RatingError,
  toRatingError,
} from '../src/controller/ratingController';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}));

const QR = 'https://m-eyewear.com/rate/I2610271430151230042/087df025abf3fbd9';

describe('parseRatingDeepLink', () => {
  it('returns the decoded QR link from moptic://rate?code=…', () => {
    const url = `moptic://rate?code=${encodeURIComponent(QR)}`;
    expect(parseRatingDeepLink(url)).toBe(QR);
  });

  it('accepts a trailing slash, other params and the short code form', () => {
    expect(parseRatingDeepLink('moptic://rate/?x=1&code=I26%2Fabc')).toBe('I26/abc');
    expect(parseRatingDeepLink('MOPTIC://rate?code=abc')).toBe('abc');
  });

  it('takes the receipt QR link itself (Universal Link / App Link) as the code', () => {
    expect(parseRatingDeepLink(QR)).toBe(QR);
    expect(parseRatingDeepLink(` ${QR}#top `)).toBe(QR);
    const www = QR.replace('://', '://www.');
    expect(parseRatingDeepLink(www)).toBe(www);
  });

  it('ignores https links on other hosts or paths', () => {
    expect(parseRatingDeepLink('https://evil.com/rate/I26/abc')).toBeNull();
    expect(parseRatingDeepLink('https://m-eyewear.com.evil.com/rate/I26/abc')).toBeNull();
    expect(parseRatingDeepLink('https://m-eyewear.com/rate/')).toBeNull();
    expect(parseRatingDeepLink('https://m-eyewear.com/products/1')).toBeNull();
    expect(parseRatingDeepLink('http://m-eyewear.com/rate/I26/abc')).toBeNull();
  });

  it('ignores other schemes, paths and empty codes', () => {
    expect(parseRatingDeepLink(null)).toBeNull();
    expect(parseRatingDeepLink('')).toBeNull();
    expect(parseRatingDeepLink('other://rate?code=abc')).toBeNull();
    expect(parseRatingDeepLink('moptic://product?code=abc')).toBeNull();
    expect(parseRatingDeepLink('moptic://rate')).toBeNull();
    expect(parseRatingDeepLink('moptic://rate?code=')).toBeNull();
    expect(parseRatingDeepLink('moptic://rate?code=%E0%A4%A')).toBeNull();
  });
});

/** What api.ts rejects with. */
const apiError = (status: number | undefined, data?: any, message = 'msg') =>
  Object.assign(new Error(message), { status, data });

describe('toRatingError', () => {
  it.each([
    [422, 'invalid_code'],
    [404, 'not_found'],
    [403, 'not_your_invoice'],
    [403, 'not_customer'],
    [403, 'rating_disabled'],
  ])('maps %i %s from the server reason', (status, reason) => {
    const e = toRatingError(apiError(status, { reason, message: 'server says' }));
    expect(e).toBeInstanceOf(RatingError);
    expect(e.reason).toBe(reason);
    expect(e.message).toBe('server says');
    expect(e.status).toBe(status);
  });

  it('keeps the existing rating on already_rated', () => {
    const rating = { id: 42, rating: 5 };
    const e = toRatingError(
      apiError(409, { reason: 'already_rated', message: 'done', rating }),
    );
    expect(e.reason).toBe('already_rated');
    expect(e.rating).toEqual(rating);
  });

  it('treats a 422 without a reason as field validation', () => {
    const errors = { rating: ['The rating must be between 1 and 5.'] };
    const e = toRatingError(apiError(422, { message: 'invalid', errors }));
    expect(e.reason).toBe('validation');
    expect(e.fieldErrors).toEqual(errors);
  });

  it('recognises 429, no response, and anything else', () => {
    expect(toRatingError(apiError(429, {})).reason).toBe('rate_limited');
    expect(toRatingError(apiError(undefined)).reason).toBe('network');
    expect(toRatingError(apiError(500, {})).reason).toBe('unknown');
    expect(toRatingError(apiError(400, { reason: 'made_up' })).reason).toBe('unknown');
  });
});

describe('useRatingIntent', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    useRatingIntent.setState({ pending: null });
  });

  it('hands the pending intent over once', () => {
    useRatingIntent.getState().setPending({ kind: 'code', code: 'abc' });
    expect(useRatingIntent.getState().take()).toEqual({ kind: 'code', code: 'abc' });
    expect(useRatingIntent.getState().take()).toBeNull();
  });

  it('drops an intent that is too old', () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    useRatingIntent.getState().setPending({ kind: 'scan' });
    now.mockReturnValue(1_000_000 + 11 * 60 * 1000);
    expect(useRatingIntent.getState().take()).toBeNull();
  });

  it('remembers that a guest was already sent to Login', () => {
    useRatingIntent.getState().setPending({ kind: 'scan' });
    useRatingIntent.getState().markLoginShown();
    expect(useRatingIntent.getState().pending?.loginShown).toBe(true);
  });
});
