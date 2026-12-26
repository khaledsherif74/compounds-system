import { apiClient, data } from './axiosClient';

export const settingsApi = {
  get: () => apiClient.get('/settings').then(data),
  options: () => apiClient.get('/settings/options').then(data),
  save: (section, body) => apiClient.put(`/settings/${section}`, body).then(data),
  saveList: (list, body) => apiClient.put(`/settings/lists/${list}`, body).then(data),
  merge: (list, body) => apiClient.post(`/settings/lists/${list}/merge`, body).then(data),
};
