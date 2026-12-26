import { apiClient, data } from './axiosClient';

export const newsApi = {
  mine: () => apiClient.get('/news').then(data),
  all: () => apiClient.get('/news/all').then(data),
  create: body => apiClient.post('/news', body).then(data),
  update: (id, body) => apiClient.patch(`/news/${id}`, body).then(data),
  remove: id => apiClient.delete(`/news/${id}`),
};
