const functions = require('firebase-functions');
const admin = require('firebase-admin');
const nodemailer = require('nodemailer');
const https = require('https');
const crypto = require('crypto');
const { FieldValue, Timestamp, FieldPath } = require('firebase-admin/firestore');
const {
  getAdminOrderNotificationEvent,
  getAdminSaleNotificationEvent,
  getAdminCustomerNotificationEvent,
  getAdminServiceNotificationEvent,
  getAdminNotificationId,
} = require('./adminNotification');
const { getOrderNotificationEvent, getOrderNotificationId } = require('./orderNotification');
const { createAdminAnnouncementFunctions } = require('./announcementNotifications');
const { createUserEventNotificationFunctions } = require('./userEventNotifications');
const { createServiceModerationFunctions, hasAdminAccess } = require('./serviceModeration');
admin.initializeApp();

Object.assign(exports, require('./marketplaceSearch')(functions, admin));
Object.assign(exports, require('./legacyServiceThumbnails').createLegacyServiceThumbnailMigration(functions, admin));

const deleteMatchingDocuments = async (firestore, collectionName, fieldName, value) => {
  const snapshot = await firestore.collection(collectionName).where(fieldName, '==', value).get();
  if (snapshot.empty) return;

  let batch = firestore.batch();
  let batchSize = 0;
  for (const document of snapshot.docs) {
    batch.delete(document.ref);
    batchSize += 1;
    if (batchSize === 400) {
      await batch.commit();
      batch = firestore.batch();
      batchSize = 0;
    }
  }
  if (batchSize > 0) await batch.commit();
};

const deleteMatchingDocumentsForFields = async (firestore, collectionName, fields, value) => {
  const documentIds = new Set();
  for (const fieldName of fields) {
    const snapshot = await firestore.collection(collectionName).where(fieldName, '==', value).get();
    snapshot.docs.forEach((document) => documentIds.add(document.id));
  }

  if (documentIds.size === 0) return;
  let batch = firestore.batch();
  let batchSize = 0;
  for (const documentId of documentIds) {
    batch.delete(firestore.doc(`${collectionName}/${documentId}`));
    batchSize += 1;
    if (batchSize === 400) {
      await batch.commit();
      batch = firestore.batch();
      batchSize = 0;
    }
  }
  if (batchSize > 0) await batch.commit();
};

exports.deleteAccount = functions
  .runWith({ invoker: 'public' })
  .https.onRequest(async (req, res) => {
  if (req.method !== 'POST') return res.status(405).send('Method Not Allowed');

  const authorization = req.headers.authorization || req.headers.Authorization || '';
  const tokenMatch = String(authorization).match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) {
    return res.status(401).json({
      error: 'Missing authorization token',
      code: 'account-delete-authenticate',
    });
  }

  let decodedToken;
  try {
    decodedToken = await admin.auth().verifyIdToken(tokenMatch[1].trim());
  } catch (error) {
    console.error('Account deletion token verification failed:', error);
    return res.status(401).json({
      error: 'Invalid or expired authorization token',
      code: 'account-delete-authenticate',
      cause: error?.code || 'auth/invalid-id-token',
    });
  }

  const userId = decodedToken.uid;
  try {
    const firestore = admin.firestore();
    const cleanupResults = await Promise.allSettled([
      firestore.recursiveDelete(firestore.doc(`users/${userId}`)),
      firestore.doc(`userStatistics/${userId}`).delete(),
      deleteMatchingDocuments(firestore, 'services', 'artistId', userId),
      deleteMatchingDocuments(firestore, 'tickets', 'artistId', userId),
      deleteMatchingDocumentsForFields(firestore, 'orders', ['artistId', 'clientId'], userId),
      deleteMatchingDocumentsForFields(firestore, 'customOrders', ['artistId', 'clientId'], userId),
      deleteMatchingDocumentsForFields(firestore, 'incomingCustomOrders', ['artistId', 'clientId'], userId),
    ]);

    const cleanupWarnings = cleanupResults
      .filter((result) => result.status === 'rejected')
      .map((result) => result.reason?.code || result.reason?.message || 'unknown-cleanup-error');
    if (cleanupWarnings.length > 0) {
      console.error('Account cleanup completed with warnings:', cleanupWarnings);
    }

    try {
      await admin.auth().deleteUser(userId);
    } catch (authError) {
      if (authError?.code !== 'auth/user-not-found') throw authError;
    }

    return res.status(200).json({
      success: true,
      cleanupWarnings: cleanupWarnings.length > 0 ? cleanupWarnings : undefined,
    });
  } catch (error) {
    console.error('Account deletion error:', error);
    return res.status(500).json({
      error: 'Unable to delete account',
      code: 'account-delete-delete-auth-user',
      cause: error?.code || 'unknown',
    });
  }
  });

const toCouponDate = (value) => {
  let millis = NaN;
  if (typeof value === 'number') {
    millis = value;
  } else if (typeof value === 'string') {
    millis = Date.parse(value);
  } else if (value && typeof value === 'object') {
    // Firestore Timestamps lose their class when they pass through a callable.
    millis = Number(value.seconds ?? value._seconds) * 1000 +
      Math.floor(Number(value.nanoseconds ?? value._nanoseconds ?? 0) / 1e6);
  }
  const date = new Date(millis);
  return Number.isNaN(date.getTime()) ? null : date;
};

const normalizeAdminCoupon = (coupon) => {
  const reject = (message) => {
    throw new functions.https.HttpsError('invalid-argument', message);
  };
  if (!coupon || typeof coupon !== 'object' || Array.isArray(coupon)) reject('Coupon details are required.');

  const code = typeof coupon.code === 'string' ? coupon.code.trim().toUpperCase() : '';
  if (!/^[\p{L}\p{N}_-]{2,40}$/u.test(code)) reject('Coupon code is invalid.');
  if (coupon.artistId !== undefined && coupon.artistId !== 'admin') {
    reject('Only admin coupons may be managed here.');
  }

  const { serviceId, discountType, discountValue, maxUses } = coupon;
  if (typeof serviceId !== 'string' || !serviceId || serviceId.length > 128 || serviceId.includes('/')) {
    reject('Coupon service is invalid.');
  }
  if (!['percentage', 'fixed'].includes(discountType)) reject('Coupon discount type is invalid.');
  if (!Number.isFinite(discountValue) || discountValue <= 0 ||
      discountValue > (discountType === 'percentage' ? 100 : 1000000)) {
    reject('Coupon discount is invalid.');
  }
  if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 999999) reject('Coupon usage limit is invalid.');
  const minOrderValue = coupon.minOrderValue ?? 0;
  if (!Number.isFinite(minOrderValue) || minOrderValue < 0) reject('Coupon minimum order is invalid.');
  const expiryDate = toCouponDate(coupon.expiryDate);
  if (!expiryDate || expiryDate.getTime() <= Date.now()) reject('Coupon expiration must be in the future.');

  const text = (value, maxLength) => (typeof value === 'string' ? value.trim().slice(0, maxLength) : '');
  return {
    code,
    serviceId,
    serviceName: serviceId === 'all' ? 'All Services' : text(coupon.serviceName, 200),
    discountType,
    discountValue,
    maxUses,
    minOrderValue,
    description: text(coupon.description, 500),
    expiryDate: Timestamp.fromDate(expiryDate),
  };
};

// Creates, pauses/resumes and deletes the platform's own coupons (artistId "admin").
exports.manageAdminCoupon = functions
  .region('europe-west1')
  .https.onCall(async (data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign-in is required.');
    }
    const firestore = admin.firestore();
    const callerSnapshot = await firestore.collection('users').doc(context.auth.uid).get();
    if (!callerSnapshot.exists || !hasAdminAccess(callerSnapshot.data(), context.auth.token || {})) {
      throw new functions.https.HttpsError('permission-denied', 'Admin access is required.');
    }

    const coupons = firestore.collection('coupons');
    const action = data?.action;

    if (action === 'create') {
      const coupon = normalizeAdminCoupon(data.coupon);
      const couponRef = coupons.doc();
      await firestore.runTransaction(async (transaction) => {
        // Usage is recorded by code alone, so codes must be unique across artists too.
        const duplicate = await transaction.get(coupons.where('code', '==', coupon.code).limit(1));
        if (!duplicate.empty) {
          throw new functions.https.HttpsError('already-exists', 'A coupon with this code already exists.');
        }
        transaction.create(couponRef, {
          ...coupon,
          artistId: 'admin',
          artistName: 'Admin',
          currentUses: 0,
          isActive: true,
          createdAt: FieldValue.serverTimestamp(),
          createdBy: context.auth.uid,
        });
      });
      return { success: true, couponId: couponRef.id };
    }

    if (action !== 'update' && action !== 'delete') {
      throw new functions.https.HttpsError('invalid-argument', 'Unsupported coupon action.');
    }
    const couponId = data.couponId;
    if (typeof couponId !== 'string' || !couponId || couponId.length > 128 || couponId.includes('/')) {
      throw new functions.https.HttpsError('invalid-argument', 'A valid coupon ID is required.');
    }
    if (action === 'update' && typeof data.isActive !== 'boolean') {
      throw new functions.https.HttpsError('invalid-argument', 'Coupon status must be true or false.');
    }

    const couponRef = coupons.doc(couponId);
    await firestore.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(couponRef);
      if (!snapshot.exists) {
        throw new functions.https.HttpsError('not-found', 'Coupon not found.');
      }
      if (snapshot.data()?.artistId !== 'admin') {
        throw new functions.https.HttpsError('permission-denied', 'Only admin coupons may be managed here.');
      }
      if (action === 'delete') {
        transaction.delete(couponRef);
      } else {
        transaction.update(couponRef, {
          isActive: data.isActive,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    });
    return { success: true, couponId };
  });

// Copies each artist's service to the top-level "services" list used by the admin panel.
exports.syncAdminServiceMirror = functions
  .region('europe-west1')
  .runWith({ failurePolicy: true })
  .firestore.document('users/{artistId}/services/{serviceId}')
  .onWrite(async (_change, context) => {
    const { artistId, serviceId } = context.params;
    const firestore = admin.firestore();
    const sourceRef = firestore.doc(`users/${artistId}/services/${serviceId}`);
    const mirrorRef = firestore.doc(`services/${serviceId}`);

    await firestore.runTransaction(async (transaction) => {
      // Events can arrive late or out of order, so always copy the current source.
      const [source, mirror] = await transaction.getAll(sourceRef, mirrorRef);
      const existing = mirror.data();
      const ownsMirror = existing?.sourceNestedPath === sourceRef.path;

      if (!source.exists) {
        if (ownsMirror) transaction.delete(mirrorRef);
        return;
      }
      const isOwnLegacyCopy = mirror.exists && !existing.sourceNestedPath &&
        (existing.artistId || existing.userId) === artistId;
      if (mirror.exists && !ownsMirror && !isOwnLegacyCopy) {
        console.warn('Service mirror skipped: the top-level ID belongs to another listing', serviceId);
        return;
      }

      const service = source.data();
      transaction.set(mirrorRef, {
        ...service,
        id: serviceId,
        artistId,
        userId: artistId,
        // The admin list sorts by createdAt and would hide services without it.
        createdAt: service.createdAt ?? source.createTime,
        sourceNestedPath: sourceRef.path,
        mirroredAt: FieldValue.serverTimestamp(),
      }, { merge: isOwnLegacyCopy });
    });
  });

exports.deleteAdminUser = functions
  .region('europe-west1')
  .https.onCall(async (data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign-in is required.');
    }
    const firestore = admin.firestore();
    const callerSnapshot = await firestore.collection('users').doc(context.auth.uid).get();
    const caller = callerSnapshot.data() || {};
    const verifiedAdminEmail = context.auth.token?.email_verified === true &&
      context.auth.token?.email === 'admin@inevents.com';
    if (!callerSnapshot.exists ||
        (caller.role !== 'admin' &&
         context.auth.token?.admin !== true &&
         !verifiedAdminEmail)) {
      throw new functions.https.HttpsError('permission-denied', 'Admin access is required.');
    }
    const userId = data?.userId;
    if (typeof userId !== 'string' || !userId || userId.length > 128 || userId.includes('/')) {
      throw new functions.https.HttpsError('invalid-argument', 'A valid user ID is required.');
    }
    if (userId === context.auth.uid) {
      throw new functions.https.HttpsError('failed-precondition', 'Use account settings to delete the signed-in admin account.');
    }

    const targetSnapshot = await firestore.collection('users').doc(userId).get();
    if (!targetSnapshot.exists) {
      throw new functions.https.HttpsError('not-found', 'User not found.');
    }

    await Promise.allSettled([
      firestore.recursiveDelete(firestore.doc(`users/${userId}`)),
      firestore.doc(`userStatistics/${userId}`).delete(),
      deleteMatchingDocuments(firestore, 'services', 'artistId', userId),
      deleteMatchingDocuments(firestore, 'tickets', 'artistId', userId),
      deleteMatchingDocumentsForFields(firestore, 'orders', ['artistId', 'clientId'], userId),
      deleteMatchingDocumentsForFields(firestore, 'customOrders', ['artistId', 'clientId'], userId),
      deleteMatchingDocumentsForFields(firestore, 'incomingCustomOrders', ['artistId', 'clientId'], userId),
    ]);

    try {
      await admin.auth().deleteUser(userId);
    } catch (error) {
      if (error?.code !== 'auth/user-not-found') throw error;
    }
    return { success: true };
  });

const projectId =
  process.env.GCLOUD_PROJECT ||
  (() => {
    try {
      const cfg = process.env.FIREBASE_CONFIG
        ? JSON.parse(process.env.FIREBASE_CONFIG)
        : null;
      return cfg?.projectId;
    } catch {
      return undefined;
    }
  })();
const defaultFunctionServiceAccount = projectId
  ? `${projectId}@appspot.gserviceaccount.com`
  : undefined;

// Single mailbox used to send and receive all platform email (hosted by Hostinger).
// SMTP_PASS must hold the password of this mailbox.
const CONTACT_EMAIL = 'contact@inevent.ma';
const SMTP_HOST = 'smtp.hostinger.com';
const SMTP_PORT = 465;

// Sends admin-authored email using the configured SMTP account.
exports.sendEmail = functions
  .runWith({
    secrets: ['SMTP_PASS'],
    ...(defaultFunctionServiceAccount ? { serviceAccount: defaultFunctionServiceAccount } : {}),
  })
  .https.onRequest(async (req, res) => {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

    const authorization = req.headers.authorization || '';
    const tokenMatch = String(authorization).match(/^Bearer\s+(.+)$/i);
    if (!tokenMatch) return res.status(401).json({ error: 'Missing Firebase ID token' });

    let decodedToken;
    try {
      decodedToken = await admin.auth().verifyIdToken(tokenMatch[1].trim(), true);
    } catch (error) {
      console.warn('Admin email request token verification failed:', error?.code || 'unknown');
      return res.status(401).json({ error: 'Invalid or expired Firebase ID token' });
    }

    try {
      const firestore = admin.firestore();
      const callerSnapshot = await firestore.collection('users').doc(decodedToken.uid).get();
      const caller = callerSnapshot.exists ? callerSnapshot.data() || {} : {};
      const verifiedAdminEmail = decodedToken.email_verified === true &&
        decodedToken.email === 'admin@inevents.com';
      if (!callerSnapshot.exists ||
          (caller.role !== 'admin' && decodedToken.admin !== true && !verifiedAdminEmail)) {
        return res.status(403).json({ error: 'Only admins may send email' });
      }

      const userId = req.body?.userId;
      if (typeof userId !== 'string' || !userId.trim() || userId.includes('/')) {
        return res.status(400).json({ error: 'A valid recipient user ID is required' });
      }

      const recipientSnapshot = await firestore.collection('users').doc(userId.trim()).get();
      if (!recipientSnapshot.exists) {
        return res.status(404).json({ error: 'Email recipient not found' });
      }
      const recipient = recipientSnapshot.data() || {};
      const to = recipient.email || recipient.emailAddress;
      const name = recipient.name || recipient.displayName || recipient.fullName || 'there';
      if (typeof to !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
        return res.status(409).json({ error: 'Recipient has no valid email address' });
      }

      const smtpPass = process.env.SMTP_PASS;
      if (!smtpPass) {
        console.error('Admin email delivery is not configured: the SMTP_PASS secret is missing');
        return res.status(503).json({ error: 'Email delivery is not configured', code: 'smtp_not_configured' });
      }

      const transporter = nodemailer.createTransport({
        host: SMTP_HOST,
        port: SMTP_PORT,
        secure: true,
        auth: { user: CONTACT_EMAIL, pass: smtpPass },
      });
      await transporter.sendMail({
        from: { name: 'inEvent', address: CONTACT_EMAIL },
        replyTo: CONTACT_EMAIL,
        to,
        subject: 'Message from inEvent',
        text: `Hello ${name},\n\nYou have a new message from the inEvent admin team.`,
      });
      return res.status(200).json({ success: true });
    } catch (error) {
      console.error('Admin email delivery failed:', error);
      return res.status(502).json({ error: 'Failed to send email', code: error?.code || 'smtp_delivery_failed' });
    }
  });

// Sends Firebase verification links through the configured SMTP provider.
exports.sendVerificationEmail = functions
  .runWith({
    secrets: ['SMTP_PASS'],
  })
  .https.onRequest(async (req, res) => {
    if (req.method !== 'POST') return res.status(405).send('Method Not Allowed');

    try {
      const authorization = req.headers.authorization || '';
      if (!authorization.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Missing authorization token' });
      }

      const decodedToken = await admin.auth().verifyIdToken(authorization.slice(7));
      const email = decodedToken.email;
      if (!email || email.toLowerCase() !== String(req.body?.email || '').toLowerCase()) {
        return res.status(403).json({ error: 'Email does not match authenticated user' });
      }

      const transporter = nodemailer.createTransport({
        host: SMTP_HOST,
        port: SMTP_PORT,
        secure: true,
        auth: { user: CONTACT_EMAIL, pass: process.env.SMTP_PASS },
      });
      const verificationLink = await admin.auth().generateEmailVerificationLink(email);

      await transporter.sendMail({
        from: { name: 'inEvent', address: CONTACT_EMAIL },
        replyTo: CONTACT_EMAIL,
        to: email,
        subject: 'Verify your inEvent email address',
        text: `Verify your inEvent email address by opening this link:\n\n${verificationLink}`,
        html: `<p>Verify your inEvent email address:</p><p><a href="${verificationLink}">Verify email address</a></p>`,
      });

      return res.status(200).json({ success: true });
    } catch (error) {
      console.error('Verification email error:', error);
      return res.status(500).json({ error: 'Unable to send verification email' });
    }
  });

// WhatsApp verification sender function
// Requires environment variables: WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ACCESS_TOKEN
exports.sendWhatsAppVerification = functions
  .runWith({
    secrets: ['WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_ACCESS_TOKEN'],
  })
  .https.onRequest(async (req, res) => {
    if (req.method !== 'POST') return res.status(405).send('Method Not Allowed');

    const { phoneNumber, code } = req.body;
    if (!phoneNumber || !code) {
      return res.status(400).json({ error: 'Missing phoneNumber or code' });
    }

    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;

    if (!phoneNumberId || !accessToken) {
      return res.status(500).json({ error: 'WhatsApp API not configured' });
    }

    const message = {
      messaging_product: 'whatsapp',
      to: phoneNumber.replace(/[^0-9]/g, ''),
      type: 'text',
      text: { body: `Your inEvent verification code is: ${code}` },
    };

    try {
      const result = await new Promise((resolve, reject) => {
        const req = https.request(
          `https://graph.facebook.com/v25.0/${phoneNumberId}/messages`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
          },
          (response) => {
            let body = '';
            response.on('data', (chunk) => { body += chunk; });
            response.on('end', () => {
              if (response.statusCode >= 200 && response.statusCode < 300) {
                resolve(JSON.parse(body));
              } else {
                reject(new Error(`WhatsApp API ${response.statusCode}: ${body}`));
              }
            });
          },
        );
        req.on('error', reject);
        req.write(JSON.stringify(message));
        req.end();
      });
      res.status(200).json({ success: true, result });
    } catch (e) {
      res.status(500).json({ error: e.toString() });
    }
  });

const sendExpoPushNotification = async (expoPushToken, notification) => {
  const expoPayload = JSON.stringify({
    to: expoPushToken,
    sound: 'default',
    title: notification.title,
    body: notification.body,
    data: notification.data,
    priority: 'high',
  });

  const responseBody = await new Promise((resolve, reject) => {
    const request = https.request(
      'https://exp.host/--/api/v2/push/send',
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(expoPayload),
        },
      },
      (response) => {
        let responseBody = '';
        response.on('data', (chunk) => { responseBody += chunk; });
        response.on('end', () => {
          if (response.statusCode >= 200 && response.statusCode < 300) {
            resolve(responseBody);
            return;
          }
          reject(new Error(`Expo push failed: ${response.statusCode} ${responseBody}`));
        });
      },
    );
    request.on('error', reject);
    request.write(expoPayload);
    request.end();
  });

  let result;
  try {
    result = JSON.parse(responseBody);
  } catch {
    throw new Error('Expo Push API returned an invalid response');
  }
  const tickets = Array.isArray(result?.data) ? result.data : [result?.data];
  if (!tickets.length || tickets.some((ticket) => ticket?.status !== 'ok')) {
    const rejectedTicket = tickets.find((ticket) => ticket?.status !== 'ok');
    const error = new Error(`Expo Push API rejected notification: ${rejectedTicket?.details?.error || 'unknown error'}`);
    error.expoErrorCode = rejectedTicket?.details?.error;
    throw error;
  }
  return tickets;
};

const saveExpoPushReceipt = async ({
  firestore,
  ticket,
  recipientId,
  notificationId,
  expoPushToken,
}) => {
  if (typeof ticket?.id !== 'string' || !ticket.id) return;

  await firestore.collection('pushNotificationReceipts').doc(ticket.id).set({
    recipientId,
    notificationId,
    tokenHash: crypto.createHash('sha256').update(expoPushToken).digest('hex'),
    status: 'pending',
    createdAt: FieldValue.serverTimestamp(),
    nextCheckAt: Timestamp.fromMillis(Date.now() + 15 * 60 * 1000),
  });
};

const getOrMigrateExpoPushToken = async (firestore, userRef) => {
  const tokenRef = userRef.collection('private').doc('pushToken');
  return firestore.runTransaction(async (transaction) => {
    const [userSnapshot, tokenSnapshot] = await Promise.all([
      transaction.get(userRef),
      transaction.get(tokenRef),
    ]);
    if (!userSnapshot.exists) return undefined;

    const userData = userSnapshot.data() || {};
    const privateToken = tokenSnapshot.data()?.token;
    const legacyToken = userData.expoPushToken;
    const validPrivateToken = typeof privateToken === 'string' &&
      /^(Exponent|Expo)PushToken\[[^\]]+\]$/.test(privateToken);
    const validLegacyToken = typeof legacyToken === 'string' &&
      /^(Exponent|Expo)PushToken\[[^\]]+\]$/.test(legacyToken);

    if (validPrivateToken) {
      if (Object.prototype.hasOwnProperty.call(userData, 'expoPushToken')) {
        transaction.update(userRef, {
          expoPushToken: FieldValue.delete(),
          pushTokenUpdatedAt: FieldValue.delete(),
        });
      }
      return privateToken;
    }

    if (validLegacyToken) {
      transaction.set(tokenRef, {
        token: legacyToken,
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else if (tokenSnapshot.exists) {
      transaction.delete(tokenRef);
    }

    if (Object.prototype.hasOwnProperty.call(userData, 'expoPushToken')) {
      transaction.update(userRef, {
        expoPushToken: FieldValue.delete(),
        pushTokenUpdatedAt: FieldValue.delete(),
      });
    }
    return validLegacyToken ? legacyToken : undefined;
  });
};

Object.assign(exports, createAdminAnnouncementFunctions(functions, admin, {
  getOrMigrateExpoPushToken,
  saveExpoPushReceipt,
  sendExpoPushNotification,
}));
Object.assign(exports, createUserEventNotificationFunctions(functions, admin));
Object.assign(exports, createServiceModerationFunctions(functions, admin));

const getExpoPushReceipts = async (ticketIds) => {
  const payload = JSON.stringify({ ids: ticketIds });
  const responseBody = await new Promise((resolve, reject) => {
    const request = https.request(
      'https://exp.host/--/api/v2/push/getReceipts',
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        },
      },
      (response) => {
        let body = '';
        response.on('data', (chunk) => { body += chunk; });
        response.on('end', () => {
          if (response.statusCode >= 200 && response.statusCode < 300) {
            resolve(body);
            return;
          }
          reject(new Error(`Expo receipt lookup failed with status ${response.statusCode}`));
        });
      },
    );
    request.on('error', reject);
    request.write(payload);
    request.end();
  });

  let result;
  try {
    result = JSON.parse(responseBody);
  } catch {
    throw new Error('Expo Push API returned an invalid receipt response');
  }
  if (!result?.data || typeof result.data !== 'object') {
    throw new Error('Expo Push API returned no receipt data');
  }
  return result.data;
};

const deliverOrderNotification = async ({
  firestore,
  orderId,
  order,
  orderType,
  event,
}) => {
  const notificationId = getOrderNotificationId(orderId, event.event, event.recipientId);
  console.info('Processing order notification event', {
    orderId,
    eventId: notificationId,
    recipientRole: event.recipientRole,
  });
  const notificationRef = firestore
    .collection('users')
    .doc(event.recipientId)
    .collection('notifications')
    .doc(notificationId);
  const userRef = firestore.collection('users').doc(event.recipientId);
  const pushTokenRef = userRef.collection('private').doc('pushToken');

  const productId = orderType === 'service'
    ? order.serviceId || order.gigId
    : order.ticketId || order.gigId || order.serviceId;
  if (event.event === 'new_order' &&
      (typeof productId !== 'string' || !productId || productId.includes('/'))) {
    console.warn('Order notification has no valid product ID', { orderId, orderType });
    return;
  }
  const productCollection = orderType === 'service' ? 'services' : 'tickets';
  const artistProductRef = typeof productId === 'string' && productId && !productId.includes('/')
    ? firestore.collection('users').doc(order.artistId)
      .collection(productCollection).doc(productId)
    : null;
  const [recipientSnapshot, artistSnapshot, artistProductSnapshot, clientSnapshot] = await Promise.all([
    userRef.get(),
    firestore.collection('users').doc(order.artistId).get(),
    event.event === 'new_order' && artistProductRef
      ? artistProductRef.get()
      : Promise.resolve(null),
    firestore.collection('users').doc(order.clientId).get(),
  ]);
  if (!recipientSnapshot.exists ||
      recipientSnapshot.data()?.role !== event.recipientRole ||
      !artistSnapshot.exists ||
      artistSnapshot.data()?.role !== 'artist' ||
      !clientSnapshot.exists ||
      clientSnapshot.data()?.role !== 'client' ||
      (event.event === 'new_order' && !artistProductSnapshot?.exists) ||
      (event.recipientRole === 'artist' && order.artistId !== event.recipientId)) {
    console.warn('Order notification recipient or product could not be verified', { orderId, recipientId: event.recipientId });
    return;
  }

  await firestore.runTransaction(async (transaction) => {
    const existing = await transaction.get(notificationRef);
    if (!existing.exists) {
      transaction.create(notificationRef, {
        recipientId: event.recipientId,
        eventId: notificationId,
        eventType: event.event,
        title: event.title,
        body: event.body,
        type: event.event === 'new_order' ? 'new_order' : 'order_status',
        orderId,
        artistId: order.artistId,
        orderType,
        status: event.status,
        routeType: event.recipientRole === 'artist' ? 'artist-order' : 'client-order',
        navigation: { screen: event.recipientRole === 'artist' ? 'artist-order' : 'client-order' },
        isRead: false,
        createdAt: FieldValue.serverTimestamp(),
        pushDeliveryStatus: 'pending',
      });
    }
  });

  const existingNotification = await notificationRef.get();
  if (['accepted', 'delivered_to_provider', 'delivery_error', 'receipt_expired', 'invalid_token', 'no_valid_token', 'not_delivered'].includes(
    existingNotification.data()?.pushDeliveryStatus,
  )) return;

  const expoPushToken = await getOrMigrateExpoPushToken(firestore, userRef);
  if (typeof expoPushToken !== 'string' ||
      !/^(Exponent|Expo)PushToken\[[^\]]+\]$/.test(expoPushToken)) {
    await firestore.runTransaction(async (transaction) => {
      const [currentTokenSnapshot, notificationSnapshot] = await Promise.all([
        transaction.get(pushTokenRef),
        transaction.get(notificationRef),
      ]);
      if (['accepted', 'sent', 'no_valid_token'].includes(
        notificationSnapshot.data()?.pushDeliveryStatus,
      )) return;
      if (expoPushToken && currentTokenSnapshot.exists &&
          currentTokenSnapshot.data()?.token === expoPushToken) {
        transaction.delete(pushTokenRef);
      }
      transaction.update(notificationRef, { pushDeliveryStatus: 'no_valid_token' });
    });
    return;
  }

  const claim = await firestore.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(notificationRef);
    const data = snapshot.data() || {};
    if (['accepted', 'delivered_to_provider', 'delivery_error', 'receipt_expired', 'invalid_token', 'no_valid_token', 'not_delivered'].includes(data.pushDeliveryStatus)) return 'done';

    const claimedAt = data.pushClaimedAt?.toMillis?.() || 0;
    if (data.pushDeliveryStatus === 'sending' && Date.now() - claimedAt < 5 * 60 * 1000) return 'busy';

    transaction.update(notificationRef, {
      pushDeliveryStatus: 'sending',
      pushClaimedAt: FieldValue.serverTimestamp(),
    });
    return 'claimed';
  });
  if (claim === 'busy') throw new Error('Order notification delivery is already in progress');
  if (claim !== 'claimed') return;

  try {
    const [ticket] = await sendExpoPushNotification(expoPushToken, {
      title: event.title,
      body: event.body,
      data: {
        type: event.event === 'new_order' ? 'new_order' : 'order_status',
        eventType: event.event,
        orderId,
        artistId: order.artistId,
        orderType,
        status: event.status,
        notificationId,
        eventId: notificationId,
        recipientId: event.recipientId,
        routeType: event.recipientRole === 'artist' ? 'artist-order' : 'client-order',
      },
    });
    try {
      await saveExpoPushReceipt({
        firestore,
        ticket,
        recipientId: event.recipientId,
        notificationId,
        expoPushToken,
      });
    } catch (receiptError) {
      console.error('Failed to persist Expo receipt reference', {
        orderId,
        recipientId: event.recipientId,
        errorCode: receiptError?.code || 'unknown',
      });
    }
    await notificationRef.update({
      pushDeliveryStatus: 'accepted',
      pushAcceptedAt: FieldValue.serverTimestamp(),
      pushClaimedAt: FieldValue.delete(),
    });
  } catch (error) {
    if (error?.expoErrorCode === 'DeviceNotRegistered') {
      await firestore.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(pushTokenRef);
        if (snapshot.exists && snapshot.data()?.token === expoPushToken) {
          transaction.delete(pushTokenRef);
        }
        transaction.update(notificationRef, {
          pushDeliveryStatus: 'no_valid_token',
          pushClaimedAt: FieldValue.delete(),
        });
      });
      return;
    }

    await notificationRef.update({
      pushDeliveryStatus: 'failed',
      pushClaimedAt: FieldValue.delete(),
    });
    console.error('Order notification push delivery failed', {
      orderId,
      eventId: notificationId,
      recipientId: event.recipientId,
      errorCode: error?.expoErrorCode || error?.code || 'unknown',
    });
    throw error;
  }
};

const deliverAdminEventToUser = async ({ firestore, adminUser, event, sourceId }) => {
  const recipientId = adminUser.id;
  const notificationId = getAdminNotificationId(event.eventType, sourceId, recipientId);
  const notificationRef = firestore.collection('users').doc(recipientId)
    .collection('notifications').doc(notificationId);
  const pushTokenRef = firestore.collection('users').doc(recipientId)
    .collection('private').doc('pushToken');

  await firestore.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(notificationRef);
    if (!snapshot.exists) {
      transaction.create(notificationRef, {
        recipientId,
        eventId: notificationId,
        eventType: event.eventType,
        title: event.title,
        body: event.body,
        type: 'admin_event',
        ...(event.customerId ? { customerId: event.customerId } : {}),
        ...(event.customerRole ? { customerRole: event.customerRole } : {}),
        ...(event.orderId ? { orderId: event.orderId } : {}),
        ...(event.transactionId ? { transactionId: event.transactionId } : {}),
        ...(event.artistId ? { artistId: event.artistId } : {}),
        ...(event.serviceId ? { serviceId: event.serviceId } : {}),
        isRead: false,
        createdAt: FieldValue.serverTimestamp(),
        pushDeliveryStatus: 'pending',
      });
    }
  });

  const terminalStatuses = [
    'accepted',
    'delivered_to_provider',
    'delivery_error',
    'receipt_expired',
    'invalid_token',
    'no_valid_token',
    'not_delivered',
  ];
  const claim = await firestore.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(notificationRef);
    const data = snapshot.data() || {};
    if (terminalStatuses.includes(data.pushDeliveryStatus)) return 'done';

    const claimedAt = data.pushClaimedAt?.toMillis?.() || 0;
    if (data.pushDeliveryStatus === 'sending' && Date.now() - claimedAt < 5 * 60 * 1000) {
      return 'busy';
    }
    transaction.update(notificationRef, {
      pushDeliveryStatus: 'sending',
      pushClaimedAt: FieldValue.serverTimestamp(),
    });
    return 'claimed';
  });
  if (claim === 'done') return;
  if (claim === 'busy') throw new Error('Admin notification delivery is already in progress');

  let expoPushToken;
  try {
    expoPushToken = await getOrMigrateExpoPushToken(
      firestore,
      firestore.collection('users').doc(recipientId),
    );
    if (typeof expoPushToken !== 'string' ||
        !/^(Exponent|Expo)PushToken\[[^\]]+\]$/.test(expoPushToken)) {
      await notificationRef.update({
        pushDeliveryStatus: 'no_valid_token',
        pushClaimedAt: FieldValue.delete(),
      });
      return;
    }

    const [ticket] = await sendExpoPushNotification(expoPushToken, {
      title: event.title,
      body: event.body,
      data: {
        type: 'admin_event',
        adminEventType: event.eventType,
        recipientId,
        notificationId,
        ...(event.customerId ? { customerId: event.customerId } : {}),
        ...(event.customerRole ? { customerRole: event.customerRole } : {}),
        ...(event.orderId ? { orderId: event.orderId } : {}),
        ...(event.transactionId ? { transactionId: event.transactionId } : {}),
        ...(event.artistId ? { artistId: event.artistId } : {}),
        ...(event.serviceId ? { serviceId: event.serviceId } : {}),
      },
    });
    try {
      await saveExpoPushReceipt({
        firestore,
        ticket,
        recipientId,
        notificationId,
        expoPushToken,
      });
    } catch (receiptError) {
      console.error('Failed to persist Expo receipt reference for admin notification', {
        recipientId,
        notificationId,
        errorCode: receiptError?.code || 'unknown',
      });
    }
    await notificationRef.update({
      pushDeliveryStatus: 'accepted',
      pushAcceptedAt: FieldValue.serverTimestamp(),
      pushClaimedAt: FieldValue.delete(),
    });
  } catch (error) {
    if (error?.expoErrorCode === 'DeviceNotRegistered' && expoPushToken) {
      await firestore.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(pushTokenRef);
        if (snapshot.exists && snapshot.data()?.token === expoPushToken) {
          transaction.delete(pushTokenRef);
        }
        transaction.update(notificationRef, {
          pushDeliveryStatus: 'no_valid_token',
          pushClaimedAt: FieldValue.delete(),
        });
      });
      return;
    }

    await notificationRef.update({
      pushDeliveryStatus: 'failed',
      pushClaimedAt: FieldValue.delete(),
    });
    console.error('Admin notification push delivery failed', {
      recipientId,
      notificationId,
      errorCode: error?.expoErrorCode || error?.code || 'unknown',
    });
    throw error;
  }
};

const notifyAdmins = async ({ firestore, event, sourceId }) => {
  const admins = await firestore.collection('users').where('role', '==', 'admin').get();
  if (admins.empty) {
    console.warn('Admin event has no registered admin recipients', {
      eventType: event.eventType,
      sourceId,
    });
    return;
  }

  await Promise.all(admins.docs.map((adminDocument) =>
    deliverAdminEventToUser({
      firestore,
      adminUser: { id: adminDocument.id },
      event,
      sourceId,
    }),
  ));
};

exports.notifyOrderParticipants = functions
  .region('europe-west1')
  .runWith({ failurePolicy: true })
  .firestore.document('orders/{orderId}')
  .onWrite(async (change, context) => {
    if (!change.after.exists) return;

    const before = change.before.exists ? change.before.data() : null;
    const order = change.after.data() || {};
    if (!before) {
      const adminEvent = getAdminOrderNotificationEvent(order);
      if (adminEvent && typeof order.clientId === 'string' && order.clientId &&
          typeof order.artistId === 'string' && order.artistId) {
        adminEvent.orderId = context.params.orderId;
        await notifyAdmins({
          firestore: admin.firestore(),
          event: adminEvent,
          sourceId: context.params.orderId,
        });
      }
    }

    const event = getOrderNotificationEvent(before, order);
    if (!event || typeof order.artistId !== 'string' || typeof order.clientId !== 'string' ||
        !event.recipientId) return;

    const orderTypeValue = order.type || order.orderType;
    const orderType = orderTypeValue === 'ticket' ? 'ticket'
      : (orderTypeValue === 'service' || orderTypeValue === 'gig') ? 'service'
        : null;
    if (!orderType) return;

    try {
      await deliverOrderNotification({
        firestore: admin.firestore(),
        orderId: context.params.orderId,
        order,
        orderType,
        event,
      });
    } catch (error) {
      console.error('Order notification processing failed', {
        orderId: context.params.orderId,
        eventId: getOrderNotificationId(
          context.params.orderId,
          event.event,
          event.recipientId,
        ),
        recipientId: event.recipientId,
        errorCode: error?.code || 'unknown',
      });
      throw error;
    }
  });

exports.notifyAdminsAboutNewCustomers = functions
  .region('europe-west1')
  .runWith({ failurePolicy: true })
  .firestore.document('users/{userId}')
  .onWrite(async (change, context) => {
    if (!change.after.exists) return;
    const before = change.before.exists ? change.before.data() : null;
    const after = change.after.data() || {};
    const event = getAdminCustomerNotificationEvent(before, {
      ...after,
      uid: context.params.userId,
    });
    if (!event) return;

    await notifyAdmins({
      firestore: admin.firestore(),
      event,
      sourceId: context.params.userId,
    });
  });

exports.notifyAdminsAboutNewSales = functions
  .region('europe-west1')
  .runWith({ failurePolicy: true })
  .firestore.document('transactions/{transactionId}')
  .onCreate(async (snapshot, context) => {
    if (!snapshot.exists) return;
    const event = getAdminSaleNotificationEvent(context.params.transactionId);
    await notifyAdmins({
      firestore: admin.firestore(),
      event,
      sourceId: context.params.transactionId,
    });
  });

exports.notifyAdminsAboutNewServices = functions
  .region('europe-west1')
  .runWith({ failurePolicy: true })
  .firestore.document('users/{userId}/services/{serviceId}')
  .onCreate(async (snapshot, context) => {
    const service = snapshot.data() || {};
    if (!snapshot.exists || service.artistId !== context.params.userId) return;

    const artistSnapshot = await admin.firestore().collection('users')
      .doc(context.params.userId)
      .get();
    if (!artistSnapshot.exists || artistSnapshot.data()?.role !== 'artist') return;

    const event = getAdminServiceNotificationEvent(
      context.params.userId,
      context.params.serviceId,
    );
    if (!event) return;
    await notifyAdmins({
      firestore: admin.firestore(),
      event,
      sourceId: `${context.params.userId}:${context.params.serviceId}`,
    });
  });

exports.checkExpoPushReceipts = functions
  .region('europe-west1')
  .pubsub.schedule('every 15 minutes')
  .timeZone('UTC')
  .onRun(async () => {
    const firestore = admin.firestore();
    const now = Date.now();
    const eligibleReceipts = await firestore.collection('pushNotificationReceipts')
      .where('status', '==', 'pending')
      .where('nextCheckAt', '<=', Timestamp.fromMillis(now))
      .orderBy('nextCheckAt', 'asc')
      .limit(100)
      .get();
    if (eligibleReceipts.empty) return null;

    const receiptResults = await getExpoPushReceipts(eligibleReceipts.docs.map((doc) => doc.id));
    for (const receiptDocument of eligibleReceipts.docs) {
      const receiptData = receiptDocument.data();
      const receipt = receiptResults[receiptDocument.id];
      const ageMs = now - (receiptData.createdAt?.toMillis?.() || now);
      let deliveryStatus;
      if (!receipt) {
        if (ageMs < 24 * 60 * 60 * 1000) {
          await firestore.runTransaction(async (transaction) => {
            const currentReceipt = await transaction.get(receiptDocument.ref);
            if (currentReceipt.exists && currentReceipt.data()?.status === 'pending') {
              transaction.update(receiptDocument.ref, {
                nextCheckAt: Timestamp.fromMillis(now + 15 * 60 * 1000),
              });
            }
          });
          continue;
        } else {
          deliveryStatus = 'receipt_expired';
        }
      } else if (receipt.status === 'ok') {
        deliveryStatus = 'delivered_to_provider';
      } else if (receipt.details?.error === 'DeviceNotRegistered') {
        deliveryStatus = 'invalid_token';
      } else {
        deliveryStatus = 'delivery_error';
      }

      const receiptRef = receiptDocument.ref;
      const userRef = firestore.collection('users').doc(receiptData.recipientId);
      const pushTokenRef = userRef.collection('private').doc('pushToken');
      const notificationRef = userRef.collection('notifications').doc(receiptData.notificationId);
      await firestore.runTransaction(async (transaction) => {
        const [currentReceipt, tokenSnapshot, notificationSnapshot] = await Promise.all([
          transaction.get(receiptRef),
          transaction.get(pushTokenRef),
          transaction.get(notificationRef),
        ]);
        if (!currentReceipt.exists || currentReceipt.data()?.status !== 'pending') return;

        if (deliveryStatus === 'invalid_token' && tokenSnapshot.exists) {
          const currentToken = tokenSnapshot.data()?.token;
          const currentTokenHash = typeof currentToken === 'string'
            ? crypto.createHash('sha256').update(currentToken).digest('hex')
            : null;
          if (currentTokenHash && currentTokenHash === receiptData.tokenHash) {
            transaction.delete(pushTokenRef);
          }
        }

        transaction.delete(receiptRef);
        if (notificationSnapshot.exists) {
          transaction.update(notificationRef, {
            pushDeliveryStatus: deliveryStatus,
            pushReceiptProcessedAt: FieldValue.serverTimestamp(),
            ...(receipt?.details?.error
              ? { pushReceiptErrorCode: receipt.details.error }
              : {}),
          });
        }
      });
    }
    return null;
  });

// Sends admin-authored pushes and order pushes authorized against trusted records.
exports.sendNotification = functions
  .runWith(Object.assign(
    { invoker: 'public' },
    defaultFunctionServiceAccount ? { serviceAccount: defaultFunctionServiceAccount } : {},
  ))
  .https.onRequest(async (req, res) => {
  if (req.method !== 'POST') return res.status(405).send('Method Not Allowed');

  const authorization = req.headers.authorization || '';
  const tokenMatch = String(authorization).match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) return res.status(401).json({ error: 'Missing Firebase ID token' });

  let decodedToken;
  try {
    decodedToken = await admin.auth().verifyIdToken(tokenMatch[1].trim(), true);
  } catch (error) {
    console.warn('Push request token verification failed:', error);
    return res.status(401).json({ error: 'Invalid or expired Firebase ID token' });
  }

  const requestBody = req.body;
  if (!requestBody || typeof requestBody !== 'object' || Array.isArray(requestBody)) {
    return res.status(400).json({ error: 'Request body must be a JSON object' });
  }
  if (!['admin', 'order'].includes(requestBody.type)) {
    return res.status(400).json({ error: 'Unsupported notification type' });
  }

  const firestore = admin.firestore();
  let dedupeRef;
  let pushAccepted = false;
  let userId;
  let expoPushToken;
  try {
    const callerSnapshot = await firestore.collection('users').doc(decodedToken.uid).get();
    if (!callerSnapshot.exists) {
      return res.status(403).json({ error: 'Caller profile is not authorized' });
    }
    const caller = callerSnapshot.data() || {};
    let notification;
    let expectedRecipientRole;

    if (requestBody.type === 'admin') {
      const allowedKeys = ['type', 'userId', 'title', 'body'];
      if (Object.keys(requestBody).some((key) => !allowedKeys.includes(key)) ||
          typeof requestBody.userId !== 'string' || !requestBody.userId.trim() ||
          requestBody.userId.length > 128 || requestBody.userId.includes('/') ||
          typeof requestBody.title !== 'string' || !requestBody.title.trim() ||
          requestBody.title.trim().length > 100 ||
          typeof requestBody.body !== 'string' || !requestBody.body.trim() ||
          requestBody.body.trim().length > 500) {
        return res.status(400).json({ error: 'Invalid admin notification request' });
      }
      const verifiedAdminEmail = decodedToken.email_verified === true &&
        decodedToken.email === 'admin@inevents.com';
      if (caller.role !== 'admin' && decodedToken.admin !== true && !verifiedAdminEmail) {
        return res.status(403).json({ error: 'Only admins may send admin notifications' });
      }
      userId = requestBody.userId.trim();
      notification = {
        title: requestBody.title.trim(),
        body: requestBody.body.trim(),
        data: {},
      };
    } else if (requestBody.type === 'order') {
      const allowedKeys = ['type', 'userId', 'title', 'body', 'data'];
      const data = requestBody.data;
      if (Object.keys(requestBody).some((key) => !allowedKeys.includes(key)) ||
          typeof requestBody.userId !== 'string' || !requestBody.userId.trim() ||
          requestBody.userId.length > 128 || requestBody.userId.includes('/') ||
          !data || typeof data !== 'object' || Array.isArray(data) ||
          Object.keys(data).some((key) => !['type', 'orderId', 'status', 'orderType', 'artistUid'].includes(key)) ||
          typeof data.orderId !== 'string' || !data.orderId.trim() || data.orderId.length > 128 || data.orderId.includes('/') ||
          !['new_order', 'order_status'].includes(data.type) ||
          (data.status !== undefined && !['pending', 'confirmed', 'rejected', 'completed', 'counter_offered', 'cancelled'].includes(data.status)) ||
          (data.orderType !== undefined && !['ticket', 'service', 'gig'].includes(data.orderType)) ||
          (data.artistUid !== undefined &&
            (typeof data.artistUid !== 'string' || !data.artistUid || data.artistUid.length > 128 || data.artistUid.includes('/'))) ||
          (requestBody.title !== undefined &&
            (typeof requestBody.title !== 'string' || !requestBody.title.trim() || requestBody.title.length > 100)) ||
          (requestBody.body !== undefined &&
            (typeof requestBody.body !== 'string' || !requestBody.body.trim() || requestBody.body.length > 500))) {
        return res.status(400).json({ error: 'Invalid order notification request' });
      }

      const orderSnapshot = await firestore.collection('orders').doc(data.orderId).get();
      if (!orderSnapshot.exists) return res.status(404).json({ error: 'Order not found' });
      const order = orderSnapshot.data() || {};
      const status = order.status || order.orderStatus;
      const requestedUserId = requestBody.userId.trim();
      const storedOrderType = order.type || order.orderType;
      const orderType = storedOrderType === 'ticket' ? 'ticket'
        : (storedOrderType === 'service' || storedOrderType === 'gig') ? 'service'
          : null;
      if (typeof order.clientId !== 'string' || typeof order.artistId !== 'string' || !orderType) {
        return res.status(403).json({ error: 'Order is not eligible for push notifications' });
      }
      const actorIsClient = caller.role === 'client' && order.clientId === decodedToken.uid;
      const actorIsArtist = caller.role === 'artist' && order.artistId === decodedToken.uid;
      let eventKey;

      if (data.type === 'new_order') {
        if (!actorIsClient || status !== 'pending' || requestedUserId !== order.artistId) {
          return res.status(403).json({ error: 'Caller is not authorized to notify this order recipient' });
        }
        userId = order.artistId;
        expectedRecipientRole = 'artist';
        notification = {
          title: 'New Order',
          body: 'You have received a new order.',
          data: { type: 'new_order', orderId: data.orderId },
        };
        eventKey = 'new_order';
      } else {
        let recipientRole;
        let title;
        let body;

        if (
          actorIsArtist &&
          ['confirmed', 'rejected', 'completed'].includes(status)
        ) {
          recipientRole = 'client';
          title = status === 'confirmed' ? 'Order Confirmed'
            : status === 'rejected' ? 'Order Rejected'
              : 'Order Completed';
          body = status === 'confirmed' ? 'Your order has been confirmed.'
            : status === 'rejected' ? 'Your order has been rejected.'
              : 'Your order has been completed.';
        } else if (
          actorIsArtist && status === 'counter_offered' &&
          Number.isFinite(Number(order.counterOfferPrice)) && Number(order.counterOfferPrice) > 0
        ) {
          recipientRole = 'client';
          title = 'New Price Offer';
          body = 'The artist sent you a counter offer.';
        } else if (actorIsClient && status === 'cancelled') {
          if (requestedUserId === order.artistId) {
            recipientRole = 'artist';
            title = 'Order Cancelled';
            body = 'A client cancelled an order.';
          } else if (requestedUserId === order.clientId) {
            recipientRole = 'client';
            title = 'Order Cancelled';
            body = 'Your order has been cancelled.';
          }
        } else if (actorIsClient && ['confirmed', 'rejected'].includes(status) &&
                   Number.isFinite(Number(order.counterOfferPrice)) && Number(order.counterOfferPrice) > 0) {
          recipientRole = 'artist';
          title = status === 'confirmed' ? 'Order Confirmed' : 'Counter Offer Declined';
          body = status === 'confirmed'
            ? 'A client accepted your counter offer.'
            : 'A client declined your counter offer.';
        }

        const expectedRecipient = recipientRole === 'artist' ? order.artistId : order.clientId;
        if (!recipientRole || requestedUserId !== expectedRecipient || !expectedRecipient) {
          return res.status(403).json({ error: 'Caller is not authorized to notify this order recipient' });
        }
        userId = expectedRecipient;
        expectedRecipientRole = recipientRole;
        notification = {
          title,
          body,
          data: {
            type: 'order_status',
            orderId: data.orderId,
            status,
            orderType,
            artistUid: order.artistId,
          },
        };
        eventKey = `order_status_${status}`;
      }

      const digest = crypto.createHash('sha256')
        .update(`${data.orderId}:${eventKey}:${userId}`)
        .digest('hex');
      dedupeRef = firestore.collection('pushNotificationEvents').doc(digest);
      const claimed = await firestore.runTransaction(async (transaction) => {
        const existing = await transaction.get(dedupeRef);
        if (existing.exists) return false;
        transaction.create(dedupeRef, {
          orderId: data.orderId,
          recipientId: userId,
          event: eventKey,
          createdAt: FieldValue.serverTimestamp(),
        });
        return true;
      });
      if (!claimed) return res.status(200).json({ success: true, duplicate: true });
    } else {
      return res.status(400).json({ error: 'Unsupported notification type' });
    }

    if (requestBody.type === 'order') {
      return res.status(200).json({ success: true, delegated: true });
    }

    const recipientSnapshot = await firestore.collection('users').doc(userId).get();
    if (!recipientSnapshot.exists) {
      if (dedupeRef) await dedupeRef.delete();
      return res.status(404).json({ error: 'Notification recipient not found' });
    }
    const recipientData = recipientSnapshot.data() || {};
    if (expectedRecipientRole && recipientData.role !== expectedRecipientRole) {
      if (dedupeRef) await dedupeRef.delete();
      return res.status(403).json({ error: 'Order recipient role is not authorized' });
    }
    const pushTokenRef = firestore.collection('users').doc(userId)
      .collection('private').doc('pushToken');
    const historyRef = firestore.collection('users').doc(userId).collection('notifications').doc();
    await historyRef.set({
      recipientId: userId,
      title: notification.title,
      body: notification.body,
      type: 'admin',
      isRead: false,
      createdAt: FieldValue.serverTimestamp(),
      pushDeliveryStatus: 'pending',
    });
    notification.data = {
      notificationId: historyRef.id,
      recipientId: userId,
    };

    expoPushToken = await getOrMigrateExpoPushToken(firestore, firestore.collection('users').doc(userId));
    if (typeof expoPushToken !== 'string' ||
        !/^(Exponent|Expo)PushToken\[[^\]]+\]$/.test(expoPushToken)) {
      if (expoPushToken) {
        await firestore.runTransaction(async (transaction) => {
          const currentTokenSnapshot = await transaction.get(pushTokenRef);
          if (currentTokenSnapshot.exists &&
              currentTokenSnapshot.data()?.token === expoPushToken) {
            transaction.delete(pushTokenRef);
          }
        });

      }
      if (dedupeRef) await dedupeRef.delete();
      return res.status(409).json({ error: 'Recipient has no valid Expo push token' });
    }

    const [ticket] = await sendExpoPushNotification(expoPushToken, notification);
    pushAccepted = true;
    try {
      await saveExpoPushReceipt({
        firestore,
        ticket,
        recipientId: userId,
        notificationId: historyRef.id,
        expoPushToken,
      });
    } catch (receiptError) {
      console.error('Failed to persist Expo receipt reference', {
        recipientId: userId,
        errorCode: receiptError?.code || 'unknown',
      });
    }
    await historyRef.update({
      pushDeliveryStatus: 'accepted',
      pushAcceptedAt: FieldValue.serverTimestamp(),
    });
    if (dedupeRef) await dedupeRef.update({ sentAt: FieldValue.serverTimestamp() });

    res.status(200).send({ success: true, provider: 'expo' });
  } catch (e) {
    console.error('Failed sending push notification:', e);
    if (e?.expoErrorCode === 'DeviceNotRegistered' && userId && expoPushToken) {
      try {
        const pushTokenRef = firestore.collection('users').doc(userId)
          .collection('private').doc('pushToken');
        await firestore.runTransaction(async (transaction) => {
          const snapshot = await transaction.get(pushTokenRef);
          if (snapshot.exists && snapshot.data()?.token === expoPushToken) {
            transaction.delete(pushTokenRef);
          }
        });
      } catch (cleanupError) {
        console.error('Failed to remove invalid Expo push token:', cleanupError?.code || 'unknown');
      }
    }
    if (dedupeRef && !pushAccepted) {
      try {
        await dedupeRef.delete();
      } catch (cleanupError) {
        console.error('Failed releasing push notification deduplication claim:', cleanupError);
      }
    }
    res.status(502).json({
      error: 'Failed to send push notification',
      code: e?.expoErrorCode || e?.code || 'push_delivery_failed',
      details: e?.expoErrorCode || e?.message || 'Expo push delivery failed',
    });
  }
});
