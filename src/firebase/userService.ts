// src/firebase/userService.ts
import { doc, getDoc, getFirestore, setDoc } from 'firebase/firestore';
import { auth } from './firebaseConfig';
import { createLegalConsentRecord, type LegalConsentSelection } from './legalConsent';
import { omitUndefinedValues } from './firestoreData';

export const createUserProfile = async (
  uid: string,
  email: string,
  phone: string,
  role: 'client' | 'artist',
  legalConsent: LegalConsentSelection,
  artistDetails?: {
    storeName?: string;
    storeBio?: string;
    city?: string;
    categories?: string[];
  },
) => {
  if (!uid || auth.currentUser?.uid !== uid) {
    throw new Error('The authenticated account does not match the profile ID.');
  }

  const db = getFirestore();
  const userRef = doc(db, 'users', uid);
  const userData = omitUndefinedValues({
    uid,
    email: email || '',
    phoneNumber: phone || '',
    role,
    createdAt: new Date().toISOString(),
    legalConsent: createLegalConsentRecord(legalConsent),
    ...(role === 'artist'
      ? {
          storeName: artistDetails?.storeName?.trim() || '',
          ...(artistDetails?.storeBio?.trim() ? { storeBio: artistDetails.storeBio.trim() } : {}),
          city: artistDetails?.city?.trim() || '',
          categories: Array.isArray(artistDetails?.categories)
            ? artistDetails.categories.filter((category) => typeof category === 'string' && category.trim())
            : [],
        }
      : {}),
  });
  await setDoc(userRef, userData);
};

export const getUserRole = async (uid: string) => {
  const db = getFirestore();
  const userRef = doc(db, 'users', uid);
  const userSnap = await getDoc(userRef);
  if (userSnap.exists()) {
    return userSnap.data().role;
  }
  return null;
};
