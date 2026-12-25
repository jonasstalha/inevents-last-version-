import { collection, doc, getDoc, getDocs, getFirestore, query, setDoc, where } from 'firebase/firestore';
import app from './firebaseConfig';
import { REWARDS_CONFIG } from './rewardsService';
import { getPointsConfig, PointsConfigResult } from './pointsConfigService';

const db = getFirestore(app);

/**
 * Setup rules—helper used by the profile on mount.
 * Pulls live rules from Firestore so userStatsService calculation logic (below)
 * always uses the same dynamic values as rewardsService.
 */
let _statsRules: {
  orderPoints:              number;
  ticketPoints:             number;
  spendingRatePerMad:       number;
} = {
  orderPoints:             REWARDS_CONFIG.orderPoints,
  ticketPoints:            REWARDS_CONFIG.ticketPoints,
  spendingRatePerMad:      10,
};

// Cache to prevent repeated loads
let _rulesLoadInProgress = false;
let _rulesLastLoaded = 0;
const RULES_CACHE_TTL = 60000; // 1 minute cache

export async function loadStatsRules(): Promise<void> {
  // Return immediately if load is already in progress
  if (_rulesLoadInProgress) {
    return;
  }

  // Return if cache is still valid
  const now = Date.now();
  if (_rulesLastLoaded && (now - _rulesLastLoaded) < RULES_CACHE_TTL) {
    return;
  }

  _rulesLoadInProgress = true;
  try {
    const cfg: PointsConfigResult = await getPointsConfig();
    _statsRules = {
      orderPoints:        cfg.orderPoints,
      ticketPoints:       cfg.ticketPoints,
      spendingRatePerMad: cfg.spendingRatePerMad,
    };
    _rulesLastLoaded = now;
    console.log('[userStatsService] Rules loaded:', _statsRules);
  } catch (err) {
    console.warn('[userStatsService] Could not load Firestore rules:', err);
  } finally {
    _rulesLoadInProgress = false;
  }
}

/**
 * Returns the current cached rules for use in calculations below.
 */
export function getStatsRules() {
  return { ..._statsRules };
}

export interface UserStats {
  orders: number;
  tickets: number;
  points: number;
  totalSpent: number;
  userId?: string;
  email?: string;
  name?: string;
  lastUpdated?: Date;
  level?: number;
  levelName?: string;
  nextLevelPoints?: number;
}

const CONFIRMED_ORDER_STATUSES = new Set(['accepted', 'confirmed', 'completed']);

function readOrderField(order: object, field: string): unknown {
  return field in order ? (order as Record<string, unknown>)[field] : undefined;
}

function getOrderAmount(order: object): number {
  const rawAmount =
    readOrderField(order, 'price') ??
    readOrderField(order, 'counterOfferPrice') ??
    readOrderField(order, 'totalPrice') ??
    readOrderField(order, 'total') ??
    readOrderField(order, 'clientPrice') ??
    readOrderField(order, 'budget') ??
    readOrderField(order, 'amount');
  const amount = typeof rawAmount === 'number' ? rawAmount : Number(rawAmount);
  return Number.isFinite(amount) ? amount : 0;
}

export function calculateConfirmedOrderTotalSpent(orders: readonly object[]): number {
  return orders.reduce((total, order) => (
    CONFIRMED_ORDER_STATUSES.has(String(
      readOrderField(order, 'status') ?? readOrderField(order, 'orderStatus') ?? ''
    ))
      ? total + getOrderAmount(order)
      : total
  ), 0);
}

export function calculateConfirmedOrderStatistics(orders: readonly object[]) {
  const confirmedOrders = orders.filter((order) =>
    CONFIRMED_ORDER_STATUSES.has(String(
      readOrderField(order, 'status') ?? readOrderField(order, 'orderStatus') ?? ''
    ))
  );

  return {
    orders: confirmedOrders.length,
    points: confirmedOrders.length * 100,
    totalSpent: calculateConfirmedOrderTotalSpent(orders),
  };
}

/**
 * Fetch user statistics from Firebase collections
 */
export const fetchUserStatistics = async (userId: string): Promise<UserStats> => {
  try {
    // Fetch orders from the global orders collection by clientId
    const ordersQuery = query(
      collection(db, 'orders'),
      where('clientId', '==', userId),
    );
    const ordersSnapshot = await getDocs(ordersQuery);
    const orders = ordersSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    
    // Fetch tickets from user's tickets subcollection
    const ticketsQuery = query(
      collection(db, 'users', userId, 'tickets')
    );
    const ticketsSnapshot = await getDocs(ticketsQuery);
    const tickets = ticketsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    
    // Calculate statistics
    const orderStats = calculateConfirmedOrderStatistics(orders);
    
    return {
      ...orderStats,
      tickets: tickets.length,
      level: 1,
      levelName: 'Bronze Explorer',
      nextLevelPoints: 500,
    };
    
  } catch (error) {
    console.error('Error fetching user statistics:', error);
    throw error;
  }
};

/**
 * Save user statistics to Firebase
 */
export const saveUserStatistics = async (userId: string, stats: UserStats, userInfo?: { email?: string; name?: string }): Promise<void> => {
  try {
    const userStatsRef = doc(db, 'userStatistics', userId);
    await setDoc(userStatsRef, {
      ...stats,
      userId,
      lastUpdated: new Date(),
      ...(userInfo && { email: userInfo.email, name: userInfo.name })
    }, { merge: true });
    
    console.log('✅ User statistics saved successfully');
  } catch (error) {
    console.error('❌ Error saving user statistics:', error);
    throw error;
  }
};

/**
 * Load stored statistics from Firebase
 */
export const loadStoredStatistics = async (userId: string): Promise<UserStats | null> => {
  try {
    const userStatsRef = doc(db, 'userStatistics', userId);
    const userStatsSnap = await getDoc(userStatsRef);
    
    if (userStatsSnap.exists()) {
      const data = userStatsSnap.data();
      return {
        orders: data.orders || 0,
        tickets: data.tickets || 0,
        points: data.points || 0,
        totalSpent: data.totalSpent || 0
      };
    }
    
    return null;
  } catch (error) {
    console.error('Error loading stored statistics:', error);
    return null;
  }
};

/**
 * Update statistics after a purchase is made
 */
export const updateStatisticsAfterPurchase = async (
  userId: string, 
  orderData: { total: number | string; type?: 'order' | 'ticket' }
): Promise<UserStats> => {
  try {
    // Get current stats
    const currentStats = await loadStoredStatistics(userId) || {
      orders: 0,
      tickets: 0,
      points: 0,
      totalSpent: 0
    };
    
    const orderAmount   = typeof orderData.total === 'number' ? orderData.total : parseFloat(orderData.total || '0') || 0;
    const isTicketPurchase = orderData.type === 'ticket';

    // ── Firestore-backed rules ────────────────────────────────────────────────
    const rules = _statsRules;           // populated at mount by `loadStatsRules()`
    const newOrderPoints      = isTicketPurchase ? 0 : rules.orderPoints;
    const newTicketPoints     = isTicketPurchase ? rules.ticketPoints : 0;
    const newSpendingPoints   = Math.floor(orderAmount / rules.spendingRatePerMad);
    // ────────────────────────────────────────────────────────────────────────
    
    const updatedStats: UserStats = {
      orders: currentStats.orders + (isTicketPurchase ? 0 : 1),
      tickets: currentStats.tickets + (isTicketPurchase ? 1 : 0),
      points: currentStats.points + newOrderPoints + newTicketPoints + newSpendingPoints,
      totalSpent: currentStats.totalSpent + orderAmount
    };
    
    // Save updated stats
    await saveUserStatistics(userId, updatedStats);
    
    return updatedStats;
    
  } catch (error) {
    console.error('Error updating statistics after purchase:', error);
    throw error;
  }
};

/**
 * Award bonus points to user (for promotions, achievements, etc.)
 */
export const awardBonusPoints = async (userId: string, points: number, reason?: string): Promise<UserStats> => {
  try {
    const currentStats = await loadStoredStatistics(userId) || {
      orders: 0,
      tickets: 0,
      points: 0,
      totalSpent: 0
    };
    
    const updatedStats: UserStats = {
      ...currentStats,
      points: currentStats.points + points
    };
    
    await saveUserStatistics(userId, updatedStats);
    
    console.log(`✅ Awarded ${points} bonus points to user ${userId}. Reason: ${reason || 'Bonus'}`);
    
    return updatedStats;
    
  } catch (error) {
    console.error('Error awarding bonus points:', error);
    throw error;
  }
};

/**
 * Get user statistics with real-time calculation
 */
export const getUserStatistics = async (userId: string): Promise<UserStats> => {
  try {
    // Always fetch fresh data for accurate statistics
    const freshStats = await fetchUserStatistics(userId);
    
    // Save the fresh stats
    await saveUserStatistics(userId, freshStats);
    
    return freshStats;
  } catch (error) {
    console.error('Error getting user statistics:', error);
    // Fallback to stored stats if fresh fetch fails
    const storedStats = await loadStoredStatistics(userId);
    return storedStats || { orders: 0, tickets: 0, points: 0, totalSpent: 0 };
  }
};

/**
 * Recalculate and fix user statistics from existing data
 * This function will scan all existing orders and tickets and recalculate points
 */
export const recalculateUserStatistics = async (userId: string): Promise<UserStats> => {
  try {
    console.log(`🔄 Recalculating statistics for user: ${userId}`);

    // Ensure we use the latest Firestore rules for the recalculation
    await loadStatsRules();

    // Get fresh statistics by re-scanning all data
    const freshStats = await fetchUserStatistics(userId);
    
    // Force save the corrected statistics
    await saveUserStatistics(userId, freshStats);
    
    console.log('✅ Statistics recalculated and saved:', freshStats);
    return freshStats;
    
  } catch (error) {
    console.error('❌ Error recalculating user statistics:', error);
    throw error;
  }
};

/**
 * Debug function to check where user data is stored
 */
export const debugUserDataLocations = async (userId: string) => {
  try {
    console.log(`🔍 Debugging data locations for user: ${userId}`);
    
    // Check user's orders subcollection
    const userOrdersRef = collection(db, 'users', userId, 'orders');
    const userOrdersSnapshot = await getDocs(userOrdersRef);
    console.log(`📦 Found ${userOrdersSnapshot.docs.length} orders in users/${userId}/orders`);
    
    // Check user's tickets subcollection  
    const userTicketsRef = collection(db, 'users', userId, 'tickets');
    const userTicketsSnapshot = await getDocs(userTicketsRef);
    console.log(`🎫 Found ${userTicketsSnapshot.docs.length} tickets in users/${userId}/tickets`);
    
    // Check if orders exist in global collection
    try {
      const globalOrdersQuery = query(
        collection(db, 'orders'),
        where('clientId', '==', userId)
      );
      const globalOrdersSnapshot = await getDocs(globalOrdersQuery);
      console.log(`🌐 Found ${globalOrdersSnapshot.docs.length} orders in global orders collection`);
    } catch (error) {
      console.log('⚠️  No access to global orders collection');
    }
    
    // Check if tickets exist in global collection
    try {
      const globalTicketsQuery = query(
        collection(db, 'userTickets'),
        where('userId', '==', userId)
      );
      const globalTicketsSnapshot = await getDocs(globalTicketsQuery);
      console.log(`🌐 Found ${globalTicketsSnapshot.docs.length} tickets in global userTickets collection`);
    } catch (error) {
      console.log('⚠️  No access to global userTickets collection');
    }
    
    return {
      userOrders: userOrdersSnapshot.docs.length,
      userTickets: userTicketsSnapshot.docs.length
    };
    
  } catch (error) {
    console.error('❌ Error debugging user data locations:', error);
    return null;
  }
};
