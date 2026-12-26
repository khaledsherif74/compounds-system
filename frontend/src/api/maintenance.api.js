import { apiClient, data } from './axiosClient';

export const maintenanceApi = {
  month: month => apiClient.get('/maintenance', { params: { month } }).then(data),
  pay: body => apiClient.post('/maintenance', body).then(data),
  undo: id => apiClient.delete(`/maintenance/${id}`),
};
