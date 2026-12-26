import { apiClient, data } from './axiosClient';

export const householdApi = {
  mine: () => apiClient.get('/household').then(data),
  ofUnit: unitId => apiClient.get(`/household/unit/${unitId}`).then(data),
  add: body => apiClient.post('/household', body).then(data),
  update: (id, body) => apiClient.patch(`/household/${id}`, body).then(data),
  pause: (id, paused) => apiClient.post(`/household/${id}/pause`, { paused }).then(data),
  remove: id => apiClient.delete(`/household/${id}`),
  approve: (id, body) => apiClient.post(`/household/${id}/approve`, body).then(data),
  reject: (id, reason) => apiClient.post(`/household/${id}/reject`, { reason }).then(data),
};
