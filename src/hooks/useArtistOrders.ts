import { useEffect, useState } from 'react';
import { db } from '../firebase/firebaseConfig';
import { onSnapshot, query, where, collection } from 'firebase/firestore';
import { Order } from '../models/types';
import { useAuth } from '../context/AuthContext';
import { normalizeTimestamp, sortByCreatedAtDescending } from '../utils/timestamps';
import { normalizeOrderStatus } from '../firebase/orderService';

export function useArtistOrders() {
  const { user, loading: authLoading } = useAuth();
  const userId = user?.uid;
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) {
      setLoading(true);
      return;
    }

    if (!userId) {
      setOrders([]);
      setError(null);
      setLoading(false);
      return;
    }

    setOrders([]);
    setError(null);
    setLoading(true);

    const ordersRef = collection(db, 'orders');
    const ordersQuery = query(
      ordersRef,
      where('artistId', '==', userId),
    );

    const unsubscribe = onSnapshot(
      ordersQuery,
      (snapshot) => {
        const nextOrders: Order[] = snapshot.docs.map((doc) => {
          const data = doc.data() as any;
          return {
            id: doc.id,
            ...data,
            status: normalizeOrderStatus(data.status ?? data.orderStatus),
            createdAt: normalizeTimestamp(data.createdAt),
            updatedAt: data.updatedAt ? normalizeTimestamp(data.updatedAt) : new Date().toISOString(),
            completedAt: data.completedAt ? normalizeTimestamp(data.completedAt) : undefined,
          } as Order;
        });
        setOrders(sortByCreatedAtDescending(nextOrders));
        setLoading(false);
      },
      (err) => {
        console.error('useArtistOrders listener error:', err);
        setError(err.message);
        setLoading(false);
      },
    );

    return () => unsubscribe();
  }, [userId, authLoading]);

  return { orders, loading, error };
}
