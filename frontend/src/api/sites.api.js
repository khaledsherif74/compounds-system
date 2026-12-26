import { cleanParams } from '@/utils/query';
import { apiClient, data } from './axiosClient';

export const sitesApi = {
  list: params => apiClient.get('/sites', { params: cleanParams(params) }).then(data),
  create: body => apiClient.post('/sites', body).then(data),
  update: (id, body) => apiClient.patch(`/sites/${id}`, body).then(data),
  linkMember: (id, body) => apiClient.post(`/sites/${id}/members`, body).then(data),
  health: id => apiClient.get(`/sites/${id}/health`).then(data),
  machines: id => apiClient.get(`/sites/${id}/machines`).then(data),
  remove: (id, body) => apiClient.delete(`/sites/${id}`, { data: body }).then(data),
};
