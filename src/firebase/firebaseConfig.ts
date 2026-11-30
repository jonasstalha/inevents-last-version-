import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  collection,
  doc,
  initializeFirestore,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  getAuth,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
// The React Native entry exposes this export, but the shared type declaration does not.
// @ts-expect-error React Native-only Firebase Auth export
import { getReactNativePersistence } from 'firebase/auth';
import { getStorage } from 'firebase/storage';
import ReactNativeAsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

// Firebase config for inexvents-2fe56 project
const firebaseConfig = {
  apiKey: 'AIzaSyAQpK49OsA8RKDO6CofYiIDvpvJX5MnvQM',
  authDomain: 'inevents-2fe56.firebaseapp.com',
  projectId: 'inevents-2fe56',
  storageBucket: 'inevents-2fe56.firebasestorage.app',
  messagingSenderId: '780609459655',
  appId: '1:780609459655:web:27290bed9a50e9fb7f75e2',
};

const hasExistingApp = getApps().length > 0;

// Initialize app once
const app = hasExistingApp ? getApp() : initializeApp(firebaseConfig);

const auth: Auth = Platform.OS === 'web'
  ? getAuth(app)
  : initializeAuth(app, {
      persistence: getReactNativePersistence(ReactNativeAsyncStorage),
    });

// Initialize Firestore & Storage
const db = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true,
});
const storage = getStorage(app);

export { app, auth, db, storage };

// Re-export common Firestore / Storage helpers so consumers can import from
// a single path alongside `db` / `auth` / `storage`.
export {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
export { ref, uploadBytes, getDownloadURL } from 'firebase/storage';

export default app;
export const firebaseConfigObject = firebaseConfig;
