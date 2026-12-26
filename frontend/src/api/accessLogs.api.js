import { cleanParams } from '@/utils/query';
import { apiClient, data } from './axiosClient';

export const accessLogsApi = {
  list: params => apiClient.get('/access-logs', { params: cleanParams(params) }).then(data),
  listMine: params => apiClient.get('/access-logs/my', { params: cleanParams(params) }).then(data),
  create: body => apiClient.post('/access-logs', body).then(data),
  get: id => apiClient.get(`/access-logs/${id}`).then(data),
};
