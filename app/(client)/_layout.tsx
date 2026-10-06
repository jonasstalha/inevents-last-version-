import { useAuth } from '@/src/context/AuthContext';
import { FontAwesome5 } from '@expo/vector-icons';
import { Tabs, usePathname, useRouter } from 'expo-router';
import { collection, getDocs, getFirestore, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import { Bell, LogIn } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

const Theme = {
  colors: {
    primary: '#5B5BD6',
    primaryLight: '#7B7BE0',
    secondary: '#1F3A5F',
    accent: '#2ED47A',
    background: '#F5F6FA',
    card: '#FFFFFF',
    cardDark: '#F0F2F5',
    border: '#E1E5EA',
    text: '#1F3A5F',
    textSecondary: '#5A6A7A',
    textLight: '#8A9AAA',
    success: '#2ED47A',
    error: '#FF4757',
    warning: '#FFA502',
    info: '#5B5BD6',
  },
  typography: {
    fontFamily: {
      regular: 'Poppins-Regular',
      medium: 'Poppins-Medium',
      bold: 'Poppins-Bold',
      semibold: 'Poppins-SemiBold',
    },
    fontSize: {
      xs: 10,
      sm: 12,
      md: 14,
      lg: 16,
      xl: 18,
      xxl: 20,
      xxxl: 24,
    },
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    xxl: 32,
  },
  borderRadius: {
    sm: 4,
    md: 8,
    lg: 12,
    xl: 16,
    full: 9999,
  },
};

// Header component with title and right icons
function Header({ title }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);
  const notificationNavigationPending = useRef(false);
  const isNotificationsPage = pathname === '/invoices';

  useEffect(() => {
    if (!isNotificationsPage) {
      notificationNavigationPending.current = false;
    }
  }, [isNotificationsPage]);

  useEffect(() => {
    if (!user?.uid) {
      setUnreadCount(0);
      return;
    }
    const db = getFirestore();
    const notifsRef = collection(db, 'users', user.uid, 'notifications');
    const q = query(notifsRef, where('isRead', '==', false));
    const unsub = onSnapshot(q, (snap) => {
      setUnreadCount(snap.size);
    }, (err) => {
      console.warn('Failed to fetch unread count:', err);
    });
    return () => unsub();
  }, [user?.uid]);

  const handleAuthNavigation = () => {
    console.log('Navigating to auth page for login/registration');
    router.push('/auth');
  };

  const handleNotificationsPress = async () => {
    if (isNotificationsPage || notificationNavigationPending.current) return;
    notificationNavigationPending.current = true;
    router.navigate('/invoices');
    if (!user?.uid) return;
    try {
      const db = getFirestore();
      const notifsRef = collection(db, 'users', user.uid, 'notifications');
      const q = query(notifsRef, where('isRead', '==', false));
      const snap = await getDocs(q);
      const updates = snap.docs.map((d) => updateDoc(d.ref, { isRead: true }));
      await Promise.all(updates);
    } catch (err) {
      console.warn('Failed to mark notifications as read:', err);
    }
  };
  
  return (
    <SafeAreaView edges={['top']} style={styles.headerContainer}>
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>{title}</Text>
        </View>
        <View style={styles.headerRightIcons}>
          {!user && (
            <TouchableOpacity 
              onPress={handleAuthNavigation} 
              style={[styles.headerIconButton, styles.loginButton]}
              activeOpacity={0.5}
            >
              <View style={styles.iconWrapper}>
                <LogIn color={Theme.colors.primary} size={23} strokeWidth={2.5} />
              </View>
            </TouchableOpacity>
          )}
          <TouchableOpacity 
            onPress={handleNotificationsPress} 
            style={[styles.headerIconButton, styles.notificationButton]}
            disabled={isNotificationsPage}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={unreadCount > 0 ? `${unreadCount} unread notifications` : 'All notifications read'}
          >
            <View style={styles.iconWrapper}>
              <Bell color={unreadCount === 0 ? Theme.colors.error : Theme.colors.textSecondary} size={22} strokeWidth={2.4} />
              {unreadCount > 0 ? (
                <View style={[styles.notificationBadge, styles.notificationBadgeWithCount]}>
                  <Text style={styles.notificationBadgeText}>
                    {unreadCount > 99 ? '+99' : unreadCount}
                  </Text>
                </View>
              ) : null}
            </View>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

function TabBarButton({ onPress, children, isFocused }) {
  const scale = useState(new Animated.Value(1))[0];
  const translateY = useState(new Animated.Value(0))[0];

  useEffect(() => {
    if (isFocused) {
      Animated.parallel([
        Animated.sequence([
          Animated.timing(scale, {
            toValue: 1.15,
            duration: 200,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(scale, {
            toValue: 1.05,
            duration: 100,
            useNativeDriver: true,
          }),
        ]),
        Animated.timing(translateY, {
          toValue: -4,
          duration: 200,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(scale, {
          toValue: 1,
          duration: 200,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: 0,
          duration: 200,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [isFocused]);

  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7} style={styles.tabButton}>
      <Animated.View 
        style={{ 
          transform: [{ scale }, { translateY }],
          opacity: isFocused ? 1 : 0.8,
        }}
      >
        {children}
      </Animated.View>
    </TouchableOpacity>
  );
}

function CustomTabBar({ state, descriptors, navigation }) {
  const visibleTabNames = ['index', 'search', 'tickets', 'profile'];
  const visibleRoutes = state.routes.filter((route) => visibleTabNames.includes(route.name));
  
  return (
    <View style={styles.tabBarContainer}>
      <SafeAreaView edges={['bottom']} style={{flex: 1}}>
        <View style={styles.tabBar}>
          {visibleRoutes.map((route, index) => {
              const { options } = descriptors[route.key];
              const label = options.title || route.name;
              const isFocused = state.index === index;

              const onPress = () => {
                const event = navigation.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!isFocused && !event.defaultPrevented) {
                  navigation.navigate(route.name);
                }
              };

              const iconProps = {
                color: isFocused ? Theme.colors.primary : Theme.colors.textLight,
                size: 24,
                strokeWidth: isFocused ? 2.5 : 2,
              };

              const Icon = options.tabBarIcon ? options.tabBarIcon(iconProps) : null;

              return (
                <TabBarButton key={`tab-${route.name}`} onPress={onPress} isFocused={isFocused}>
                  <View style={{
                    alignItems: 'center', 
                    justifyContent: 'center',
                    paddingVertical: 6
                  }}>
                    {isFocused && <View style={{
                      width: 30,
                      height: 3,
                      backgroundColor: Theme.colors.primary,
                      borderRadius: 1.5,
                      marginBottom: 4
                    }} />}
                    {Icon}
                    <Text style={[
                      styles.tabLabel, 
                      { 
                        color: iconProps.color,
                        fontWeight: isFocused ? '600' : 'normal',
                      }
                    ]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{label}</Text>
                  </View>
                </TabBarButton>
              );
            })}
        </View>
      </SafeAreaView>
    </View>
  );
}

export default function Layout() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!router.canGoBack() && pathname !== '/') {
        router.replace('/(client)');
        return true;
      }

      return false;
    });

    return () => subscription.remove();
  }, [router, pathname]);

  // Function to get page title based on route name
  const getPageTitle = (routeName) => {
    switch (routeName) {
      case 'index':
        return 'Home';
      case 'search':
        return 'Discover';
      case 'tickets':
        return 'My Tickets';
      case 'invoices':
        return 'Invoices';
      case 'profile':
        return 'My Profile';
      default:
        return 'App';
    }
  };

  return (
    <SafeAreaProvider>
      <Tabs
        screenOptions={({ route }) => ({
          headerShown: true,
          header: () => <Header title={getPageTitle(route.name)} />,
          tabBarStyle: { display: 'none' }, // Hide default tab bar
          contentStyle: { 
            backgroundColor: Theme.colors.background,
            paddingBottom: Platform.OS === 'ios' ? 100 : 90 // Increase padding to ensure content is visible above tab bar
          },
        })}
        tabBar={(props) => <CustomTabBar {...props} />}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Home',
            tabBarIcon: ({ color, size }) => <FontAwesome5 name="home" color={color} size={size} />,
          }}
        />
        <Tabs.Screen
          name="search"
          options={{
            title: 'marketplace',
            tabBarIcon: ({ color, size }) => <FontAwesome5 name="store" color={color} size={size} />,
          }}
        />
         <Tabs.Screen
           name="tickets"
           options={{
             title: 'Tickets',
             tabBarIcon: ({ color, size }) => <FontAwesome5 name="ticket-alt" color={color} size={size} />,
           }}
          />
          <Tabs.Screen
            name="profile"
           options={{
             title: 'Profile',
             tabBarIcon: ({ color, size }) => <FontAwesome5 name="user" color={color} size={size} />,
           }}
         />
      </Tabs>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  headerContainer: {
    backgroundColor: Theme.colors.card,
    borderBottomWidth: 1,
    borderBottomColor: Theme.colors.border,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.1,
        shadowRadius: 2,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  header: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    fontFamily: Theme.typography.fontFamily.bold,
    color: Theme.colors.text,
  },
  headerRightIcons: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerIconButton: {
    padding: 8,
    marginLeft: 8,
  },
  notificationButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
  },
  tabBarContainer: {
    backgroundColor: Theme.colors.card,
    borderTopWidth: 1,
    borderTopColor: Theme.colors.border,
    paddingBottom: Platform.OS === 'ios' ? 20 : 8, // Increased padding for iOS devices for better safe area
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 999, // Ensure tab bar is above other elements
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -3 },
        shadowOpacity: 0.1,
        shadowRadius: 3,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  tabBar: {
    flexDirection: 'row',
    height: 64, // Increased height for better touch targets
    justifyContent: 'space-around',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.95)', // Make background more visible
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  tabLabel: {
    fontSize: 11,
    fontFamily: Theme.typography.fontFamily.medium,
    marginTop: 4,
  },
  iconWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  notificationBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Theme.colors.error,
    borderWidth: 1,
    borderColor: '#fff',
  },
  notificationBadgeWithCount: {
    top: -6,
    right: -10,
    width: 'auto',
    height: 18,
    minWidth: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notificationBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: 'bold',
    lineHeight: 12,
  },
  loginButton: {
    backgroundColor: 'rgba(91, 91, 214, 0.15)',
    borderRadius: 8,
    padding: 8,
    borderWidth: 1,
    borderColor: 'rgba(91, 91, 214, 0.2)',
  },
});