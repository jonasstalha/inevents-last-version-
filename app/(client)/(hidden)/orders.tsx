import { OrderStatusBadge } from '@/src/components/orders/OrderStatusBadge';
import { db } from '@/src/firebase/firebaseConfig';
import { useOrders } from '@/src/hooks/useOrders';
import { Order } from '@/src/models/types';
import { sortCompletedOrders } from '@/src/utils/timestamps';
import { doc, getDoc } from 'firebase/firestore';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

const orderTabs = [
  { id: 'all', label: 'All' },
  { id: 'counter_offered', label: 'Counter Offers' },
  { id: 'pending', label: 'Pending' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'rejected', label: 'Rejected' },
];

export default function ClientOrdersScreen() {
  const router = useRouter();
  const { orders, loading, error } = useOrders();
  const [ordersView, setOrdersView] = useState<'active' | 'archived'>('active');
  const [activeTab, setActiveTab] = useState<'all' | 'pending' | 'confirmed' | 'rejected' | 'counter_offered'>('all');

  const activeOrders = useMemo(() => orders.filter((order) => order.status !== 'completed'), [orders]);
  const archivedOrders = useMemo(() => sortCompletedOrders(orders), [orders]);
  const filteredOrders = useMemo(() => {
    if (activeTab === 'all') return activeOrders;
    return activeOrders.filter((order) => order.status === activeTab);
  }, [activeOrders, activeTab]);

  const openInvoice = async (order: Order) => {
    let invoiceUrl = order.invoiceUrl;
    if (!invoiceUrl && order.status === 'completed') {
      try {
        const invoiceSnapshot = await getDoc(doc(db, 'invoices', order.invoiceId || order.id));
        if (invoiceSnapshot.exists()) {
          const invoiceData = invoiceSnapshot.data();
          invoiceUrl = invoiceData.downloadURL || invoiceData.invoiceUrl || invoiceData.pdfUrl;
        }
      } catch (error) {
        console.error('Unable to load invoice for completed order:', error);
        Alert.alert('Invoice unavailable', 'Could not load this invoice. Please try again.');
        return;
      }
    }

    if (!invoiceUrl) {
      Alert.alert('Invoice not available yet');
      return;
    }
    try {
      await Linking.openURL(invoiceUrl);
    } catch (error) {
      console.error('Unable to open invoice URL:', error);
      Alert.alert('Cannot open invoice', 'Please try again or contact support.');
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'confirmed': return '#04F188';
      case 'rejected': return '#ff3b30';
      case 'completed': return '#2563eb';
      case 'pending':
      case 'counter_offered': return '#9e9e9e';
      default: return '#e5e7eb';
    }
  };

  const getFinalPrice = (item: Order) => {
    if (item.counterOfferPrice != null) return item.counterOfferPrice;
    if (item.totalPrice != null && item.totalPrice !== (item.clientPrice ?? item.budget)) return item.totalPrice;
    return item.clientPrice ?? item.budget ?? 0;
  };

  const formatDate = (value: string | undefined) => {
    if (!value) return 'Unavailable';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'Unavailable' : date.toLocaleString();
  };

  const renderItem = ({ item }: { item: Order }) => {
    const finalPrice = getFinalPrice(item);
    return (
      <View style={[styles.card, { borderLeftWidth: 4, borderLeftColor: getStatusColor(item.status) }]}>
        <View style={styles.cardHeader}>
          <View>
            <Text style={styles.cardTitle}>{item.serviceTitle || item.gigTitle || item.ticketName || 'Order'}</Text>
            <Text style={styles.cardSubtitle}>{item.type === 'service' ? 'Service Request' : 'Ticket Booking'}</Text>
          </View>
          <OrderStatusBadge status={item.status} />
        </View>

        <Text style={styles.descriptionText}>{item.notes || item.description || 'No additional notes'}</Text>
        <Text style={styles.metaText}>Order ID: {item.id}</Text>
        {ordersView === 'archived' ? (
          <>
            <Text style={styles.metaText}>Artist: {item.artistName || 'Artist'}</Text>
            <Text style={styles.metaText}>
              {item.completedAt
                ? `Completed: ${formatDate(item.completedAt)}`
                : `Completion date unavailable; ordered ${formatDate(item.createdAt)}`}
            </Text>
            <Text style={styles.metaText}>Final status: Completed</Text>
          </>
        ) : null}
        <Text style={[styles.priceText, { color: '#04F188', fontSize: 20 }]}>{finalPrice.toFixed(2)} MAD</Text>

        <View style={styles.actionRow}>
          <TouchableOpacity
            style={styles.detailsButton}
            onPress={() => router.push({
              pathname: '/(client)/(hidden)/order/[orderId]',
              params: { orderId: item.id },
            })}
          >
            <Text style={styles.detailsButtonText}>View details</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.invoiceButton, item.status !== 'completed' && styles.disabledButton]}
            onPress={() => void openInvoice(item)}
            disabled={item.status !== 'completed'}
          >
            <Text style={styles.invoiceButtonText}>
              {item.status === 'completed' ? 'Download invoice' : 'Available after completion'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#4C4EC7" />
        <Text style={styles.loadingText}>Loading your orders...</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorText}>Unable to load orders.</Text>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <Text style={styles.pageTitle}>My Orders</Text>
      <View style={styles.viewTabRow} accessibilityRole="tablist">
        {([
          { id: 'active', label: `Active Orders (${activeOrders.length})` },
          { id: 'archived', label: `Archived Orders (${archivedOrders.length})` },
        ] as const).map((tab) => (
          <TouchableOpacity
            key={tab.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: ordersView === tab.id }}
            style={[styles.viewTabItem, ordersView === tab.id && styles.tabActive]}
            onPress={() => setOrdersView(tab.id)}
          >
            <Text style={[styles.tabText, ordersView === tab.id && styles.tabTextActive]}>{tab.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {ordersView === 'active' ? (
        <View style={styles.tabRow}>
          {orderTabs.map((tab) => (
            <TouchableOpacity
              key={tab.id}
              style={[styles.tabItem, activeTab === tab.id && styles.tabActive]}
              onPress={() => setActiveTab(tab.id as typeof activeTab)}
            >
              <Text style={[styles.tabText, activeTab === tab.id && styles.tabTextActive]}>{tab.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      <FlatList
        data={ordersView === 'active' ? filteredOrders : archivedOrders}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.listContainer}
        ListEmptyComponent={() => (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>
              {ordersView === 'archived' ? 'No completed orders yet.' : 'You have no active orders yet.'}
            </Text>
            {ordersView === 'active' ? (
              <TouchableOpacity onPress={() => router.replace('/(client)/(tabs)/search')}>
                <Text style={styles.browseText}>Browse artists</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}
        ListHeaderComponent={ordersView === 'archived' && !loading && !error
          ? () => <Text style={styles.archiveNote}>Completed orders are sorted by completion date, newest first.</Text>
          : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#FFFFF0',
    paddingTop: 24,
    paddingHorizontal: 16,
  },
  pageTitle: {
    fontSize: 24,
    fontWeight: '700',
    marginBottom: 16,
  },
  tabRow: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  viewTabRow: {
    flexDirection: 'row',
    marginBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  viewTabItem: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabItem: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: {
    borderBottomColor: '#4C4EC7',
  },
  tabText: {
    fontSize: 14,
    color: '#6b7280',
  },
  tabTextActive: {
    color: '#042C57',
    fontWeight: '700',
  },
  listContainer: {
    paddingBottom: 24,
  },
  card: {
    backgroundColor: '#FFFFF0',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 4,
  },
  cardSubtitle: {
    color: '#6b7280',
    fontSize: 13,
  },
  descriptionText: {
    color: '#4b5563',
    marginBottom: 12,
    minHeight: 40,
  },
  archiveNote: {
    color: '#6b7280',
    fontSize: 13,
    marginBottom: 12,
  },
  priceText: {
    color: '#042C57',
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 4,
  },
  metaText: {
    color: '#6b7280',
    fontSize: 13,
    marginBottom: 6,
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  detailsButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#FFFFF0',
    alignItems: 'center',
  },
  detailsButtonText: {
    color: '#4C4EC7',
    fontWeight: '700',
  },
  invoiceButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#d1fae5',
    alignItems: 'center',
  },
  invoiceButtonText: {
    color: '#0f766e',
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.6,
  },
  emptyContainer: {
    marginTop: 48,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 16,
    color: '#6b7280',
    marginBottom: 10,
  },
  browseText: {
    fontSize: 15,
    color: '#4C4EC7',
    fontWeight: '700',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 16,
    color: '#4b5563',
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorText: {
    color: '#b91c1c',
    fontSize: 16,
  },
});
