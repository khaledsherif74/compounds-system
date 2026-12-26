import { apiClient, data } from './axiosClient';

export const authApi = {
  login: credentials => apiClient.post('/auth/login', credentials).then(data),
  site: () => apiClient.get('/auth/site').then(data),
  getMe: () => apiClient.get('/auth/me').then(data),
  updateMe: body => apiClient.patch('/auth/me', body).then(data),
  feedback: message => apiClient.post('/auth/feedback', { message }).then(data),
  logout: () => apiClient.post('/auth/logout'),
  viewMode: mode => apiClient.post('/auth/view-mode', { mode }),
  updatePassword: body => apiClient.patch('/auth/password', body),
  resetPassword: body => apiClient.post('/auth/reset-password', body),
};
