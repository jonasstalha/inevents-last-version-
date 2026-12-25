const test = require('node:test');
const assert = require('node:assert/strict');
const { getOrderNotificationEvent, getOrderNotificationId } = require('./orderNotification');

const order = (status, values = {}) => ({
  type: 'service',
  clientId: 'client-1',
  artistId: 'artist-1',
  status,
  ...values,
});

test('new pending service orders notify only their associated artist', () => {
  const event = getOrderNotificationEvent(null, order('pending'));

  assert.equal(event.recipientId, 'artist-1');
  assert.equal(event.recipientRole, 'artist');
  assert.equal(event.title, 'New Order Received!');
  assert.equal(event.event, 'new_order');
});

test('artist order status changes notify the client', () => {
  const cases = [
    ['pending', 'confirmed', 'Your Order Has Been Confirmed!'],
    ['pending', 'rejected', 'Order Update'],
    ['confirmed', 'completed', 'Your Order Is Complete!'],
    ['accepted', 'completed', 'Your Order Is Complete!'],
    ['pending', 'counter_offered', 'New Price Offer'],
  ];

  for (const [previousStatus, status, title] of cases) {
    const event = getOrderNotificationEvent(
      order(previousStatus),
      order(status),
    );
    assert.equal(event.recipientId, 'client-1');
    assert.equal(event.recipientRole, 'client');
    assert.equal(event.status, status);
    assert.equal(event.title, title);
  }
});

test('client counter-offer decisions and cancellations notify the artist', () => {
  for (const status of ['confirmed', 'rejected']) {
    const event = getOrderNotificationEvent(
      order('counter_offered'),
      order(status),
    );
    assert.equal(event.recipientId, 'artist-1');
    assert.equal(event.recipientRole, 'artist');
  }

  const cancellation = getOrderNotificationEvent(
    order('pending'),
    order('cancelled'),
  );
  assert.equal(cancellation.recipientId, 'artist-1');
  assert.equal(cancellation.status, 'cancelled');
});

test('unchanged and unsupported order events do not notify', () => {
  assert.equal(getOrderNotificationEvent(order('pending'), order('pending')), null);
  assert.equal(
    getOrderNotificationEvent(null, order('pending', { type: 'unsupported' })),
    null,
  );
  assert.equal(getOrderNotificationEvent(order('completed'), order('rejected')), null);
});

test('notification IDs are stable for retries and distinct across recipients or events', () => {
  const first = getOrderNotificationId('order-1', 'new_order', 'artist-1');
  assert.equal(first, getOrderNotificationId('order-1', 'new_order', 'artist-1'));
  assert.notEqual(first, getOrderNotificationId('order-1', 'new_order', 'artist-2'));
  assert.notEqual(first, getOrderNotificationId('order-1', 'status_pending_confirmed', 'artist-1'));
});

test('cross-role order transitions produce exactly one recipient notification', () => {
  const matrix = [
    ['pending', 'confirmed', 'client-1', 'client', 'status_pending_confirmed'],
    ['pending', 'rejected', 'client-1', 'client', 'status_pending_rejected'],
    ['confirmed', 'completed', 'client-1', 'client', 'status_confirmed_completed'],
    ['accepted', 'completed', 'client-1', 'client', 'status_accepted_completed'],
    ['pending', 'counter_offered', 'client-1', 'client', 'status_pending_counter_offered'],
    ['counter_offered', 'confirmed', 'artist-1', 'artist', 'status_counter_offered_confirmed'],
    ['counter_offered', 'rejected', 'artist-1', 'artist', 'status_counter_offered_rejected'],
    ['pending', 'cancelled', 'artist-1', 'artist', 'status_pending_cancelled'],
  ];

  for (const [beforeStatus, afterStatus, recipientId, recipientRole, eventName] of matrix) {
    const event = getOrderNotificationEvent(order(beforeStatus), order(afterStatus));
    assert.ok(event);
    assert.equal(event.recipientId, recipientId);
    assert.equal(event.recipientRole, recipientRole);
    assert.equal(event.event, eventName);
    assert.equal(getOrderNotificationId('order-1', event.event, recipientId),
      getOrderNotificationId('order-1', event.event, recipientId));
  }
});

test('cancelled counter-offered orders notify the artist exactly once', () => {
  const event = getOrderNotificationEvent(
    order('counter_offered'),
    order('cancelled'),
  );
  assert.equal(event.recipientId, 'artist-1');
  assert.equal(event.recipientRole, 'artist');
  assert.equal(event.status, 'cancelled');
});
