const admin = require('../../functions/node_modules/firebase-admin');
const { initializeApp } = require('firebase/app');
const { connectAuthEmulator, getAuth, signInWithEmailAndPassword, signOut } = require('firebase/auth');
const {
  addDoc,
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  serverTimestamp,
  updateDoc,
  query,
  limit,
  where,
} = require('firebase/firestore');
const { connectFunctionsEmulator, getFunctions, httpsCallable } = require('firebase/functions');

const PROJECT_ID = 'demo-in-events-staging';
const FIRESTORE_EMULATOR_HOST = '127.0.0.1';
const AUTH_EMULATOR_HOST = '127.0.0.1';

process.env.FIREBASE_AUTH_EMULATOR_HOST = `${AUTH_EMULATOR_HOST}:9099`;
process.env.FIRESTORE_EMULATOR_HOST = `${FIRESTORE_EMULATOR_HOST}:8080`;

const adminApp = admin.apps.length
  ? admin.app()
  : admin.initializeApp({ projectId: PROJECT_ID });

const app = initializeApp({
  apiKey: 'demo-api-key',
  authDomain: 'localhost',
  projectId: PROJECT_ID,
});

const auth = getAuth(app);
const db = getFirestore(app);
const functions = getFunctions(app, 'europe-west1');
const functionsUsCentral1 = getFunctions(app, 'us-central1');
connectAuthEmulator(auth, `http://${AUTH_EMULATOR_HOST}:9099`, { disableWarnings: true });
connectFirestoreEmulator(db, FIRESTORE_EMULATOR_HOST, 8080);
connectFunctionsEmulator(functions, FIRESTORE_EMULATOR_HOST, 5001);
connectFunctionsEmulator(functionsUsCentral1, FIRESTORE_EMULATOR_HOST, 5001);

const password = 'TestPass123!';
const accounts = {
  admin: { uid: 'emulator-admin', email: 'admin@inevents.com', role: 'admin', name: 'Emulator Admin' },
  artist: { uid: 'emulator-artist', email: 'artist@inevents.test', role: 'artist', name: 'Emulator Artist' },
  client: { uid: 'emulator-client', email: 'client@inevents.test', role: 'client', name: 'Emulator Client' },
  deleteTarget: { uid: 'emulator-delete-target', email: 'delete-target@inevents.test', role: 'client', name: 'Delete Target' },
};

async function seedAccounts() {
  for (const account of Object.values(accounts)) {
    try {
      await admin.auth().createUser({
        uid: account.uid,
        email: account.email,
        password,
        emailVerified: true,
        displayName: account.name,
      });
    } catch (error) {
      if (error.code !== 'auth/uid-already-exists') throw error;
    }
    await admin.firestore().collection('users').doc(account.uid).set({
      uid: account.uid,
      email: account.email,
      name: account.name,
      role: account.role,
      isEmailVerified: true,
      isPhoneVerified: true,
      status: 'active',
    });
  }
  await admin.firestore().collection('users').doc(accounts.artist.uid).update({
    storeName: 'Emulator Store',
  });
}

async function signIn(account) {
  await signOut(auth).catch(() => {});
  const credential = await signInWithEmailAndPassword(auth, account.email, password);
  if (credential.user.uid !== account.uid) {
    throw new Error(`Unexpected emulator UID: ${credential.user.uid}`);
  }
  return credential.user;
}

async function testCouponWorkflow() {
  await signIn(accounts.admin);
  const expiryMs = Date.now() + 24 * 60 * 60 * 1000;
  const manageCoupon = httpsCallable(functions, 'manageAdminCoupon');
  const created = await manageCoupon({
    action: 'create',
    coupon: {
    code: 'EMULATOR10',
    serviceId: 'all',
    serviceName: 'All Services',
    artistId: 'admin',
    artistName: 'Admin',
    discountType: 'percentage',
    discountValue: 10,
    maxUses: 10,
    currentUses: 0,
    isActive: true,
      expiryDate: { seconds: Math.floor(expiryMs / 1000), nanoseconds: (expiryMs % 1000) * 1e6 },
      createdAt: { seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 },
      minOrderValue: 0,
      description: 'Emulator coupon',
    },
  });
  const couponId = created.data.couponId;
  await manageCoupon({ action: 'update', couponId, isActive: false });
  const paused = await getDoc(doc(db, 'coupons', couponId));
  if (paused.data()?.isActive !== false) throw new Error('Coupon pause did not persist.');
  await manageCoupon({ action: 'update', couponId, isActive: true });
  await manageCoupon({ action: 'delete', couponId });
  if ((await getDoc(doc(db, 'coupons', couponId))).exists()) {
    throw new Error('Coupon deletion did not persist.');
  }
  return couponId;
}

async function testListingModeration() {
  await admin.firestore().collection('users').doc(accounts.artist.uid)
    .collection('services').doc('emulator-service').set({
      artistId: accounts.artist.uid,
      name: 'Emulator Approved Service',
      status: 'pending',
    });

  await signIn(accounts.admin);
  const moderate = httpsCallable(functions, 'moderateMarketplaceListing');
  const approved = await moderate({
    serviceId: 'emulator-service',
    artistId: accounts.artist.uid,
    itemType: 'service',
    decision: 'approve',
  });
  await new Promise((resolve) => setTimeout(resolve, 500));
  const approvedDoc = await getDoc(doc(db, 'users', accounts.artist.uid, 'services', 'emulator-service'));
  if (approvedDoc.data()?.status !== 'approved') {
    throw new Error('Listing approval did not persist.');
  }
  if (approved.data.changed !== true) throw new Error('Listing approval response was not accepted.');

  await moderate({
    serviceId: 'emulator-service',
    artistId: accounts.artist.uid,
    itemType: 'service',
    decision: 'remove',
  });
  await new Promise((resolve) => setTimeout(resolve, 500));
  if ((await getDoc(doc(db, 'users', accounts.artist.uid, 'services', 'emulator-service'))).exists()) {
    throw new Error('Listing removal did not persist.');
  }
}

async function testOrderAndNotificationWorkflows() {
  await signIn(accounts.client);
  console.log('stage=order-create');
  const orderRef = await addDoc(collection(db, 'orders'), {
    clientId: accounts.client.uid,
    artistId: accounts.artist.uid,
    type: 'service',
    status: 'pending',
    paymentStatus: 'unpaid',
    totalPrice: 100,
    serviceId: 'emulator-service',
    createdAt: serverTimestamp(),
  });
  await signIn(accounts.artist);
  console.log('stage=order-update');
  await updateDoc(doc(db, 'orders', orderRef.id), {
    status: 'confirmed',
    price: 100,
    updatedAt: serverTimestamp(),
  });

  const transitionCases = [
    { before: 'pending', after: 'rejected', by: 'artist', expectedRecipient: 'client' },
    { before: 'confirmed', after: 'completed', by: 'artist', expectedRecipient: 'client' },
    { before: 'pending', after: 'counter_offered', by: 'artist', expectedRecipient: 'client' },
    { before: 'counter_offered', after: 'confirmed', by: 'client', expectedRecipient: 'artist' },
    { before: 'counter_offered', after: 'rejected', by: 'client', expectedRecipient: 'artist' },
    { before: 'pending', after: 'cancelled', by: 'client', expectedRecipient: 'artist' },
  ];
  for (const transition of transitionCases) {
    await signIn(accounts.admin);
    const created = await addDoc(collection(db, 'orders'), {
      clientId: accounts.client.uid,
      artistId: accounts.artist.uid,
      type: 'service',
      status: 'pending',
      paymentStatus: 'unpaid',
      totalPrice: 100,
      serviceId: 'emulator-service',
      createdAt: serverTimestamp(),
    });
    if (transition.before !== 'pending') {
      await signIn(accounts.admin);
      await updateDoc(doc(db, 'orders', created.id), {
        status: transition.before,
        ...(transition.before === 'counter_offered'
          ? { counterOfferPrice: 80, price: 80, updatedAt: serverTimestamp() }
          : { price: 100, updatedAt: serverTimestamp() }),
      });
    }
    if (transition.by === 'artist') {
      await signIn(accounts.artist);
      if (transition.after === 'completed') {
        await updateDoc(doc(db, 'orders', created.id), {
          status: 'completed',
          completedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else if (transition.after === 'counter_offered') {
        await updateDoc(doc(db, 'orders', created.id), {
          status: 'counter_offered',
          counterOfferPrice: 80,
          price: 80,
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(doc(db, 'orders', created.id), {
          status: transition.after,
          price: 100,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      await signIn(accounts.client);
      if (transition.after === 'cancelled') {
        await updateDoc(doc(db, 'orders', created.id), {
          status: 'cancelled',
          cancelledAt: serverTimestamp(),
          cancelledBy: accounts.client.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(doc(db, 'orders', created.id), {
          status: transition.after,
          price: 80,
          updatedAt: serverTimestamp(),
        });
      }
    }
  }

  await signIn(accounts.client);
  console.log('stage=message-create');
  await addDoc(collection(db, 'messages'), {
    senderId: accounts.client.uid,
    receiverId: accounts.artist.uid,
    text: 'Emulator message',
    createdAt: serverTimestamp(),
  });

  await signIn(accounts.admin);
  console.log('stage=announcement-publish');
  const publish = httpsCallable(functionsUsCentral1, 'publishAdminAnnouncement');
  await publish({
    idempotencyKey: 'emulator-announcement-1',
    title: 'Emulator announcement',
    body: 'Emulator-only announcement',
    audience: 'selected',
    userIds: [accounts.artist.uid, accounts.client.uid],
  });

  await new Promise((resolve) => setTimeout(resolve, 5000));
  const [artistNotifications, clientNotifications] = await Promise.all([
    admin.firestore().collection('users').doc(accounts.artist.uid).collection('notifications').get(),
    admin.firestore().collection('users').doc(accounts.client.uid).collection('notifications').get(),
  ]);
  return {
    orderId: orderRef.id,
    artistNotificationCount: artistNotifications.size,
    clientNotificationCount: clientNotifications.size,
  };
}

async function testAdminDeleteUser() {
  await signIn(accounts.admin);
  const deleteAdminUser = httpsCallable(functions, 'deleteAdminUser');
  const result = await deleteAdminUser({ userId: accounts.deleteTarget.uid });
  if (result.data.success !== true) throw new Error('Admin delete-user callable did not succeed.');
  if ((await getDoc(doc(db, 'users', accounts.deleteTarget.uid))).exists()) {
    throw new Error('Target profile remained after admin deletion.');
  }
  try {
    await admin.auth().getUser(accounts.deleteTarget.uid);
    throw new Error('Target Auth account remained after admin deletion.');
  } catch (error) {
    if (error.code !== 'auth/user-not-found') throw error;
  }
}

async function testLimitedServiceReads() {
  const artists = await getDocs(query(collection(db, 'users'), where('role', '==', 'artist'), limit(300)));
  const nestedStarts = await Promise.all(
    artists.docs.map((artist) =>
      getDocs(query(collection(db, 'users', artist.id, 'services'), limit(300))),
    ),
  );
  return {
    artistCount: artists.size,
    nestedQueries: nestedStarts.length,
    nestedDocuments: nestedStarts.reduce((sum, snapshot) => sum + snapshot.size, 0),
  };
}

async function main() {
  console.log('stage=seed');
  await seedAccounts();
  console.log('stage=coupon');
  const couponId = await testCouponWorkflow();
  console.log('stage=listing');
  await testListingModeration();
  console.log('stage=order-message-announcement');
  const notifications = await testOrderAndNotificationWorkflows();
  console.log('stage=delete-user');
  await testAdminDeleteUser();
  console.log('stage=bounded-read');
  const boundedReads = await testLimitedServiceReads();

  console.log(JSON.stringify({
    projectId: PROJECT_ID,
    couponId,
    ...notifications,
    ...boundedReads,
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
