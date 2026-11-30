/**
 * Add a new ticket to Firestore under the artist's account with proper validation
 */
export const addTicketToFirebase = async (artistId: string, ticket: TicketData) => {
  try {
    console.log('[addTicketToFirebase] Called with artistId:', artistId);
    
    // Validate required fields
    if (!ticket.name) throw new Error('Ticket name is required');
    if (!ticket.price) throw new Error('Ticket price is required');
    if (!ticket.location) throw new Error('Event location is required');
    if (!ticket.category) throw new Error('Ticket category is required');
    
    const db = getFirestore();
    const ticketsRef = collection(db, 'users', artistId, 'tickets');
    
    // Fetch artist info to include in the ticket
    const artistRef = doc(db, 'users', artistId);
    const artistSnap = await getDoc(artistRef);
    let artistInfo = {};
    
    if (artistSnap.exists()) {
      const { displayName, photoURL, email, phoneNumber } = artistSnap.data() || {};
      artistInfo = {
        artistName: displayName || 'Unknown Artist',
        artistPhoto: photoURL || null,
        artistEmail: email || null,
        artistPhone: phoneNumber || null,
      };
    }
    
    // Ensure ticket types have proper format
    const validatedTicketTypes = Array.isArray(ticket.ticketTypes) 
      ? ticket.ticketTypes.filter((t: TicketType) => t.type && (t.price || t.price === 0))
      : [];
    
    // Create a clean ticket object
    const newTicket = {
      ...ticket,
      // Format or clean fields
      name: String(ticket.name).trim(),
      price: typeof ticket.price === 'number' ? ticket.price : parseFloat(String(ticket.price)),
      location: String(ticket.location).trim(),
      description: ticket.description ? String(ticket.description).trim() : '',
      ticketTypes: validatedTicketTypes,
      // Add metadata
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      artistId,
      // Add artist info
      ...artistInfo,
      // Add visibility and status
      status: 'active',
      visibility: 'public',
      saleStart: null, // Will be set by artist later
      saleEnd: null,   // Will be set by artist later
      eventDate: null, // Will be set by artist later
      availableTickets: 100, // Default value
      soldTickets: 0,
      viewCount: 0,
    };
    
    const docRef = await addDoc(ticketsRef, newTicket);
    console.log('[addTicketToFirebase] Ticket added with ID:', docRef.id);
    
    // Return the created ticket with its ID
    return { id: docRef.id, ...newTicket };
  } catch (error) {
    console.error('[addTicketToFirebase] Error adding ticket to Firebase:', error);
    throw error;
  }
};

/**
 * Update or set user personal info in Firestore
 */
export const setUserPersonalInfo = async (artistId: string, info: any) => {
  try {
    const db = getFirestore();
    const userRef = doc(db, 'users', artistId);
    await setDoc(userRef, info, { merge: true });
    return true;
  } catch (error) {
    console.error('Error updating user personal info:', error);
    throw error;
  }
};
import {
    addDoc,
    collection,
    doc,
    getDoc,
    getCountFromServer,
    getDocs,
    getFirestore,
    limit,
    orderBy,
    query,
    serverTimestamp,
    setDoc,
    updateDoc,
    where
} from 'firebase/firestore';
import { ServiceData, ServiceItem, TicketData, TicketType } from './firebaseTypes';
import { uploadServiceImages, uploadServiceVideo } from './storageService';
/**
 * Add a new service to Firestore under the artist's account with proper validation
 */
export const addServiceToFirebase = async (
  artistId: string,
  service: ServiceData,
  serviceId?: string,
): Promise<ServiceData & { id: string }> => {
  try {
    console.log('[addServiceToFirebase] Called with artistId:', artistId);
    console.log('[addServiceToFirebase] Service data:', service);
    
    // Validate required fields
    if (!service.title) throw new Error('Service title is required');
    if (!service.locationName) throw new Error('Service location is required');
    if (!service.category) throw new Error('Service category is required');
    if (!service.price && service.price !== 0) throw new Error('Service price is required');
    
    // Check if artistId is valid
    if (!artistId || artistId === 'undefined' || artistId === 'null') {
      throw new Error('Invalid artist ID. Please log in again.');
    }
    
    const db = getFirestore();
    const servicesRef = collection(db, 'users', artistId, 'services');
    
    // Fetch artist info to include in the service
    const artistRef = doc(db, 'users', artistId);
    const artistSnap = await getDoc(artistRef);
    let artistInfo = {};
    
    if (artistSnap.exists()) {
      const { displayName, photoURL, email, phoneNumber } = artistSnap.data() || {};
      artistInfo = {
        artistName: displayName || 'Unknown Artist',
        artistPhoto: photoURL || null,
        artistEmail: email || null,
        artistPhone: phoneNumber || null,
      };
    }
    
    // Ensure items have proper format
    const validatedItems = Array.isArray(service.items) 
      ? service.items.filter((item: ServiceItem) => item.title && (item.price || item.price === 0))
      : [];
    
    // First, create the service in Firestore to get the ID
    // Don't include images/video fields in initial creation - they will be added after upload
    const {
      images: _images,
      thumbnails: _thumbnails,
      video: _video,
      videos: _videos,
      ...serviceWithoutMedia
    } = service;
    const newService = {
      ...serviceWithoutMedia,
      // Format or clean fields
      title: String(service.title).trim(),
      locationName: String(service.locationName).trim(),
      description: service.description ? String(service.description).trim() : '',
      items: validatedItems,
      // Add metadata
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      artistId,
      // Add artist info
      ...artistInfo,
      // Add visibility and status
      status: 'active',
      visibility: 'public',
      viewCount: 0,
      // Media will be uploaded and fields will be added after upload
    };
    
    let docRef: any;
    if (serviceId) {
      // Create document with provided ID
      docRef = doc(db, 'users', artistId, 'services', serviceId);
      await setDoc(docRef, newService as any);
      console.log('[addServiceToFirebase] Service created with provided ID:', serviceId);
    } else {
      docRef = await addDoc(servicesRef, newService as any);
      console.log('[addServiceToFirebase] Service added with generated ID:', docRef.id);
    }
    
    void (async () => {
      try {
        const imageUploadPromise = (async () => {
          let uploadedImages: { images: string[]; thumbnails: Array<string | null> } = {
            images: [],
            thumbnails: [],
          };
          if (service.images && service.images.length > 0) {
            const allAreUrls = service.images.every((uri: string) =>
              typeof uri === 'string' && (uri.startsWith('http://') || uri.startsWith('https://')),
            );
            if (allAreUrls) {
              uploadedImages = {
                images: service.images as string[],
                thumbnails: service.thumbnails || Array(service.images.length).fill(null),
              };
            } else {
              const imageAssets = service.images.map((uri, index) => ({
                uri,
                width: 0,
                height: 0,
                type: 'image' as const,
                fileName: `image_${index}.jpg`,
              }));
              uploadedImages = await uploadServiceImages(imageAssets, artistId, docRef.id);
            }
          }
          return uploadedImages;
        })();

        let videoUrl: string | undefined;
        if (service.video) {
          const videoAsset = {
            uri: service.video,
            width: 0,
            height: 0,
            type: 'video' as const,
            fileName: 'service_video.mp4',
          };
          videoUrl = await uploadServiceVideo(videoAsset, artistId, docRef.id);
        }

        const videoUrls: string[] = [];
        if (Array.isArray(service.videos) && service.videos.length > 0) {
          const allAreUrls = service.videos.every((uri: string) =>
            typeof uri === 'string' && (uri.startsWith('http://') || uri.startsWith('https://')),
          );
          if (allAreUrls) {
            videoUrls.push(...service.videos as string[]);
          } else {
            for (let index = 0; index < service.videos.length; index += 1) {
              videoUrls.push(await uploadServiceVideo({
                uri: service.videos[index],
                width: 0,
                height: 0,
                type: 'video',
                fileName: `service_video_${index}.mp4`,
              }, artistId, docRef.id));
            }
          }
        }

        const uploadedImages = await imageUploadPromise;
        const updateData: {
          images?: string[];
          thumbnails?: Array<string | null>;
          image?: string;
          cover?: string;
          video?: string;
          videos?: string[];
        } = {};
        if (uploadedImages.images.length > 0) {
          updateData.images = uploadedImages.images;
          updateData.thumbnails = uploadedImages.thumbnails;
          updateData.image = uploadedImages.images[0];
          updateData.cover = uploadedImages.images[0];
        }
        if (videoUrl) updateData.video = videoUrl;
        if (videoUrls.length > 0) {
          updateData.videos = videoUrls;
          if (!updateData.video) updateData.video = videoUrls[0];
        }

        if (Object.keys(updateData).length > 0) {
          await updateDoc(docRef, updateData);
          console.log('[addServiceToFirebase] Background media upload completed:', docRef.id);
        }
      } catch (mediaError) {
        console.error('[addServiceToFirebase] Background service media upload failed:', mediaError);
      }
    })();

    return {
      ...service,
      ...artistInfo,
      id: docRef.id,
      createdAt: service.createdAt || new Date(),
      updatedAt: service.updatedAt || new Date(),
      status: 'active',
      visibility: 'public',
      images: (service.images || []).filter((uri) =>
        typeof uri === 'string' && (uri.startsWith('http://') || uri.startsWith('https://')),
      ),
      video: service.video?.startsWith('http://') || service.video?.startsWith('https://')
        ? service.video
        : undefined,
      videos: (service.videos || []).filter((uri) =>
        typeof uri === 'string' && (uri.startsWith('http://') || uri.startsWith('https://')),
      ),
    };
  } catch (error) {
    console.error('[addServiceToFirebase] Error adding service to Firebase:', error);
    throw error;
  }
};
/**
 * Firebase Artists Service
 * Fetches real artists from Firestore users collection
 */

import { Artist } from '../models/types';

const db = getFirestore();

export const fetchArtistCountFromFirebase = async (): Promise<number> => {
  const snapshot = await getCountFromServer(
    query(collection(db, 'users'), where('role', '==', 'artist')),
  );
  return snapshot.data().count;
};

const getStoredArtistRating = (data: Record<string, unknown>): number => {
  for (const value of [data.averageRating, data.avgRating, data.rating]) {
    if (value === null || value === undefined || value === '') continue;
    const rating = Number(value);
    if (Number.isFinite(rating) && rating > 0 && rating <= 5) return rating;
  }
  return 0;
};

const getStoredArtistRatingCount = (data: Record<string, unknown>): number => {
  for (const value of [data.ratingCount, data.reviewCount, data.reviewsCount, data.totalRatings]) {
    if (value === null || value === undefined || value === '') continue;
    const count = Number(value);
    if (Number.isFinite(count) && count > 0) return Math.floor(count);
  }
  return 0;
};

/**
 * Fetch all users with role 'artist' from Firebase
 */
export const fetchArtistsFromFirebase = async (): Promise<Artist[]> => {
  try {
    console.log('🎨 Fetching artists from Firebase...');
    
    // Query users collection for artists (role === 'artist')
    const usersRef = collection(db, 'users');
    const artistsQuery = query(usersRef, where('role', '==', 'artist'));
    const querySnapshot = await getDocs(artistsQuery);
    
    if (querySnapshot.empty) {
      console.log('⚠️ No artists found in Firebase');
      return [];
    }
    
    const artists: Artist[] = [];
    
    querySnapshot.forEach((doc) => {
      const userData = doc.data();
      console.log(`👨‍🎨 Processing artist: ${userData.name}`);
      
      // Use store name if available, otherwise use real name
      const artistName = userData.storeName || userData.name || userData.fullName || userData.displayName || 'Professional Artist';
      const profileImage = userData.profileImage || 
                          userData.image || 
                          userData.avatar || 
                          generateArtistImage(artistName);
      
      // Transform Firebase user data to Artist format
      const artist: Artist = {
        id: doc.id,
        email: userData.email || '',
        name: artistName,
        role: 'artist',
        profileImage: profileImage,
        bio: generateArtistBio(userData.specialization, userData),
        storeId: userData.storeId || `store-${doc.id}`,
        storeName: userData.storeName || '',
        rating: getStoredArtistRating(userData),
        ratingCount: getStoredArtistRatingCount(userData),
        categories: parseCategories(userData.specialization, userData.categories),
        location: formatLocation(userData.region, userData.location, userData.city, userData.country),
        featured: userData.featured || userData.isVerified || Math.random() > 0.7,
        specialization: userData.specialization || '',
        createdAt: userData.signupDate?.toDate() || userData.createdAt?.toDate() || new Date(),
      };
      
      artists.push(artist);
    });
    
    console.log(`✅ Successfully fetched ${artists.length} artists from Firebase`);
    return artists;
    
  } catch (error) {
    console.error('❌ Error fetching artists from Firebase:', error);
    throw error;
  }
};

/**
 * Generate a default placeholder image for artists without profile pictures
 * Creates a colored avatar with the first letter of their name
 */
const generateArtistImage = (name?: string): string => {
  if (!name) {
    name = 'A'; // Default fallback
  }
  
  const firstLetter = name.charAt(0).toUpperCase();
  
  // Generate a consistent color based on the first letter
  const colors = [
    '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEAA7',
    '#DDA0DD', '#98D8C8', '#F7DC6F', '#BB8FCE', '#85C1E9',
    '#F8C471', '#82E0AA', '#F1948A', '#85C1E9', '#D7BDE2'
  ];
  
  const colorIndex = firstLetter.charCodeAt(0) % colors.length;
  const backgroundColor = colors[colorIndex];
  
  // Create avatar URL with UI Avatars service
  return `https://ui-avatars.com/api/?name=${firstLetter}&background=${backgroundColor.substring(1)}&color=fff&size=400&font-size=0.6&bold=true`;
};

/**
 * Fetch a specific artist by ID from Firebase
 */
export const fetchArtistById = async (artistId: string): Promise<Artist | null> => {
  try {
    console.log(`🎨 Fetching artist with ID: ${artistId} from Firebase...`);
    
    const db = getFirestore();
    const artistRef = doc(db, 'users', artistId);
    const artistSnapshot = await getDoc(artistRef);
    
    if (!artistSnapshot.exists()) {
      console.log(`⚠️ No artist found with ID: ${artistId}`);
      return null;
    }
    
    const userData = artistSnapshot.data();
    console.log(`👨‍🎨 Processing artist: ${userData.name || 'Unknown'}`);
    
    // Use store name if available, otherwise use real name
    const artistName = userData.storeName || userData.name || userData.fullName || userData.displayName || 'Professional Artist';
    const profileImage = userData.profileImage || 
                        userData.image || 
                        userData.avatar || 
                        generateArtistImage(artistName);
    
    // Transform Firebase user data to Artist format
    // Handle different date formats safely
    let createdAtDate = new Date();
    try {
      if (userData.signupDate && typeof userData.signupDate.toDate === 'function') {
        createdAtDate = userData.signupDate.toDate();
      } else if (userData.createdAt) {
        if (typeof userData.createdAt.toDate === 'function') {
          createdAtDate = userData.createdAt.toDate();
        } else if (userData.createdAt instanceof Date) {
          createdAtDate = userData.createdAt;
        } else if (typeof userData.createdAt === 'string') {
          createdAtDate = new Date(userData.createdAt);
        }
      }
    } catch (dateError) {
      console.warn('Date conversion error:', dateError);
      // Fall back to current date
    }

    const artist: Artist = {
      id: artistSnapshot.id,
      email: userData.email || '',
      name: artistName,
      role: 'artist',
      profileImage: profileImage,
      phoneNumber: userData.phoneNumber || userData.phone || '',
      bio: generateArtistBio(userData.specialization, userData),
      storeId: userData.storeId || `store-${artistSnapshot.id}`,
      rating: getStoredArtistRating(userData),
      ratingCount: getStoredArtistRatingCount(userData),
      categories: parseCategories(userData.specialization, userData.categories),
      location: formatLocation(userData.region, userData.location, userData.city, userData.country),
      featured: userData.featured || userData.isVerified || Math.random() > 0.7,
      specialization: userData.specialization || '',
      createdAt: createdAtDate,
    };
    
    console.log(`✅ Successfully fetched artist: ${artist.name} from Firebase`);
    return artist;
    
  } catch (error) {
    console.error('❌ Error fetching artist from Firebase:', error);
    throw error;
  }
};

/**
 * Generate professional bio based on specialization and user data
 */
const generateArtistBio = (specialization?: string, userData?: any): string => {
  // Use real bio from Firebase if available
  if (userData?.bio && userData.bio.trim().length > 10) {
    return userData.bio;
  }
  
  if (userData?.description && userData.description.trim().length > 10) {
    return userData.description;
  }
  
  // Professional bio templates based on specialization
  const bioTemplates = {
    'Corporate Events': [
      'Professional event organizer with extensive experience in corporate functions, conferences, and business gatherings. Specializing in seamless execution and memorable experiences.',
      'Expert in corporate event planning with a proven track record of delivering high-quality business events, team building activities, and professional conferences.',
      'Dedicated corporate event specialist focused on creating impactful business experiences through meticulous planning and attention to detail.',
    ],
    'Wedding Planning': [
      'Passionate wedding planner committed to making your special day absolutely perfect. With years of experience creating magical moments and stress-free celebrations.',
      'Expert wedding coordinator specializing in creating dream weddings that reflect each couple\'s unique love story and vision.',
      'Professional wedding planner with a keen eye for detail and a passion for bringing couples\' dream weddings to life with elegance and style.',
    ],
    'Audio/Visual Services': [
      'Professional A/V technician providing cutting-edge sound and visual solutions for events of all sizes. Ensuring crystal-clear audio and stunning visuals.',
      'Expert in audio-visual technology with extensive experience in live events, conferences, and entertainment productions.',
      'Specialized A/V professional dedicated to delivering high-quality technical solutions that enhance every event experience.',
    ],
    'Catering': [
      'Master chef and catering specialist creating exceptional culinary experiences for all types of events and celebrations.',
      'Professional caterer with expertise in diverse cuisines and dietary requirements, ensuring delicious food for every occasion.',
      'Experienced culinary artist specializing in event catering with a passion for creating memorable dining experiences.',
    ],
    'Photography': [
      'Professional photographer capturing beautiful, candid moments and creating lasting memories for weddings, events, and special occasions.',
      'Expert photographer with an artistic eye for detail, specializing in event photography and creating stunning visual stories.',
      'Passionate photographer dedicated to preserving life\'s most precious moments through creative and professional imagery.',
    ],
    'Music': [
      'Talented musician and performer bringing energy and entertainment to events with live music and professional stage presence.',
      'Professional musician with extensive experience in live performances, specializing in creating the perfect atmosphere for any event.',
      'Versatile musical artist offering live entertainment solutions for weddings, parties, and corporate events.',
    ],
    'Entertainment': [
      'Professional entertainer dedicated to bringing joy, laughter, and unforgettable experiences to events of all sizes.',
      'Expert performer specializing in interactive entertainment that engages audiences and creates lasting memories.',
      'Dynamic entertainer with a passion for creating fun, engaging experiences that delight guests of all ages.',
    ],
    'Decoration': [
      'Creative decorator and designer transforming spaces into beautiful, themed environments that perfectly match your vision.',
      'Professional event decorator with an artistic flair for creating stunning visual displays and ambiances.',
      'Expert in event styling and decoration, specializing in creating breathtaking atmospheres for memorable celebrations.',
    ],
  };
  
  const templates = bioTemplates[specialization as keyof typeof bioTemplates];
  if (templates) {
    // Use specialization and name to pick a consistent template
    const hash = (specialization || '').split('').reduce((a, b) => {
      a = ((a << 5) - a) + b.charCodeAt(0);
      return a & a;
    }, 0);
    return templates[Math.abs(hash) % templates.length];
  }
  
  return `Professional ${specialization || 'service provider'} with extensive experience in event services and customer satisfaction. Committed to delivering exceptional results for every client.`;
};

/**
 * Parse categories from specialization or categories field
 */
const parseCategories = (specialization?: string, categories?: string[] | string): string[] => {
  if (categories) {
    if (Array.isArray(categories)) {
      return categories;
    }
    if (typeof categories === 'string') {
      return [categories];
    }
  }
  
  if (specialization) {
    // Map specializations to categories
    const categoryMap: { [key: string]: string[] } = {
      'Corporate Events': ['Business', 'Corporate'],
      'Wedding Planning': ['Weddings', 'Planning'],
      'Audio/Visual Services': ['Technology', 'A/V'],
      'Catering': ['Food', 'Catering'],
      'Photography': ['Photography', 'Visual Arts'],
      'Music': ['Music', 'Entertainment'],
      'Entertainment': ['Entertainment', 'Performance'],
      'Decoration': ['Decoration', 'Design'],
    };
    
    return categoryMap[specialization] || [specialization];
  }
  
  return ['General Services'];
};

/**
 * Format location from multiple possible fields
 */
const formatLocation = (region?: string, location?: string, city?: string, country?: string): string => {
  const locationParts = [];
  
  if (city) locationParts.push(city);
  if (region && region !== city) locationParts.push(region);
  if (country && country !== region) locationParts.push(country);
  if (location && !locationParts.includes(location)) locationParts.push(location);
  
  if (locationParts.length === 0) {
    return 'Location Available Upon Request';
  }
  
  return locationParts.slice(0, 2).join(', '); // Limit to 2 parts for cleaner display
};

/**
 * Note: A duplicate implementation of fetchArtistById was removed here.
 * The implementation at line ~155 is being used instead which uses a direct document reference.
 */

/**
 * Fetch dashboard statistics for an artist
 */
export const fetchArtistDashboardStats = async (artistId: string) => {
  try {
    const db = getFirestore();
    const servicesRef = collection(db, 'users', artistId, 'services');
    const ticketsRef = collection(db, 'users', artistId, 'tickets');
    const ordersRef = collection(db, 'users', artistId, 'orders');
    
    // Get services count
    const servicesQuery = query(servicesRef, where('status', '==', 'active'));
    const servicesSnapshot = await getDocs(servicesQuery);
    const activeServices = servicesSnapshot.docs.length;
    
    // Get upcoming events
    const today = new Date();
    const ticketsQuery = query(
      ticketsRef, 
      where('eventDate', '>=', today),
      orderBy('eventDate', 'asc'),
      limit(5)
    );
    const ticketsSnapshot = await getDocs(ticketsQuery);
    const upcomingEvents = ticketsSnapshot.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        name: data.name,
        date: data.eventDate ? new Date(data.eventDate.toDate()).toLocaleDateString() : 'Date TBD',
        location: data.location || 'Location TBD'
      };
    });
    
    // Get pending orders
    const pendingOrdersQuery = query(ordersRef, where('status', '==', 'pending'));
    const pendingOrdersSnapshot = await getDocs(pendingOrdersQuery);
    const pendingOrders = pendingOrdersSnapshot.docs.length;
    
    // Calculate earnings (last 30 days)
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    
    const completedOrdersQuery = query(
      ordersRef, 
      where('status', '==', 'completed'),
      where('completedAt', '>=', thirtyDaysAgo)
    );
    const completedOrdersSnapshot = await getDocs(completedOrdersQuery);
    let earnings = 0;
    
    completedOrdersSnapshot.forEach(doc => {
      const orderData = doc.data();
      if (orderData.totalAmount) {
        earnings += orderData.totalAmount;
      }
    });
    
    // Get recent orders
    const recentOrdersQuery = query(
      ordersRef,
      orderBy('createdAt', 'desc'),
      limit(5)
    );
    const recentOrdersSnapshot = await getDocs(recentOrdersQuery);
    const recentOrders = recentOrdersSnapshot.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        service: data.serviceName || 'Unknown Service',
        client: data.clientName || 'Anonymous Client',
        date: data.createdAt ? new Date(data.createdAt.toDate()).toLocaleDateString() : 'Recent',
        status: data.status || 'unknown',
        amount: data.totalAmount || 0
      };
    });
    
    return {
      activeServices,
      upcomingEvents,
      pendingOrders,
      earnings,
      recentOrders
    };
    
  } catch (error) {
    console.error('[fetchArtistDashboardStats] Error:', error);
    return {
      activeServices: 0,
      upcomingEvents: [],
      pendingOrders: 0,
      earnings: 0,
      recentOrders: []
    };
  }
};
