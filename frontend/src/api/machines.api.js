import { apiClient, data } from './axiosClient';

export const machinesApi = {
  list: () => apiClient.get('/machines').then(data),
  create: (siteId, body) => apiClient.post(`/sites/${siteId}/machines`, body).then(data),
  update: (id, body) => apiClient.patch(`/machines/${id}`, body).then(data),
  newKey: id => apiClient.post(`/machines/${id}/new-key`).then(data),
  commands: id => apiClient.get(`/machines/${id}/commands`).then(data),
  queueCommand: (id, body) => apiClient.post(`/machines/${id}/commands`, body).then(data),
  cancelCommand: (id, commandId) => apiClient.delete(`/machines/${id}/commands/${commandId}`),
  openSession: (id, reason) =>
    apiClient.post(`/machines/${id}/remote-session`, { reason }).then(data),
  sessions: id => apiClient.get(`/machines/${id}/sessions`).then(data),
  updateAll: reason => apiClient.post('/machines/update-all', { reason }).then(data),
};
