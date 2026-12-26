import { apiClient, data } from './axiosClient';

export const unitsApi = {
  list: () => apiClient.get('/units').then(data),
  get: id => apiClient.get(`/units/${id}`).then(data),
  create: body => apiClient.post('/units', body).then(data),
  update: (id, body) => apiClient.patch(`/units/${id}`, body).then(data),
  setServices: (id, body) => apiClient.patch(`/units/${id}/services`, body).then(data),
  setLimits: (id, limits) => apiClient.patch(`/units/${id}/limits`, limits).then(data),
  linkOwner: (id, ownerMembershipId) =>
    apiClient.post(`/units/${id}/owner`, { ownerMembershipId }).then(data),
};
