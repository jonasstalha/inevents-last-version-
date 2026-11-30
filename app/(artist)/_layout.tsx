// @ts-nocheck
import { Colors } from '@/constants/Colors';
import { useColorScheme } from '@/hooks/useColorScheme';
import { useAuth } from '@/src/context/AuthContext';
import { FontAwesome5, Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { getAuth } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, orderBy, query, updateDoc } from 'firebase/firestore';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { db } from '@/src/firebase/firebaseConfig';
import {
  getAnnouncementNotificationRoute,
  getMessageNotificationRoute,
  getOrderNotificationRoute,
  getServiceStatusNotificationRoute,
} from '@/src/services/orderNotificationRouting';
import { normalizeTimestamp, sortByCreatedAtDescending } from '@/src/utils/timestamps';

const Theme = {
  spacing: { sm: 8, md: 12, lg: 16 },
  typography: { fontFamily: { medium: 'System', bold: 'System' } },
};

function Header({
  title,
  unreadCount,
  onOpenNotifications,
}: {
  title: string;
  unreadCount: number;
  onOpenNotifications: () => void;
}) {
  const router = useRouter();

  return (
    <SafeAreaView edges={[ 'top' ]} style={styles.headerContainer}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{title}</Text>
        <View style={styles.headerRightIcons}>
          {title === 'Dashboard' && (
            <TouchableOpacity
              onPress={onOpenNotifications}
              style={styles.headerIconButton}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Notifications"
            >
              <Ionicons name="notifications" size={20} color="#042C57" />
              {unreadCount > 0 && (
                <View style={styles.headerNotificationBadge}>
                  <Text style={styles.headerNotificationBadgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                </View>
              )}
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={() => router.push('/(artist)/settings')}
            style={styles.headerIconButton}
            activeOpacity={0.7}
          >
            <Ionicons name="settings-outline" size={20} color="#042C57" />
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

function TabBarButton({ onPress, children }: { onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} style={styles.tabButton} accessibilityRole="button">
      <View>{children}</View>
    </Pressable>
  );
}

function ArtistTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const router = useRouter();

  // Map route names we expect
  const orderIndex = state.routes.findIndex(r => r.name === 'orders');
  const homeIndex = state.routes.findIndex(r => r.name === 'index');
  const platformIndex = state.routes.findIndex(r => r.name === 'ArtistPlatform');
  const promoIndex = state.routes.findIndex(r => r.name === 'promo-codes');
  const couponsIndex = state.routes.findIndex(r => r.name === 'coupons');

    const renderTab = (routeName: string, routeIndex: number, iconName: string, label: string) => {
    if (routeIndex === -1) return null;
    const route = state.routes[routeIndex];
    const isFocused = state.index === routeIndex;
    const onPress = () => {
      const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (!isFocused && !event.defaultPrevented) navigateToTab(route.key);
    };

    const iconColor = isFocused ? Colors.light.primary : '#042C57';
    const labelColor = isFocused ? Colors.light.primary : '#042C57';

    return (
      <TabBarButton key={routeName} onPress={onPress}>
        <View style={{ alignItems: 'center' }}>
          <FontAwesome5 name={iconName as any} size={20} color={iconColor} />
          <Text style={[styles.tabLabel, { color: labelColor }]}>{label}</Text>
        </View>
      </TabBarButton>
    );
  };

  // Center add button special
  const onAddPress = () => {
    router.push('/(artist)/ArtistPlatform?tab=ticket');
  };

  return (
    <View style={styles.tabBarContainer}>
      <SafeAreaView edges={[ 'bottom' ]} style={{ flex: 1 }}>
        <View style={styles.tabBarRow}>
          <View style={styles.tabGroup}>{renderTab('home', homeIndex, 'home', 'Home')}{renderTab('orders', orderIndex, 'inbox', 'Orders')}</View>

          <View style={styles.centerButtonWrapper}>
            <Pressable onPress={onAddPress} style={styles.centerButton} accessibilityRole="button">
              <FontAwesome5 name="plus" size={26} color="#fff" />
            </Pressable>
          </View>

          <View style={styles.tabGroup}>{renderTab('promo-codes', promoIndex, 'chart-line', 'Analytics')}{renderTab('coupons', couponsIndex, 'tags', 'Coupons')}</View>
        </View>
      </SafeAreaView>
    </View>
  );
}

export default function ArtistLayout() {
  useEffect(() => {
    console.info('[native-diag] artist:layout-mounted');
    return () => console.info('[native-diag] artist:layout-unmounted');
  }, []);

  const router = useRouter();
  const { showNotifications } = useLocalSearchParams<{ showNotifications?: string }>();
  const { user, loading } = useAuth();
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme ?? 'light'];
  const currentUserId = getAuth().currentUser?.uid;
  const [notificationFeed, setNotificationFeed] = useState<{
    userId: string | null;
    items: any[];
    loading: boolean;
    error: string | null;
  }>({ userId: null, items: [], loading: true, error: null });
  const [showNotificationModal, setShowNotificationModal] = useState(false);
  const [showAllNotifications, setShowAllNotifications] = useState(false);
  const notificationList = notificationFeed.userId === currentUserId ? notificationFeed.items : [];
  const visibleNotifications = showAllNotifications
    ? notificationList
    : notificationList.slice(0, 10);
  const notificationLoading = Boolean(currentUserId) &&
    (notificationFeed.userId !== currentUserId || notificationFeed.loading);
  const notificationError = notificationFeed.userId === currentUserId ? notificationFeed.error : null;
  const unreadCount = notificationList.filter((notification) => !notification.isRead).length;

  useEffect(() => {
    if (!currentUserId) return;
    console.info('[native-diag] artist:notification-listener:start');
    const notifQuery = query(
      collection(db, 'users', currentUserId, 'notifications'),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    return onSnapshot(notifQuery, (snap) => {
      const items = snap.docs.map((notification) => {
        const data = notification.data() as any;
        return { id: notification.id, ...data, createdAt: normalizeTimestamp(data.createdAt) };
      });
      setNotificationFeed({
        userId: currentUserId,
        items: sortByCreatedAtDescending(items),
        loading: false,
        error: null,
      });
      console.info('[native-diag] artist:notification-listener:first-snapshot', { count: items.length });
    }, (error) => {
      console.warn('[notifications] listen error:', error);
      console.error('[native-diag] artist:notification-listener:failed', error);
      setNotificationFeed((current) => ({
        userId: currentUserId,
        items: current.userId === currentUserId ? current.items : [],
        loading: false,
        error: 'Unable to load notifications. Please try again.',
      }));
    });
  }, [currentUserId, user]);

  const handleOpenNotifications = useCallback(() => {
    setShowAllNotifications(false);
    setShowNotificationModal(true);
  }, []);

  const handleCloseNotifications = useCallback(() => {
    setShowNotificationModal(false);
    setShowAllNotifications(false);
    if (showNotifications === 'true') {
      router.setParams({ showNotifications: 'false' });
    }
  }, [router, showNotifications]);

  const handleNotificationPress = useCallback(async (notification: any) => {
    if (currentUserId && !notification.isRead) {
      try {
        await updateDoc(doc(db, 'users', currentUserId, 'notifications', notification.id), { isRead: true });
      } catch (error) {
        console.error('[notifications] failed marking notification read:', error);
        setNotificationFeed((current) => current.userId === currentUserId
          ? { ...current, error: 'Could not mark this notification as read.' }
          : current);
        return;
      }
    }

    handleCloseNotifications();
    if (typeof notification.orderId === 'string') {
      const destination = getOrderNotificationRoute(
        notification,
        currentUserId ? { uid: currentUserId, role: 'artist' } : null,
      );
      if (destination) {
        router.push(destination);
      } else {
        Alert.alert('Notification unavailable', 'This order notification is invalid or no longer available.');
        router.push('/(artist)/orders');
      }
      return;
    }

    const announcementDestination = getAnnouncementNotificationRoute(
      notification,
      currentUserId ? { uid: currentUserId, role: 'artist' } : null,
    );
    if (announcementDestination) {
      router.push(announcementDestination);
      return;
    }

    const messageDestination = getMessageNotificationRoute(
      notification,
      currentUserId ? { uid: currentUserId, role: 'artist' } : null,
    );
    if (messageDestination) {
      router.push(messageDestination);
      return;
    }

    const serviceStatusDestination = getServiceStatusNotificationRoute(
      notification,
      currentUserId ? { uid: currentUserId, role: 'artist' } : null,
    );
    if (serviceStatusDestination) {
      router.push(serviceStatusDestination);
    }
  }, [currentUserId, handleCloseNotifications, router]);

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace('/auth');
    else if (!user.isEmailVerified) router.replace('/email-verification');
    else if (user.role !== 'artist' && user.role !== 'admin') router.replace('/(client)/(tabs)/home');
  }, [loading, user, router]);

  useEffect(() => {
    if (Platform.OS !== 'android' || loading || !user || (user.role !== 'artist' && user.role !== 'admin')) return;

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      BackHandler.exitApp();
      return true;
    });

    return () => subscription.remove();
  }, [loading, user]);

  const getPageTitle = (routeName: string) => {
    switch (routeName) {
      case 'index': return 'Dashboard';
      case 'orders': return 'Orders';
      case 'ArtistPlatform': return 'Add Service';
      case 'promo-codes': return 'Analytics';
      case 'coupons': return 'Coupons';
      case 'settings': return 'Settings';
      case 'public-profile': return 'Public Profile';
      default: return 'Artist';
    }
  };

  return (
    <SafeAreaProvider>
      <Tabs
        screenOptions={({ route }) => ({
          headerShown: true,
          header: () => (
            <Header
              title={getPageTitle(route.name)}
              unreadCount={unreadCount}
              onOpenNotifications={handleOpenNotifications}
            />
          ),
          tabBarStyle: { display: 'none' },
          contentStyle: { backgroundColor: colors.background, paddingBottom: Platform.OS === 'ios' ? 180 : 160 },
        })}
        tabBar={(props) => <ArtistTabBar {...props} />}
      >
        <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: ({ color }) => <FontAwesome5 name="home" color={color} size={22} /> }} />
        <Tabs.Screen name="orders" options={{ title: 'Orders', tabBarIcon: ({ color }) => <FontAwesome5 name="ticket-alt" color={color} size={22} /> }} />
        <Tabs.Screen name="ArtistPlatform" options={{ title: 'Add Service', tabBarIcon: ({ color }) => <FontAwesome5 name="plus" color={color} size={22} /> }} />
        <Tabs.Screen name="promo-codes" options={{ title: 'Analytics', tabBarIcon: ({ color }) => <FontAwesome5 name="chart-line" color={color} size={22} /> }} />
        <Tabs.Screen name="coupons" options={{ title: 'Coupons', tabBarIcon: ({ color }) => <FontAwesome5 name="tags" color={color} size={22} /> }} />
        <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
        <Tabs.Screen
          name="public-profile"
          options={{
            title: 'Public Profile',
            headerShown: false,
            contentStyle: { backgroundColor: colors.background, paddingBottom: 0 },
          }}
        />
        <Tabs.Screen
          name="order-details"
          options={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.background, paddingBottom: 0 },
          }}
        />
      </Tabs>
      <Modal
        visible={showNotificationModal || showNotifications === 'true'}
        animationType="slide"
        transparent
        onRequestClose={handleCloseNotifications}
      >
        <View style={styles.notificationModalOverlay}>
          <View style={styles.notificationModalContainer}>
            <View style={styles.notificationModalHeader}>
              <Text style={styles.notificationModalTitle}>Notifications</Text>
              <TouchableOpacity onPress={handleCloseNotifications} accessibilityRole="button" accessibilityLabel="Close notifications">
                <Ionicons name="close" size={24} color="#666" />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.notificationList}>
              {notificationLoading ? (
                <View style={styles.emptyNotifications}>
                  <ActivityIndicator size="small" color="#4C4EC7" />
                  <Text style={styles.emptyNotificationsText}>Loading notifications...</Text>
                </View>
              ) : notificationError ? (
                <View style={styles.emptyNotifications}>
                  <Text style={[styles.emptyNotificationsText, { color: '#b91c1c' }]}>{notificationError}</Text>
                </View>
              ) : notificationList.length === 0 ? (
                <View style={styles.emptyNotifications}>
                  <Ionicons name="notifications-off" size={48} color="#ddd" />
                  <Text style={styles.emptyNotificationsText}>No notifications yet</Text>
                </View>
              ) : visibleNotifications.map((notification) => (
                <TouchableOpacity
                  key={notification.id}
                  style={[styles.notificationItem, { opacity: notification.isRead ? 0.6 : 1 }]}
                  onPress={() => void handleNotificationPress(notification)}
                  accessibilityRole="button"
                >
                  <View style={[styles.notificationIcon, { backgroundColor: notification.isRead ? '#f0f0f0' : '#eef2ff' }]}>
                    <Ionicons
                      name={notification.isRead ? 'notifications-off' : 'notifications'}
                      size={20}
                      color={notification.isRead ? '#999' : '#4C4EC7'}
                      style={{ marginTop: -5 }}
                    />
                  </View>
                  <View style={styles.notificationContent}>
                    <Text style={[styles.notificationTitle, { fontWeight: notification.isRead ? '400' : '600' }]}>
                      {notification.title}
                    </Text>
                    <Text style={styles.notificationBody}>{notification.body}</Text>
                    <Text style={styles.notificationDate}>
                      {(notification.createdAt?.toDate?.() ?? new Date(notification.createdAt || 0)).toLocaleDateString()}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
              {!notificationLoading && !notificationError && notificationList.length >= 10 && (
                <TouchableOpacity
                  onPress={() => setShowAllNotifications((showAll) => !showAll)}
                  style={styles.showAllNotificationsButton}
                  accessibilityRole="button"
                >
                  <Text style={styles.showAllNotificationsText}>
                    {showAllNotifications ? 'Show less' : 'Show all'}
                  </Text>
                </TouchableOpacity>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  headerContainer: {
    backgroundColor: '#FFFFF0',
    borderBottomWidth: 0,
  },
  header: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingTop: Platform.select({ ios: 18, default: 14 }),
    paddingBottom: 0,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: { fontSize: 18, fontWeight: '700', color: '#042C57' },
  headerRightIcons: { flexDirection: 'row', alignItems: 'center' },
  headerIconButton: { padding: 10, marginLeft: 8 },
  headerNotificationBadge: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#ef4444',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 3,
  },
  headerNotificationBadgeText: { color: '#fff', fontSize: 9, fontWeight: 'bold' },
  notificationModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  notificationModalContainer: {
    maxHeight: '80%',
    borderRadius: 16,
    backgroundColor: '#FFFFF0',
    overflow: 'hidden',
  },
  notificationModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  notificationModalTitle: { fontSize: 18, fontWeight: '700', color: '#042C57' },
  notificationList: { padding: 16 },
  showAllNotificationsButton: { alignItems: 'center', paddingVertical: 10 },
  showAllNotificationsText: { color: '#4C4EC7', fontSize: 12, fontWeight: '600' },
  emptyNotifications: { padding: 40, alignItems: 'center' },
  emptyNotificationsText: { marginTop: 12, fontSize: 15, color: '#bbb' },
  notificationItem: {
    flexDirection: 'row',
    paddingVertical: 12,
    borderBottomWidth: 0.5,
    borderBottomColor: '#f0f0f0',
  },
  notificationIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  notificationContent: { flex: 1 },
  notificationTitle: { fontSize: 14, color: '#042C57' },
  notificationBody: { fontSize: 12, color: '#888', marginTop: 2 },
  notificationDate: { fontSize: 10, color: '#bbb', marginTop: 4 },
  tabBarContainer: {
    position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 999,
    backgroundColor: '#FFFFF0', borderTopWidth: 1, borderTopColor: '#E1E5EA', paddingBottom: Platform.OS === 'ios' ? 20 : 8,
    ...Platform.select({ ios: { shadowColor: '#000', shadowOffset: { width: 0, height: -6 }, shadowOpacity: 0.06, shadowRadius: 8 }, android: { elevation: 10 } }),
  },
  tabBarRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, height: 70 },
  tabGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tabButton: { paddingHorizontal: 8, minWidth: 64, alignItems: 'center' },
  tabLabel: { fontSize: 11, marginTop: 4 },
  centerButtonWrapper: { width: 84, alignItems: 'center', justifyContent: 'center' },
  centerButton: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#4C4EC7', alignItems: 'center', justifyContent: 'center', marginTop: -20, shadowColor: '#000', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.18, shadowRadius: 10, elevation: 6 },
});
