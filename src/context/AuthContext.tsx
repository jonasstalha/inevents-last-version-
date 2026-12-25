import {
  createUserWithEmailAndPassword,
  deleteUser,
  sendPasswordResetEmail,
  User as FirebaseUser,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut
} from 'firebase/auth';
import { doc, getDoc, runTransaction, setDoc } from 'firebase/firestore';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { auth, db } from '../firebase/firebaseConfig';
import {
  registerPushTokenForUser,
  unregisterPushTokenForUser,
} from '@/src/services/pushNotifications';
import { createLegalConsentRecord, type LegalConsentSelection } from '../firebase/legalConsent';
import { omitUndefinedValues } from '../firebase/firestoreData';
import { resolveAuthProfileResolution } from './authProfileResolution';

interface User {
  uid: string;
  email: string;
  name: string;
  phoneNumber: string;
  isEmailVerified: boolean;
  isPhoneVerified: boolean;
  role: 'client' | 'artist' | 'admin';
  storeName?: string;
  storeBio?: string;
  city?: string;
  categories?: string[];
}

type AuthProfileStatus = 'loading' | 'signedOut' | 'ready' | 'missing' | 'error';

interface ArtistProfileDetails {
  storeName?: string;
  storeBio?: string;
  city?: string;
  categories?: string[];
}

interface ProfileInput {
  email?: string;
  name: string;
  phoneNumber: string;
  isPhoneVerified: boolean;
  role: 'client' | 'artist';
  legalConsent: LegalConsentSelection;
  artistDetails?: ArtistProfileDetails;
}

export class UserProfileMissingError extends Error {
  readonly code = 'auth/profile-missing';

  constructor() {
    super('This account has no user profile. Complete your profile to continue.');
    this.name = 'UserProfileMissingError';
  }
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  profileStatus: AuthProfileStatus;
  login: (email: string, password: string) => Promise<User | null>;
  resetPassword: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  register: (
    email: string,
    password: string,
    name: string,
    phoneNumber: string,
    isPhoneVerified: boolean,
    role: 'client' | 'artist',
    legalConsent: LegalConsentSelection,
    artistDetails?: ArtistProfileDetails
  ) => Promise<void>;
  completeProfile: (profile: ProfileInput) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<User | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const VALID_ROLES: User['role'][] = ['client', 'artist', 'admin'];

const normalizeRole = (role: unknown): User['role'] => {
  if (typeof role !== 'string') return 'client';
  const normalized = role.trim().toLowerCase();
  return VALID_ROLES.includes(normalized as User['role'])
    ? (normalized as User['role'])
    : 'client';
};

const buildProfileData = (firebaseUser: FirebaseUser, profile: ProfileInput) =>
  omitUndefinedValues({
    uid: firebaseUser.uid,
    email: firebaseUser.email || profile.email || '',
    name: profile.name.trim(),
    phoneNumber: profile.phoneNumber.trim(),
    isPhoneVerified: profile.isPhoneVerified,
    role: profile.role,
    legalConsent: createLegalConsentRecord(profile.legalConsent),
    ...(profile.role === 'artist'
      ? {
          storeName: profile.artistDetails?.storeName?.trim() || '',
          ...(profile.artistDetails?.storeBio?.trim()
            ? { storeBio: profile.artistDetails.storeBio.trim() }
            : {}),
          city: profile.artistDetails?.city?.trim() || '',
          categories: Array.isArray(profile.artistDetails?.categories)
            ? profile.artistDetails.categories.filter(
                (category) => typeof category === 'string' && category.trim(),
              )
            : [],
        }
      : {}),
  });

const buildUserFromFirebase = (firebaseUser: FirebaseUser, profileData?: any): User => {
  const resolvedRole = normalizeRole(profileData?.role);
  return {
    uid: firebaseUser.uid,
    email: profileData?.email || firebaseUser.email || '',
    name: profileData?.name || firebaseUser.displayName || '',
    phoneNumber: profileData?.phoneNumber || firebaseUser.phoneNumber || '',
    isEmailVerified: firebaseUser.emailVerified,
    isPhoneVerified: Boolean(profileData?.isPhoneVerified),
    role: resolvedRole,
    storeName: profileData?.storeName,
    storeBio: profileData?.storeBio,
    city: profileData?.city,
    categories: Array.isArray(profileData?.categories)
      ? profileData.categories
      : undefined,
  };
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileStatus, setProfileStatus] = useState<AuthProfileStatus>('loading');
  const authEventVersionRef = useRef(0);
  const pendingProfileWritesRef = useRef(new Set<string>());
  const registrationInProgressRef = useRef(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser: FirebaseUser | null) => {
      const eventVersion = ++authEventVersionRef.current;
      if (!firebaseUser) {
        setUser(null);
        setProfileStatus('signedOut');
        setLoading(false);
        return;
      }

      setLoading(true);
      setProfileStatus('loading');
      setUser(null);
      try {
        const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
        if (eventVersion !== authEventVersionRef.current) return;
        const profileWritePending =
          pendingProfileWritesRef.current.has(firebaseUser.uid) ||
          (registrationInProgressRef.current && auth.currentUser?.uid === firebaseUser.uid);
        const profileResolution = resolveAuthProfileResolution(
          userDoc.exists(),
          profileWritePending,
        );
        if (profileResolution === 'pending') return;
        if (profileResolution === 'missing') {
          setProfileStatus('missing');
          console.warn('Authenticated account needs profile completion:', firebaseUser.uid);
          setUser(null);
          return;
        }
        setUser(buildUserFromFirebase(firebaseUser, userDoc.data()));
        setProfileStatus('ready');
      } catch (error) {
        if (eventVersion !== authEventVersionRef.current) return;
        console.error('Error fetching authenticated user profile:', error);
        setProfileStatus('error');
        setUser(null);
      } finally {
        if (eventVersion === authEventVersionRef.current) setLoading(false);
      }
    });

    return () => {
      authEventVersionRef.current += 1;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!user?.uid) return;
    registerPushTokenForUser(user.uid).catch((error) => {
      console.warn('Push token registration failed:', error);
    });
  }, [user?.uid]);

  const login = async (email: string, password: string): Promise<User | null> => {
    const previousUser = auth.currentUser;
    let previousTokenUnregistered = false;
    let signedInUid: string | null = null;
    try {
      if (
        previousUser &&
        previousUser.email?.toLowerCase() !== email.trim().toLowerCase()
      ) {
        try {
          await unregisterPushTokenForUser(previousUser.uid);
          previousTokenUnregistered = true;
        } catch (cleanupError) {
          console.error('Failed to unregister push token before account switch:', cleanupError);
        }
      }

      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      const firebaseUser = userCredential.user;
      signedInUid = firebaseUser.uid;

      const userRef = doc(db, 'users', firebaseUser.uid);
      const userDoc = await getDoc(userRef);
      if (auth.currentUser?.uid !== firebaseUser.uid) {
        throw new Error('The active account changed while loading its profile. Please retry.');
      }
      if (!userDoc.exists()) {
        setUser(null);
        setProfileStatus('missing');
        throw new UserProfileMissingError();
      }

      const userData = buildUserFromFirebase(firebaseUser, userDoc.data());
      setUser(userData);
      setProfileStatus('ready');
      return userData;
    } catch (error) {
      if (
        previousUser &&
        previousTokenUnregistered &&
        auth.currentUser?.uid === previousUser.uid
      ) {
        try {
          await registerPushTokenForUser(previousUser.uid);
        } catch (restoreError) {
          console.error('Failed to restore push registration after account switch failed:', restoreError);
        }
      }
      if (
        signedInUid &&
        auth.currentUser?.uid === signedInUid &&
        !(error instanceof UserProfileMissingError)
      ) {
        setUser(null);
        setProfileStatus('error');
      }
      console.error('Login error:', error);
      throw error;
    }
  };

  const resetPassword = async (email: string): Promise<void> => {
    await sendPasswordResetEmail(auth, email.trim());
  };

  const resendVerificationEmail = async (): Promise<void> => {
    const firebaseUser = auth.currentUser;
    if (!firebaseUser) throw new Error('Sign in before requesting a verification email.');
    await sendEmailVerification(firebaseUser);
  };

  const register = async (
    email: string,
    password: string,
    name: string,
    phoneNumber: string,
    isPhoneVerified: boolean,
    role: 'client' | 'artist',
    legalConsent: LegalConsentSelection,
    artistDetails?: ArtistProfileDetails
  ) => {
    registrationInProgressRef.current = true;
    setProfileStatus('loading');
    try {
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const firebaseUser = userCredential.user;
      pendingProfileWritesRef.current.add(firebaseUser.uid);
      try {
        const userData = buildProfileData(firebaseUser, {
          email,
          name,
          phoneNumber,
          isPhoneVerified,
          role,
          legalConsent,
          artistDetails,
        });

        await setDoc(doc(db, 'users', firebaseUser.uid), userData);
        if (auth.currentUser?.uid === firebaseUser.uid) {
          authEventVersionRef.current += 1;
          setUser(buildUserFromFirebase(firebaseUser, userData));
          setProfileStatus('ready');
        }
      } catch (error) {
        try {
          await deleteUser(firebaseUser);
        } catch (cleanupError) {
          console.error('Failed to remove Auth account after profile creation failed:', cleanupError);
        }
        throw error;
      } finally {
        pendingProfileWritesRef.current.delete(firebaseUser.uid);
      }
    } catch (error) {
      console.error('Registration error:', error);
      throw error;
    } finally {
      registrationInProgressRef.current = false;
    }
  };

  const completeProfile = async (profile: ProfileInput): Promise<User> => {
    const firebaseUser = auth.currentUser;
    if (!firebaseUser) {
      throw new Error('Sign in again before completing your profile.');
    }

    const profileRef = doc(db, 'users', firebaseUser.uid);
    const profileData = buildProfileData(firebaseUser, profile);
    pendingProfileWritesRef.current.add(firebaseUser.uid);
    try {
      const savedProfile = await runTransaction(db, async (transaction) => {
        const existingProfile = await transaction.get(profileRef);
        if (existingProfile.exists()) return existingProfile.data();
        transaction.set(profileRef, profileData);
        return profileData;
      });

      if (auth.currentUser?.uid !== firebaseUser.uid) {
        throw new Error('The active account changed while saving the profile. Please retry.');
      }

      authEventVersionRef.current += 1;
      const resolvedUser = buildUserFromFirebase(firebaseUser, savedProfile);
      setUser(resolvedUser);
      setProfileStatus('ready');
      return resolvedUser;
    } catch (error) {
      if (auth.currentUser?.uid === firebaseUser.uid) {
        setUser(null);
        setProfileStatus('missing');
      }
      console.error('Profile completion failed:', error);
      throw error;
    } finally {
      pendingProfileWritesRef.current.delete(firebaseUser.uid);
    }
  };

  const logout = async () => {
    try {
      const firebaseUser = auth.currentUser;
      if (firebaseUser) {
        try {
          await unregisterPushTokenForUser(firebaseUser.uid);
        } catch (cleanupError) {
          console.error('Failed to unregister push token during logout:', cleanupError);
        }
      }
      await signOut(auth);
      setUser(null);
      setProfileStatus('signedOut');
    } catch (error) {
      console.error('Logout error:', error);
      throw error;
    }
  };

  const refreshUser = async (): Promise<User | null> => {
    try {
      const firebaseUser = auth.currentUser;
      if (!firebaseUser) {
        setProfileStatus('signedOut');
        return null;
      }
      await firebaseUser.reload();
      const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
      if (auth.currentUser?.uid !== firebaseUser.uid) return null;
      if (!userDoc.exists()) {
        setUser(null);
        setProfileStatus('missing');
        return null;
      }
      const userData = buildUserFromFirebase(firebaseUser, userDoc.data());
      setUser(userData);
      setProfileStatus('ready');
      return userData;
    } catch (error) {
      console.error('Error refreshing user:', error);
      setProfileStatus('error');
      return null;
    }
  };

  return (
    <AuthContext.Provider value={{
      user,
      loading,
      profileStatus,
      login,
      resetPassword,
      resendVerificationEmail,
      register,
      completeProfile,
      logout,
      refreshUser,
    }}>
      {children}
    </AuthContext.Provider>
  );
};
