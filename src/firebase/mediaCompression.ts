import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { Image as NativeImage, Platform } from 'react-native';

const isRemoteUri = (uri: string) => /^https?:\/\//i.test(uri);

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
