import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/src/context/AuthContext';
import { db } from '@/src/firebase/firebaseConfig';

type Announcement = {
  title: string;
  body: string;
  createdAt?: { toDate?: () => Date };
};

const isValidId = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);

export default function AnnouncementScreen() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { announcementId, notificationId } = useLocalSearchParams<{
    announcementId?: string;
    notificationId?: string;
  }>();
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/auth');
      return;
    }
    if (user.role !== 'client' && user.role !== 'artist') {
      router.replace(user.role === 'admin' ? '/(admin)/dashboard' : '/');
      return;
    }
    if (!isValidId(announcementId) || !isValidId(notificationId)) {
      setError('This announcement link is invalid.');
      setLoading(false);
      return;
    }

    let active = true;
    const loadAnnouncement = async () => {
      try {
        const notificationRef = doc(db, 'users', user.uid, 'notifications', notificationId);
        const snapshot = await getDoc(notificationRef);
        const data = snapshot.data();
        if (!snapshot.exists() || data?.type !== 'announcement' || data.announcementId !== announcementId) {
          if (active) setError('This announcement is no longer available.');
          return;
        }
        if (active) {
          setAnnouncement({
            title: typeof data.title === 'string' ? data.title : 'Announcement',
            body: typeof data.body === 'string' ? data.body : '',
            createdAt: data.createdAt,
          });
        }
        if (data.isRead !== true) await updateDoc(notificationRef, { isRead: true });
      } catch (loadError) {
        console.error('Failed to load announcement notification:', loadError);
        if (active) setError('Could not load this announcement. Please try again.');
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadAnnouncement();
    return () => {
      active = false;
    };
  }, [announcementId, authLoading, notificationId, router, user]);

  const createdAt = announcement?.createdAt?.toDate?.();

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} accessibilityRole="button">
          <Text style={styles.back}>Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Announcement</Text>
        <View style={styles.headerSpacer} />
      </View>
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color="#4C4EC7" />
        </View>
      ) : error ? (
        <View style={styles.centered}>
          <Text style={styles.error}>{error}</Text>
          <TouchableOpacity onPress={() => router.back()} style={styles.button}>
            <Text style={styles.buttonText}>Go back</Text>
          </TouchableOpacity>
        </View>
      ) : announcement ? (
        <ScrollView contentContainerStyle={styles.content}>
          {createdAt && <Text style={styles.date}>{createdAt.toLocaleDateString()}</Text>}
          <Text style={styles.title}>{announcement.title}</Text>
          <Text style={styles.body}>{announcement.body}</Text>
        </ScrollView>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#FFFFF0' },
  header: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#E1E5EA',
  },
  back: { color: '#4C4EC7', fontSize: 15 },
  headerTitle: { color: '#042C57', fontSize: 17, fontWeight: '600' },
  headerSpacer: { width: 35 },
  content: { padding: 24, gap: 16 },
  date: { color: '#6B7280', fontSize: 13 },
  title: { color: '#042C57', fontSize: 24, fontWeight: '700' },
  body: { color: '#374151', fontSize: 16, lineHeight: 25 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  error: { color: '#B91C1C', textAlign: 'center' },
  button: { backgroundColor: '#4C4EC7', borderRadius: 8, paddingHorizontal: 18, paddingVertical: 10 },
  buttonText: { color: '#FFFFFF', fontWeight: '600' },
});
