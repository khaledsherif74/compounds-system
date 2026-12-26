import elhelb from '@/assets/brand/elhelb-logo.jpeg';
import ethmar from '@/assets/brand/ethmar-logo.png';
import { siteSlug } from '@/utils/siteHost';

// Compounds with their own logo, by the name in their link.
// shortcut: logos are files in the app, add an upload in Site setup when compounds change them often.
const LOGOS = new Map([['ethmar', ethmar]]);

export const logoFor = (slug = siteSlug) => LOGOS.get(slug) ?? elhelb;

export const applyFavicon = () => {
  const logo = logoFor();
  if (logo === elhelb) return;
  const icon = document.querySelector('link[rel="icon"]');
  icon.type = 'image/png';
  icon.href = logo;
};
