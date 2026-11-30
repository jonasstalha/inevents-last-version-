/**
 * Types for Firebase services
 */

export interface TicketType {
  type: string;
  price: number | string;
  available?: boolean;
  limitedQuantity?: boolean;
  quantity?: number;
}

export interface ServiceItem {
  title: string;
  price: number | string;
  description?: string;
  maxQuantity?: number | string;
}

export interface TicketData {
  name: string;
  price: number | string;
  location: string;
  description?: string;
  flyer?: string;
  ticketTypes: TicketType[];
  category: string;
  categoryName?: string;
  categories?: string[];
  createdAt?: string | Date;
  updatedAt?: string | Date;
  artistId?: string;
  eventDate?: string | Date | null;
  status?: string;
  visibility?: string;
  searchKeywords?: string[];
  [key: string]: any; // For other dynamic fields
}

export interface ServiceData {
  title: string;
  locationName: string;
  description?: string;
  category: string;
  categoryName?: string;
  categories?: string[];
  items: ServiceItem[];
  images?: string[];
  thumbnails?: Array<string | null>;
  video?: string;
  videos?: string[];
  basePrice?: number;
  serviceRadius?: number;
  createdAt?: string | Date;
  updatedAt?: string | Date;
  artistId?: string;
  status?: string;
  visibility?: string;
  searchKeywords?: string[];
  [key: string]: any; // For other dynamic fields
}

export interface FetchedServiceResult {
  id: string;
  userId: string;
  title?: string;
  name?: string;
  description?: string;
  category?: string;
  categoryName?: string;
  categories?: string[];
  price?: number | string;
  basePrice?: number;
  locationName?: string;
  location?: string;
  city?: string;
  region?: string;
  artistId?: string;
  artistName?: string;
  image?: string;
  cover?: string;
  imageUrl?: string;
  coverUrl?: string;
  images?: string[];
  thumbnails?: Array<string | null>;
  video?: string;
  videoUrl?: string;
  videoUri?: string;
  videos?: string[];
  videoUrls?: string[];
  videoUris?: string[];
  items?: FetchedServiceItem[];
  extras?: FetchedServiceItem[];
  addOns?: FetchedServiceItem[];
  extraServices?: FetchedServiceItem[];
  extraServicesList?: FetchedServiceItem[];
  deliveryTime?: string;
  tags?: string | string[];
  comments: Array<{ id: string; [field: string]: unknown }>;
}

export interface FetchedServiceItem {
  id?: string;
  title?: string;
  name?: string;
  description?: string;
  price?: number | string;
  maxQuantity?: number | string;
  type?: string;
}
