import { adminUrl, siteAddress, siteUrl, slugIn } from './siteHost';

const location = { origin: 'https://app.vercel.app', host: 'app.vercel.app' };

describe('siteHost', () => {
  it('reads the compound from the first part of the path', () => {
    expect(slugIn('/ethmar')).toBe('ethmar');
    expect(slugIn('/Ethmar/owners/12')).toBe('ethmar');
    expect(slugIn('/admin/sites')).toBe('admin');
  });

  it('an old link without a compound is not a compound', () => {
    for (const path of ['/', '/login', '/vehicles', '/join/abc', '/reset-password'])
      expect(slugIn(path)).toBe('');
  });

  it('builds the address of a compound', () => {
    expect(siteUrl('ethmar', location)).toBe('https://app.vercel.app/ethmar/');
    expect(adminUrl(location)).toBe('https://app.vercel.app/admin/');
    expect(siteAddress('ethmar', location)).toBe('app.vercel.app/ethmar');
  });
});
