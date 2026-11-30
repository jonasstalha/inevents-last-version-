import { useLocalSearchParams } from 'expo-router';
import { doc, getDoc } from 'firebase/firestore';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '@/src/context/AuthContext';
import { db } from '@/src/firebase/firebaseConfig';

type MessageDetails = {
  text: string;
  timestamp?: { toDate?: () => Date };
};

export default function MessageNotificationScreen() {
  const { messageId, senderId } = useLocalSearchParams<{
    messageId?: string;
    senderId?: string;
  }>();
  const { user, loading: authLoading } = useAuth();
  const [message, setMessage] = useState<MessageDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (authLoading) return;
    if (!user || !messageId || !senderId || !/^[A-Za-z0-9_-]{1,128}$/.test(messageId) ||
        !/^[A-Za-z0-9_-]{1,128}$/.test(senderId)) {
      setError('This message is unavailable.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    void getDoc(doc(db, 'messages', messageId))
      .then((snapshot) => {
        if (!active) return;
        const data = snapshot.data();
        if (!snapshot.exists() || data?.receiverId !== user.uid || data?.senderId !== senderId ||
            typeof data?.text !== 'string') {
          setError('This message is no longer available.');
          setMessage(null);
          return;
        }
        setMessage({ text: data.text, timestamp: data.timestamp });
      })
      .catch((loadError) => {
        console.error('Failed to load message notification:', loadError);
        if (active) setError('Could not load this message.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [authLoading, messageId, senderId, user]);

  const sentAt = message?.timestamp?.toDate?.();

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.content}>
        <Text style={styles.title}>New message</Text>
        {loading ? (
          <ActivityIndicator size="large" color="#4C4EC7" />
        ) : error ? (
          <Text style={styles.error}>{error}</Text>
        ) : (
          <>
            <Text style={styles.subtitle}>From {senderId}</Text>
            <View style={styles.messageCard}>
              <Text style={styles.message}>{message?.text}</Text>
              {sentAt instanceof Date && Number.isFinite(sentAt.getTime()) ? (
                <Text style={styles.date}>{sentAt.toLocaleString()}</Text>
              ) : null}
            </View>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#FFFFF0' },
  content: { flex: 1, padding: 20, gap: 16 },
  title: { color: '#042C57', fontSize: 22, fontWeight: '700' },
  subtitle: { color: '#6B7280', fontSize: 14 },
  messageCard: { backgroundColor: '#fff', borderRadius: 12, padding: 16, gap: 12 },
  message: { color: '#1F2937', fontSize: 16, lineHeight: 24 },
  date: { color: '#8A9AAA', fontSize: 12 },
  error: { color: '#B91C1C' },
});
