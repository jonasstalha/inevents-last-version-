import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  startAfter,
  where,
  type DocumentSnapshot,
} from 'firebase/firestore';
import type { FetchedServiceResult } from './firebaseTypes';
import { MarketplaceServiceSummary, searchMarketplace } from './marketplaceSearchService';
import app from './firebaseConfig';

const normalizeExtrasValue = (value: any): any[] => {
  if (Array.isArray(value)) {
    return value.filter(Boolean);
  }
  if (value && typeof value === 'object') {
    return Object.values(value).filter(Boolean);
  }
  return [];
};

const resolveServiceExtras = (data: any): any[] => {
  const candidates = [data?.extras, data?.addOns, data?.extraServices, data?.extraServicesList];
  for (const candidate of candidates) {
    const normalized = normalizeExtrasValue(candidate);
    if (normalized.length > 0) {
      return normalized;
    }
  }
  return normalizeExtrasValue(data?.extras ?? data?.addOns ?? data?.extraServices ?? data?.extraServicesList);
};

export const fetchMarketplaceServiceCountFromFirebase = async (): Promise<number> => {
  const db = getFirestore(app);
  const artistsSnapshot = await getDocs(query(collection(db, 'users'), where('role', '==', 'artist')));
  const serviceCounts = await Promise.all(
    artistsSnapshot.docs.map((artistDoc) =>
      getCountFromServer(collection(db, 'users', artistDoc.id, 'services')),
    ),
  );
  return serviceCounts.reduce((total, serviceCount) => total + serviceCount.data().count, 0);
};

// Fetch all services from all users
export const fetchAllServicesFromFirebase = async (pageSize: number = 300) => {
  const db = getFirestore(app);
  const allServices: any[] = [];
  const topLevelQuery = query(
    collection(db, 'services'),
    orderBy('createdAt', 'desc'),
    limit(pageSize),
  );

  try {
    const topLevelSnapshot = await getDocs(topLevelQuery);
    const mergedByIdentity = new Map<string, any>();
    topLevelSnapshot.docs.forEach((serviceDoc) => {
      const data = serviceDoc.data();
      const artistId = String(data.artistId || data.userId || '');
      const identity = artistId ? `${artistId}:${serviceDoc.id}` : `global:${serviceDoc.id}`;
      mergedByIdentity.set(identity, {
        id: serviceDoc.id,
        ...data,
        userId: artistId || data.userId,
        source: 'top-level',
      });
    });

    if (mergedByIdentity.size < pageSize) {
      const artistSnapshot = await getDocs(
        query(collection(db, 'users'), where('role', '==', 'artist'), limit(pageSize)),
      );
      const nestedSnapshots = await Promise.all(
        artistSnapshot.docs.map((artistDoc) =>
          getDocs(query(collection(db, 'users', artistDoc.id, 'services'), limit(pageSize))),
        ),
      );
      artistSnapshot.docs.forEach((artistDoc, index) => {
        nestedSnapshots[index].docs.forEach((serviceDoc) => {
          const data = serviceDoc.data();
          const artistId = String(data.artistId || data.userId || artistDoc.id);
          const identity = `${artistId}:${serviceDoc.id}`;
          if (!mergedByIdentity.has(identity)) {
            mergedByIdentity.set(identity, {
              id: serviceDoc.id,
              ...data,
              artistId,
              userId: artistId,
              source: 'nested-legacy',
              sourceNestedPath: serviceDoc.ref.path,
            });
          }
        });
      });
    }

    for (const serviceData of mergedByIdentity.values()) {
      serviceData.comments = [];
      serviceData.totalRating = Number(serviceData.totalRating || 0);
      serviceData.totalRaters = Number(serviceData.totalRaters || serviceData.ratingCount || 0);
      serviceData.ordersCount = Number(serviceData.ordersCount || 0);
      const normalizedExtras = Array.isArray(serviceData.extras)
        ? serviceData.extras
        : Array.isArray(serviceData.addOns)
          ? serviceData.addOns
          : Array.isArray(serviceData.extraServices)
            ? serviceData.extraServices
            : [];
      serviceData.extras = normalizedExtras;
      serviceData.addOns = Array.isArray(serviceData.addOns) ? serviceData.addOns : normalizedExtras;
      serviceData.extraServices = Array.isArray(serviceData.extraServices) ? serviceData.extraServices : normalizedExtras;
      allServices.push(serviceData);
    }
    return allServices.slice(0, pageSize);
  } catch (error) {
    console.error('Centralized admin service query failed; using bounded nested fallback:', error);
  }

  const usersSnap = await getDocs(
    query(collection(db, 'users'), where('role', '==', 'artist'), limit(pageSize)),
  );
  const serviceSnapshots = await Promise.all(
    usersSnap.docs.map((userDoc) =>
      getDocs(query(collection(db, 'users', userDoc.id, 'services'), limit(pageSize))),
    ),
  );
  const mergedByIdentity = new Map<string, any>();
  for (let index = 0; index < usersSnap.docs.length; index += 1) {
    const userDoc = usersSnap.docs[index];
    for (const serviceDoc of serviceSnapshots[index].docs) {
      const identity = `${userDoc.id}:${serviceDoc.id}`;
      if (!mergedByIdentity.has(identity)) {
        mergedByIdentity.set(identity, {
          id: serviceDoc.id,
          ...serviceDoc.data(),
          artistId: userDoc.id,
          userId: userDoc.id,
          source: 'nested-legacy',
          sourceNestedPath: serviceDoc.ref.path,
        });
      }
    }
  }
  for (const serviceData of mergedByIdentity.values()) {
    serviceData.comments = [];
    serviceData.totalRating = Number(serviceData.totalRating || 0);
    serviceData.totalRaters = Number(serviceData.totalRaters || serviceData.ratingCount || 0);
    serviceData.ordersCount = Number(serviceData.ordersCount || 0);
    allServices.push(serviceData);
  }
  return allServices;
};

export type AdminServicePage = {
  services: any[];
  lastSnapshot: DocumentSnapshot | null;
  hasMore: boolean;
};

export const fetchAdminServicesPage = async (
  pageSize: number = 50,
  cursor: DocumentSnapshot | null = null,
  filters: { status?: string; category?: string; artistId?: string } = {},
): Promise<AdminServicePage> => {
  const db = getFirestore(app);
  const constraints: any[] = [];
  if (filters.status && filters.status !== 'all') {
    constraints.push(where('status', '==', filters.status));
  }
  if (filters.category && filters.category !== 'all') {
    constraints.push(where('category', '==', filters.category));
  }
  if (filters.artistId) {
    constraints.push(where('artistId', '==', filters.artistId));
  }
  constraints.push(orderBy('createdAt', 'desc'));
  if (cursor) constraints.push(startAfter(cursor));
  constraints.push(limit(pageSize + 1));

  const snapshot = await getDocs(query(collection(db, 'services'), ...constraints));
  const pageDocs = snapshot.docs.slice(0, pageSize);
  const services = pageDocs.map((serviceDoc) => ({
    id: serviceDoc.id,
    ...serviceDoc.data(),
    source: 'top-level',
  }));

  return {
    services,
    lastSnapshot: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
    hasMore: snapshot.docs.length > pageSize,
  };
};

// Fetch a specific service by its ID
export const fetchServiceByIdFromFirebase = async (
  serviceId: string,
  ownerId?: string,
): Promise<FetchedServiceResult> => {
  const db = getFirestore(app);
  let resolvedOwnerId = ownerId;

  if (!resolvedOwnerId) {
    const result = await searchMarketplace<MarketplaceServiceSummary>({
      kind: 'services',
      pageSize: 1,
      filters: { serviceId },
    });
    resolvedOwnerId = result.results.find((service) => service.id === serviceId)?.userId;
  }

  if (!resolvedOwnerId) throw new Error(`Service with ID ${serviceId} not found`);

  const serviceRef = doc(db, 'users', resolvedOwnerId, 'services', serviceId);
  const serviceSnap = await getDoc(serviceRef);
  if (!serviceSnap.exists()) throw new Error(`Service with ID ${serviceId} not found`);

  const serviceData = serviceSnap.data();
  const normalizedExtras = resolveServiceExtras(serviceData);
  serviceData.extras = normalizedExtras;
  serviceData.addOns = normalizeExtrasValue(serviceData.addOns).length > 0
    ? normalizeExtrasValue(serviceData.addOns)
    : normalizedExtras;
  serviceData.extraServices = normalizeExtrasValue(serviceData.extraServices).length > 0
    ? normalizeExtrasValue(serviceData.extraServices)
    : normalizedExtras;

  let comments: Array<{ id: string; [field: string]: unknown }> = [];
  try {
    const commentsSnap = await getDocs(collection(serviceRef, 'comments'));
    comments = commentsSnap.docs.map((comment) => ({
      id: comment.id,
      ...comment.data(),
    }));
  } catch (error) {
    console.error('Error fetching comments:', error);
  }

  return {
    id: serviceSnap.id,
    ...serviceData,
    userId: resolvedOwnerId,
    comments,
  };
};
