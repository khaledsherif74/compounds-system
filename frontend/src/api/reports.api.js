import { apiClient, data } from './axiosClient';

export const reportsApi = {
  monthly: month => apiClient.get('/reports/monthly', { params: { month } }).then(data),
};
