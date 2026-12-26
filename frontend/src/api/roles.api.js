import { apiClient, data } from './axiosClient';

export const rolesApi = {
  list: () => apiClient.get('/roles').then(data),
  save: (role, body) => apiClient.put(`/roles/${role}`, body).then(data),
  reset: role => apiClient.post(`/roles/${role}/reset`).then(data),
  createCustom: body => apiClient.post('/roles/custom', body).then(data),
  removeCustom: id => apiClient.delete(`/roles/custom/${id}`),
};
