import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from './firebaseConfig';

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
  ratingCount: number;
  totalRating: number;
  totalRaters: number;
  ordersCount: number;
  providerName: string;
  providerImage: string;
  image: string;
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

export const searchMarketplace = async <T>(
  request: MarketplaceSearchRequest,
): Promise<MarketplaceSearchResponse<T>> => {
  const callable = httpsCallable<MarketplaceSearchRequest, MarketplaceSearchResponse<T>>(
    getFunctions(app),
    'searchMarketplace',
  );
  const filters = Object.fromEntries(
    Object.entries(request.filters || {}).filter(([, value]) => value !== undefined && value !== ''),
  );
  const { data } = await callable({ ...request, filters });
  return data;
};