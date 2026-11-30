import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { Image as NativeImage, Platform } from 'react-native';

const isRemoteUri = (uri: string) => /^https?:\/\//i.test(uri);
const LISTING_THUMBNAIL_MAX_DIMENSION = 1024;

export const compressServiceImage = async (uri: string): Promise<string> => {
  if (Platform.OS === 'web' || isRemoteUri(uri)) return uri;

  try {
    const { width, height } = await new Promise<{ width: number; height: number }>((resolve, reject) => {
      NativeImage.getSize(uri, (imageWidth, imageHeight) => resolve({ width: imageWidth, height: imageHeight }), reject);
    });

    const scale = Math.min(1600 / width, 1600 / height, 1);
    const resizedWidth = Math.max(1, Math.round(width * scale));
    const resizedHeight = Math.max(1, Math.round(height * scale));
    const compressed = await manipulateAsync(
      uri,
      [{ resize: { width: resizedWidth, height: resizedHeight } }],
      { compress: 0.72, format: SaveFormat.JPEG },
    );
    return compressed.uri;
  } catch (error) {
    console.warn('[MediaCompression] Image compression failed; uploading original.', error);
    return uri;
  }
};

export const createServiceImageThumbnail = async (
  uri: string,
  dimensions: { width: number; height: number },
): Promise<string | null> => {
  if (isRemoteUri(uri)) return null;

  let { width, height } = dimensions;
  if (!(width > 0) || !(height > 0)) {
    ({ width, height } = await new Promise<{ width: number; height: number }>((resolve, reject) => {
      NativeImage.getSize(uri, (imageWidth, imageHeight) => resolve({ width: imageWidth, height: imageHeight }), reject);
    }));
  }
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('Cannot create a listing thumbnail without valid image dimensions.');
  }

  const resize = width >= height
    ? { width: Math.min(width, LISTING_THUMBNAIL_MAX_DIMENSION) }
    : { height: Math.min(height, LISTING_THUMBNAIL_MAX_DIMENSION) };
  const thumbnail = await manipulateAsync(
    uri,
    [{ resize }],
    { compress: 0.68, format: SaveFormat.JPEG },
  );
  return thumbnail.uri;
};
