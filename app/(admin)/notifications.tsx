import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { collection, doc, limit, onSnapshot, orderBy, query, updateDoc, where } from 'firebase/firestore';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/src/context/AuthContext';
import { db } from '@/src/firebase/firebaseConfig';
import { getAdminNotificationRoute } from '@/src/services/orderNotificationRouting';

type AdminNotification = {
  id: string;
  title?: string;
  body?: string;
  type?: string;
  isRead?: boolean;
  createdAt?: { toDate?: () => Date };
  [key: string]: unknown;
};

type AnnouncementSummary = {
  id: string;
  title?: string;
  audience?: string;
  status?: string;
  processedCount?: number;
  notificationCount?: number;
  createdAt?: { toDate?: () => Date };
};

const formatDate = (value: { toDate?: () => Date } | undefined) => {
  const date = value?.toDate?.();
  return date instanceof Date && Number.isFinite(date.getTime()) ? date.toLocaleString() : 'Recently';
};

export default function AdminNotificationsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<AdminNotification[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    if (!user?.uid || user.role !== 'admin') {
      setLoading(false);
      setError('Admin access is required.');
      return;
    }

    setLoading(true);
    setError(null);
    const notificationsQuery = query(
      collection(db, 'users', user.uid, 'notifications'),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    const announcementsQuery = query(
      collection(db, 'announcements'),
      where('publishedBy', '==', user.uid),
      orderBy('createdAt', 'desc'),
      limit(20),
    );
    let hasNotifications = false;
    let hasAnnouncements = false;
    const finishIfReady = () => {
      if (hasNotifications && hasAnnouncements) setLoading(false);
    };

    const unsubscribeNotifications = onSnapshot(notificationsQuery, (snapshot) => {
      setNotifications(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
      hasNotifications = true;
      finishIfReady();
    }, (listenError) => {
      console.error('Failed to load admin notification history:', listenError);
      setError('Could not load admin notification history.');
      setLoading(false);
    });
    const unsubscribeAnnouncements = onSnapshot(announcementsQuery, (snapshot) => {
      setAnnouncements(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
      hasAnnouncements = true;
      finishIfReady();
    }, (listenError) => {
      console.error('Failed to load announcement history:', listenError);
      setError('Could not load announcement history.');
      setLoading(false);
    });

    return () => {
      unsubscribeNotifications();
      unsubscribeAnnouncements();
    };
  }, [retryKey, user?.role, user?.uid]);

  const openNotification = async (notification: AdminNotification) => {
    if (user?.uid && !notification.isRead) {
      try {
        await updateDoc(doc(db, 'users', user.uid, 'notifications', notification.id), { isRead: true });
      } catch (readError) {
        console.error('Failed to mark admin notification as read:', readError);
        Alert.alert('Notification not marked as read', 'Please try again.');
        return;
      }
    }
    const destination = getAdminNotificationRoute(notification, user);
    if (destination) router.push(destination);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Text style={styles.title}>Notifications</Text>
        <Text style={styles.subtitle}>Recent admin activity and announcements</Text>
      </View>
      {loading ? (
        <View style={styles.centered}><ActivityIndicator size="large" color="#4C4EC7" /></View>
      ) : error ? (
        <View style={styles.centered}>
          <Text style={styles.error}>{error}</Text>
          <TouchableOpacity onPress={() => setRetryKey((key) => key + 1)} style={styles.retryButton}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          contentContainerStyle={styles.list}
          data={[
            ...notifications.map((item) => ({ kind: 'notification' as const, item })),
            ...announcements.map((item) => ({ kind: 'announcement' as const, item })),
          ].sort((left, right) => {
            const leftDate = left.item.createdAt?.toDate?.().getTime() || 0;
            const rightDate = right.item.createdAt?.toDate?.().getTime() || 0;
            return rightDate - leftDate;
          })}
          keyExtractor={(item) => `${item.kind}:${item.item.id}`}
          ListEmptyComponent={<Text style={styles.empty}>No admin activity yet.</Text>}
          renderItem={({ item }) => item.kind === 'notification' ? (
            <TouchableOpacity
              onPress={() => void openNotification(item.item)}
              style={[styles.card, !item.item.isRead && styles.unreadCard]}
              accessibilityRole="button"
            >
              <Text style={styles.cardTitle}>{item.item.title || 'Admin notification'}</Text>
              <Text style={styles.cardBody}>{item.item.body || 'Open to view related admin activity.'}</Text>
              <Text style={styles.date}>{formatDate(item.item.createdAt)}</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{item.item.title || 'Announcement'}</Text>
              <Text style={styles.cardBody}>
                {item.item.status || 'pending'} · {item.item.audience || 'selected'} audience ·{' '}
                {item.item.processedCount || 0} processed · {item.item.notificationCount || 0} notifications created
              </Text>
              <Text style={styles.date}>{formatDate(item.item.createdAt)}</Text>
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#FFFFF0' },
  header: { paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: '#E1E5EA' },
  title: { color: '#042C57', fontSize: 22, fontWeight: '700' },
  subtitle: { color: '#6B7280', fontSize: 13, marginTop: 4 },
  list: { padding: 16, gap: 10 },
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 16, gap: 6 },
  unreadCard: { borderWidth: 1, borderColor: '#4C4EC7' },
  cardTitle: { color: '#042C57', fontSize: 16, fontWeight: '600' },
  cardBody: { color: '#4B5563', fontSize: 14, lineHeight: 20 },
  date: { color: '#8A9AAA', fontSize: 12 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  empty: { color: '#6B7280', textAlign: 'center', paddingVertical: 40 },
  error: { color: '#B91C1C', textAlign: 'center' },
  retryButton: { backgroundColor: '#4C4EC7', borderRadius: 8, paddingVertical: 10, paddingHorizontal: 18 },
  retryText: { color: '#fff', fontWeight: '600' },
});
