import { fileUrl, isPdf } from './files';

describe('fileUrl', () => {
  it('stored keys go through the API; old links stay; empty = null', () => {
    expect(fileUrl('local:s1/license/a.jpg')).toBe('/api/v1/files/local/s1/license/a.jpg');
    expect(fileUrl('cloudinary:s1/gate-event/b.png')).toBe(
      '/api/v1/files/cloudinary/s1/gate-event/b.png',
    );
    expect(fileUrl('https://x.com/old.jpg')).toBe('https://x.com/old.jpg');
    expect(fileUrl('')).toBe(null);
    expect(isPdf('local:s1/license/a.pdf')).toBe(true);
  });
});
