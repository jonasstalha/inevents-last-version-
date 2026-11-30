import { ImagePickerAsset } from 'expo-image-picker';
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, getFirestore, onSnapshot, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { getDownloadURL, ref as storageRef } from 'firebase/storage';
import { Gig, GigInput } from '../models/types';
import { storage } from './firebaseConfig';
import { deleteServiceImage, deleteServiceVideo, uploadServiceImages, uploadServiceVideo } from './storageService';

const isRemoteMediaUrl = (value: string): boolean =>
  value.startsWith('http://') || value.startsWith('https://') || value.startsWith('data:');

const isLocalMediaUri = (value: string): boolean =>
  value.startsWith('file://') || value.startsWith('content://');

const resolveLegacyMediaValue = async (rawValue: unknown): Promise<string | null> => {
  if (typeof rawValue !== 'string') return null;

  const value = rawValue.trim();
  if (!value) return null;
  if (isRemoteMediaUrl(value)) return value;
  if (isLocalMediaUri(value)) return null;

  try {
    return await getDownloadURL(storageRef(storage, value));
  } catch (error: any) {
    console.error('[ArtistServices] Failed to resolve legacy media path:', value, error?.code, error?.message);
    return null;
  }
};

/**
 * Migrates legacy media fields for an artist's services.
 * Converts storage paths to download URLs and drops unusable local URIs.
 */
export const migrateLegacyServiceMediaUrlsForArtist = async (artistId: string) => {
  const db = getFirestore();
  const servicesRef = collection(db, 'users', artistId, 'services');
  const snapshot = await getDocs(servicesRef);

  let scanned = 0;
  let updated = 0;
  let unresolved = 0;

  for (const serviceDoc of snapshot.docs) {
    scanned += 1;
    const data = serviceDoc.data() as any;

    const rawCandidates = [
      data?.cover,
      data?.image,
      data?.coverUrl,
      data?.imageUrl,
      ...(Array.isArray(data?.images) ? data.images : []),
    ].filter(Boolean);

    const resolvedCandidates = await Promise.all(rawCandidates.map(resolveLegacyMediaValue));
    const resolvedImages = Array.from(new Set(resolvedCandidates.filter((v): v is string => typeof v === 'string' && !!v)));

    if (resolvedImages.length === 0) {
      unresolved += 1;
      continue;
    }

    const currentImages = Array.isArray(data?.images) ? data.images.filter(Boolean) : [];
    const nextCover = resolvedImages[0] || null;
    const needsUpdate =
      JSON.stringify(currentImages) !== JSON.stringify(resolvedImages) ||
      data?.image !== nextCover ||
      data?.cover !== nextCover;

    if (!needsUpdate) continue;

    await updateDoc(doc(db, 'users', artistId, 'services', serviceDoc.id), {
      images: resolvedImages,
      image: nextCover,
      cover: nextCover,
      imageUrl: nextCover,
      coverUrl: nextCover,
      mediaMigratedAt: new Date(),
    });

    updated += 1;
  }

  return { scanned, updated, unresolved };
};

// Fetch all services (gigs) for a given artist
const mapArtistService = (artistId: string, id: string, data: Record<string, any>): Gig => ({
  id,
  artistId,
  title: data.title || '',
  description: data.description || '',
  basePrice: data.basePrice || 0,
  images: data.images || [],
  video: data.video,
  category: data.category || '',
  options: data.options || [],
  extras: data.extras || data.addOns || [],
  rating: data.rating || 0,
  reviewCount: data.reviewCount || 0,
  createdAt: data.createdAt?.toDate ? data.createdAt.toDate() : new Date(),
  orders: data.orders || [],
});

export const fetchServicesByArtistId = async (artistId: string): Promise<Gig[]> => {
  const db = getFirestore();
  const servicesRef = collection(db, 'users', artistId, 'services');
  const q = query(servicesRef);
  const querySnapshot = await getDocs(q);
  return querySnapshot.docs.map((serviceDoc) =>
    mapArtistService(artistId, serviceDoc.id, serviceDoc.data()),
  );
};

export const listenServicesByArtistId = (
  artistId: string,
  onNext: (services: Gig[]) => void,
  onError?: (error: Error) => void,
) => {
  const servicesRef = collection(getFirestore(), 'users', artistId, 'services');
  return onSnapshot(query(servicesRef), (snapshot) => {
    onNext(snapshot.docs.map((serviceDoc) =>
      mapArtistService(artistId, serviceDoc.id, serviceDoc.data()),
    ));
  }, onError);
};

/**
 * Create a new service with images and optional video for an artist
 * @param artistId ID of the artist creating the service
 * @param serviceData Service data
 * @param imageAssets Image assets to upload
 * @param videoAsset Optional video asset to upload
 * @returns The created service with images and video URLs
 */
export const createServiceWithImages = async (
  artistId: string,
  serviceData: GigInput,
  imageAssets: ImagePickerAsset[],
  videoAsset?: ImagePickerAsset | null
): Promise<Gig> => {
  const db = getFirestore();
  
  console.log('[ArtistServices] createServiceWithImages called:', {
    artistId,
    serviceData,
    imageCount: imageAssets.length,
    hasVideo: !!videoAsset
  });
  
  try {
    // First, create the service in Firestore to get the ID
    const serviceRef = collection(db, 'users', artistId, 'services');
    console.log('[ArtistServices] Creating Firestore document...');
    const docRef = await addDoc(serviceRef, {
      ...serviceData,
      artistId,
      createdAt: new Date(),
      rating: 0,
      reviewCount: 0,
      orders: [],
      status: 'active',
      visibility: 'public',
      viewCount: 0,
    });
    console.log('[ArtistServices] Firestore document created with ID:', docRef.id);
    
    const createdService: Gig = {
      id: docRef.id,
      artistId,
      title: serviceData.title,
      description: serviceData.description,
      basePrice: serviceData.basePrice,
      images: [],
      video: undefined,
      category: serviceData.category,
      options: serviceData.options,
      extras: serviceData.extras || [],
      rating: 0,
      reviewCount: 0,
      createdAt: new Date(),
      orders: [],
    };

    void (async () => {
      try {
        console.log('[ArtistServices] Starting background media upload...');
        const [uploadedImages, videoUrl] = await Promise.all([
          uploadServiceImages(imageAssets, artistId, docRef.id),
          videoAsset ? uploadServiceVideo(videoAsset, artistId, docRef.id) : Promise.resolve(undefined),
        ]);
        const imageUrls = uploadedImages.images;
        const updateData: Record<string, unknown> = {
          images: imageUrls,
          thumbnails: uploadedImages.thumbnails,
          image: imageUrls[0] || null,
          cover: imageUrls[0] || null,
        };
        if (serviceData.extras !== undefined) {
          updateData.extras = serviceData.extras;
          updateData.addOns = serviceData.extras;
        }
        if (videoUrl) updateData.video = videoUrl;
        await updateDoc(docRef, updateData);
        console.log('[ArtistServices] Background media upload completed:', docRef.id);
      } catch (error) {
        console.error('[ArtistServices] Background service media upload failed:', error);
      }
    })();

    return createdService;
  } catch (error) {
    console.error('Error creating service with images:', error);
    throw error;
  }
};

/**
 * Update an existing service with new images and optional video
 * @param artistId ID of the artist who owns the service
 * @param serviceId ID of the service to update
 * @param serviceData Updated service data
 * @param newImageAssets New images to add
 * @param imagesToDelete URLs of images to delete
 * @param newVideoAsset Optional new video to upload
 * @param deleteVideo Whether to delete the existing video
 * @returns The updated service
 */
export const updateServiceWithImages = async (
  artistId: string,
  serviceId: string,
  serviceData: Partial<GigInput>,
  newImageAssets: ImagePickerAsset[] = [],
  imagesToDelete: string[] = [],
  newVideoAsset?: ImagePickerAsset | null,
  deleteVideo: boolean = false
): Promise<Gig> => {
  const db = getFirestore();
  
  console.log('[ArtistServices] updateServiceWithImages called:', {
    artistId,
    serviceId,
    serviceData,
    newImageCount: newImageAssets.length,
    imagesToDeleteCount: imagesToDelete.length,
    hasNewVideo: !!newVideoAsset,
    deleteVideo
  });
  
  try {
    const serviceRef = doc(db, 'users', artistId, 'services', serviceId);
    
    // Get current service data
    const serviceDoc = await getDoc(serviceRef);
    if (!serviceDoc.exists()) {
      throw new Error('Service not found');
    }
    
    const currentService = serviceDoc.data() as Gig;
    let updatedImages = [...(currentService.images || [])];
    const storedThumbnails = Array.isArray(currentService.thumbnails) ? currentService.thumbnails : [];
    let updatedThumbnails = updatedImages.map((_, index) => storedThumbnails[index] || null);
    let updatedVideo = currentService.video;
    
    // Delete images if specified
    for (const imageUrl of imagesToDelete) {
      console.log('[ArtistServices] Deleting image:', imageUrl);
      await deleteServiceImage(imageUrl);
      const matchingIndexes = updatedImages
        .map((url, index) => url === imageUrl ? index : -1)
        .filter(index => index !== -1);
      for (const index of matchingIndexes.reverse()) {
        const thumbnailUrl = updatedThumbnails[index];
        if (thumbnailUrl) await deleteServiceImage(thumbnailUrl);
        updatedImages.splice(index, 1);
        updatedThumbnails.splice(index, 1);
      }
    }
    
    // Delete video if specified
    if (deleteVideo && currentService.video) {
      console.log('[ArtistServices] Deleting video:', currentService.video);
      await deleteServiceVideo(currentService.video);
      updatedVideo = undefined;
    }
    
    // Upload new images
    if (newImageAssets.length > 0) {
      console.log('[ArtistServices] Uploading new images...');
      const newImageData = await uploadServiceImages(newImageAssets, artistId, serviceId);
      console.log('[ArtistServices] New images uploaded, count:', newImageData.images.length);
      updatedImages = [...updatedImages, ...newImageData.images];
      updatedThumbnails = [...updatedThumbnails, ...newImageData.thumbnails];
    }
    
    // Upload new video if provided
    if (newVideoAsset) {
      console.log('[ArtistServices] Uploading new video...');
      // Delete old video if exists
      if (currentService.video) {
        console.log('[ArtistServices] Deleting old video:', currentService.video);
        await deleteServiceVideo(currentService.video);
      }
      updatedVideo = await uploadServiceVideo(newVideoAsset, artistId, serviceId);
      console.log('[ArtistServices] New video uploaded, URL:', updatedVideo);
    }
    
    // Update the service document
    const updateData: any = {
      ...serviceData,
      images: updatedImages,
      thumbnails: updatedThumbnails,
      image: updatedImages[0] || null,
      cover: updatedImages[0] || null,
      updatedAt: serverTimestamp(),
    };
    if (serviceData.extras !== undefined) {
      updateData.addOns = serviceData.extras;
    }
    const updatedVideos = updatedVideo
      ? [updatedVideo]
      : deleteVideo
        ? []
        : Array.isArray(currentService.videos)
          ? currentService.videos.filter((url: string) => url.startsWith('http://') || url.startsWith('https://'))
          : currentService.video
            ? [currentService.video]
            : [];
    updateData.videos = updatedVideos;
    updateData.video = updatedVideos[0] || null;
    
    await updateDoc(serviceRef, updateData);
    
    // Fetch the updated service
    const updatedServiceDoc = await getDoc(serviceRef);
    const updatedServiceData = updatedServiceDoc.data();
    
    return {
      id: serviceId,
      artistId,
      title: updatedServiceData?.title || currentService.title,
      description: updatedServiceData?.description || currentService.description,
      basePrice: updatedServiceData?.basePrice || currentService.basePrice,
      images: updatedServiceData?.images || updatedImages,
      thumbnails: updatedThumbnails,
      video: updatedServiceData?.video || updatedVideo,
      category: updatedServiceData?.category || currentService.category,
      options: updatedServiceData?.options || currentService.options,
      extras: updatedServiceData?.extras || serviceData.extras || currentService.extras || [],
      rating: updatedServiceData?.rating || currentService.rating,
      reviewCount: updatedServiceData?.reviewCount || currentService.reviewCount,
      createdAt: updatedServiceData?.createdAt?.toDate ? updatedServiceData.createdAt.toDate() : currentService.createdAt,
      orders: updatedServiceData?.orders || currentService.orders,
    };
  } catch (error) {
    console.error('Error updating service with images:', error);
    throw error;
  }
};

/**
 * Delete a service and its media while preserving its order history
 * @param artistId ID of the artist who owns the service
 * @param serviceId ID of the service to delete
 */
export const deleteServiceWithImages = async (
  artistId: string,
  serviceId: string
): Promise<void> => {
  const db = getFirestore();
  
  try {
    const serviceRef = doc(db, 'users', artistId, 'services', serviceId);
    
    // Get current service data to access image URLs
    const serviceDoc = await getDoc(serviceRef);
    if (!serviceDoc.exists()) {
      throw new Error('Service not found');
    }
    
    const serviceData = serviceDoc.data();
    const images = serviceData.images || [];
    const thumbnails = Array.isArray(serviceData.thumbnails) ? serviceData.thumbnails : [];
    const video = serviceData.video;
    
    // Delete all images from storage
    for (const [index, imageUrl] of images.entries()) {
      await deleteServiceImage(imageUrl);
      if (thumbnails[index]) await deleteServiceImage(thumbnails[index]);
    }
    
    // Delete video if exists
    if (video) {
      await deleteServiceVideo(video);
    }

    await deleteDoc(serviceRef);
  } catch (error) {
    console.error('Error deleting service with images:', error);
    throw error;
  }
};

// Fetch all orders for a given artist
export const fetchOrdersByArtistId = async (artistId: string): Promise<any[]> => {
  const db = getFirestore();
  const ordersRef = collection(db, 'users', artistId, 'orders');
  const q = query(ordersRef);
  const querySnapshot = await getDocs(q);
  const orders: any[] = [];
  querySnapshot.forEach((doc) => {
    orders.push({ id: doc.id, ...doc.data() });
  });
  return orders;
};
