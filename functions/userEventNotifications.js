const crypto = require('crypto');
const { FieldValue } = require('firebase-admin/firestore');

const isDocumentId = (value) =>
  typeof value === 'string' && value.length > 0 && value.length <= 128 && !value.includes('/');

function getMessageNotificationEvent(message, messageId) {
  if (!isDocumentId(messageId) || !isDocumentId(message?.senderId) ||
      !isDocumentId(message?.receiverId) || message.senderId === message.receiverId) {
    return null;
  }

  return {
    messageId,
    senderId: message.senderId,
    recipientId: message.receiverId,
    title: 'New message',
    body: 'You received a new message.',
  };
}

function getUserEventNotificationId(eventType, sourceId, recipientId) {
  return crypto.createHash('sha256')
    .update(`${eventType}:${sourceId}:${recipientId}`)
    .digest('hex');
}

function createUserEventNotificationFunctions(functions, admin) {
  const firestore = admin.firestore();

  const notifyMessageRecipient = functions
    .region('europe-west1')
    .runWith({ failurePolicy: true })
    .firestore.document('messages/{messageId}')
    .onCreate(async (snapshot, context) => {
      const event = getMessageNotificationEvent(
        snapshot.data() || {},
        context.params.messageId,
      );
      if (!event) return;

      const recipientRef = firestore.collection('users').doc(event.recipientId);
      const recipientSnapshot = await recipientRef.get();
      const recipient = recipientSnapshot.data() || {};
      if (!recipientSnapshot.exists || !['client', 'artist'].includes(recipient.role)) return;

      const notificationId = getUserEventNotificationId(
        'message',
        event.messageId,
        event.recipientId,
      );
      const notificationRef = recipientRef.collection('notifications').doc(notificationId);
      await firestore.runTransaction(async (transaction) => {
        const existing = await transaction.get(notificationRef);
        if (existing.exists) return;
        transaction.create(notificationRef, {
          recipientId: event.recipientId,
          notificationId,
          messageId: event.messageId,
          senderId: event.senderId,
          title: event.title,
          body: event.body,
          type: 'message',
          isRead: false,
          createdAt: FieldValue.serverTimestamp(),
          pushDeliveryStatus: 'pending',
        });
      });
    });

  return { notifyMessageRecipient };
}

module.exports = {
  createUserEventNotificationFunctions,
  getMessageNotificationEvent,
  getUserEventNotificationId,
};
