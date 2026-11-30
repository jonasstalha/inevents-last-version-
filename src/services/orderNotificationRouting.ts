export type OrderNotificationRoute =
  | {
      pathname: '/(artist)/order-details';
      params: { orderId: string };
    }
  | {
      pathname: '/(client)/(hidden)/order/[orderId]';
      params: { orderId: string };
    };

export type AdminNotificationRoute = {
  pathname: '/(admin)/dashboard' | '/(admin)/users' | '/(admin)/financial' | '/(admin)/services';
};

export type AnnouncementNotificationRoute = {
  pathname: '/announcement';
  params: { announcementId: string; notificationId: string };
};

export type MessageNotificationRoute = {
  pathname: '/message/[messageId]';
  params: { messageId: string; senderId: string };
};

export type ServiceStatusNotificationRoute = {
  pathname: '/(artist)/ArtistPlatform';
  params: { tab: 'service' | 'ticket' };
};

type AuthenticatedUser = {
  uid: string;
  role: string | null;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function getAnnouncementNotificationRoute(
  notification: unknown,
  user: AuthenticatedUser | null,
): AnnouncementNotificationRoute | null {
  if (!isRecord(notification) || !user || !['client', 'artist'].includes(String(user.role))) {
    return null;
  }
  const { type, announcementId, notificationId, recipientId } = notification;
  if (
    type !== 'announcement' ||
    typeof announcementId !== 'string' ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(announcementId) ||
    typeof notificationId !== 'string' ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(notificationId) ||
    (recipientId !== undefined && recipientId !== user.uid)
  ) {
    return null;
  }
  return {
    pathname: '/announcement',
    params: { announcementId, notificationId },
  };
}

export function getMessageNotificationRoute(
  notification: unknown,
  user: AuthenticatedUser | null,
): MessageNotificationRoute | null {
  if (!isRecord(notification) || !user || !['client', 'artist'].includes(String(user.role))) {
    return null;
  }
  const { type, messageId, senderId, recipientId } = notification;
  if (
    type !== 'message' ||
    typeof messageId !== 'string' ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(messageId) ||
    typeof senderId !== 'string' ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(senderId) ||
    recipientId !== user.uid
  ) {
    return null;
  }
  return {
    pathname: '/message/[messageId]',
    params: { messageId, senderId },
  };
}

export function getServiceStatusNotificationRoute(
  notification: unknown,
  user: AuthenticatedUser | null,
): ServiceStatusNotificationRoute | null {
  if (!isRecord(notification) || !user || user.role !== 'artist') return null;
  const { type, status, itemType, serviceId, artistId, recipientId } = notification;
  if (
    type !== 'service_status' ||
    !['approved', 'rejected'].includes(String(status)) ||
    !['service', 'ticket'].includes(String(itemType)) ||
    typeof serviceId !== 'string' ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(serviceId) ||
    artistId !== user.uid ||
    recipientId !== user.uid
  ) {
    return null;
  }
  const tab = itemType === 'ticket' ? 'ticket' : 'service';
  return {
    pathname: '/(artist)/ArtistPlatform',
    params: { tab },
  };
}

export function getAdminNotificationRoute(
  notification: unknown,
  user: AuthenticatedUser | null,
): AdminNotificationRoute | null {
  if (!isRecord(notification) || !user || user.role !== 'admin') return null;
  if (notification.type !== 'admin_event') return null;
  if (notification.recipientId !== undefined && notification.recipientId !== user.uid) return null;

  switch (notification.adminEventType) {
    case 'new_customer':
      return { pathname: '/(admin)/users' };
    case 'new_sale':
      return { pathname: '/(admin)/financial' };
    case 'new_service':
      return { pathname: '/(admin)/services' };
    case 'new_order':
      return { pathname: '/(admin)/dashboard' };
    default:
      return null;
  }
}

export function getOrderNotificationRoute(
  notification: unknown,
  user: AuthenticatedUser | null,
): OrderNotificationRoute | null {
  if (!isRecord(notification) || !user) return null;

  const { type, orderId, recipientId, routeType, orderType, artistId } = notification;
  if (
    !['new_order', 'order_status'].includes(String(type)) ||
    typeof orderId !== 'string' ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(orderId) ||
    (recipientId !== undefined &&
      (typeof recipientId !== 'string' || recipientId !== user.uid)) ||
    (artistId !== undefined &&
      (typeof artistId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(artistId))) ||
    (orderType !== undefined && !['ticket', 'service'].includes(String(orderType)))
  ) {
    return null;
  }

  const expectedRouteType = user.role === 'artist' ? 'artist-order'
    : user.role === 'client' ? 'client-order'
      : null;
  if (!expectedRouteType) return null;
  if (type === 'new_order' && expectedRouteType !== 'artist-order') return null;
  if (expectedRouteType === 'artist-order' && artistId !== undefined && artistId !== user.uid) {
    return null;
  }
  if (
    routeType !== undefined &&
    routeType !== expectedRouteType
  ) {
    return null;
  }

  return expectedRouteType === 'artist-order'
    ? { pathname: '/(artist)/order-details', params: { orderId } }
    : { pathname: '/(client)/(hidden)/order/[orderId]', params: { orderId } };
}
