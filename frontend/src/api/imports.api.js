import { apiClient, data } from './axiosClient';

export const importsApi = {
  preview: body => apiClient.post('/imports/preview', body).then(data),
  commit: body => apiClient.post('/imports', body).then(data),
  history: () => apiClient.get('/imports').then(data),
  report: id => apiClient.get(`/imports/${id}`).then(data),
  undo: id => apiClient.post(`/imports/${id}/undo`).then(data),
};
