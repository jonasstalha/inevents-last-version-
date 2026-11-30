const crypto = require('crypto');

const isDocumentId = (value) =>
  typeof value === 'string' && value.length > 0 && value.length <= 128 && !value.includes('/');

function getServiceModerationNotificationEvent(itemType, decision) {
  if (!['service', 'ticket'].includes(itemType) || !['approve', 'remove'].includes(decision)) return null;
  const isTicket = itemType === 'ticket';
  const isApproval = decision === 'approve';
  return {
    type: 'service_status',
    status: isApproval ? 'approved' : 'rejected',
    itemType,
    title: isApproval
      ? (isTicket ? 'Ticket approved' : 'Service approved')
      : (isTicket ? 'Ticket removed' : 'Service removed'),
    body: isApproval
      ? (isTicket ? 'Your ticket listing has been approved.' : 'Your service listing has been approved.')
      : (isTicket ? 'Your ticket listing was removed by an administrator.' : 'Your service listing was removed by an administrator.'),
  };
}

function getModerationNotificationId(sourcePath, status, version, artistId) {
  return crypto.createHash('sha256')
    .update(`${sourcePath}:${status}:${version}:${artistId}`)
    .digest('hex');
}

function hasAdminAccess(user, claims) {
  return user?.role === 'admin' || claims?.admin === true ||
    (claims?.email_verified === true && claims?.email === 'admin@inevents.com');
}

function normalizeModerationRequest(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).some((key) =>
        !['serviceId', 'artistId', 'itemType', 'decision'].includes(key))) {
    return null;
  }
  const { serviceId, artistId, itemType, decision } = data;
  if (!isDocumentId(serviceId) || !getServiceModerationNotificationEvent(itemType, decision) ||
      (artistId !== undefined && !isDocumentId(artistId))) {
    return null;
  }
  return { serviceId, artistId, itemType, decision };
}

function createServiceModerationFunctions(functions, admin) {
  const firestore = admin.firestore();

  const moderateMarketplaceListing = functions
    .region('europe-west1')
    .https.onCall(async (data, context) => {
      if (!context.auth?.uid) {
        throw new functions.https.HttpsError('unauthenticated', 'Sign-in is required.');
      }

      const callerSnapshot = await firestore.collection('users').doc(context.auth.uid).get();
      const caller = callerSnapshot.data() || {};
      const token = context.auth.token || {};
      if (!callerSnapshot.exists || !hasAdminAccess(caller, token)) {
        throw new functions.https.HttpsError('permission-denied', 'Admin access is required.');
      }

      const request = normalizeModerationRequest(data);
      if (!request) {
        throw new functions.https.HttpsError('invalid-argument', 'Invalid listing moderation request.');
      }
      const { serviceId, artistId, itemType, decision } = request;
      const event = getServiceModerationNotificationEvent(itemType, decision);

      const collectionName = itemType === 'ticket' ? 'tickets' : 'services';
      const topLevelRef = firestore.collection(collectionName).doc(serviceId);
      const topLevelSnapshot = await topLevelRef.get();
      let listingRef = topLevelRef;
      let listingData = topLevelSnapshot.data() || {};

      if (!topLevelSnapshot.exists) {
        if (!artistId) {
          throw new functions.https.HttpsError(
            'failed-precondition',
            'The listing owner is required to moderate a nested listing.',
          );
        }
        listingRef = firestore.collection('users').doc(artistId)
          .collection(collectionName).doc(serviceId);
        const nestedSnapshot = await listingRef.get();
        if (!nestedSnapshot.exists) {
          throw new functions.https.HttpsError('not-found', 'Listing not found.');
        }
        listingData = nestedSnapshot.data() || {};
      }

      const storedArtistId = [listingData.artistId, listingData.userId]
        .find(isDocumentId);
      const resolvedArtistId = storedArtistId || artistId;
      if (artistId && storedArtistId && artistId !== storedArtistId) {
        throw new functions.https.HttpsError('permission-denied', 'Listing owner does not match the request.');
      }

      const artistSnapshot = resolvedArtistId
        ? await firestore.collection('users').doc(resolvedArtistId).get()
        : null;
      const canNotifyArtist = Boolean(
        artistSnapshot?.exists && artistSnapshot.data()?.role === 'artist',
      );

      const notificationId = getModerationNotificationId(
        `${itemType}:${serviceId}`,
        event.status,
        'listing',
        resolvedArtistId || 'unknown-owner',
      );
      const notificationRef = canNotifyArtist
        ? artistSnapshot.ref.collection('notifications').doc(notificationId)
        : null;

      const result = await firestore.runTransaction(async (transaction) => {
        const currentListingSnapshot = await transaction.get(listingRef);
        if (!currentListingSnapshot.exists) {
          throw new functions.https.HttpsError('not-found', 'Listing no longer exists.');
        }
        const currentListing = currentListingSnapshot.data() || {};
        if (decision === 'approve' && currentListing.status === event.status) {
          return { changed: false, notificationCreated: false };
        }

        const currentArtistId = [currentListing.artistId, currentListing.userId].find(isDocumentId);
        if (currentArtistId && resolvedArtistId && currentArtistId !== resolvedArtistId) {
          throw new functions.https.HttpsError('permission-denied', 'Listing owner changed during approval.');
        }
        const notificationSnapshot = notificationRef
          ? await transaction.get(notificationRef)
          : null;
        if (decision === 'approve') {
          transaction.update(listingRef, {
            status: event.status,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });
        } else {
          transaction.delete(listingRef);
        }
        if (notificationRef && !notificationSnapshot.exists) {
          transaction.create(notificationRef, {
            recipientId: resolvedArtistId,
            notificationId,
            artistId: resolvedArtistId,
            serviceId,
            itemType,
            status: event.status,
            title: event.title,
            body: event.body,
            type: event.type,
            isRead: false,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            pushDeliveryStatus: 'pending',
          });
        }
        return {
          changed: true,
          notificationCreated: Boolean(notificationRef && !notificationSnapshot.exists),
        };
      });

      return {
        ...result,
        notificationAvailable: canNotifyArtist,
        notificationId: notificationRef ? notificationId : '',
      };
    });

  return { moderateMarketplaceListing };
}

module.exports = {
  createServiceModerationFunctions,
  hasAdminAccess,
  getModerationNotificationId,
  getServiceModerationNotificationEvent,
  normalizeModerationRequest,
};
