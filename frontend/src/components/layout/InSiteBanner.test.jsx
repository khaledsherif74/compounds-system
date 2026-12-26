import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import auth from '@/store/auth.slice';
import { authApi } from '@/api/auth.api';
import { getViewMode } from '@/utils/viewMode';
import { InSiteBanner } from './InSiteBanner';

vi.mock('@/api/auth.api', () => ({
  authApi: { viewMode: vi.fn(async () => ({})), getMe: vi.fn(async () => ({ user: { id: 'u' } })) },
}));

const renderAs = adminLevel => {
  const store = configureStore({
    reducer: { auth },
    preloadedState: {
      auth: {
        user: { id: 'u', isSystemAdmin: true, adminLevel, site: { id: 's1', name: 'Palm' } },
        status: 'succeeded',
      },
    },
  });
  render(
    <Provider store={store}>
      <InSiteBanner />
    </Provider>,
  );
};

beforeEach(() => {
  window.sessionStorage.clear();
  authApi.viewMode.mockClear();
  authApi.getMe.mockClear();
});

describe('InSiteBanner', () => {
  it('starts in View and records entering the compound once', async () => {
    renderAs('ENGINEER');
    expect(screen.getByRole('button', { name: 'View' })).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(authApi.viewMode).toHaveBeenCalledWith('view'));
    expect(getViewMode()).toBe('view');
  });

  it('Edit: saved for the tab, recorded, permissions reloaded', async () => {
    renderAs('OWNER');
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(getViewMode()).toBe('edit');
    await waitFor(() => expect(authApi.viewMode).toHaveBeenCalledWith('edit'));
    await waitFor(() => expect(authApi.getMe).toHaveBeenCalled());
  });

  it('Support level only gets View', () => {
    renderAs('SUPPORT');
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
  });
});
