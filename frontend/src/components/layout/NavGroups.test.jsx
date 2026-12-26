import { render, screen, within } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { PERMISSIONS as P } from '@/constants/permissions';
import auth from '@/store/auth.slice';
import { NavList } from './NavList';
import { SectionTabs } from './SectionTabs';

const renderAt = (path, user) => {
  const store = configureStore({
    reducer: { auth },
    preloadedState: {
      auth: { user: { id: 'u', site: { id: 's1', name: 'Palm' }, ...user }, status: 'succeeded' },
    },
  });
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <NavList />
        <SectionTabs />
      </MemoryRouter>
    </Provider>,
  );
};
const linksIn = name =>
  within(screen.getByRole('navigation', { name }))
    .getAllByRole('link')
    .map(a => a.textContent);

const STAFF = [
  P.DASHBOARD_VIEW,
  P.UNITS_VIEW,
  P.VEHICLES_VIEW,
  P.VISITORS_VIEW,
  P.GATES_VIEW,
  P.ACCESS_LOGS_VIEW,
  P.REPORTS_VIEW,
  P.AUDIT_LOGS_VIEW,
  P.USERS_VIEW,
  P.ROLES_MANAGE,
  P.SETTINGS_VIEW,
];

describe('grouped menu', () => {
  it('shows 8 items, and System health only to a system admin', () => {
    renderAt('/rules/gates', {
      effectiveRole: 'ADMIN',
      isSystemAdmin: true,
      permissions: [...STAFF, P.SITES_VIEW],
    });
    expect(linksIn('Main navigation')).toEqual([
      'Dashboard',
      'Residents',
      'Cars',
      'Visitors',
      'Employees',
      'Gates',
      'Logs & reports',
      'Settings',
    ]);
    expect(linksIn('Settings')).toEqual([
      'Users',
      'Roles & permissions',
      'Site rules',
      'Gate rules',
      'Notification settings',
      'Dropdown lists',
      'System health',
    ]);
    expect(screen.getByRole('link', { name: 'Gate rules' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');
  });

  it('leaves out tabs the role may not see', () => {
    renderAt('/users', { effectiveRole: 'ADMIN', permissions: STAFF, menuHidden: ['siteRules'] });
    expect(linksIn('Settings')).toEqual(['Users', 'Roles & permissions']);
  });

  it('keeps a plain item, without tabs, when only one page of a group is allowed', () => {
    renderAt('/access-logs', { effectiveRole: 'OWNER', permissions: [P.ACCESS_LOGS_VIEW_OWN] });
    expect(linksIn('Main navigation')).toEqual(['My access logs']);
    expect(screen.getAllByRole('navigation')).toHaveLength(1);
  });
});
