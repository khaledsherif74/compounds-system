import { DEFAULT_PAGE_SIZE } from '@/constants/enums';

export const cleanParams = params =>
  Object.fromEntries(
    Object.entries(params ?? {}).filter(
      ([, value]) => value !== undefined && value !== null && value !== '',
    ),
  );

export const clampPagination = ({ page, limit }) => ({
  page: Math.max(1, Math.floor(Number(page)) || 1),
  limit: Math.min(100, Math.max(1, Math.floor(Number(limit)) || DEFAULT_PAGE_SIZE)),
});
