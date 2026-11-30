const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getMessageNotificationEvent,
  getUserEventNotificationId,
} = require('./userEventNotifications');

test('message event uses the receiver as recipient and excludes message content', () => {
  assert.deepEqual(
    getMessageNotificationEvent({
      senderId: 'artist-1',
      receiverId: 'client-1',
      text: 'Private message contents',
    }, 'message-1'),
    {
      messageId: 'message-1',
      senderId: 'artist-1',
      recipientId: 'client-1',
      title: 'New message',
      body: 'You received a new message.',
    },
  );
});

test('message events reject missing, malformed, and self-addressed messages', () => {
  assert.equal(getMessageNotificationEvent({ senderId: 'artist-1' }, 'message-1'), null);
  assert.equal(getMessageNotificationEvent({
    senderId: 'artist-1',
    receiverId: 'client-1',
  }, 'bad/message'), null);
  assert.equal(getMessageNotificationEvent({
    senderId: 'same-user',
    receiverId: 'same-user',
  }, 'message-1'), null);
});

test('message notification IDs are deterministic and recipient-specific', () => {
  const first = getUserEventNotificationId('message', 'message-1', 'client-1');
  assert.equal(first, getUserEventNotificationId('message', 'message-1', 'client-1'));
  assert.notEqual(first, getUserEventNotificationId('message', 'message-1', 'client-2'));
});
