import { apiClient, data } from './axiosClient';

export const ownerSignupsApi = {
  list: () => apiClient.get('/owner-signups').then(data),
  newLink: () => apiClient.post('/owner-signups/link').then(data),
  accept: (id, body) => apiClient.post(`/owner-signups/${id}/accept`, body).then(data),
  reject: (id, reason) => apiClient.post(`/owner-signups/${id}/reject`, { reason }).then(data),
  openLink: token => apiClient.get(`/owner-signups/join/${token}`).then(data),
  signUp: (token, body) => apiClient.post(`/owner-signups/join/${token}`, body).then(data),
};
