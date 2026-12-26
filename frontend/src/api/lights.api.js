import { apiClient, data } from './axiosClient';

export const lightsApi = {
  list: () => apiClient.get('/lights').then(data),
  energy: range => apiClient.get('/lights/energy', { params: { range } }).then(data),
  set: (id, on) => apiClient.post(`/lights/${id}/switch`, { on }).then(data),
  setArea: (area, on) => apiClient.post('/lights/area', { area, on }).then(data),
  setSchedule: body => apiClient.put('/lights/schedule', body).then(data),
  create: body => apiClient.post('/lights', body).then(data),
  update: (id, body) => apiClient.patch(`/lights/${id}`, body).then(data),
  remove: id => apiClient.delete(`/lights/${id}`).then(data),
};
