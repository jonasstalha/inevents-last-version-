const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getAnnouncementId,
  getAnnouncementNotificationId,
  normalizeAnnouncementRequest,
} = require('./announcementNotifications');

test('normalizes and deduplicates selected announcement audiences', () => {
  assert.deepEqual(normalizeAnnouncementRequest({
    idempotencyKey: 'request-key-123456',
    title: '  Service update  ',
    body: '  New marketplace information.  ',
    audience: 'selected',
    userIds: ['client-1', 'artist-1', 'client-1'],
  }), {
    idempotencyKey: 'request-key-123456',
    title: 'Service update',
    body: 'New marketplace information.',
    audience: 'selected',
    userIds: ['client-1', 'artist-1'],
  });
});

test('rejects invalid announcement audiences, IDs, and oversized messages', () => {
  const valid = {
    idempotencyKey: 'request-key-123456',
    title: 'Update',
    body: 'Details',
    audience: 'all',
  };
  assert.throws(() => normalizeAnnouncementRequest({ ...valid, audience: 'admins' }), /audience/i);
  assert.throws(() => normalizeAnnouncementRequest({
    ...valid,
    audience: 'selected',
    userIds: ['../admin'],
  }), /user IDs/i);
  assert.throws(() => normalizeAnnouncementRequest({
    ...valid,
    userIds: ['client-1'],
  }), /only allowed/i);
  assert.throws(() => normalizeAnnouncementRequest({ ...valid, body: 'x'.repeat(501) }), /content/i);
});

test('announcement and recipient IDs are stable and isolated', () => {
  const announcement = getAnnouncementId('admin-1', 'request-key-123456');
  assert.equal(announcement, getAnnouncementId('admin-1', 'request-key-123456'));
  assert.notEqual(announcement, getAnnouncementId('admin-2', 'request-key-123456'));

  const notification = getAnnouncementNotificationId(announcement, 'client-1');
  assert.equal(notification, getAnnouncementNotificationId(announcement, 'client-1'));
  assert.notEqual(notification, getAnnouncementNotificationId(announcement, 'artist-1'));
});
