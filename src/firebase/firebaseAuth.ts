import { createUserWithEmailAndPassword, deleteUser, signInWithEmailAndPassword, signOut, updateProfile } from 'firebase/auth';
import { doc, getFirestore, setDoc } from 'firebase/firestore';
import { auth } from './firebaseConfig';
import { registerPushTokenForUser, unregisterPushTokenForUser } from '../services/pushNotifications';
import { createLegalConsentRecord, type LegalConsentSelection } from './legalConsent';
import { omitUndefinedValues } from './firestoreData';

export const registerWithEmail = async (
  email: string,
  password: string,
  name: string,
  phoneNumber: string,
  isPhoneVerified: boolean,
  role: 'client' | 'artist',
  legalConsent: LegalConsentSelection,
  artistDetails?: {
    storeName?: string;
    storeBio?: string;
    city?: string;
    categories?: string[];
  }
) => {
  try {
    const legalConsentRecord = createLegalConsentRecord(legalConsent);
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    const user = userCredential.user;

    try {
      await updateProfile(user, { displayName: name.trim() });
      const db = getFirestore();
      const userData = omitUndefinedValues({
        uid: user.uid,
        email: user.email || email,
        name: name.trim(),
        phoneNumber: String(phoneNumber || '').trim(),
        isPhoneVerified,
        role,
        createdAt: new Date().toISOString(),
        legalConsent: legalConsentRecord,
        ...(role === 'artist'
          ? {
              storeName: artistDetails?.storeName?.trim() || '',
              ...(artistDetails?.storeBio?.trim()
                ? { storeBio: artistDetails.storeBio.trim() }
                : {}),
              city: artistDetails?.city?.trim() || '',
              categories: Array.isArray(artistDetails?.categories)
                ? artistDetails.categories.filter((category) => typeof category === 'string' && category.trim())
                : [],
              rating: 0,
              totalRatings: 0,
            }
          : {}),
      });
      await setDoc(doc(db, 'users', user.uid), userData);
    } catch (error) {
      try {
        await deleteUser(user);
      } catch (cleanupError) {
        console.error('Failed to remove Auth account after profile creation failed:', cleanupError);
      }
      throw error;
    }

    return userCredential;
  } catch (error: any) {
    console.error('Registration error:', error);
    throw new Error(error.message || 'Registration failed');
  }
};

export const loginWithEmail = async (email: string, password: string) => {
  const previousUser = auth.currentUser;
  const shouldRestorePreviousToken = Boolean(
    previousUser &&
    previousUser.email?.toLowerCase() !== email.trim().toLowerCase(),
  );
  try {
    if (previousUser && shouldRestorePreviousToken) {
      await unregisterPushTokenForUser(previousUser.uid);
    }
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    return userCredential;
  } catch (error: any) {
    if (previousUser && shouldRestorePreviousToken && auth.currentUser?.uid === previousUser.uid) {
      try {
        await registerPushTokenForUser(previousUser.uid);
      } catch (restoreError) {
        console.error('Failed to restore push registration after account switch failed:', restoreError);
      }
    }
    console.error('Login error:', error);
    throw new Error(error.message || 'Login failed');
  }
};

export const logout = async () => {
  try {
    if (auth.currentUser) {
      await unregisterPushTokenForUser(auth.currentUser.uid);
    }
    await signOut(auth);
  } catch (error: any) {
    console.error('Logout error:', error);
    throw new Error(error.message || 'Logout failed');
  }
};
