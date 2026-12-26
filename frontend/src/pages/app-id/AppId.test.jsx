import { createHmac } from 'node:crypto';
import { render, screen } from '@testing-library/react';
import AppIdPage from './AppIdPage';
import { appIdCode, saveAppId, forgetAppId } from '@/utils/appId';

const info = {
  id: 'm-1',
  secret: '00112233445566778899aabbccddeeff00112233',
  period: 60,
  prefix: 'CG1',
  name: 'Omar Lotfy',
  role: 'OWNER',
  units: ['B12-304'],
  hasAccess: true,
};
vi.mock('@/api/axiosClient', () => ({
  apiClient: { get: vi.fn(async () => Promise.reject(new Error('offline'))) },
  data: r => r.data.data,
}));

describe('App ID (O3)', () => {
  it('the phone makes the same code the server checks (same minute, same HMAC)', async () => {
    const now = Date.parse('2026-11-22T10:00:30Z');
    const minute = Math.floor(now / 60000);
    const mac = createHmac('sha256', Buffer.from(info.secret, 'hex'))
      .update(`m-1.${minute}`)
      .digest('hex')
      .slice(0, 16);
    expect(await appIdCode(info, now)).toBe(`CG1.m-1.${minute}.${mac}`);
    expect(await appIdCode(info, now + 60000)).not.toBe(await appIdCode(info, now));
  });

  it('no internet: shows the saved App ID with its QR', async () => {
    saveAppId(info);
    render(<AppIdPage />);
    expect(await screen.findByText('No internet. Your App ID still works.')).toBeInTheDocument();
    expect(screen.getByText('Omar Lotfy')).toBeInTheDocument();
    expect(await screen.findByTitle('Your App ID QR code')).toBeInTheDocument();
    forgetAppId();
  });
});
