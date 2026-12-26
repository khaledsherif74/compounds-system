import { logoFor } from './brand';

describe('logoFor', () => {
  it('gives Ethmar its own logo and every other compound the Elhelb one', () => {
    const elhelb = logoFor('');
    expect(logoFor('ethmar')).toMatch(/ethmar-logo/);
    for (const slug of ['ethmar-test', 'compound2', 'admin']) expect(logoFor(slug)).toBe(elhelb);
  });
});
