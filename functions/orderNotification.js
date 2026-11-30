const crypto = require('crypto');

function getOrderNotificationEvent(before, after) {
  const status = after.status || after.orderStatus;
  const previousStatus = before?.status || before?.orderStatus;
  const type = after.type || after.orderType;
  const orderType = type === 'ticket' ? 'ticket'
    : (type === 'service' || type === 'gig') ? 'service'
      : null;
  if (!orderType) return null;

  if (!before && status === 'pending') {
    return {
      recipientId: after.artistId,
      recipientRole: 'artist',
      event: 'new_order',
      title: 'New Order Received!',
      body: 'A client has ordered your service. Tap to view the order.',
      status,
    };
  }

  if (!before || previousStatus === status) return null;
  if (previousStatus === 'pending' && status === 'confirmed') {
    return {
      recipientId: after.clientId,
      recipientRole: 'client',
      event: `status_${previousStatus}_${status}`,
      title: 'Your Order Has Been Confirmed!',
      body: 'The artist has confirmed your order. Tap to view the details.',
      status,
    };
  }
  if (previousStatus === 'pending' && status === 'rejected') {
    return {
      recipientId: after.clientId,
      recipientRole: 'client',
      event: `status_${previousStatus}_${status}`,
      title: 'Order Update',
      body: 'The artist could not accept your order. Tap for details.',
      status,
    };
  }
  if (['confirmed', 'accepted'].includes(previousStatus) && status === 'completed') {
    return {
      recipientId: after.clientId,
      recipientRole: 'client',
      event: `status_${previousStatus}_${status}`,
      title: 'Your Order Is Complete!',
      body: 'Your order has been marked as completed.',
      status,
    };
  }
  if (previousStatus === 'pending' && status === 'counter_offered') {
    return {
      recipientId: after.clientId,
      recipientRole: 'client',
      event: `status_${previousStatus}_${status}`,
      title: 'New Price Offer',
      body: 'The artist sent you a counter offer. Tap to review it.',
      status,
    };
  }
  if (previousStatus === 'counter_offered' && ['confirmed', 'rejected'].includes(status)) {
    return {
      recipientId: after.artistId,
      recipientRole: 'artist',
      event: `status_${previousStatus}_${status}`,
      title: status === 'confirmed' ? 'Counter Offer Accepted' : 'Counter Offer Declined',
      body: status === 'confirmed'
        ? 'The client accepted your counter offer.'
        : 'The client declined your counter offer.',
      status,
    };
  }
  if (['pending', 'counter_offered'].includes(previousStatus) && status === 'cancelled') {
    return {
      recipientId: after.artistId,
      recipientRole: 'artist',
      event: `status_${previousStatus}_${status}`,
      title: 'Order Cancelled',
      body: 'A client cancelled an order.',
      status,
    };
  }
  return null;
}

function getOrderNotificationId(orderId, event, recipientId) {
  return crypto.createHash('sha256')
    .update(`${orderId}:${event}:${recipientId}`)
    .digest('hex');
}

module.exports = { getOrderNotificationEvent, getOrderNotificationId };
