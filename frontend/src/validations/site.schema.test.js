import { siteSchema } from './site.schema';
import { buildSitePayload } from '@/utils/sitePayload';

const manager = { firstName: 'Sara', lastName: 'Adel', username: 'sara', phone: '01155566677', email: '', password: '' };
const site = m => ({ name: 'Palm', subdomain: 'palm', withManager: true, manager: { ...manager, ...m } });

describe('F1 Add site: invite or typed password', () => {
  it('needs a password or an email; a short password is refused', () => {
    expect(siteSchema.safeParse(site({})).success).toBe(false);
    expect(siteSchema.safeParse(site({ email: 'sara@example.com' })).success).toBe(true);
    expect(siteSchema.safeParse(site({ password: 'short' })).success).toBe(false);
    expect(siteSchema.safeParse(site({ password: 'longenough' })).success).toBe(true);
  });

  it('no password in the request when it is empty (the server then sends the invite)', () => {
    const body = buildSitePayload(site({ email: 'sara@example.com' }), null);
    expect(body.manager).not.toHaveProperty('password');
    expect(body.manager.email).toBe('sara@example.com');
  });
});
