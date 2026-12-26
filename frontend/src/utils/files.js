import { env } from '@/config/env';
import { siteSlug } from './siteHost';

const KEY = /^(local|cloudinary):([^/]+\/[^/]+\/[^/]+)$/;

export const fileUrl = value => {
  if (!value) return null;
  const m = KEY.exec(value);
  return m ? `${env.API_BASE_URL}/files/${m[1]}/${m[2]}${siteSlug ? `?x-site=${siteSlug}` : ''}` : value;
};

export const isPdf = value => /\.pdf$/i.test(String(value ?? ''));
