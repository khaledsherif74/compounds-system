import { apiClient, data } from './axiosClient';

export const requestsApi = {
  create: body => apiClient.post('/requests', body).then(data),
  mine: () => apiClient.get('/requests/mine').then(data),
  list: (status = 'PENDING') => apiClient.get('/requests', { params: { status } }).then(data),
  decide: (id, body) => apiClient.post(`/requests/${id}/decide`, body).then(data),
  cancel: id => apiClient.delete(`/requests/${id}`),
};
