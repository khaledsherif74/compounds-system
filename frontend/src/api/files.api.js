import { apiClient, data } from './axiosClient';

export const filesApi = {
  upload: (kind, file) =>
    apiClient
      .post('/files', file, {
        params: { kind },
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
      })
      .then(data),
};
