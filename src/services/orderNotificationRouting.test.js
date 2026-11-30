const test = require('node:test');
const assert = require('node:assert/strict');

test('routes order notifications to the authenticated recipient role and exact order', async () => {
  const { getOrderNotificationRoute } = await import('./orderNotificationRouting.ts');

  assert.deepEqual(
    getOrderNotificationRoute(
      {
        type: 'new_order',
        routeType: 'artist-order',
        orderId: 'order_123',
        orderType: 'service',
        recipientId: 'artist-1',
      },
      { uid: 'artist-1', role: 'artist' },
    ),
    {
      pathname: '/(artist)/order-details',
      params: { orderId: 'order_123' },
    },
  );
  assert.deepEqual(
    getOrderNotificationRoute(
      {
        type: 'order_status',
        routeType: 'client-order',
        orderId: 'order-456',
        recipientId: 'client-1',
      },
      { uid: 'client-1', role: 'client' },
    ),
    {
      pathname: '/(client)/(hidden)/order/[orderId]',
      params: { orderId: 'order-456' },
    },
  );
});

test('rejects malformed, mismatched, and arbitrary notification destinations', async () => {
  const { getOrderNotificationRoute } = await import('./orderNotificationRouting.ts');
  const artist = { uid: 'artist-1', role: 'artist' };

  assert.equal(
    getOrderNotificationRoute({ type: 'new_order', orderId: '../users' }, artist),
    null,
  );
  assert.equal(
    getOrderNotificationRoute({
      type: 'new_order',
      orderId: 'order-1',
      recipientId: 'another-user',
    }, artist),
    null,
  );
  assert.equal(
    getOrderNotificationRoute({
      type: 'new_order',
      orderId: 'order-1',
      routeType: '/arbitrary/path',
    }, artist),
    null,
  );
  assert.equal(
    getOrderNotificationRoute({
      type: 'new_order',
      orderId: 'order-1',
      artistId: 'another-artist',
    }, artist),
    null,
  );
  assert.equal(
    getOrderNotificationRoute(
      { type: 'new_order', orderId: 'order-1' },
      { uid: 'client-1', role: 'client' },
    ),
    null,
  );
});

test('supports existing history items without an explicit route type', async () => {
  const { getOrderNotificationRoute } = await import('./orderNotificationRouting.ts');

  assert.deepEqual(
    getOrderNotificationRoute(
      { type: 'order_status', orderId: 'legacy-order-1' },
      { uid: 'client-1', role: 'client' },
    ),
    {
      pathname: '/(client)/(hidden)/order/[orderId]',
      params: { orderId: 'legacy-order-1' },
    },
  );
});

test('routes admin event notifications to the relevant admin screen', async () => {
  const { getAdminNotificationRoute } = await import('./orderNotificationRouting.ts');
  const admin = { uid: 'admin-1', role: 'admin' };

  assert.deepEqual(
    getAdminNotificationRoute(
      { type: 'admin_event', adminEventType: 'new_customer', recipientId: 'admin-1' },
      admin,
    ),
    { pathname: '/(admin)/users' },
  );
  assert.deepEqual(
    getAdminNotificationRoute({ type: 'admin_event', adminEventType: 'new_sale' }, admin),
    { pathname: '/(admin)/financial' },
  );
  assert.deepEqual(
    getAdminNotificationRoute({ type: 'admin_event', adminEventType: 'new_order' }, admin),
    { pathname: '/(admin)/dashboard' },
  );
  assert.deepEqual(
    getAdminNotificationRoute({ type: 'admin_event', adminEventType: 'new_service' }, admin),
    { pathname: '/(admin)/services' },
  );
});

test('rejects admin event routing for non-admins, another recipient, or an unknown event', async () => {
  const { getAdminNotificationRoute } = await import('./orderNotificationRouting.ts');

  assert.equal(
    getAdminNotificationRoute(
      { type: 'admin_event', adminEventType: 'new_order' },
      { uid: 'artist-1', role: 'artist' },
    ),
    null,
  );
  assert.equal(
    getAdminNotificationRoute(
      { type: 'admin_event', adminEventType: 'new_order', recipientId: 'admin-2' },
      { uid: 'admin-1', role: 'admin' },
    ),
    null,
  );
  assert.equal(
    getAdminNotificationRoute(
      { type: 'admin_event', adminEventType: 'arbitrary' },
      { uid: 'admin-1', role: 'admin' },
    ),
    null,
  );
});

test('routes announcements only to their authenticated client or artist recipient', async () => {
  const { getAnnouncementNotificationRoute } = await import('./orderNotificationRouting.ts');
  const notification = {
    type: 'announcement',
    announcementId: 'campaign-1',
    notificationId: 'notification-1',
    recipientId: 'client-1',
  };

  assert.deepEqual(
    getAnnouncementNotificationRoute(notification, { uid: 'client-1', role: 'client' }),
    {
      pathname: '/announcement',
      params: { announcementId: 'campaign-1', notificationId: 'notification-1' },
    },
  );
  assert.equal(getAnnouncementNotificationRoute(notification, { uid: 'artist-1', role: 'artist' }), null);
  assert.equal(getAnnouncementNotificationRoute(notification, { uid: 'admin-1', role: 'admin' }), null);
  assert.equal(
    getAnnouncementNotificationRoute(
      { ...notification, announcementId: '../private' },
      { uid: 'client-1', role: 'client' },
    ),
    null,
  );
});

test('routes message notifications only to the authenticated recipient', async () => {
  const { getMessageNotificationRoute } = await import('./orderNotificationRouting.ts');
  const notification = {
    type: 'message',
    messageId: 'message-1',
    senderId: 'artist-1',
    recipientId: 'client-1',
  };

  assert.deepEqual(
    getMessageNotificationRoute(notification, { uid: 'client-1', role: 'client' }),
    {
      pathname: '/message/[messageId]',
      params: { messageId: 'message-1', senderId: 'artist-1' },
    },
  );
  assert.equal(getMessageNotificationRoute(notification, { uid: 'artist-1', role: 'artist' }), null);
  assert.equal(getMessageNotificationRoute(notification, { uid: 'admin-1', role: 'admin' }), null);
  assert.equal(
    getMessageNotificationRoute(
      { ...notification, messageId: '../private' },
      { uid: 'client-1', role: 'client' },
    ),
    null,
  );
});

test('routes approved listing notifications only to their artist recipient', async () => {
  const { getServiceStatusNotificationRoute } = await import('./orderNotificationRouting.ts');
  const notification = {
    type: 'service_status',
    status: 'approved',
    itemType: 'service',
    serviceId: 'service-1',
    artistId: 'artist-1',
    recipientId: 'artist-1',
  };

  assert.deepEqual(
    getServiceStatusNotificationRoute(notification, { uid: 'artist-1', role: 'artist' }),
    {
      pathname: '/(artist)/ArtistPlatform',
      params: { tab: 'service' },
    },
  );
  assert.equal(getServiceStatusNotificationRoute(notification, { uid: 'client-1', role: 'client' }), null);
  assert.equal(
    getServiceStatusNotificationRoute({ ...notification, recipientId: 'artist-2' }, { uid: 'artist-1', role: 'artist' }),
    null,
  );
  assert.deepEqual(
    getServiceStatusNotificationRoute({ ...notification, status: 'rejected' }, { uid: 'artist-1', role: 'artist' }),
    {
      pathname: '/(artist)/ArtistPlatform',
      params: { tab: 'service' },
    },
  );
});
