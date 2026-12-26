import { apiClient, data } from './axiosClient';

export const notificationsApi = {
  list: () => apiClient.get('/notifications').then(data),
  unread: () => apiClient.get('/notifications/unread').then(data),
  markRead: () => apiClient.post('/notifications/read').then(data),
  settings: () => apiClient.get('/notifications/settings').then(data),
  saveSettings: body => apiClient.put('/notifications/settings', body).then(data),
};
