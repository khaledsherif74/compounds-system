import axios from 'axios';
import { env } from '@/config/env';
import { normalizeApiError } from '@/utils/apiError';
import { siteSlug } from '@/utils/siteHost';
import { getViewMode } from '@/utils/viewMode';

const SESSION_FREE_PATHS = ['/auth/login', '/auth/me', '/auth/logout', '/auth/reset-password'];

let unauthorizedHandler = null;

export const setUnauthorizedHandler = handler => {
  unauthorizedHandler = handler;
};

export const apiClient = axios.create({
  baseURL: env.API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    ...(siteSlug ? { 'X-Site': siteSlug } : {}),
  },
  timeout: 20000,
});

apiClient.interceptors.request.use(config => {
  if (getViewMode() === 'view') config.headers['X-View-Only'] = '1';
  return config;
});

apiClient.interceptors.response.use(
  response => response,
  error => {
    const normalized = normalizeApiError(error);
    const url = error?.config?.url ?? '';
    if (normalized.statusCode === 401 && !SESSION_FREE_PATHS.some(path => url.endsWith(path))) {
      unauthorizedHandler?.(normalized);
    }
    return Promise.reject(normalized);
  },
);

export const envelope = response => response.data;
export const data = response => response.data.data;
