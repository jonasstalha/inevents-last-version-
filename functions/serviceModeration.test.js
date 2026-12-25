const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createServiceModerationFunctions,
  hasAdminAccess,
  getModerationNotificationId,
  getServiceModerationNotificationEvent,
  normalizeModerationRequest,
} = require('./serviceModeration');

test('service and ticket moderation decisions produce role-specific artist events', () => {
  assert.deepEqual(getServiceModerationNotificationEvent('service', 'approve'), {
    type: 'service_status',
    status: 'approved',
    itemType: 'service',
    title: 'Service approved',
    body: 'Your service listing has been approved.',
  });
  assert.deepEqual(getServiceModerationNotificationEvent('ticket', 'remove'), {
    type: 'service_status',
    status: 'rejected',
    itemType: 'ticket',
    title: 'Ticket removed',
    body: 'Your ticket listing was removed by an administrator.',
  });
  assert.equal(getServiceModerationNotificationEvent('unknown', 'approve'), null);
});

test('moderation requests reject malformed IDs, decisions, and collection types', () => {
  assert.deepEqual(normalizeModerationRequest({
    serviceId: 'service-1',
    artistId: 'artist-1',
    itemType: 'service',
    decision: 'approve',
  }), {
    serviceId: 'service-1',
    artistId: 'artist-1',
    itemType: 'service',
    decision: 'approve',
  });
  assert.equal(normalizeModerationRequest({ serviceId: 'bad/id', itemType: 'service', decision: 'approve' }), null);
  assert.equal(normalizeModerationRequest({ serviceId: 'service-1', itemType: 'users', decision: 'approve' }), null);
  assert.equal(normalizeModerationRequest({ serviceId: 'service-1', itemType: 'service', decision: 'invalid' }), null);
  assert.equal(normalizeModerationRequest({ serviceId: 'service-1', itemType: 'service', decision: 'approve', extra: true }), null);
});

test('only admin profiles or trusted admin claims authorize listing moderation', () => {
  assert.equal(hasAdminAccess({ role: 'admin' }, {}), true);
  assert.equal(hasAdminAccess({}, { admin: true }), true);
  assert.equal(hasAdminAccess({}, { email: 'admin@inevents.com', email_verified: true }), true);
  assert.equal(hasAdminAccess({}, { email: 'admin@inevents.com', email_verified: false }), false);
  assert.equal(hasAdminAccess({ role: 'artist' }, {}), false);
});

test('moderation notification IDs are stable and isolated by source version and recipient', () => {
  const first = getModerationNotificationId('users/artist-1/services/service-1', 'approved', 1, 'artist-1');
  assert.equal(
    first,
    getModerationNotificationId('users/artist-1/services/service-1', 'approved', 1, 'artist-1'),
  );
  assert.notEqual(
    first,
    getModerationNotificationId('users/artist-1/services/service-1', 'approved', 2, 'artist-1'),
  );
  assert.notEqual(
    first,
    getModerationNotificationId('users/artist-1/services/service-1', 'approved', 1, 'artist-2'),
  );
});

test('moderation callable authorizes admins and atomically approves or removes listings', async () => {
  const documents = new Map([
    ['users/admin-1', { role: 'admin' }],
    ['users/artist-1', { role: 'artist' }],
    ['services/service-1', { artistId: 'artist-1', status: 'pending' }],
    ['services/service-2', {
      artistId: 'artist-1',
      status: 'active',
      sourceNestedPath: 'users/artist-1/services/service-2',
    }],
    ['users/artist-1/services/service-2', { artistId: 'artist-1', status: 'active' }],
  ]);
  const readSnapshot = (ref) => {
    const data = documents.get(ref.path);
    return {
      exists: Boolean(data),
      data: () => data,
      ref,
    };
  };
  class DocumentReference {
    constructor(path) {
      this.path = path;
    }

    collection(name) {
      return new CollectionReference(`${this.path}/${name}`);
    }

    get() {
      return Promise.resolve(readSnapshot(this));
    }
  }
  class CollectionReference {
    constructor(path) {
      this.path = path;
    }

    doc(id) {
      return new DocumentReference(`${this.path}/${id}`);
    }
  }
  const firestore = {
    collection: (name) => new CollectionReference(name),
    runTransaction: async (callback) => {
      const writes = [];
      const transaction = {
        get: (ref) => Promise.resolve(readSnapshot(ref)),
        update: (ref, data) => writes.push({ kind: 'update', ref, data }),
        set: (ref, data) => writes.push({ kind: 'create', ref, data }),
        create: (ref, data) => writes.push({ kind: 'create', ref, data }),
        delete: (ref) => writes.push({ kind: 'delete', ref }),
      };
      const result = await callback(transaction);
      for (const write of writes) {
        const current = documents.get(write.ref.path) || {};
        if (write.kind === 'delete') {
          documents.delete(write.ref.path);
        } else {
          documents.set(
            write.ref.path,
            write.kind === 'create' ? write.data : { ...current, ...write.data },
          );
        }
      }
      return result;
    },
  };
  const firestoreFactory = () => firestore;
  firestoreFactory.FieldValue = { serverTimestamp: () => 'server-time' };
  const admin = { firestore: firestoreFactory };
  const functions = {
    https: {
      HttpsError: class HttpsError extends Error {
        constructor(code, message) {
          super(message);
          this.code = code;
        }
      },
      onCall: (handler) => handler,
    },
    region: () => functions,
  };
  const { moderateMarketplaceListing } = createServiceModerationFunctions(functions, admin);
  const approvalInput = {
    serviceId: 'service-1',
    artistId: 'artist-1',
    itemType: 'service',
    decision: 'approve',
  };

  await assert.rejects(
    moderateMarketplaceListing(approvalInput, { auth: { uid: 'artist-1', token: {} } }),
    (error) => error.code === 'permission-denied',
  );
  const firstResult = await moderateMarketplaceListing(approvalInput, {
    auth: { uid: 'admin-1', token: {} },
  });
  assert.equal(firstResult.changed, true);
  assert.equal(firstResult.notificationCreated, true);
  assert.equal(documents.get('services/service-1').status, 'approved');
  const getNotificationDocuments = () => [...documents.entries()]
    .filter(([path]) => path.startsWith('users/artist-1/notifications/'));
  const notificationDocuments = getNotificationDocuments();
  assert.equal(notificationDocuments.length, 1);
  assert.equal(notificationDocuments[0][1].type, 'service_status');
  assert.equal(notificationDocuments[0][1].recipientId, 'artist-1');
  assert.equal(firstResult.notificationAvailable, true);

  const secondResult = await moderateMarketplaceListing(approvalInput, {
    auth: { uid: 'admin-1', token: {} },
  });
  assert.equal(secondResult.changed, false);
  assert.equal(getNotificationDocuments().length, 1);

  const removalInput = {
    serviceId: 'service-2',
    artistId: 'artist-1',
    itemType: 'service',
    decision: 'remove',
  };
  const removalResult = await moderateMarketplaceListing(removalInput, {
    auth: { uid: 'admin-1', token: {} },
  });
  assert.equal(removalResult.changed, true);
  assert.equal(removalResult.notificationCreated, true);
  assert.equal(documents.has('services/service-2'), false);
  assert.equal(
    getNotificationDocuments().find(([, notification]) => notification.status === 'rejected')?.[1].type,
    'service_status',
  );

  const retryResult = await moderateMarketplaceListing(removalInput, {
    auth: { uid: 'admin-1', token: {} },
  });
  assert.equal(retryResult.notificationCreated, false);
  assert.equal(documents.has('users/artist-1/services/service-2'), false);
  assert.equal(getNotificationDocuments().length, 2);
});
