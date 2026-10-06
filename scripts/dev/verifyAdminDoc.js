const { initializeApp } = require('firebase/app');
const { getAuth, signInWithEmailAndPassword } = require('firebase/auth');
const { getFirestore, doc, getDoc } = require('firebase/firestore');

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
  const snap = await getDoc(doc(db, 'users', cred.user.uid));
  console.log(JSON.stringify(snap.exists() ? snap.data() : { exists: false }));
})().catch((error) => {
  console.error('DOC_QUERY_FAILED');
  console.error(error && error.message ? error.message : error);
  if (error && error.code) console.error('CODE', error.code);
  process.exit(1);
});
