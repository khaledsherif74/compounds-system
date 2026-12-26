import { apiClient, data } from './axiosClient';

export const dashboardApi = {
  get: () => apiClient.get('/dashboard').then(data),
};
