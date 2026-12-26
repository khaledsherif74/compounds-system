import { hasIssue } from '@/test/helpers';
import { gateSchema } from './gate.schema';

const valid = { gateName: 'Main gate', gateCode: 'G-01', direction: ['In', 'Out'] };

describe('gateSchema', () => {
  it('accepts a valid gate', () => {
    expect(gateSchema.safeParse(valid).success).toBe(true);
    expect(gateSchema.safeParse({ ...valid, direction: ['Out'] }).success).toBe(true);
  });

  it('requires at least one direction', () => {
    expect(
      hasIssue(
        gateSchema.safeParse({ ...valid, direction: [] }),
        'direction',
        'validation.directionMin',
      ),
    ).toBe(true);
  });

  it('only allows In and Out', () => {
    expect(gateSchema.safeParse({ ...valid, direction: ['Up'] }).success).toBe(false);
  });

  it('treats whitespace-only names and codes as empty', () => {
    const result = gateSchema.safeParse({ ...valid, gateName: '   ', gateCode: '' });
    expect(hasIssue(result, 'gateName', 'validation.required')).toBe(true);
    expect(hasIssue(result, 'gateCode', 'validation.required')).toBe(true);
  });

  it('limits name and code to 50 characters', () => {
    const result = gateSchema.safeParse({
      ...valid,
      gateName: 'x'.repeat(51),
      gateCode: 'y'.repeat(51),
    });
    const max50 = JSON.stringify({ key: 'validation.maxLength', max: 50 });
    expect(hasIssue(result, 'gateName', max50)).toBe(true);
    expect(hasIssue(result, 'gateCode', max50)).toBe(true);
  });
});

describe('gateFormSchema (System Admin form)', () => {
  const form = {
    ...valid,
    cameraStreamUrl: 'rtsp://u:p@10.0.0.9/s1',
    machineId: '',
    relayEntryId: '10.0.0.5',
    relayExitId: '10.0.0.6',
  };
  it('accepts a full gate', async () => {
    const { gateFormSchema } = await import('./gate.schema');
    expect(gateFormSchema.safeParse(form).success).toBe(true);
  });
  it('needs a stream address and the relay of each chosen direction', async () => {
    const { gateFormSchema } = await import('./gate.schema');
    const r = gateFormSchema.safeParse({ ...form, cameraStreamUrl: '', relayExitId: '' });
    expect(hasIssue(r, 'cameraStreamUrl', 'validation.required')).toBe(true);
    expect(hasIssue(r, 'relayExitId', 'validation.required')).toBe(true);
    expect(gateFormSchema.safeParse({ ...form, direction: ['In'], relayExitId: '' }).success).toBe(
      true,
    );
  });
  it('rejects a relay that is not a host and a stream that is not rtsp/http', async () => {
    const { gateFormSchema } = await import('./gate.schema');
    const r = gateFormSchema.safeParse({
      ...form,
      relayEntryId: 'http://x/y',
      cameraStreamUrl: 'ftp://cam',
    });
    expect(hasIssue(r, 'relayEntryId', 'gates.validation.relay')).toBe(true);
    expect(hasIssue(r, 'cameraStreamUrl', 'gates.validation.stream')).toBe(true);
  });
});
