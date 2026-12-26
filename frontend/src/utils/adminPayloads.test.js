import { hasIssue } from '@/test/helpers';
import { linkMemberSchema, siteSchema } from '@/validations/site.schema';
import { buildTeamSchema } from '@/validations/team.schema';
import { buildLinkPayload, buildSitePayload } from './sitePayload';
import { buildTeamPayload } from './teamPayload';

const manager = {
  firstName: 'Man',
  lastName: 'Ager',
  username: 'mgr',
  phone: '01234567890',
  email: '',
  password: 'secret12',
};
const person = {
  firstName: 'Sara',
  lastName: 'Ali',
  username: 'sara',
  phone: '01234567891',
  email: '',
  password: 'secret12',
};

describe('siteSchema', () => {
  it('checks the subdomain shape', () => {
    const base = { name: 'Compound 1', withManager: false, manager: {} };
    expect(siteSchema.safeParse({ ...base, subdomain: 'compound1' }).success).toBe(true);
    expect(siteSchema.safeParse({ ...base, subdomain: 'Compound1' }).success).toBe(true);
    ['ab', '-abc', 'abc-', 'a_b_c', 'x'.repeat(31)].forEach(subdomain =>
      expect(
        hasIssue(siteSchema.safeParse({ ...base, subdomain }), 'subdomain', 'sites.subdomainRule'),
      ).toBe(true),
    );
  });

  it('validates manager fields only when the box is ticked', () => {
    const base = {
      name: 'Compound 1',
      subdomain: 'compound1',
      manager: { ...manager, password: 'short' },
    };
    expect(siteSchema.safeParse({ ...base, withManager: false }).success).toBe(true);
    const result = siteSchema.safeParse({ ...base, withManager: true });
    expect(result.success).toBe(false);
    expect(result.error.issues[0].path).toEqual(['manager', 'password']);
  });
});

describe('linkMemberSchema', () => {
  it('needs a unit for an owner only', () => {
    expect(
      hasIssue(
        linkMemberSchema.safeParse({ identifier: 'x', role: 'OWNER', unitCode: '' }),
        'unitCode',
        'validation.required',
      ),
    ).toBe(true);
    expect(
      linkMemberSchema.safeParse({ identifier: 'x', role: 'SUPERVISOR', unitCode: '' }).success,
    ).toBe(true);
  });
});

describe('buildTeamSchema', () => {
  it('non-owner levels need allSites or a compound', () => {
    const values = { ...person, adminLevel: 'SUPPORT', allSites: false, siteIds: [] };
    expect(
      hasIssue(buildTeamSchema(false).safeParse(values), 'siteIds', 'team.sitesRequired'),
    ).toBe(true);
    expect(buildTeamSchema(false).safeParse({ ...values, siteIds: ['s1'] }).success).toBe(true);
    expect(buildTeamSchema(false).safeParse({ ...values, adminLevel: 'OWNER' }).success).toBe(true);
  });

  it('password: required on create, optional (but 8+) on edit', () => {
    const values = { ...person, password: '', adminLevel: 'OWNER', allSites: true, siteIds: [] };
    expect(buildTeamSchema(false).safeParse(values).success).toBe(false);
    expect(buildTeamSchema(true).safeParse(values).success).toBe(true);
    expect(buildTeamSchema(true).safeParse({ ...values, password: 'short' }).success).toBe(false);
  });
});

describe('buildSitePayload', () => {
  it('create: adds the manager only when asked and drops an empty email', () => {
    expect(
      buildSitePayload({ name: ' A ', subdomain: 'Abc', withManager: false, manager }, null),
    ).toEqual({ name: 'A', subdomain: 'abc' });
    expect(
      buildSitePayload({ name: 'A', subdomain: 'abc', withManager: true, manager }, null).manager,
    ).toEqual({
      firstName: 'Man',
      lastName: 'Ager',
      username: 'mgr',
      phone: '01234567890',
      password: 'secret12',
    });
  });

  it('edit: only changed fields', () => {
    const site = { name: 'A', subdomain: 'abc' };
    expect(buildSitePayload({ name: 'A', subdomain: 'abc' }, site)).toEqual({});
    expect(buildSitePayload({ name: 'B', subdomain: 'abc' }, site)).toEqual({ name: 'B' });
  });

  it('link: unit code only when given', () => {
    expect(buildLinkPayload({ identifier: ' x ', role: 'SUPERVISOR', unitCode: '' })).toEqual({
      identifier: 'x',
      role: 'SUPERVISOR',
    });
  });
});

describe('buildTeamPayload', () => {
  it('create: Owner level always gets all compounds, chosen ones are cleared', () => {
    const body = buildTeamPayload(
      { ...person, adminLevel: 'OWNER', allSites: false, siteIds: ['s1'] },
      null,
    );
    expect(body).toMatchObject({ adminLevel: 'OWNER', allSites: true, siteIds: [] });
    expect(body.email).toBeUndefined();
  });

  it('edit: sends nothing when nothing changed, and never an empty password', () => {
    const member = {
      ...person,
      email: null,
      adminLevel: 'SUPPORT',
      allSites: false,
      siteIds: ['s2', 's1'],
    };
    const same = {
      ...person,
      password: '',
      adminLevel: 'SUPPORT',
      allSites: false,
      siteIds: ['s1', 's2'],
    };
    expect(buildTeamPayload(same, member)).toEqual({});
    expect(buildTeamPayload({ ...same, siteIds: ['s1'] }, member)).toEqual({
      adminLevel: 'SUPPORT',
      allSites: false,
      siteIds: ['s1'],
    });
    expect(buildTeamPayload({ ...same, phone: '01111111111' }, member)).toEqual({
      phone: '01111111111',
    });
  });
});
