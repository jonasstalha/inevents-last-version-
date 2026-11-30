import { Slot, useRouter, useSegments } from 'expo-router';
import { Bell, Briefcase, CreditCard, LayoutDashboard, LogOut, Ticket, Users } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Alert, BackHandler, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { Theme } from '../../src/constants/theme';
import { useAuth } from '../../src/context/AuthContext';
import { db } from '../../src/firebase/firebaseConfig';

const navItems = [
  { label: 'Dashboard', route: '/(admin)/dashboard', icon: LayoutDashboard },
  { label: 'Users', route: '/(admin)/users', icon: Users },
  { label: 'Services', route: '/(admin)/services', icon: Briefcase },
  { label: 'Financial', route: '/(admin)/financial', icon: CreditCard },
  { label: 'Coupons', route: '/(admin)/coupons', icon: Ticket },
] as const;

const pageTitleMap: Record<string, string> = {
  dashboard: 'Dashboard',
  users: 'Users',
  services: 'Services',
  financial: 'Financial',
  coupons: 'Coupons',
  notifications: 'Notifications',
};

export default function AdminLayout() {
  const router = useRouter();
  const { user, loading, logout } = useAuth();
  const segments = useSegments();
  const currentRoute = segments[segments.length - 1] || 'dashboard';
  const pageTitle = pageTitleMap[currentRoute] || 'Admin';
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace('/auth');
    else if (!user.isEmailVerified && user.role !== 'admin') router.replace('/email-verification');
    else if (user.role !== 'admin') router.replace(user.role === 'artist' ? '/(artist)' : '/(client)/(tabs)/home');
  }, [loading, user, router]);

  useEffect(() => {
    if (!user?.uid || user.role !== 'admin') {
      setUnreadNotificationCount(0);
      return;
    }
    const notifications = query(
      collection(db, 'users', user.uid, 'notifications'),
      where('isRead', '==', false),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    return onSnapshot(notifications, (snapshot) => {
      setUnreadNotificationCount(snapshot.size);
    }, (error) => {
      console.warn('Failed to load admin unread notification count:', error);
    });
  }, [user?.role, user?.uid]);

  useEffect(() => {
    const onBackPress = () => {
      BackHandler.exitApp();
      return true;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => sub.remove();
  }, []);

  return (
    <View style={styles.container}>
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.headerSafe}>
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>{pageTitle}</Text>
            <Text style={styles.subtitle}>Admin Panel</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={styles.headerBadge}>
              <Text style={styles.headerBadgeText}>ADMIN</Text>
            </View>
            <TouchableOpacity
              onPress={() => router.push('/(admin)/notifications')}
              style={styles.notificationButton}
              accessibilityRole="button"
              accessibilityLabel="Admin notifications"
            >
              <Bell size={19} color="#042C57" />
              {unreadNotificationCount > 0 && (
                <View style={styles.notificationBadge}>
                  <Text style={styles.notificationBadgeText}>
                    {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                Alert.alert('Logout', 'Are you sure you want to logout?', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Logout', style: 'destructive', onPress: () => {
                    void logout()
                      .then(() => router.replace('/auth'))
                      .catch((error) => {
                        console.error('Admin logout failed:', error);
                        Alert.alert('Logout failed', 'Please try again.');
                      });
                  }},
                ]);
              }}
              style={styles.logoutButton}
            >
              <LogOut size={18} color="#e53e3e" />
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaView>
      <View style={styles.content}>
        <Slot />
      </View>
      <SafeAreaView edges={['bottom']} style={styles.bottomNavSafe}>
        <View style={styles.bottomNav}>
          {navItems.map((item) => {
            const isActive = currentRoute === item.route.replace('/(admin)/', '');
            const Icon = item.icon;
            return (
              <TouchableOpacity
                key={item.route}
                style={styles.navItem}
                onPress={() => router.replace(item.route)}
                activeOpacity={0.7}
              >
                <View style={[styles.navIconWrap, isActive && styles.navIconWrapActive]}>
                  <Icon size={20} color={isActive ? '#FFFFF0' : '#042C57'} strokeWidth={isActive ? 2.5 : 1.8} />
                </View>
                <Text style={[styles.navLabel, isActive && styles.navLabelActive]}>{item.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  headerSafe: {
    backgroundColor: '#FFFFF0',
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  title: {
    fontFamily: Theme.typography.fontFamily.bold,
    fontSize: 22,
    color: Theme.colors.textDark,
  },
  subtitle: {
    fontFamily: Theme.typography.fontFamily.regular,
    fontSize: 13,
    color: Theme.colors.textLight,
    marginTop: 2,
  },
  headerBadge: {
    backgroundColor: Theme.colors.primary,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  headerBadgeText: {
    color: '#fff',
    fontSize: 11,
    fontFamily: Theme.typography.fontFamily.bold,
    letterSpacing: 1,
  },
  notificationButton: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f1f3fb',
  },
  notificationBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#e53e3e',
  },
  notificationBadgeText: { color: '#fff', fontSize: 9, fontWeight: '700' },
  logoutButton: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#fef2f2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    flex: 1,
  },
  bottomNavSafe: {
    backgroundColor: '#FFFFF0',
  },
  bottomNav: {
    flexDirection: 'row',
    backgroundColor: '#FFFFF0',
    borderTopWidth: 1,
    borderTopColor: '#E1E5EA',
    paddingTop: 6,
    paddingBottom: Platform.OS === 'ios' ? 2 : 6,
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  navIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navIconWrapActive: {
    backgroundColor: Theme.colors.primary,
  },
  navLabel: {
    fontSize: 11,
    color: '#042C57',
    marginTop: 2,
    fontFamily: Theme.typography.fontFamily.medium,
  },
  navLabelActive: {
    color: Theme.colors.success,
  },
});
