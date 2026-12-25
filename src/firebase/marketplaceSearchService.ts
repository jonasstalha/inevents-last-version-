import { getFunctions, httpsCallable } from 'firebase/functions';
import { app, auth } from './firebaseConfig';

export type MarketplaceKind = 'services' | 'artists';

export type MarketplaceCursor = {
  mode: 'browse' | 'search';
  value: string;
};

export interface MarketplaceFilters {
  category?: string;
  region?: string;
  priceMin?: number;
  priceMax?: number;
  minRating?: number;
  serviceId?: string;
}

export interface MarketplaceServiceSummary {
  id: string;
  userId: string;
  title: string;
  description: string;
  category: string;
  city: string;
  region: string;
  location: string;
  basePrice: number;
  rating: number;
  ratingCount?: number;
  reviewCount?: number;
  reviewsCount?: number;
  totalRatings?: number;
  averageRating?: number;
  avgRating?: number;
  ratingTotal?: number;
  totalRating?: number;
  totalRaters?: number;
  ordersCount: number;
  providerName: string;
  providerImage: string;
  image: string;
  thumbnail?: string;
  createdAtTimestamp: number;
}

export interface MarketplaceArtistSummary {
  id: string;
  userId: string;
  name: string;
  bio: string;
  categories: string[];
  specialization: string;
  location: string;
  city: string;
  region: string;
  profileImage: string;
  rating: number;
  ratingCount?: number;
  reviewCount?: number;
  reviewsCount?: number;
  totalRatings?: number;
  averageRating?: number;
  avgRating?: number;
  featured: boolean;
  storeId: string;
  createdAtTimestamp: number;
}

export interface MarketplaceSearchResponse<T> {
  results: T[];
  totalHits: number;
  nextCursor: MarketplaceCursor | null;
  hasMore: boolean;
}

interface MarketplaceSearchRequest {
  kind: MarketplaceKind;
  query?: string;
  pageSize?: number;
  cursor?: MarketplaceCursor | null;
  filters?: MarketplaceFilters;
  exclude?: { serviceId: string; userId: string };
}

const inFlightSearches = new Map<string, Promise<MarketplaceSearchResponse<unknown>>>();

export const searchMarketplace = async <T>(
  request: MarketplaceSearchRequest,
): Promise<MarketplaceSearchResponse<T>> => {
  const filters = Object.fromEntries(
    Object.entries(request.filters || {}).filter(([, value]) => value !== undefined && value !== ''),
  );
  const normalizedRequest = { ...request, filters };
  const requestKey = JSON.stringify(normalizedRequest);
  const existingRequest = inFlightSearches.get(requestKey);
  if (existingRequest) {
    return await existingRequest as MarketplaceSearchResponse<T>;
  }

  const pendingRequest = (async (): Promise<MarketplaceSearchResponse<T>> => {
    const callable = httpsCallable<MarketplaceSearchRequest, MarketplaceSearchResponse<T>>(
      getFunctions(app),
      'searchMarketplace',
    );
    const startedAt = Date.now();
    if (__DEV__) {
      console.info('Marketplace callable started', {
        kind: request.kind,
        queryLength: (request.query || '').trim().length,
        pageSize: request.pageSize ?? 20,
        filters,
        cursorMode: request.cursor?.mode ?? 'first-page',
        cursorValue: request.cursor?.value ?? null,
        authContextPresent: Boolean(auth.currentUser),
      });
    }
    try {
      const { data } = await callable(normalizedRequest);
      if (__DEV__) {
        console.info('Marketplace callable completed', {
          kind: request.kind,
          resultCount: data.results.length,
          totalHits: data.totalHits,
          nextCursorMode: data.nextCursor?.mode ?? null,
          nextCursorValue: data.nextCursor?.value ?? null,
          durationMs: Date.now() - startedAt,
        });
      }
      return data;
    } catch (error) {
      if (__DEV__) {
        console.warn('Marketplace callable failed', {
          kind: request.kind,
          durationMs: Date.now() - startedAt,
          error,
        });
      }
      throw error;
    }
  })();

  inFlightSearches.set(requestKey, pendingRequest);
  try {
    return await pendingRequest;
  } finally {
    if (inFlightSearches.get(requestKey) === pendingRequest) {
      inFlightSearches.delete(requestKey);
    }
  }
};