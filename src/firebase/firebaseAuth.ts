import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, updateProfile } from 'firebase/auth';
import { doc, getFirestore, setDoc } from 'firebase/firestore';
import { auth } from './firebaseConfig';
import { registerPushTokenForUser, unregisterPushTokenForUser } from '../services/pushNotifications';
import { createLegalConsentRecord, type LegalConsentSelection } from './legalConsent';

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

    // Update profile with display name
    await updateProfile(user, { displayName: name });

    // Create user document in Firestore
    const db = getFirestore();
    const userData: any = {
      uid: user.uid,
      email: user.email,
      name,
      phoneNumber,
      isPhoneVerified,
      role,
      createdAt: new Date().toISOString(),
      legalConsent: legalConsentRecord,
    };

    // Add artist-specific fields if role is artist
    if (role === 'artist' && artistDetails) {
      userData.storeName = artistDetails.storeName || '';
      userData.storeBio = artistDetails.storeBio || '';
      userData.city = artistDetails.city || '';
      userData.categories = artistDetails.categories || [];
      userData.rating = 0;
      userData.totalRatings = 0;
    }

    await setDoc(doc(db, 'users', user.uid), userData);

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
