export const msg = (key, params) => (params ? JSON.stringify({ key, ...params }) : key);
