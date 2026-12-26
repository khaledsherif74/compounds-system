import { apiClient, data } from './axiosClient';

export const tenanciesApi = {
  list: () => apiClient.get('/tenancies').then(data),
  owners: () => apiClient.get('/tenancies/owners').then(data),
  owner: id => apiClient.get(`/tenancies/owners/${id}`).then(data),
  add: body => apiClient.post('/tenancies', body).then(data),
  confirm: id => apiClient.post(`/tenancies/${id}/confirm`).then(data),
  reject: (id, reason) => apiClient.post(`/tenancies/${id}/reject`, { reason }).then(data),
  reactivate: id => apiClient.post(`/tenancies/${id}/reactivate`).then(data),
  end: id => apiClient.post(`/tenancies/${id}/end`).then(data),
};
