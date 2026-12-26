import i18n from '@/config/i18n';

export class ApiError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
  }
}

export const normalizeApiError = error => {
  if (error instanceof ApiError) return error;
  const response = error?.response;
  if (!response) return new ApiError(0, i18n.t('errors.network'));
  return new ApiError(response.status, response.data?.message || i18n.t('errors.unknown'));
};

export const getErrorMessage = error => error?.message || i18n.t('errors.unknown');
