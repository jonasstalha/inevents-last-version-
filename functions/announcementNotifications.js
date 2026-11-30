const crypto = require('crypto');

const ANNOUNCEMENT_BATCH_SIZE = 100;
const MAX_SELECTED_RECIPIENTS = 500;
const VALID_AUDIENCES = new Set(['all', 'clients', 'artists', 'selected']);
const TERMINAL_PUSH_STATUSES = new Set([
  'accepted',
  'delivered_to_provider',
  'delivery_error',
  'invalid_token',
  'no_valid_token',
  'not_delivered',
  'receipt_expired',
  'invalid_event',
]);

const normalizeAnnouncementRequest = (data) => {
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).some((key) => !['idempotencyKey', 'title', 'body', 'audience', 'userIds'].includes(key))) {
    throw new TypeError('Invalid announcement request.');
  }
  if (typeof data.idempotencyKey !== 'string' ||
      !/^[A-Za-z0-9_-]{16,128}$/.test(data.idempotencyKey) ||
      typeof data.title !== 'string' || !data.title.trim() || data.title.trim().length > 100 ||
      typeof data.body !== 'string' || !data.body.trim() || data.body.trim().length > 500 ||
      !VALID_AUDIENCES.has(data.audience)) {
    throw new TypeError('Invalid announcement content or audience.');
  }

  let userIds = [];
  if (data.audience === 'selected') {
    if (!Array.isArray(data.userIds) || data.userIds.length < 1 ||
        data.userIds.length > MAX_SELECTED_RECIPIENTS ||
        data.userIds.some((userId) =>
          typeof userId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(userId))) {
      throw new TypeError(`Selected announcements require 1 to ${MAX_SELECTED_RECIPIENTS} valid user IDs.`);
    }
    userIds = [...new Set(data.userIds)];
  } else if (data.userIds !== undefined) {
    throw new TypeError('userIds are only allowed for a selected audience.');
  }

  return {
    idempotencyKey: data.idempotencyKey,
    title: data.title.trim(),
    body: data.body.trim(),
    audience: data.audience,
    userIds,
  };
};

const getAnnouncementId = (adminId, idempotencyKey) =>
  crypto.createHash('sha256').update(`${adminId}:${idempotencyKey}`).digest('hex');

const getAnnouncementNotificationId = (announcementId, recipientId) =>
  crypto.createHash('sha256').update(`${announcementId}:${recipientId}`).digest('hex');

const mapWithConcurrency = async (items, concurrency, mapper) => {
  const results = new Array(items.length);
  let nextIndex = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      results[index] = await mapper(items[index], index);
    }
  }));
  return results;
};

const createAdminAnnouncementFunctions = (functions, admin, pushServices) => {
  const firestore = admin.firestore();

  const publishAdminAnnouncement = functions.https.onCall(async (data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign-in is required.');
    }
    const callerSnapshot = await firestore.collection('users').doc(context.auth.uid).get();
    const caller = callerSnapshot.data() || {};
    const token = context.auth.token || {};
    const isAdmin = caller.role === 'admin' || token.admin === true ||
      (token.email_verified === true && token.email === 'admin@inevents.com');
    if (!callerSnapshot.exists || !isAdmin) {
      throw new functions.https.HttpsError('permission-denied', 'Admin access is required.');
    }

    let request;
    try {
      request = normalizeAnnouncementRequest(data);
    } catch (error) {
      throw new functions.https.HttpsError('invalid-argument', error.message);
    }

    const announcementId = getAnnouncementId(context.auth.uid, request.idempotencyKey);
    const announcementRef = firestore.collection('announcements').doc(announcementId);
    const duplicate = await firestore.runTransaction(async (transaction) => {
      const existing = await transaction.get(announcementRef);
      if (existing.exists) return true;
      transaction.create(announcementRef, {
        announcementId,
        publishedBy: context.auth.uid,
        audience: request.audience,
        ...(request.audience === 'selected' ? { targetUserIds: request.userIds } : {}),
        title: request.title,
        body: request.body,
        status: 'pending',
        processedCount: 0,
        notificationCount: 0,
        lastRecipientId: null,
        nextUserIndex: 0,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      return false;
    });

    return { announcementId, duplicate, status: duplicate ? 'existing' : 'queued' };
  });

  const processAdminAnnouncement = functions.runWith({ failurePolicy: true })
    .firestore.document('announcements/{announcementId}')
    .onWrite(async (change, context) => {
      const snapshot = change.after;
      if (!snapshot.exists) return;
      const announcement = snapshot.data() || {};
      if (announcement.status !== 'pending') return;

      const announcementRef = snapshot.ref;
      const cursorAtStart = announcement.lastRecipientId || null;
      const selectedIndexAtStart = Number(announcement.nextUserIndex) || 0;
      let recipientSnapshots = [];
      let hasMore = false;
      let nextRecipientId = cursorAtStart;
      let nextSelectedIndex = selectedIndexAtStart;

      if (announcement.audience === 'selected') {
        const targetUserIds = Array.isArray(announcement.targetUserIds) ? announcement.targetUserIds : [];
        const pageIds = targetUserIds.slice(
          selectedIndexAtStart,
          selectedIndexAtStart + ANNOUNCEMENT_BATCH_SIZE,
        );
        if (pageIds.length) {
          recipientSnapshots = await firestore.getAll(
            ...pageIds.map((userId) => firestore.collection('users').doc(userId)),
          );
        }
        nextSelectedIndex = selectedIndexAtStart + pageIds.length;
        if (pageIds.length) nextRecipientId = pageIds[pageIds.length - 1];
        hasMore = nextSelectedIndex < targetUserIds.length;
      } else {
        const roles = announcement.audience === 'clients' ? ['client']
          : announcement.audience === 'artists' ? ['artist']
            : ['client', 'artist'];
        let query = firestore.collection('users')
          .where('role', roles.length === 1 ? '==' : 'in', roles.length === 1 ? roles[0] : roles)
          .orderBy(admin.firestore.FieldPath.documentId())
          .limit(ANNOUNCEMENT_BATCH_SIZE + 1);
        if (cursorAtStart) query = query.startAfter(cursorAtStart);
        const page = await query.get();
        hasMore = page.size > ANNOUNCEMENT_BATCH_SIZE;
        recipientSnapshots = page.docs.slice(0, ANNOUNCEMENT_BATCH_SIZE);
        if (recipientSnapshots.length) {
          nextRecipientId = recipientSnapshots[recipientSnapshots.length - 1].id;
        }
      }

      const recipients = recipientSnapshots.filter((recipient) =>
        recipient.exists && ['client', 'artist'].includes(recipient.data()?.role));
      const createdCount = await mapWithConcurrency(recipients, 10, async (recipient) => {
        const recipientId = recipient.id;
        const notificationId = getAnnouncementNotificationId(context.params.announcementId, recipientId);
        const notificationRef = recipient.ref.collection('notifications').doc(notificationId);
        return firestore.runTransaction(async (transaction) => {
          const existing = await transaction.get(notificationRef);
          if (existing.exists) return 0;
          transaction.create(notificationRef, {
            recipientId,
            notificationId,
            announcementId: context.params.announcementId,
            title: announcement.title,
            body: announcement.body,
            type: 'announcement',
            isRead: false,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            pushDeliveryStatus: 'pending',
          });
          return 1;
        });
      }).then((results) => results.reduce((sum, created) => sum + created, 0));

      await firestore.runTransaction(async (transaction) => {
        const currentSnapshot = await transaction.get(announcementRef);
        const current = currentSnapshot.data() || {};
        if (current.status !== 'pending' ||
            (current.lastRecipientId || null) !== cursorAtStart ||
            (Number(current.nextUserIndex) || 0) !== selectedIndexAtStart) {
          return;
        }
        transaction.update(announcementRef, {
          status: hasMore ? 'pending' : 'completed',
          lastRecipientId: nextRecipientId,
          nextUserIndex: nextSelectedIndex,
          processedCount: admin.firestore.FieldValue.increment(recipientSnapshots.length),
          notificationCount: admin.firestore.FieldValue.increment(createdCount),
          ...(hasMore ? {} : { completedAt: admin.firestore.FieldValue.serverTimestamp() }),
        });
      });
    });

  const deliverUserNotificationPush = functions.runWith({ failurePolicy: true })
    .firestore.document('users/{userId}/notifications/{notificationId}')
    .onCreate(async (snapshot, context) => {
      const notification = snapshot.data() || {};
      if (!['announcement', 'message', 'service_status'].includes(notification.type)) return;

      const notificationRef = snapshot.ref;
      const userRef = snapshot.ref.parent.parent;
      if (!userRef || notification.recipientId !== context.params.userId) {
        throw new Error('Notification recipient path is invalid.');
      }
      if (notification.type === 'message') {
        if (typeof notification.messageId !== 'string' ||
            typeof notification.senderId !== 'string') {
          await notificationRef.update({ pushDeliveryStatus: 'invalid_event' });
          return;
        }
        const messageSnapshot = await firestore.collection('messages')
          .doc(notification.messageId)
          .get();
        const message = messageSnapshot.data() || {};
        if (!messageSnapshot.exists ||
            message.receiverId !== context.params.userId ||
            message.senderId !== notification.senderId) {
          await notificationRef.update({ pushDeliveryStatus: 'invalid_event' });
          return;
        }
      }
      if (notification.type === 'service_status') {
        const recipientSnapshot = await userRef.get();
        if (notification.artistId !== context.params.userId ||
            notification.recipientId !== context.params.userId ||
            typeof notification.serviceId !== 'string' ||
            !/^[A-Za-z0-9_-]{1,128}$/.test(notification.serviceId) ||
            !['service', 'ticket'].includes(notification.itemType) ||
        !['approved', 'rejected'].includes(notification.status) ||
            recipientSnapshot.data()?.role !== 'artist') {
          await notificationRef.update({ pushDeliveryStatus: 'invalid_event' });
          return;
        }
      }
      const tokenRef = userRef.collection('private').doc('pushToken');
      const claim = await firestore.runTransaction(async (transaction) => {
        const currentSnapshot = await transaction.get(notificationRef);
        const current = currentSnapshot.data() || {};
        if (!currentSnapshot.exists || TERMINAL_PUSH_STATUSES.has(current.pushDeliveryStatus)) return 'done';
        const claimedAt = current.pushClaimedAt?.toMillis?.() || 0;
        if (current.pushDeliveryStatus === 'sending' && Date.now() - claimedAt < 5 * 60 * 1000) {
          return 'busy';
        }
        transaction.update(notificationRef, {
          pushDeliveryStatus: 'sending',
          pushClaimedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        return 'claimed';
      });
      if (claim === 'done') return;
      if (claim === 'busy') throw new Error('Notification push delivery is already in progress.');

      let expoPushToken;
      try {
        expoPushToken = await pushServices.getOrMigrateExpoPushToken(firestore, userRef);
        if (typeof expoPushToken !== 'string' ||
            !/^(Exponent|Expo)PushToken\[[^\]]+\]$/.test(expoPushToken)) {
          await notificationRef.update({
            pushDeliveryStatus: 'no_valid_token',
            pushClaimedAt: admin.firestore.FieldValue.delete(),
          });
          return;
        }

        const [ticket] = await pushServices.sendExpoPushNotification(expoPushToken, {
          title: notification.title,
          body: notification.body,
          data: {
            type: notification.type,
            ...(notification.announcementId ? { announcementId: notification.announcementId } : {}),
            ...(notification.messageId ? {
              messageId: notification.messageId,
              senderId: notification.senderId,
            } : {}),
            ...(notification.serviceId ? {
              serviceId: notification.serviceId,
              itemType: notification.itemType,
              status: notification.status,
              artistId: notification.artistId,
            } : {}),
            notificationId: context.params.notificationId,
            recipientId: context.params.userId,
          },
        });
        try {
          await pushServices.saveExpoPushReceipt({
            firestore,
            ticket,
            recipientId: context.params.userId,
            notificationId: context.params.notificationId,
            expoPushToken,
          });
        } catch (receiptError) {
          console.error('Failed to persist Expo receipt reference for notification', {
            notificationId: context.params.notificationId,
            errorCode: receiptError?.code || 'unknown',
          });
        }
        await notificationRef.update({
          pushDeliveryStatus: 'accepted',
          pushAcceptedAt: admin.firestore.FieldValue.serverTimestamp(),
          pushClaimedAt: admin.firestore.FieldValue.delete(),
        });
      } catch (error) {
        if (error?.expoErrorCode === 'DeviceNotRegistered' && expoPushToken) {
          await firestore.runTransaction(async (transaction) => {
            const tokenSnapshot = await transaction.get(tokenRef);
            if (tokenSnapshot.exists && tokenSnapshot.data()?.token === expoPushToken) {
              transaction.delete(tokenRef);
            }
            transaction.update(notificationRef, {
              pushDeliveryStatus: 'no_valid_token',
              pushClaimedAt: admin.firestore.FieldValue.delete(),
            });
          });
          return;
        }

        await notificationRef.update({
          pushDeliveryStatus: 'failed',
          pushClaimedAt: admin.firestore.FieldValue.delete(),
        });
        throw error;
      }
    });

  return { publishAdminAnnouncement, processAdminAnnouncement, deliverUserNotificationPush };
};

module.exports = {
  createAdminAnnouncementFunctions,
  getAnnouncementId,
  getAnnouncementNotificationId,
  normalizeAnnouncementRequest,
};
