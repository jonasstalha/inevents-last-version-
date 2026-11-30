import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { deleteDoc, deleteField, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Platform } from 'react-native';
import { auth, db } from '@/src/firebase/firebaseConfig';
import { canLoadExpoNotifications } from './notificationAvailability';

function getProjectId(): string | undefined {
  return Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
}

const pendingRegistrations = new Map<string, Promise<void>>();

async function performPushTokenRegistration(userId: string): Promise<void> {
  if (!userId) return;

  if (Platform.OS !== 'ios' && Platform.OS !== 'android') {
    console.log('[push] Skipping push token registration on unsupported platform');
    return;
  }

  if (!canLoadExpoNotifications()) {
    console.warn(
      '[push] Native notification modules are unavailable — skipping push registration. Install a matching development build.',
    );
    return;
  }

  if (!Device.isDevice) {
    console.log('[push] Skipping push token registration on simulator');
    return;
  }

  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.uid !== userId) {
    console.warn('[push] Skipping token registration: authenticated user does not match user profile');
    return;
  }

  try {
    console.info('[native-diag] push:notifications-module-import:start');
    const Notifications = (await import('expo-notifications')) as typeof import('expo-notifications');
    console.info('[native-diag] push:notifications-module-import:complete');

    console.info('[native-diag] push:set-notification-handler:start');
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
    console.info('[native-diag] push:set-notification-handler:complete');

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#4C4EC7',
        sound: 'default',
      });
    }

    console.info('[native-diag] push:get-permissions:start');
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    console.info('[native-diag] push:get-permissions:complete', { granted: existingStatus === 'granted' });

    if (existingStatus !== 'granted') {
      console.info('[native-diag] push:request-permissions:start');
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
      console.info('[native-diag] push:request-permissions:complete', { granted: status === 'granted' });
    }

    if (finalStatus !== 'granted') {
      console.warn('[push] Notification permission was not granted');
      return;
    }

    const projectId = getProjectId();
    if (!projectId) {
      throw new Error('EAS project ID is missing from the Expo app configuration');
    }
    console.info('[native-diag] push:get-expo-token:start');
    const expoTokenResponse = await Notifications.getExpoPushTokenAsync({ projectId });
    console.info('[native-diag] push:get-expo-token:complete');
    const expoPushToken = expoTokenResponse.data;

    if (auth.currentUser?.uid !== userId) {
      console.warn('[push] User changed during token registration; token was not stored');
      return;
    }

    await setDoc(doc(db, 'users', currentUser.uid, 'private', 'pushToken'), {
      token: expoPushToken,
      updatedAt: serverTimestamp(),
    }, { merge: true });

    const userRef = doc(db, 'users', currentUser.uid);
    const profileSnapshot = await getDoc(userRef);
    if (profileSnapshot.exists() && 'expoPushToken' in profileSnapshot.data()) {
      await updateDoc(userRef, {
        expoPushToken: deleteField(),
        pushTokenUpdatedAt: deleteField(),
      });
    }

    console.log('[push] Push token registered for user:', userId);
  } catch (error) {
    console.error('[push] Failed to register push token', error);
    throw error;
  }
}

export function registerPushTokenForUser(userId: string): Promise<void> {
  if (!userId) return Promise.resolve();
  const pending = pendingRegistrations.get(userId);
  if (pending) return pending;

  let registration: Promise<void>;
  registration = performPushTokenRegistration(userId).finally(() => {
    if (pendingRegistrations.get(userId) === registration) {
      pendingRegistrations.delete(userId);
    }
  });
  pendingRegistrations.set(userId, registration);
  return registration;
}

export async function unregisterPushTokenForUser(userId: string): Promise<void> {
  const pendingRegistration = pendingRegistrations.get(userId);
  if (pendingRegistration) {
    try {
      await pendingRegistration;
    } catch (error) {
      console.warn('[push] Registration failed before token cleanup; continuing cleanup', error);
    }
  }

  const currentUser = auth.currentUser;
  if (!userId || !currentUser || currentUser.uid !== userId) {
    throw new Error('Cannot unregister push token for a different authenticated user');
  }

  const userRef = doc(db, 'users', userId);
  await deleteDoc(doc(db, 'users', userId, 'private', 'pushToken'));
  const userSnapshot = await getDoc(userRef);
  if (userSnapshot.exists() && 'expoPushToken' in userSnapshot.data()) {
    await updateDoc(userRef, {
      expoPushToken: deleteField(),
      pushTokenUpdatedAt: deleteField(),
    });
  }
  console.info('[push] Push token unregistered for authenticated user');
}
