import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { PERMISSIONS as P } from '@/constants/permissions';
import auth from '@/store/auth.slice';
import TeamPage from '@/pages/team/TeamPage';
import SitesPage from './SitesPage';

vi.mock('@/api/sites.api', () => ({
  sitesApi: {
    list: vi.fn(async () => ({
      sites: [
        {
          id: 's1',
          name: 'Compound 1',
          subdomain: 'compound1',
          status: 'ACTIVE',
          counts: { gates: 2, members: 5, vehicles: 3 },
          health: { gatesActive: 2, gatesTotal: 2, lastPlateAt: null, openErrors: null },
          createdAt: '2026-11-01T10:00:00Z',
        },
        {
          id: 's2',
          name: 'Beta Park',
          subdomain: 'beta',
          status: 'SUSPENDED',
          counts: { gates: 1, members: 1, vehicles: 0 },
          health: { gatesActive: 0, gatesTotal: 1, lastPlateAt: null, openErrors: null },
          createdAt: '2026-11-02T10:00:00Z',
        },
      ],
      total: 1,
      totalPages: 1,
    })),
  },
}));

vi.mock('@/api/team.api', () => ({
  teamApi: {
    list: vi.fn(async () => ({
      members: [
        {
          id: 'me',
          firstName: 'Me',
          lastName: 'Self',
          username: 'me',
          adminLevel: 'ENGINEER',
          effectiveRole: 'ELHELB_ENGINEER',
          allSites: true,
          siteIds: [],
          isActive: true,
        },
        {
          id: 'o1',
          firstName: 'Big',
          lastName: 'Boss',
          username: 'boss',
          adminLevel: 'OWNER',
          effectiveRole: 'ELHELB_OWNER',
          allSites: true,
          siteIds: [],
          isActive: true,
        },
        {
          id: 'sup',
          firstName: 'Sam',
          lastName: 'Help',
          username: 'sam',
          adminLevel: 'SUPPORT',
          effectiveRole: 'ELHELB_SUPPORT',
          allSites: false,
          siteIds: ['s1'],
          isActive: true,
        },
      ],
      total: 3,
      totalPages: 1,
    })),
  },
}));

const renderPage = (Page, permissions) => {
  const store = configureStore({
    reducer: { auth },
    preloadedState: { auth: { user: { id: 'me', permissions }, status: 'succeeded' } },
  });
  render(
    <Provider store={store}>
      <MemoryRouter>
        <Page />
      </MemoryRouter>
    </Provider>,
  );
};

describe('SitesPage', () => {
  it('sites:view only (Engineer/Support): list, no add, no row menu', async () => {
    renderPage(SitesPage, [P.SITES_VIEW]);
    expect(await screen.findByText('Compound 1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add site/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /actions for compound 1/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /create site/i })).not.toBeInTheDocument();
  });

  it('design columns, one search box, total gates; search filters rows', async () => {
    renderPage(SitesPage, [P.SITES_VIEW]);
    await screen.findByText('Compound 1');
    for (const name of [
      'Site',
      'Address',
      'Gates online',
      'Cameras',
      'Last plate read',
      'Version',
      'Errors',
    ]) {
      expect(
        screen.getByRole('columnheader', { name: new RegExp(`^${name}`) }),
      ).toBeInTheDocument();
    }
    expect(screen.getByText('— / 3')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Search site'), 'beta');
    expect(screen.queryByText('Compound 1')).not.toBeInTheDocument();
    expect(screen.getByText('Beta Park')).toBeInTheDocument();
  });

  it('click a column title sorts: A to Z, then Z to A', async () => {
    renderPage(SitesPage, [P.SITES_VIEW]);
    await screen.findByText('Compound 1');
    const firstName = () => screen.getAllByRole('row')[1].textContent;
    await userEvent.click(screen.getByRole('button', { name: /^Site/ }));
    expect(firstName()).toMatch(/^Beta Park/);
    await userEvent.click(screen.getByRole('button', { name: /^Site/ }));
    expect(firstName()).toMatch(/^Compound 1/);
  });

  it('sites:manage (Elhelb Owner): row menu; adding a site lives on the machines page', async () => {
    renderPage(SitesPage, [P.SITES_VIEW, P.SITES_MANAGE]);
    await screen.findByText('Compound 1');
    expect(screen.queryByRole('button', { name: /add site/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /actions for compound 1/i })).toBeInTheDocument();
  });
});

describe('TeamPage', () => {
  it('owner shows the cannot-turn-off text; yourself has no button; others can be turned off everywhere', async () => {
    renderPage(TeamPage, [P.TEAM_MANAGE]);
    await screen.findByText('Sam Help');
    expect(screen.getByText("Can't turn off the owner")).toBeInTheDocument();
    const buttons = screen.getAllByRole('button', { name: /turn off everywhere/i });
    expect(buttons).toHaveLength(1);
    expect(buttons[0].closest('tr')).toHaveTextContent('Sam Help');
    expect(await screen.findByText('Compound 1', { selector: 'td' })).toBeInTheDocument();
  });

  it('cards count members by level; add form picks sites with a search box', async () => {
    renderPage(TeamPage, [P.TEAM_MANAGE]);
    await screen.findByText('Sam Help');
    const card = label => screen.getByText(label, { selector: 'p' }).nextSibling.textContent;
    expect(card('Team members')).toBe('3');
    expect(card('Engineers')).toBe('1');
    expect(card('Support')).toBe('1');
    const form = screen.getByRole('heading', { name: 'Add member' }).closest('section');
    await userEvent.type(within(form).getByLabelText('Type site name'), 'comp');
    await userEvent.click(within(form).getByRole('button', { name: 'Compound 1' }));
    expect(within(form).getByRole('button', { name: 'Remove Compound 1' })).toBeInTheDocument();
  });
});
