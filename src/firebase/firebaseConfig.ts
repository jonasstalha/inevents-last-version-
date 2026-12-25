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
import { connectAuthEmulator } from 'firebase/auth';
import { connectFirestoreEmulator } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';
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

const initializeFirebaseAuth = (): Auth => {
  if (Platform.OS === 'web') return getAuth(app);
  try {
    return initializeAuth(app, {
      persistence: getReactNativePersistence(ReactNativeAsyncStorage),
    });
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'auth/already-initialized'
    ) {
      return getAuth(app);
    }
    throw error;
  }
};

const auth = initializeFirebaseAuth();

// Initialize Firestore & Storage
const db = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true,
});
const storage = getStorage(app);

const useLocalEmulators =
  __DEV__ &&
  process.env.EXPO_PUBLIC_USE_EMULATORS === 'true';

if (useLocalEmulators) {
  const emulatorHost =
    process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST ||
    (Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1');

  connectAuthEmulator(auth, `http://${emulatorHost}:9099`, {
    disableWarnings: true,
  });
  connectFirestoreEmulator(db, emulatorHost, 8080);
  connectFunctionsEmulator(getFunctions(app), emulatorHost, 5001);
  console.info('[firebase] Local emulator suite enabled', {
    emulatorHost,
  });
}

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
