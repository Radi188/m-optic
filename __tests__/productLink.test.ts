import { parseProductDeepLink } from '../src/features/deeplink/productLink';

describe('parseProductDeepLink', () => {
  it('takes the slug from both locales and both hosts', () => {
    expect(parseProductDeepLink('https://mopticstore.com/en/products/0rb3783-1')).toBe('0rb3783-1');
    expect(parseProductDeepLink('https://www.mopticstore.com/km/products/0rb3784d')).toBe('0rb3784d');
  });

  it('ignores a trailing slash, query and fragment', () => {
    expect(
      parseProductDeepLink('https://www.mopticstore.com/en/products/0rb3783-1/?utm_source=fb#top'),
    ).toBe('0rb3783-1');
  });

  it('rejects other hosts, paths and schemes', () => {
    expect(parseProductDeepLink('https://evil.com/en/products/x')).toBeNull();
    expect(parseProductDeepLink('https://mopticstore.com.evil.com/en/products/x')).toBeNull();
    expect(parseProductDeepLink('https://mopticstore.com/en/products')).toBeNull();
    expect(parseProductDeepLink('https://mopticstore.com/en/products/x/opengraph-image')).toBeNull();
    expect(parseProductDeepLink('https://mopticstore.com/fr/products/x')).toBeNull();
    expect(parseProductDeepLink('http://mopticstore.com/en/products/x')).toBeNull();
    expect(parseProductDeepLink('https://m-eyewear.com/rate/a/b')).toBeNull();
    expect(parseProductDeepLink(null)).toBeNull();
  });
});
