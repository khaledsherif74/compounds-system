const apiBase = import.meta.env.VITE_API_BASE_URL || '/api/v1';

export const env = Object.freeze({
  API_BASE_URL: apiBase.replace(/\/+$/, ''),
  IS_DEV: import.meta.env.DEV,
});
