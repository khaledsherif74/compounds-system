import { render, screen } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PERMISSIONS as P } from '@/constants/permissions';
import auth from '@/store/auth.slice';
import RoleRoute from './RoleRoute';

const renderFor = (user, permission, area) => {
  const store = configureStore({
    reducer: { auth },
    preloadedState: { auth: { user: { id: 'u1', ...user }, status: 'succeeded' } },
  });
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/page']}>
        <Routes>
          <Route
            path="/page"
            element={
              <RoleRoute permission={permission} area={area}>
                <p>allowed content</p>
              </RoleRoute>
            }
          />
          <Route path="/sites" element={<p>all sites page</p>} />
          <Route path="/" element={<p>compound dashboard</p>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
};

describe('RoleRoute (permissions from /auth/me)', () => {
  it('renders the children when permissions[] has the permission', () => {
    renderFor({ effectiveRole: 'MANAGER', permissions: [P.AUDIT_LOGS_VIEW] }, P.AUDIT_LOGS_VIEW);
    expect(screen.getByText('allowed content')).toBeInTheDocument();
  });

  it('renders the 403 page when it does not', () => {
    renderFor({ effectiveRole: 'MANAGER', permissions: [P.GATES_TOGGLE] }, P.GATES_MANAGE);
    expect(screen.queryByText('allowed content')).not.toBeInTheDocument();
    expect(screen.getByText('403')).toBeInTheDocument();
  });

  it('never derives permissions from the role name alone', () => {
    renderFor({ role: 'ELHELB_OWNER', effectiveRole: 'ELHELB_OWNER' }, P.DASHBOARD_VIEW);
    expect(screen.getByText('403')).toBeInTheDocument();
  });

  it('accepts a list and allows access when any permission matches', () => {
    renderFor({ effectiveRole: 'OWNER', permissions: [P.ACCESS_LOGS_VIEW_OWN] }, [
      P.ACCESS_LOGS_VIEW,
      P.ACCESS_LOGS_VIEW_OWN,
    ]);
    expect(screen.getByText('allowed content')).toBeInTheDocument();
  });

  const elhelb = {
    effectiveRole: 'ELHELB_OWNER',
    isSystemAdmin: true,
    permissions: [P.USERS_VIEW, P.SITES_VIEW],
  };
  it('admin address: a compound page sends the Elhelb member to All sites', () => {
    renderFor({ ...elhelb, site: null }, P.USERS_VIEW, 'site');
    expect(screen.getByText('all sites page')).toBeInTheDocument();
  });

  it('inside a compound: compound pages work, admin-only pages go to the dashboard', () => {
    renderFor({ ...elhelb, site: { id: 's1', name: 'C1' } }, P.USERS_VIEW, 'site');
    expect(screen.getByText('allowed content')).toBeInTheDocument();
  });

  it('compound user never reaches an admin-area page', () => {
    renderFor(
      { effectiveRole: 'MANAGER', site: { id: 's1' }, permissions: [P.SITES_VIEW] },
      P.SITES_VIEW,
      'admin',
    );
    expect(screen.getByText('compound dashboard')).toBeInTheDocument();
  });
});
