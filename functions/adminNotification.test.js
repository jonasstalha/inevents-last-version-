const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getAdminOrderNotificationEvent,
  getAdminSaleNotificationEvent,
  getAdminCustomerNotificationEvent,
  getAdminServiceNotificationEvent,
  getAdminNotificationId,
} = require('./adminNotification');

test('ticket and service orders produce role-appropriate admin order events', () => {
  assert.deepEqual(getAdminOrderNotificationEvent({ type: 'ticket' }), {
    eventType: 'new_order',
    title: 'New Order',
    body: 'A new ticket order was placed.',
  });
  assert.deepEqual(getAdminOrderNotificationEvent({ type: 'service' }), {
    eventType: 'new_order',
    title: 'New Order',
    body: 'A new service order was placed.',
  });
  assert.equal(getAdminOrderNotificationEvent({ type: 'unsupported' }), null);
  assert.deepEqual(getAdminSaleNotificationEvent('transaction-1'), {
    eventType: 'new_sale',
    title: 'New Sale',
    body: 'A new sale was recorded.',
    transactionId: 'transaction-1',
  });
  assert.deepEqual(getAdminServiceNotificationEvent('artist-1', 'service-1'), {
    eventType: 'new_service',
    title: 'New Service Listing',
    body: 'An artist added a new service listing.',
    artistId: 'artist-1',
    serviceId: 'service-1',
  });
  assert.equal(getAdminServiceNotificationEvent('', 'service-1'), null);
});

test('new client and artist profiles produce role-specific admin events only once', () => {
  assert.equal(
    getAdminCustomerNotificationEvent(null, { uid: 'client-1', role: 'client' }).title,
    'New Client Joined',
  );
  assert.deepEqual(
    getAdminCustomerNotificationEvent(null, { uid: 'artist-1', role: 'artist' }),
    {
      eventType: 'new_customer',
      title: 'New Artist Joined',
      body: 'A new artist has joined inEvent.',
      customerId: 'artist-1',
      customerRole: 'artist',
    },
  );
  assert.equal(
    getAdminCustomerNotificationEvent({ role: null }, { uid: 'client-1', role: 'client' }).eventType,
    'new_customer',
  );
  assert.equal(
    getAdminCustomerNotificationEvent({ role: 'client' }, { uid: 'client-1', role: 'client' }),
    null,
  );
  assert.equal(getAdminCustomerNotificationEvent(null, { role: 'admin' }), null);
});

test('admin notification IDs are stable and isolated by event and recipient', () => {
  const first = getAdminNotificationId('new_sale', 'order-1', 'admin-1');
  assert.equal(first, getAdminNotificationId('new_sale', 'order-1', 'admin-1'));
  assert.notEqual(first, getAdminNotificationId('new_order', 'order-1', 'admin-1'));
  assert.notEqual(first, getAdminNotificationId('new_sale', 'order-1', 'admin-2'));
});
