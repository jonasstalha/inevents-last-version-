const crypto = require('crypto');

function getAdminOrderNotificationEvent(order) {
  const orderType = order.type || order.orderType;
  if (!['ticket', 'service', 'gig'].includes(orderType)) return null;

  return {
    eventType: 'new_order',
    title: 'New Order',
    body: orderType === 'ticket'
      ? 'A new ticket order was placed.'
      : 'A new service order was placed.',
  };
}

function getAdminSaleNotificationEvent(transactionId) {
  return {
    eventType: 'new_sale',
    title: 'New Sale',
    body: 'A new sale was recorded.',
    transactionId,
  };
}

function getAdminCustomerNotificationEvent(before, after) {
  if (!after || !['client', 'artist'].includes(after.role)) return null;
  if (before && before.role != null) return null;

  const isArtist = after.role === 'artist';
  return {
    eventType: 'new_customer',
    title: isArtist ? 'New Artist Joined' : 'New Client Joined',
    body: isArtist
      ? 'A new artist has joined inEvent.'
      : 'A new client has joined inEvent.',
    customerId: after.uid,
    customerRole: after.role,
  };
}

function getAdminServiceNotificationEvent(artistId, serviceId) {
  if (typeof artistId !== 'string' || !artistId ||
      typeof serviceId !== 'string' || !serviceId) return null;

  return {
    eventType: 'new_service',
    title: 'New Service Listing',
    body: 'An artist added a new service listing.',
    artistId,
    serviceId,
  };
}

function getAdminNotificationId(eventType, sourceId, adminId) {
  return crypto.createHash('sha256')
    .update(`${eventType}:${sourceId}:${adminId}`)
    .digest('hex');
}

module.exports = {
  getAdminOrderNotificationEvent,
  getAdminSaleNotificationEvent,
  getAdminCustomerNotificationEvent,
  getAdminServiceNotificationEvent,
  getAdminNotificationId,
};
