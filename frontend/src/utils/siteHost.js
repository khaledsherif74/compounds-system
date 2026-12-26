import { ROUTES } from '@/constants/routes';

const first = path => path.split('/')[1]?.toLowerCase() ?? '';
// Old links without a compound (/login, /vehicles) must not look like a compound.
const PAGES = new Set(Object.values(ROUTES).map(first));

// The compound is the first part of the path: app.example.com/ethmar/vehicles. Empty = none.
export const slugIn = pathname => {
  const slug = first(pathname);
  return PAGES.has(slug) ? '' : slug;
};
export const siteSlug = slugIn(window.location.pathname);

export const siteAddress = (slug, location = window.location) => `${location.host}/${slug}`;

export const siteUrl = (slug, location = window.location) => `${location.origin}/${slug}/`;

export const adminUrl = (location = window.location) => siteUrl('admin', location);
