// app/_layout.tsx
import 'react-native-reanimated';

import { useFrameworkReady } from '@/hooks/useFrameworkReady';
import { AppProvider } from '@/src/context/AppContext';
import { AuthProvider, useAuth } from '@/src/context/AuthContext';
import {
  Poppins_400Regular,
  Poppins_500Medium,
  Poppins_600SemiBold,
  Poppins_700Bold,
} from '@expo-google-fonts/poppins';
import { useFonts } from 'expo-font';
import { SplashScreen, Stack, useRootNavigationState, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { doc, updateDoc } from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { ArtistStoreProvider } from '../src/components/artist/ArtistStore';
import { db } from '../src/firebase/firebaseConfig';
import { canLoadExpoNotifications } from '../src/services/notificationAvailability';
import {
  getAnnouncementNotificationRoute,
  getAdminNotificationRoute,
  getMessageNotificationRoute,
  getOrderNotificationRoute,
  getServiceStatusNotificationRoute,
} from '../src/services/orderNotificationRouting';

type NotificationResponse = import('expo-notifications').NotificationResponse;

// Prevent splash screen from auto-hiding
SplashScreen.preventAutoHideAsync();

// Inner layout component that has access to auth context
function RootLayoutInner() {
  useFrameworkReady();
  const router = useRouter();
  const rootNavigationState = useRootNavigationState();
  const { user, loading: authLoading } = useAuth();
  const [lastNotificationResponse, setLastNotificationResponse] = useState<NotificationResponse | null>(null);
  const notificationsModuleRef = useRef<typeof import('expo-notifications') | null>(null);
  const handledNotificationRef = useRef<string | null>(null);

  const [fontsLoaded, fontError] = useFonts({
    'Poppins-Regular': Poppins_400Regular,
    'Poppins-Medium': Poppins_500Medium,
    'Poppins-SemiBold': Poppins_600SemiBold,
    'Poppins-Bold': Poppins_700Bold,
  });
  useEffect(() => {
    console.info('[native-diag] root:notification-response-setup:start');
    if (!canLoadExpoNotifications()) {
      console.info('[notifications] Skipping notification response setup: native notification modules are unavailable');
      return;
    }

    let isActive = true;
    let responseSubscription: { remove: () => void } | undefined;

    console.info('[native-diag] root:notification-module-import:start');
    import('expo-notifications')
      .then((Notifications) => {
        if (!isActive) return;

        notificationsModuleRef.current = Notifications;
        console.info('[native-diag] root:add-notification-response-listener:start');
        responseSubscription = Notifications.addNotificationResponseReceivedListener(
          setLastNotificationResponse,
        );
        console.info('[native-diag] root:add-notification-response-listener:complete');
        console.info('[native-diag] root:get-last-notification-response:start');
        return Notifications.getLastNotificationResponseAsync().then((response) => {
          console.info('[native-diag] root:get-last-notification-response:complete');
          if (isActive && response) setLastNotificationResponse(response);
        });
      })
      .catch((error) => {
        console.warn('[notifications] Notification response handling is unavailable in this app build:', error);
        console.error('[native-diag] root:notification-response-setup:failed', error);
      });

    return () => {
      isActive = false;
      responseSubscription?.remove();
      notificationsModuleRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  useEffect(() => {
    if (!lastNotificationResponse) {
      handledNotificationRef.current = null;
      return;
    }
    if (authLoading || !rootNavigationState?.key) return;
    const request = lastNotificationResponse.notification.request;
    const responseId = request.identifier;
    if (handledNotificationRef.current === responseId) return;
    if (!user) {
      router.replace('/auth');
      return;
    }

    const responseData = request.content.data;
    const data = responseData && typeof responseData === 'object' && !Array.isArray(responseData)
      ? responseData as Record<string, unknown>
      : {};
    if (
      typeof data.notificationId === 'string' &&
      /^[A-Za-z0-9_-]{1,128}$/.test(data.notificationId)
    ) {
      void updateDoc(doc(db, 'users', user.uid, 'notifications', data.notificationId), {
        isRead: true,
      }).catch((error) => {
        console.warn('[notifications] failed marking tapped notification read:', error);
      });
    }

    handledNotificationRef.current = responseId;
    const announcementDestination = getAnnouncementNotificationRoute(data, user);
    const messageDestination = getMessageNotificationRoute(data, user);
    const serviceStatusDestination = getServiceStatusNotificationRoute(data, user);
    const adminDestination = getAdminNotificationRoute(data, user);
    const orderDestination = getOrderNotificationRoute(data, user);
    if (adminDestination) {
      router.push(adminDestination);
    } else if (orderDestination) {
      router.push(orderDestination);
    } else if (announcementDestination) {
      router.push(announcementDestination);
    } else if (messageDestination) {
      router.push(messageDestination);
    } else if (serviceStatusDestination) {
      router.push(serviceStatusDestination);
    } else if (data.orderId !== undefined) {
      Alert.alert('Notification unavailable', 'This order notification is invalid or no longer available.');
      if (user.role === 'artist') {
        router.replace('/(artist)/orders');
      } else if (user.role === 'client') {
        router.replace('/(client)/(hidden)/orders');
      }
    } else if (data.type === 'message') {
      Alert.alert('Notification unavailable', 'This message notification is invalid or no longer available.');
    }
    void notificationsModuleRef.current?.clearLastNotificationResponseAsync().catch((error) => {
      console.warn('[notifications] failed clearing handled response:', error);
    });
  }, [authLoading, lastNotificationResponse, rootNavigationState?.key, router, user]);

  if (!fontsLoaded && !fontError) {
    // Show enhanced splash screen while loading
    const EnhancedSplash = require('../components/EnhancedSplash').default;
    return <EnhancedSplash />;
  }

  return (
    <>
      <Stack screenOptions={{ headerShown: false }} />
      <StatusBar style="auto" />
    </>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <AppProvider>
        <ArtistStoreProvider>
          <RootLayoutInner />
        </ArtistStoreProvider>
      </AppProvider>
    </AuthProvider>
  );
}
