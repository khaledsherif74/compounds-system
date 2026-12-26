import { describe, expect, it } from 'vitest';
import { buildTeamPayload } from '@/utils/teamPayload';
import { onlyPlateDigits, toBoxes } from './PlateFields';

describe('plate helpers', () => {
  it('splits stored letters into 4 boxes and caps at 3', () => {
    expect(toBoxes('ع س')).toEqual(['ع', 'س', '']);
    expect(toBoxes('أبجد')).toEqual(['أ', 'ب', 'ج']);
    expect(toBoxes('')).toEqual(['', '', '']);
    expect(toBoxes('د هـ و')).toEqual(['د', 'ه', 'و']);
  });
  it('numbers keep digits only (Arabic-Indic converted), max 4', () => {
    expect(onlyPlateDigits('٤٧٥')).toBe('475');
    expect(onlyPlateDigits('12a3456')).toBe('1234');
  });
});

describe('team payload permissions', () => {
  const member = {
    firstName: 'A',
    lastName: 'B',
    username: 'ab',
    phone: '01000000000',
    email: null,
    adminLevel: 'ENGINEER',
    allSites: true,
    siteIds: [],
    permissions: ['sites:view', 'news:manage'],
  };
  const values = { ...member, email: '', password: '' };
  it('sends adminPermissions only when they changed, never for Owners', () => {
    expect(
      buildTeamPayload({ ...values, adminPermissions: ['news:manage', 'sites:view'] }, member),
    ).toEqual({});
    expect(buildTeamPayload({ ...values, adminPermissions: ['sites:view'] }, member)).toEqual({
      adminPermissions: ['sites:view'],
    });
    expect(
      buildTeamPayload({ ...values, adminLevel: 'OWNER', adminPermissions: [] }, member),
    ).not.toHaveProperty('adminPermissions');
  });
});
