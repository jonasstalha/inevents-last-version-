// Needs the Firestore emulator. From the project root:
// firebase emulators:exec --only firestore --project demo-inevent "node --test functions/adminCouponAndMirror.test.js"
const test = require('node:test');
const assert = require('node:assert/strict');

const skip = process.env.FIRESTORE_EMULATOR_HOST ? false : 'Firestore emulator is not running';
let db;
let api;
if (!skip) {
  process.env.GCLOUD_PROJECT = 'demo-inevent';
  api = require('./index');
  db = require('firebase-admin').firestore();
}

const asUser = (uid) => ({ auth: { uid, token: {} } });
const manage = (data, uid = 'boss') => api.manageAdminCoupon.run(data, asUser(uid));
const rejects = (promise, code) => assert.rejects(promise, (error) => error.code === code);
const expiry = (offsetMs) => ({ seconds: Math.floor((Date.now() + offsetMs) / 1000), nanoseconds: 0 });
const coupon = (changes = {}) => ({
  code: 'save10', serviceId: 'all', serviceName: 'All Services', artistId: 'admin', artistName: 'Admin',
  discountType: 'percentage', discountValue: 10, maxUses: 5, currentUses: 99, isActive: true,
  expiryDate: expiry(86400000), createdAt: expiry(0), minOrderValue: 0, description: 'Promo', ...changes,
});
const sync = (artistId, serviceId) =>
  api.syncAdminServiceMirror.run({}, { params: { artistId, serviceId } });
const read = async (path) => (await db.doc(path).get()).data();

test('admin coupons', { skip }, async (t) => {
  await db.doc('users/boss').set({ role: 'admin' });
  await db.doc('users/client').set({ role: 'client' });

  await t.test('only signed-in admins are allowed', async () => {
    await rejects(api.manageAdminCoupon.run({ action: 'create', coupon: coupon() }, {}), 'unauthenticated');
    await rejects(manage({ action: 'create', coupon: coupon() }, 'client'), 'permission-denied');
    await rejects(manage({ action: 'create', coupon: coupon() }, 'nobody'), 'permission-denied');
  });

  await t.test('create, pause, resume and delete', async () => {
    const { success, couponId } = await manage({ action: 'create', coupon: coupon() });
    assert.equal(success, true);
    const saved = await read(`coupons/${couponId}`);
    assert.equal(saved.code, 'SAVE10');
    assert.equal(saved.artistId, 'admin');
    assert.equal(saved.currentUses, 0);
    assert.ok(saved.expiryDate.toDate() > new Date());
    assert.ok(saved.createdAt.toDate() <= new Date());
    await manage({ action: 'update', couponId, isActive: false });
    assert.equal((await read(`coupons/${couponId}`)).isActive, false);
    await manage({ action: 'update', couponId, isActive: true });
    assert.equal((await read(`coupons/${couponId}`)).isActive, true);
    await manage({ action: 'delete', couponId });
    assert.equal(await read(`coupons/${couponId}`), undefined);
    await rejects(manage({ action: 'delete', couponId }), 'not-found');
  });

  await t.test('bad values are rejected', async () => {
    const invalid = [
      { code: '' }, { code: 'A B' }, { code: 5 }, { serviceId: '' }, { serviceId: 'a/b' },
      { artistId: 'artist' }, { discountType: 'free' }, { discountValue: 0 }, { discountValue: 101 },
      { discountValue: '10' }, { maxUses: 0 }, { maxUses: 1.5 }, { minOrderValue: -1 },
      { expiryDate: expiry(-1000) }, { expiryDate: null }, { expiryDate: {} },
    ];
    for (const changes of invalid) {
      await rejects(manage({ action: 'create', coupon: coupon({ code: 'BAD', ...changes }) }), 'invalid-argument');
    }
    await rejects(manage({ action: 'create' }), 'invalid-argument');
    await rejects(manage({ action: 'other' }), 'invalid-argument');
    await rejects(manage({ action: 'update', couponId: 'x', isActive: 'yes' }), 'invalid-argument');
    await rejects(manage({ action: 'delete', couponId: 'a/b' }), 'invalid-argument');
  });

  await t.test('codes stay unique, also when created at the same time', async () => {
    await db.doc('coupons/artist-coupon').set({ code: 'TAKEN', artistId: 'artist' });
    await rejects(manage({ action: 'create', coupon: coupon({ code: 'taken' }) }), 'already-exists');
    const results = await Promise.allSettled(
      [1, 2].map(() => manage({ action: 'create', coupon: coupon({ code: 'RACE' }) })),
    );
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  });

  await t.test('artist coupons cannot be changed', async () => {
    await rejects(manage({ action: 'update', couponId: 'artist-coupon', isActive: false }), 'permission-denied');
    await rejects(manage({ action: 'delete', couponId: 'artist-coupon' }), 'permission-denied');
    assert.ok(await read('coupons/artist-coupon'));
  });
});

test('service mirror', { skip }, async (t) => {
  await t.test('copies, updates and deletes', async () => {
    const source = db.doc('users/artist/services/one');
    await source.set({ title: 'DJ', extra: 'old', artistId: 'someone-else' });
    await sync('artist', 'one');
    const mirror = await read('services/one');
    assert.equal(mirror.title, 'DJ');
    assert.equal(mirror.artistId, 'artist');
    assert.equal(mirror.userId, 'artist');
    assert.equal(mirror.sourceNestedPath, 'users/artist/services/one');
    assert.ok(mirror.createdAt.toDate());
    await source.set({ title: 'DJ set', createdAt: new Date(1000) });
    await sync('artist', 'one');
    const updated = await read('services/one');
    assert.equal(updated.title, 'DJ set');
    assert.equal(updated.extra, undefined);
    assert.equal(updated.createdAt.toMillis(), 1000);
    await source.delete();
    await sync('artist', 'one');
    assert.equal(await read('services/one'), undefined);
  });

  await t.test('never overwrites or deletes another listing', async () => {
    await db.doc('services/two').set({ title: 'Other', artistId: 'other' });
    await db.doc('users/artist/services/two').set({ title: 'Mine' });
    await sync('artist', 'two');
    assert.equal((await read('services/two')).title, 'Other');
    await db.doc('users/artist/services/two').delete();
    await sync('artist', 'two');
    assert.equal((await read('services/two')).title, 'Other');
  });

  await t.test('adopts an older copy owned by the same artist', async () => {
    await db.doc('services/three').set({ title: 'Old', artistId: 'artist', views: 7 });
    await db.doc('users/artist/services/three').set({ title: 'New' });
    await sync('artist', 'three');
    const mirror = await read('services/three');
    assert.equal(mirror.title, 'New');
    assert.equal(mirror.views, 7);
    assert.equal(mirror.sourceNestedPath, 'users/artist/services/three');
  });
});
