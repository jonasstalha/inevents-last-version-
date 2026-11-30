import { collection, doc, getCountFromServer, getDoc, getDocs, getFirestore, query, where } from 'firebase/firestore';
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
export const fetchAllServicesFromFirebase = async () => {
  const db = getFirestore(app);
  const usersRef = collection(db, 'users');
  const usersSnap = await getDocs(usersRef);
  const allServices: any[] = [];
  for (const userDoc of usersSnap.docs) {
    const servicesRef = collection(db, 'users', userDoc.id, 'services');
    const servicesSnap = await getDocs(servicesRef);
    for (const serviceDoc of servicesSnap.docs) {
      const serviceData: any = { id: serviceDoc.id, ...serviceDoc.data(), userId: userDoc.id };
      
      // Fetch comments to calculate rating
      try {
        const commentsRef = collection(db, 'users', userDoc.id, 'services', serviceDoc.id, 'comments');
        const commentsSnap = await getDocs(commentsRef);
        
        let totalRating = 0;
        let totalRaters = 0;
        const comments: any[] = [];
        
        commentsSnap.forEach(commentDoc => {
          const commentData = commentDoc.data();
          comments.push({ id: commentDoc.id, ...commentData });
          
          // Only count valid ratings (1-5)
          const rating = Number(commentData.rating ?? commentData.stars ?? commentData.score);
          if (Number.isFinite(rating) && rating >= 1 && rating <= 5) {
            totalRating += rating;
            totalRaters++;
          }
        });
        
        // Add calculated rating fields to service
        serviceData.comments = comments;
        serviceData.totalRating = totalRating;
        serviceData.totalRaters = totalRaters;
        serviceData.ordersCount = serviceData.ordersCount || 0;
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
      } catch (error) {
        console.error("Error fetching comments for service:", serviceDoc.id, error);
        serviceData.comments = [];
        serviceData.totalRating = 0;
        serviceData.totalRaters = 0;
        serviceData.ordersCount = 0;
        const fallbackExtras = Array.isArray(serviceData.extras)
          ? serviceData.extras
          : Array.isArray(serviceData.addOns)
            ? serviceData.addOns
            : Array.isArray(serviceData.extraServices)
              ? serviceData.extraServices
              : [];
        serviceData.extras = fallbackExtras;
        serviceData.addOns = Array.isArray(serviceData.addOns) ? serviceData.addOns : fallbackExtras;
        serviceData.extraServices = Array.isArray(serviceData.extraServices) ? serviceData.extraServices : fallbackExtras;
      }
      
      allServices.push(serviceData);
    }
  }
  return allServices;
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
