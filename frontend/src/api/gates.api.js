import { cleanParams } from '@/utils/query';
import { apiClient, data } from './axiosClient';

export const gatesApi = {
  list: params => apiClient.get('/gates', { params: cleanParams(params) }).then(data),
  get: id => apiClient.get(`/gates/${id}`).then(data),
  create: body => apiClient.post('/gates', body).then(data),
  update: (id, body) => apiClient.patch(`/gates/${id}`, body).then(data),
  toggle: (id, isActive, reason) =>
    apiClient.patch(`/gates/${id}/toggle`, { isActive, reason }).then(data),
  toggleCamera: (id, isEnabled, reason) =>
    apiClient.patch(`/gates/cameras/${id}/toggle`, { isActive: isEnabled, reason }).then(data),
  remove: id => apiClient.delete(`/gates/${id}`),
  testOpen: (relayHost, direction) =>
    apiClient.post('/gates/test-open', { relayHost, direction }).then(data),
};
