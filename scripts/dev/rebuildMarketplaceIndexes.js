const { initializeApp } = require('firebase/app');
const { getAuth, signInWithEmailAndPassword } = require('firebase/auth');
const { getFunctions, httpsCallable } = require('firebase/functions');

const firebaseConfig = {
  apiKey: 'AIzaSyA4d4sIGVIDfhMOuG75qDK_rUZiPsugcYE',
  authDomain: 'inevents-2fe56.firebaseapp.com',
  projectId: 'inevents-2fe56',
  storageBucket: 'inevents-2fe56.firebasestorage.app',
  messagingSenderId: '780609459655',
  appId: '1:780609459655:android:c4535e1323f166ef7f75e2',
};

(async () => {
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  await signInWithEmailAndPassword(auth, 'admin@inevent.ma', 'inevent2026');
  const rebuild = httpsCallable(getFunctions(app, 'us-central1'), 'rebuildMarketplaceSearchIndexes');

  let cursor = null;
  for (let iteration = 0; iteration < 20; iteration += 1) {
    const response = await rebuild({ cursor });
    const data = response.data || {};
    console.log('ITER', iteration, JSON.stringify({
      done: data.done,
      servicesIndexed: data.servicesIndexed,
      artistsIndexed: data.artistsIndexed,
      cursor: data.cursor,
    }));

    if (data.done) {
      console.log('REBUILD_COMPLETE');
      return;
    }

    cursor = data.cursor;
  }

  console.log('REBUILD_STOPPED_WITH_CURSOR', JSON.stringify(cursor));
})().catch((error) => {
  console.error('CALL_FAILED');
  console.error(error && error.message ? error.message : error);
  if (error && error.code) console.error('CODE', error.code);
  if (error && error.details) console.error('DETAILS', JSON.stringify(error.details));
  process.exit(1);
});
