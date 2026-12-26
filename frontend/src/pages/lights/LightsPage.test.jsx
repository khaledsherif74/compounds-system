import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { lightsApi } from '@/api/lights.api';
import { PERMISSIONS as P } from '@/constants/permissions';
import { LightsCard } from '@/pages/dashboard/LightsCard';
import auth from '@/store/auth.slice';
import LightsPage from './LightsPage';

const light = (id, name, area, extra) => ({
  id,
  name,
  area,
  isOn: true,
  online: true,
  watts: 60,
  metered: true,
  ...extra,
});
const DATA = {
  configured: true,
  stale: false,
  lights: [
    light('1', 'North', 'Street'),
    light('2', 'South', 'Street', { watts: 40 }),
    light('3', 'Fountain', 'Garden', { isOn: false, watts: 0 }),
    light('4', 'Play area', 'Garden', { online: false, watts: null, metered: false }),
  ],
};
vi.mock('@/api/lights.api', () => ({
  lightsApi: {
    list: vi.fn(),
    energy: vi.fn(),
    set: vi.fn(async () => ({})),
    setArea: vi.fn(async () => ({ done: 2, total: 2 })),
    create: vi.fn(async () => ({})),
    setSchedule: vi.fn(async () => ({ done: 2, total: 2, failed: [] })),
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  lightsApi.list.mockResolvedValue(DATA);
  lightsApi.energy.mockImplementation(async range => ({
    range,
    totalWh: range === '24h' ? 841 : 5900,
    bars: [{ at: '2026-12-24T18:00:00Z', wh: 841 }],
  }));
});
const show = (ui, permissions = []) =>
  render(
    <Provider
      store={configureStore({
        reducer: { auth },
        preloadedState: { auth: { user: { id: 'me', permissions }, status: 'succeeded' } },
      })}
    >
      <MemoryRouter>{ui}</MemoryRouter>
    </Provider>,
  );

describe('Lights page', () => {
  it('view only: states, but no switches or add', async () => {
    show(<LightsPage />, [P.LIGHTS_VIEW]);
    expect(await screen.findByText('North')).toBeInTheDocument();
    expect(screen.getByText('100 W')).toBeInTheDocument();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('button', { name: 'All off' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add light' })).toBeNull();
  });

  it('switches one light; an offline light has no switch', async () => {
    show(<LightsPage />, [P.LIGHTS_VIEW, P.LIGHTS_CONTROL]);
    await userEvent.click(await screen.findByRole('switch', { name: 'North, Street' }));
    await waitFor(() => expect(lightsApi.set).toHaveBeenCalledWith('1', false));
    expect(screen.queryByRole('switch', { name: 'Play area, Garden' })).toBeNull();
  });

  it('All off asks first, All on does not', async () => {
    show(<LightsPage />, [P.LIGHTS_VIEW, P.LIGHTS_CONTROL]);
    const street = within(await screen.findByRole('region', { name: 'Street' }));
    await userEvent.click(street.getByRole('button', { name: 'All on' }));
    await waitFor(() => expect(lightsApi.setArea).toHaveBeenCalledWith('Street', true));
    await waitFor(() => expect(street.getByRole('button', { name: 'All off' })).toBeEnabled());
    await userEvent.click(street.getByRole('button', { name: 'All off' }));
    expect(lightsApi.setArea).toHaveBeenCalledTimes(1);
    const dialog = screen.getByRole('alertdialog', { name: /Turn off all lights in Street/ });
    await userEvent.click(within(dialog).getByRole('button', { name: 'All off' }));
    await waitFor(() => expect(lightsApi.setArea).toHaveBeenCalledWith('Street', false));
  });

  it('schedule: shows the saved one, sends the new one, names lights it could not save on', async () => {
    const schedule = { on: { at: 'sunset', offset: 0 }, off: { at: 'time', time: '05:30' } };
    lightsApi.list.mockResolvedValue({
      ...DATA,
      lights: DATA.lights.map(l => (l.id === '1' ? { ...l, schedule } : l)),
    });
    show(<LightsPage />, [P.LIGHTS_VIEW, P.LIGHTS_CONTROL]);
    expect(await screen.findByText('On: sunset · Off: 05:30 · 1 of 2 lights')).toBeInTheDocument();
    const street = within(screen.getByRole('region', { name: 'Street' }));
    await userEvent.click(street.getByRole('button', { name: 'Schedule' }));
    const form = within(screen.getByRole('dialog', { name: 'Schedule for Street' }));
    await userEvent.selectOptions(form.getByLabelText(/When exactly/), '15 min after sunset');
    lightsApi.setSchedule.mockResolvedValueOnce({
      done: 1,
      total: 2,
      failed: [{ name: 'South', reason: 'It is offline.' }],
    });
    await userEvent.click(form.getByRole('button', { name: 'Save' }));
    expect(await form.findByText('South: It is offline.')).toBeInTheDocument();
    expect(lightsApi.setSchedule).toHaveBeenCalledWith({
      area: 'Street',
      on: { at: 'sunset', offset: 15 },
      off: { at: 'time', time: '05:30' },
    });
  });

  it('Elhelb adds a light with its Shelly device id', async () => {
    show(<LightsPage />, [P.LIGHTS_VIEW, P.LIGHTS_MANAGE]);
    await screen.findByText('North');
    await userEvent.click(screen.getByRole('button', { name: 'Add light' }));
    const form = within(screen.getByRole('dialog', { name: 'Add light' }));
    await userEvent.type(form.getByLabelText(/^Name/), 'Canopy');
    await userEvent.type(form.getByLabelText(/^Area/), 'Entrance');
    await userEvent.type(form.getByLabelText(/Shelly device ID/), 'b48a0a1cd978');
    await userEvent.click(form.getByRole('button', { name: 'Add light' }));
    await waitFor(() =>
      expect(lightsApi.create).toHaveBeenCalledWith({
        name: 'Canopy',
        area: 'Entrance',
        deviceId: 'b48a0a1cd978',
        channel: 0,
      }),
    );
  });
});

describe('Dashboard energy card', () => {
  it('live power by area, energy by period, lights that are not measured', async () => {
    show(<LightsCard />);
    expect(await screen.findByText('841 Wh')).toBeInTheDocument();
    expect(screen.getAllByText('100 W')).toHaveLength(2);
    expect(screen.getByText(/do not measure power: 1/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '7 days' }));
    expect(await screen.findByText('5.9 kWh')).toBeInTheDocument();
  });

  it('stays hidden with no lights or when it cannot load', async () => {
    lightsApi.list.mockRejectedValue(new Error('no table yet'));
    const { container } = show(<LightsCard />);
    await waitFor(() => expect(lightsApi.list).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
