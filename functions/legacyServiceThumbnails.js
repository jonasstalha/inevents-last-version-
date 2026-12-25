const crypto = require('crypto');
const sharp = require('sharp');
const { FieldPath } = require('firebase-admin/firestore');

const DEFAULT_BATCH_SIZE = 10;
const MAX_BATCH_SIZE = 25;
const MAX_SOURCE_BYTES = 30 * 1024 * 1024;
const THUMBNAIL_MAX_DIMENSION = 1024;

const parseStorageObjectPath = (imageUrl, bucketName, userId, serviceId) => {
  if (typeof imageUrl !== 'string' || !imageUrl) return null;

  let url;
  try {
    url = new URL(imageUrl);
  } catch {
    return null;
  }
  const expectedPrefix = `/v0/b/${bucketName}/o/`;
  if (url.protocol !== 'https:' || url.hostname !== 'firebasestorage.googleapis.com' ||
      !url.pathname.startsWith(expectedPrefix)) {
    return null;
  }

  let objectPath;
  try {
    objectPath = decodeURIComponent(url.pathname.slice(expectedPrefix.length));
  } catch {
    return null;
  }
  const serviceImagePrefix = `users/${userId}/services/${serviceId}/images/`;
  return objectPath.startsWith(serviceImagePrefix) && objectPath.length > serviceImagePrefix.length
    ? objectPath
    : null;
};

const getMissingThumbnailIndices = (images, thumbnails) => {
  if (!Array.isArray(images)) return [];
  return images.reduce((indices, image, index) => {
    if (typeof image === 'string' && image &&
        !(Array.isArray(thumbnails) && typeof thumbnails[index] === 'string' && thumbnails[index])) {
      indices.push(index);
    }
    return indices;
  }, []);
};

const createDownloadUrl = (bucketName, objectPath, token) =>
  `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodeURIComponent(objectPath)}?alt=media&token=${token}`;

const isAdminCaller = (token, profile) =>
  profile?.role === 'admin' ||
  token.admin === true ||
  (token.email_verified === true && token.email === 'admin@inevents.com');

const createLegacyServiceThumbnailMigration = (functions, admin) => {
  const firestore = admin.firestore();

  const callable = functions.https.onCall(async (data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign-in is required.');
    }
    const callerSnapshot = await firestore.collection('users').doc(context.auth.uid).get();
    if (!callerSnapshot.exists || !isAdminCaller(context.auth.token || {}, callerSnapshot.data())) {
      throw new functions.https.HttpsError('permission-denied', 'Admin access is required.');
    }

    if (!data || typeof data !== 'object' || Array.isArray(data) ||
        Object.keys(data).some((key) => !['dryRun', 'limit', 'cursor'].includes(key))) {
      throw new functions.https.HttpsError('invalid-argument', 'Invalid migration request.');
    }
    const dryRun = data.dryRun !== false;
    const limit = data.limit === undefined ? DEFAULT_BATCH_SIZE : data.limit;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_BATCH_SIZE) {
      throw new functions.https.HttpsError('invalid-argument', `limit must be an integer from 1 to ${MAX_BATCH_SIZE}.`);
    }
    if (data.cursor != null &&
        (typeof data.cursor !== 'string' || data.cursor.length > 512 ||
          !/^(?:users\/[^/]+\/services\/[^/]+|services\/[^/]+)$/.test(data.cursor))) {
      throw new functions.https.HttpsError('invalid-argument', 'cursor must be a service document path.');
    }

    const bucket = admin.storage().bucket();
    let servicesQuery = firestore.collectionGroup('services')
      .orderBy(FieldPath.documentId())
      .limit(limit);
    if (data.cursor) {
      const cursorSnapshot = await firestore.doc(data.cursor).get();
      if (!cursorSnapshot.exists) {
        throw new functions.https.HttpsError('invalid-argument', 'The migration cursor no longer exists.');
      }
      servicesQuery = servicesQuery.startAfter(cursorSnapshot);
    }

    const page = await servicesQuery.get();
    const services = [];
    let originalBytes = 0;
    let thumbnailBytes = 0;
    let updatedCount = 0;

    for (const serviceSnapshot of page.docs) {
      const pathParts = serviceSnapshot.ref.path.split('/');
      if (pathParts.length !== 4 || pathParts[0] !== 'users' || pathParts[2] !== 'services') continue;

      const userId = pathParts[1];
      const serviceId = pathParts[3];
      const service = serviceSnapshot.data() || {};
      const images = Array.isArray(service.images)
        ? service.images
        : (typeof service.image === 'string' && service.image ? [service.image] : []);
      const existingThumbnails = Array.isArray(service.thumbnails) ? service.thumbnails : [];
      const missingIndices = getMissingThumbnailIndices(images, existingThumbnails);
      if (!missingIndices.length) continue;

      const imageResults = [];
      const updatedThumbnails = [...images.map((_, index) =>
        typeof existingThumbnails[index] === 'string' ? existingThumbnails[index] : null)];

      for (const imageIndex of missingIndices) {
        const objectPath = parseStorageObjectPath(images[imageIndex], bucket.name, userId, serviceId);
        if (!objectPath) {
          imageResults.push({ index: imageIndex, status: 'skipped', reason: 'unsupported_storage_url' });
          continue;
        }

        const sourceFile = bucket.file(objectPath);
        let sourceMetadata;
        try {
          [sourceMetadata] = await sourceFile.getMetadata();
        } catch (error) {
          if (error.code === 404) {
            imageResults.push({ index: imageIndex, status: 'skipped', reason: 'source_missing' });
            continue;
          }
          throw error;
        }
        const sourceBytes = Number(sourceMetadata.size) || 0;
        if (sourceBytes <= 0 || sourceBytes > MAX_SOURCE_BYTES) {
          imageResults.push({
            index: imageIndex,
            status: 'skipped',
            reason: sourceBytes > MAX_SOURCE_BYTES ? 'source_too_large' : 'source_empty',
            sourceBytes,
          });
          continue;
        }

        const [sourceBuffer] = await sourceFile.download();
        const sourceImage = sharp(sourceBuffer, { limitInputPixels: 100_000_000 });
        const sourceInfo = await sourceImage.metadata();
        if (!sourceInfo.width || !sourceInfo.height) {
          imageResults.push({ index: imageIndex, status: 'skipped', reason: 'invalid_image', sourceBytes });
          continue;
        }
        const { data: thumbnailBuffer, info: thumbnailInfo } = await sharp(sourceBuffer, {
          limitInputPixels: 100_000_000,
        })
          .rotate()
          .resize({
            width: THUMBNAIL_MAX_DIMENSION,
            height: THUMBNAIL_MAX_DIMENSION,
            fit: 'inside',
            withoutEnlargement: true,
          })
          .jpeg({ quality: 68, mozjpeg: true })
          .toBuffer({ resolveWithObject: true });

        originalBytes += sourceBytes;
        thumbnailBytes += thumbnailBuffer.length;
        const thumbnailPath = `${objectPath}.thumb.jpg`;
        let thumbnailUrl;
        let imageStatus = dryRun ? 'would_create' : 'created';
        let actualThumbnailBytes = thumbnailBuffer.length;
        if (dryRun) {
          thumbnailUrl = null;
        } else {
          const thumbnailFile = bucket.file(thumbnailPath);
          const [thumbnailExists] = await thumbnailFile.exists();
          let token;
          if (thumbnailExists) {
            const [thumbnailMetadata] = await thumbnailFile.getMetadata();
            token = thumbnailMetadata.metadata?.firebaseStorageDownloadTokens;
            if (typeof token === 'string' && token) {
              imageStatus = 'attached_existing';
              actualThumbnailBytes = Number(thumbnailMetadata.size) || thumbnailBuffer.length;
            }
          }
          if (typeof token !== 'string' || !token) {
            token = crypto.randomUUID();
            if (thumbnailExists) {
              await thumbnailFile.setMetadata({
                metadata: { firebaseStorageDownloadTokens: token },
              });
            } else {
              await thumbnailFile.save(thumbnailBuffer, {
                resumable: false,
                metadata: {
                  contentType: 'image/jpeg',
                  cacheControl: 'public,max-age=31536000,immutable',
                  metadata: { firebaseStorageDownloadTokens: token },
                },
              });
            }
          }
          thumbnailUrl = createDownloadUrl(bucket.name, thumbnailPath, token);
          updatedThumbnails[imageIndex] = thumbnailUrl;
        }

        imageResults.push({
          index: imageIndex,
          status: imageStatus,
          sourceBytes,
          sourceWidth: sourceInfo.width,
          sourceHeight: sourceInfo.height,
          thumbnailBytes: actualThumbnailBytes,
          thumbnailWidth: thumbnailInfo.width,
          thumbnailHeight: thumbnailInfo.height,
        });
      }

      if (!dryRun && imageResults.some((result =>
        result.status === 'created' || result.status === 'attached_existing'))) {
        await firestore.runTransaction(async (transaction) => {
          const latestSnapshot = await transaction.get(serviceSnapshot.ref);
          if (!latestSnapshot.exists) {
            throw new functions.https.HttpsError('aborted', 'A service was deleted during migration.');
          }
          const latest = latestSnapshot.data() || {};
          const latestImages = Array.isArray(latest.images)
            ? latest.images
            : (typeof latest.image === 'string' && latest.image ? [latest.image] : []);
          if (JSON.stringify(latestImages) !== JSON.stringify(images)) {
            throw new functions.https.HttpsError('aborted', 'Service images changed during migration; retry this page.');
          }
          const currentThumbnails = Array.isArray(latest.thumbnails) ? latest.thumbnails : [];
          const latestThumbnails = Array.from({ length: latestImages.length }, (_, index) =>
            typeof currentThumbnails[index] === 'string' ? currentThumbnails[index] : null);
          for (const imageResult of imageResults) {
            if (imageResult.status !== 'created' && imageResult.status !== 'attached_existing') continue;
            if (typeof latestThumbnails[imageResult.index] === 'string' && latestThumbnails[imageResult.index]) continue;
            latestThumbnails[imageResult.index] = updatedThumbnails[imageResult.index];
          }
          transaction.update(serviceSnapshot.ref, { thumbnails: latestThumbnails });
        });
        updatedCount += 1;
      }

      services.push({
        serviceId,
        userId,
        images: imageResults,
      });
    }

    return {
      dryRun,
      scannedCount: page.size,
      candidateCount: services.length,
      updatedCount,
      originalBytes,
      thumbnailBytes,
      estimatedBytesSaved: Math.max(0, originalBytes - thumbnailBytes),
      services,
      hasMore: page.size === limit,
      nextCursor: page.size === limit ? page.docs[page.docs.length - 1].ref.path : null,
    };
  });

  return { migrateLegacyServiceThumbnails: callable };
};

module.exports = {
  createLegacyServiceThumbnailMigration,
  createDownloadUrl,
  getMissingThumbnailIndices,
  isAdminCaller,
  parseStorageObjectPath,
};
