import { apiClient, data } from './axiosClient';

export const systemApi = {
  errors: status => apiClient.get('/system/errors', { params: { status } }).then(data),
  resolve: id => apiClient.patch(`/system/errors/${id}/resolve`).then(data),
  settings: () => apiClient.get('/system/settings').then(data),
  updateSettings: body => apiClient.patch('/system/settings', body).then(data),
};
