import { cleanParams } from '@/utils/query';
import { apiClient, data } from './axiosClient';

export const teamApi = {
  list: params => apiClient.get('/team', { params: cleanParams(params) }).then(data),
  create: body => apiClient.post('/team', body).then(data),
  update: (id, body) => apiClient.patch(`/team/${id}`, body).then(data),
  setActive: (id, isActive) => apiClient.patch(`/team/${id}/disable`, { isActive }).then(data),
  remove: id => apiClient.delete(`/team/${id}`),
};
