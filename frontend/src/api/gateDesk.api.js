import { apiClient, data } from './axiosClient';

export const gateDeskApi = {
  waiting: () => apiClient.get('/gate-desk/waiting').then(data),
  decide: (id, body) => apiClient.post(`/gate-desk/waiting/${id}`, body).then(data),
  open: body => apiClient.post('/gate-desk/open', body).then(data),
  emergency: body => apiClient.post('/gate-desk/emergency', body).then(data),
  search: q => apiClient.get('/gate-desk/plates', { params: { q } }).then(data),
  banned: () => apiClient.get('/gate-desk/banned-plates').then(data),
  ban: body => apiClient.post('/gate-desk/banned-plates', body).then(data),
  appId: code => apiClient.post('/gate-desk/app-id', { code }).then(data),
  unban: id => apiClient.delete(`/gate-desk/banned-plates/${id}`),
};
