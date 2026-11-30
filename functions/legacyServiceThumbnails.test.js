const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createDownloadUrl,
  getMissingThumbnailIndices,
  isAdminCaller,
  parseStorageObjectPath,
} = require('./legacyServiceThumbnails');

test('only accepts Firebase service-image URLs owned by the service provider', () => {
  const url = 'https://firebasestorage.googleapis.com/v0/b/example.firebasestorage.app/o/users%2Fartist-1%2Fservices%2Fservice-1%2Fimages%2Fphoto.jpg?alt=media&token=secret';
  assert.equal(
    parseStorageObjectPath(url, 'example.firebasestorage.app', 'artist-1', 'service-1'),
    'users/artist-1/services/service-1/images/photo.jpg',
  );
  assert.equal(parseStorageObjectPath(url, 'another-bucket', 'artist-1', 'service-1'), null);
  assert.equal(parseStorageObjectPath(url, 'example.firebasestorage.app', 'artist-2', 'service-1'), null);
  assert.equal(
    parseStorageObjectPath('https://example.com/image.jpg', 'example.firebasestorage.app', 'artist-1', 'service-1'),
    null,
  );
});

test('finds only service images without an aligned thumbnail', () => {
  assert.deepEqual(
    getMissingThumbnailIndices(
      ['image-1.jpg', 'image-2.jpg', null, 'image-4.jpg'],
      ['thumb-1.jpg', null, null, ''],
    ),
    [1, 3],
  );
  assert.deepEqual(getMissingThumbnailIndices([], []), []);
});

test('creates Firebase download URLs with encoded paths and validates admin roles', () => {
  assert.equal(
    createDownloadUrl('example.firebasestorage.app', 'users/artist 1/image.jpg.thumb.jpg', 'token-1'),
    'https://firebasestorage.googleapis.com/v0/b/example.firebasestorage.app/o/users%2Fartist%201%2Fimage.jpg.thumb.jpg?alt=media&token=token-1',
  );
  assert.equal(isAdminCaller({}, { role: 'admin' }), true);
  assert.equal(isAdminCaller({ admin: true }, {}), true);
  assert.equal(isAdminCaller({ email_verified: true, email: 'admin@inevents.com' }, {}), true);
  assert.equal(isAdminCaller({ email_verified: false, email: 'admin@inevents.com' }, { role: 'client' }), false);
});
