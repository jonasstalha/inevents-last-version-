const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { initializeApp } = require('firebase/app');
const { getAuth, signInWithEmailAndPassword } = require('firebase/auth');
const { getFirestore, doc, getDoc, collection, getDocs, query, orderBy, limit, startAfter, startAt } = require('firebase/firestore');

const functionsDir = path.join(__dirname, '..', '..', 'functions');
const envVars = {};
for (const line of fs.readFileSync(path.join(functionsDir, '.env'), 'utf8').split(/\r?\n/)) {
  if (!line || line.startsWith('#')) continue;
  const idx = line.indexOf('=');
  if (idx > 0) envVars[line.slice(0, idx)] = line.slice(idx + 1);
}
process.env.ALGOLIA_APP_ID = envVars.ALGOLIA_APP_ID;
process.env.ALGOLIA_SEARCH_API_KEY = envVars.ALGOLIA_SEARCH_API_KEY;
process.env.ALGOLIA_SERVICES_INDEX = envVars.ALGOLIA_SERVICES_INDEX;
process.env.ALGOLIA_ARTISTS_INDEX = envVars.ALGOLIA_ARTISTS_INDEX;
process.env.ALGOLIA_ADMIN_API_KEY = execSync('firebase functions:secrets:access ALGOLIA_ADMIN_API_KEY --project inevents-2fe56', {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'pipe'],
}).trim();

const makeMarketplaceSearch = require(path.join(functionsDir, 'marketplaceSearch.js'));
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
  const cred = await signInWithEmailAndPassword(auth, 'admin@inevent.ma', 'inevent2026');
  const db = getFirestore(app);
  const admin = {
    firestore: Object.assign(() => ({
      doc: (path) => ({
        get: async () => getDoc(doc(db, path)),
      }),
      collection: (path) => ({
        doc: (id) => ({
          collection: (subPath) => ({
            orderBy: (field) => ({
              limit: (n) => ({
                get: async () => {
                  const ref = collection(db, path, id, subPath);
                  const q = query(ref, orderBy(field), limit(n));
                  const snapshot = await getDocs(q);
                  return { empty: snapshot.empty, size: snapshot.size, docs: snapshot.docs };
                },
                startAfter: (cursor) => ({
                  get: async () => {
                    const ref = collection(db, path, id, subPath);
                    const q = query(ref, orderBy(field), startAfter(cursor), limit(n));
                    const snapshot = await getDocs(q);
                    return { empty: snapshot.empty, size: snapshot.size, docs: snapshot.docs };
                  },
                }),
              }),
            }),
          }),
        }),
        orderBy: (field) => ({
          limit: (n) => ({
            get: async () => {
              const ref = collection(db, path);
              const q = query(ref, orderBy(field), limit(n));
              const snapshot = await getDocs(q);
              return { empty: snapshot.empty, size: snapshot.size, docs: snapshot.docs };
            },
            startAfter: (cursor) => ({
              get: async () => {
                const ref = collection(db, path);
                const q = query(ref, orderBy(field), startAfter(cursor), limit(n));
                const snapshot = await getDocs(q);
                return { empty: snapshot.empty, size: snapshot.size, docs: snapshot.docs };
              },
            }),
            startAt: (cursor) => ({
              get: async () => {
                const ref = collection(db, path);
                const q = query(ref, orderBy(field), startAt(cursor), limit(n));
                const snapshot = await getDocs(q);
                return { empty: snapshot.empty, size: snapshot.size, docs: snapshot.docs };
              },
            }),
          }),
        }),
      }),
    }), {
      FieldPath: { documentId: () => 'documentId' },
    }),
  };

  const functions = {
    runWith: () => ({
      https: { onCall: (handler) => handler },
      firestore: { document: () => ({ onWrite: (handler) => handler }) },
    }),
    https: { HttpsError: class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } } },
    config: () => ({
      algolia: {
        app_id: process.env.ALGOLIA_APP_ID,
        search_api_key: process.env.ALGOLIA_SEARCH_API_KEY,
        admin_api_key: process.env.ALGOLIA_ADMIN_API_KEY,
        services_index: process.env.ALGOLIA_SERVICES_INDEX,
        artists_index: process.env.ALGOLIA_ARTISTS_INDEX,
      },
    }),
  };

  const exported = makeMarketplaceSearch(functions, admin);
  const result = await exported.rebuildMarketplaceSearchIndexes({}, { auth: { uid: cred.user.uid } });
  console.log('RESULT', JSON.stringify(result));
})().catch((error) => {
  console.error('SIM_FAIL');
  console.error(error && error.message ? error.message : error);
  if (error && error.code) console.error('CODE', error.code);
  if (error && error.details) console.error('DETAILS', JSON.stringify(error.details));
  process.exit(1);
});
