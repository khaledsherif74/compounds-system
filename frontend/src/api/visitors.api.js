import { cleanParams } from '@/utils/query';
import { apiClient, data } from './axiosClient';

export const visitorsApi = {
  create: body => apiClient.post('/visitor-passes', body).then(data),
  list: params => apiClient.get('/visitor-passes', { params: cleanParams(params) }).then(data),
};
