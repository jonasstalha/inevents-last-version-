const { algoliasearch } = require('algoliasearch');
const { Buffer } = require('node:buffer');
const { FieldPath } = require('firebase-admin/firestore');
const { getArtistRating, getServiceRating, getStoredRating } = require('./marketplaceRatings');
const { getLocationFields, normalizeText } = require('./marketplaceAddress');

const isMarketplaceServiceVisible = (service = {}) => {
  const status = String(service.status || 'active').trim().toLowerCase();
  const visibility = String(service.visibility || 'public').trim().toLowerCase();
  return ['active', 'approved', 'published'].includes(status)
    && visibility === 'public'
    && service.isActive !== false
    && service.isPublished !== false;
};

const timestampToMillis = (value) => {
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return typeof value?.seconds === 'number' ? value.seconds * 1000 : 0;
};

const getServicePrice = (service) => {
  const items = Array.isArray(service.items) ? service.items : [];
  if (items.length > 0) {
    const total = items.reduce((sum, item) => {
      const price = Number(item?.price || 0);
      return sum + (Number.isFinite(price) ? price : 0);
    }, 0);
    if (total > 0) return total;
  }
  const basePrice = Number(service.basePrice);
  const storedPrice = Number(service.price);
  if (Number.isFinite(basePrice) && basePrice > 0) return basePrice;
  if (Number.isFinite(storedPrice) && storedPrice > 0) return storedPrice;

  const optionPrices = (Array.isArray(service.options) ? service.options : [])
    .map((option) => Number(option?.price))
    .filter((price) => Number.isFinite(price) && price >= 0);
  if (optionPrices.length > 0) return Math.min(...optionPrices);

  return Number.isFinite(basePrice) ? basePrice : 500;
};

const normalizeCategories = (value) => {
  const values = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(',')
      : [];
  return [...new Set(values.map((item) => String(item).trim()).filter(Boolean))];
};

const buildServiceRecord = async (serviceDoc, artistData) => {
  const service = serviceDoc.data() || {};
  const userId = serviceDoc.ref.parent.parent.id;
  const { city, region, location } = getLocationFields(service);
  const { rating, ratingCount, totalRating } = await getServiceRating(serviceDoc.ref, service);
  const artistName = artistData?.storeName || artistData?.name || artistData?.displayName || service.artistName || 'Service Provider';
  const providerImage = artistData?.profileImage || artistData?.image || artistData?.avatar || service.providerImage || service.artistPhoto || '';
  const images = Array.isArray(service.images) ? service.images : [];

  return {
    objectID: `service:${userId}:${serviceDoc.id}`,
    recordKey: `service:${userId}:${serviceDoc.id}`,
    type: 'service',
    isPublic: isMarketplaceServiceVisible(service),
    id: serviceDoc.id,
    userId,
    title: String(service.title || service.name || 'Service'),
    description: String(service.description || ''),
    category: String(service.category || service.categoryName || ''),
    categoryKey: normalizeText(service.category || service.categoryName || ''),
    city,
    cityKey: normalizeText(city),
    region,
    regionKey: normalizeText(region),
    location,
    basePrice: getServicePrice(service),
    rating,
    ratingCount,
    totalRating,
    totalRaters: ratingCount,
    ordersCount: Number(service.ordersCount || service.reviewCount || 0),
    providerName: String(artistName),
    providerImage: String(providerImage),
    image: String(service.cover || service.image || images[0] || ''),
    thumbnail: String((Array.isArray(service.thumbnails) ? service.thumbnails[0] : null) || service.thumbnail || ''),
    createdAtTimestamp: timestampToMillis(service.createdAt),
  };
};

const buildArtistRecord = async (firestore, userId, data, ratingSummary) => {
  const categories = normalizeCategories(data.categories || data.specialization);
  const categoryKeys = categories.map(normalizeText);
  const city = String(data.city || data.location || '').split(',')[0].trim();
  const region = String(data.region || '');
  const { rating, ratingCount } = ratingSummary || await getArtistRating(firestore, userId, data);
  return {
    objectID: `artist:${userId}`,
    type: 'artist',
    id: userId,
    userId,
    name: String(data.storeName || data.name || data.fullName || data.displayName || 'Professional Artist'),
    bio: String(data.bio || data.storeBio || ''),
    categories,
    categoryKeys,
    specialization: String(data.specialization || ''),
    location: String(data.region || data.location || data.city || data.country || ''),
    city,
    region,
    profileImage: String(data.profileImage || data.image || data.avatar || ''),
    rating,
    ratingCount,
    reviewCount: ratingCount,
    featured: Boolean(data.featured || data.isVerified),
    storeId: String(data.storeId || `store-${userId}`),
    createdAtTimestamp: timestampToMillis(data.createdAt || data.signupDate),
  };
};

const requireAlgoliaConfig = () => {
  const config = {
    appId: process.env.ALGOLIA_APP_ID,
    adminApiKey: process.env.ALGOLIA_ADMIN_API_KEY,
    searchApiKey: process.env.ALGOLIA_SEARCH_API_KEY,
    servicesIndex: process.env.ALGOLIA_SERVICES_INDEX || 'inevents_services',
    artistsIndex: process.env.ALGOLIA_ARTISTS_INDEX || 'inevents_artists',
  };
  if (!config.appId || !config.adminApiKey || !config.searchApiKey) {
    throw new Error('Marketplace search is not configured. Set ALGOLIA_APP_ID, ALGOLIA_SEARCH_API_KEY, and ALGOLIA_ADMIN_API_KEY.');
  }
  return {
    ...config,
    client: algoliasearch(config.appId, config.adminApiKey),
    searchClient: algoliasearch(config.appId, config.searchApiKey),
  };
};

const waitForTask = (config, indexName, taskID) => taskID
  ? config.client.waitForTask({ indexName, taskID })
  : Promise.resolve();

const encodeFilterValue = (value) => `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

const buildFilters = (kind, filters = {}, exclusions = {}) => {
  const clauses = [`type:${kind === 'services' ? 'service' : 'artist'}`];
  if (kind === 'services') {
    clauses.push('isPublic:true');
    if (filters.serviceId) clauses.push(`id:${encodeFilterValue(filters.serviceId)}`);
    if (filters.category) clauses.push(`categoryKey:${encodeFilterValue(normalizeText(filters.category))}`);
    if (filters.region) {
      clauses.push(`regionKey:${encodeFilterValue(normalizeText(filters.region))}`);
    }
    const priceMin = Number(filters.priceMin);
    const priceMax = Number(filters.priceMax);
    const minRating = Number(filters.minRating);
    if (Number.isFinite(priceMin)) clauses.push(`basePrice >= ${priceMin}`);
    if (Number.isFinite(priceMax)) clauses.push(`basePrice <= ${priceMax}`);
    if (Number.isFinite(minRating) && minRating > 0) {
      clauses.push(`rating >= ${minRating}`);
      clauses.push(`rating < ${minRating + 1}`);
    }
    if (exclusions.serviceId && exclusions.userId) {
      clauses.push(`NOT recordKey:${encodeFilterValue(`service:${exclusions.userId}:${exclusions.serviceId}`)}`);
    }
  } else if (filters.category) {
    clauses.push(`categoryKeys:${encodeFilterValue(normalizeText(filters.category))}`);
  }
  return clauses.join(' AND ');
};

const configureIndex = (config, indexName, kind) => config.client.setSettings({
    indexName,
    indexSettings: {
    searchableAttributes: kind === 'services'
      ? ['unordered(title)', 'unordered(description)', 'unordered(category)', 'unordered(providerName)', 'unordered(city)', 'unordered(region)']
      : ['unordered(name)', 'unordered(bio)', 'unordered(categories)', 'unordered(specialization)', 'unordered(city)', 'unordered(region)'],
    attributesForFaceting: kind === 'services'
      ? ['filterOnly(type)', 'filterOnly(isPublic)', 'filterOnly(recordKey)', 'filterOnly(id)', 'filterOnly(categoryKey)', 'filterOnly(cityKey)', 'filterOnly(regionKey)']
      : ['filterOnly(type)', 'filterOnly(categoryKeys)', 'filterOnly(city)', 'filterOnly(region)'],
    customRanking: ['desc(createdAtTimestamp)'],
      paginationLimitedTo: 10000,
    },
  });

const upsertRecord = (config, indexName, record) => config.client.saveObjects({
  indexName,
  objects: [record],
});

const deleteRecord = (config, indexName, objectID) => config.client.deleteObjects({
  indexName,
  objectIDs: [objectID],
});

const makeMarketplaceSearch = (functions, admin, dependencies = {}) => {
  const instanceInitializedAt = Date.now();
  let invocationCount = 0;
  let marketplaceConfig;
  const getMarketplaceConfig = dependencies.getMarketplaceConfig || (() => {
    if (!marketplaceConfig) marketplaceConfig = requireAlgoliaConfig();
    return marketplaceConfig;
  });
  const withAlgoliaSecret = functions.runWith({ secrets: ['ALGOLIA_ADMIN_API_KEY'] });
  const syncArtistRecord = async (config, userId) => {
    const firestore = admin.firestore();
    const artistRef = firestore.doc(`users/${userId}`);
    const artistSnap = await artistRef.get();
    if (!artistSnap.exists || artistSnap.data().role !== 'artist') return;
    const artistData = artistSnap.data();
    const rating = await getArtistRating(firestore, userId, artistData);
    const currentRating = getStoredRating(artistData);
    if (
      Math.abs(currentRating.rating - rating.rating) > 0.000001
      || currentRating.ratingCount !== rating.ratingCount
    ) {
      await artistRef.set({
        rating: rating.rating,
        ratingCount: rating.ratingCount,
        reviewCount: rating.ratingCount,
      }, { merge: true });
    }
    await upsertRecord(
      config,
      config.artistsIndex,
      await buildArtistRecord(firestore, userId, { ...artistData, ...rating }, rating),
    );
  };

  const searchMarketplace = withAlgoliaSecret.https.onCall(async (data = {}, context = {}) => {
    const startedAt = Date.now();
    const invocationNumber = ++invocationCount;
    const config = getMarketplaceConfig();
    const kind = data.kind === 'artists' ? 'artists' : 'services';
    const indexName = kind === 'artists' ? config.artistsIndex : config.servicesIndex;
    const hitsPerPage = Math.max(1, Math.min(20, Math.floor(Number(data.pageSize) || 20)));
    const query = String(data.query || '').trim().slice(0, 120);
    const attributesToRetrieve = kind === 'services'
      ? ['objectID', 'id', 'userId', 'title', 'description', 'category', 'city', 'region', 'location', 'basePrice', 'rating', 'ratingCount', 'totalRating', 'totalRaters', 'ordersCount', 'providerName', 'providerImage', 'image', 'thumbnail', 'createdAtTimestamp']
      : ['objectID', 'id', 'userId', 'name', 'bio', 'categories', 'specialization', 'location', 'city', 'region', 'profileImage', 'rating', 'averageRating', 'avgRating', 'ratingCount', 'reviewCount', 'reviewsCount', 'totalRatings', 'featured', 'storeId', 'createdAtTimestamp'];
    const filters = buildFilters(kind, data.filters, data.exclude);
    const isBrowseRequest = query.length === 0;
    const searchPage = data.cursor?.mode === 'search'
      ? Math.max(0, Math.floor(Number(data.cursor.value) || 0))
      : 0;
    const algoliaStartedAt = Date.now();
    const response = isBrowseRequest
      ? await config.searchClient.browse({
        indexName,
        browseParams: {
          query,
          hitsPerPage,
          filters,
          attributesToRetrieve,
          ...(data.cursor?.mode === 'browse' && data.cursor.value
            ? { cursor: data.cursor.value }
            : {}),
        },
      })
      : await config.searchClient.searchSingleIndex({
        indexName,
        searchParams: {
          query,
          page: searchPage,
          hitsPerPage,
          filters,
          attributesToHighlight: [],
          attributesToRetrieve,
        },
      });
    const algoliaDurationMs = Date.now() - algoliaStartedAt;
    const nextCursor = isBrowseRequest
      ? (response.cursor ? { mode: 'browse', value: response.cursor } : null)
      : (searchPage + 1 < (response.nbPages || 0)
        ? { mode: 'search', value: String(searchPage + 1) }
        : null);

    const result = {
      results: response.hits || [],
      totalHits: response.nbHits || 0,
      nextCursor,
      hasMore: Boolean(nextCursor),
    };
    console.info('Marketplace search completed', {
      kind,
      mode: isBrowseRequest ? 'browse' : 'search',
      pageSize: hitsPerPage,
      resultCount: result.results.length,
      durationMs: Date.now() - startedAt,
      algoliaDurationMs,
      authContextPresent: Boolean(context.auth?.uid),
      appliedFilters: data.filters || {},
      cursorMode: data.cursor?.mode || 'first-page',
      cursorValue: data.cursor?.value || null,
      queryLength: query.length,
      serializedResponseBytes: Buffer.byteLength(JSON.stringify(result), 'utf8'),
      firstInvocationOnInstance: invocationNumber === 1,
      instanceAgeMs: startedAt - instanceInitializedAt,
    });
    return result;
  });

  const syncService = withAlgoliaSecret.firestore
    .document('users/{userId}/services/{serviceId}')
    .onWrite(async (change, context) => {
      const config = getMarketplaceConfig();
      const objectID = `service:${context.params.userId}:${context.params.serviceId}`;
      const serviceRef = admin.firestore().doc(`users/${context.params.userId}/services/${context.params.serviceId}`);
      const latestService = await serviceRef.get();
      if (!latestService.exists || !isMarketplaceServiceVisible(latestService.data() || {})) {
        await deleteRecord(config, config.servicesIndex, objectID);
        await syncArtistRecord(config, context.params.userId);
        return;
      }
      const artistSnap = await admin.firestore().doc(`users/${context.params.userId}`).get();
      const record = await buildServiceRecord(latestService, artistSnap.exists ? artistSnap.data() : {});
      await upsertRecord(config, config.servicesIndex, record);
      await syncArtistRecord(config, context.params.userId);
    });

  const syncServiceRating = withAlgoliaSecret.firestore
    .document('users/{userId}/services/{serviceId}/comments/{commentId}')
    .onWrite(async (_change, context) => {
      const config = getMarketplaceConfig();
      const serviceRef = admin.firestore().doc(`users/${context.params.userId}/services/${context.params.serviceId}`);
      const serviceSnap = await serviceRef.get();
      if (!serviceSnap.exists) {
        await deleteRecord(
          config,
          config.servicesIndex,
          `service:${context.params.userId}:${context.params.serviceId}`,
        );
        return;
      }
      if (!isMarketplaceServiceVisible(serviceSnap.data() || {})) {
        await deleteRecord(
          config,
          config.servicesIndex,
          `service:${context.params.userId}:${context.params.serviceId}`,
        );
        return;
      }
      const artistSnap = await admin.firestore().doc(`users/${context.params.userId}`).get();
      const record = await buildServiceRecord(serviceSnap, artistSnap.exists ? artistSnap.data() : {});
      await upsertRecord(config, config.servicesIndex, record);
      await syncArtistRecord(config, context.params.userId);
    });

  const syncArtist = withAlgoliaSecret.firestore
    .document('users/{userId}')
    .onWrite(async (change, context) => {
      const config = getMarketplaceConfig();
      const userId = context.params.userId;
      const objectID = `artist:${userId}`;
      const firestore = admin.firestore();
      const before = change.before.exists ? change.before.data() : {};
      const latestProfile = await firestore.doc(`users/${userId}`).get();
      const after = latestProfile.exists ? latestProfile.data() : {};
      const wasArtist = before.role === 'artist';
      const isArtist = after.role === 'artist';

      if (wasArtist && !isArtist) {
        await deleteRecord(config, config.artistsIndex, objectID);
      }

      const indexedFields = [
        'storeName', 'name', 'displayName', 'bio', 'storeBio', 'categories',
        'specialization', 'region', 'city', 'location', 'profileImage',
        'image', 'avatar', 'rating', 'averageRating', 'avgRating', 'ratingCount',
        'reviewCount', 'reviewsCount', 'totalRating', 'totalRaters', 'featured', 'isVerified',
      ];
      const changedFields = indexedFields.filter((field) =>
        JSON.stringify(before[field]) !== JSON.stringify(after[field]),
      );
      if (isArtist && (!wasArtist || changedFields.length > 0)) {
        await upsertRecord(
          config,
          config.artistsIndex,
          await buildArtistRecord(firestore, userId, after),
        );
      }
      const providerChanged = changedFields.some((field) =>
        ['storeName', 'name', 'displayName', 'profileImage', 'image', 'avatar'].includes(field),
      );
      if (!isArtist || !providerChanged) return;

      const servicesRef = firestore.collection('users').doc(userId).collection('services');
      let cursor = null;
      while (true) {
        let serviceQuery = servicesRef.orderBy(FieldPath.documentId()).limit(50);
        if (cursor) serviceQuery = serviceQuery.startAfter(cursor);
        const snapshot = await serviceQuery.get();
        if (snapshot.empty) break;
        await Promise.all(snapshot.docs.map(async (serviceDoc) => {
          if (isMarketplaceServiceVisible(serviceDoc.data() || {})) {
            const record = await buildServiceRecord(serviceDoc, after);
            await upsertRecord(config, config.servicesIndex, record);
          } else {
            await deleteRecord(
              config,
              config.servicesIndex,
              `service:${userId}:${serviceDoc.id}`,
            );
          }
        }));
        cursor = snapshot.docs[snapshot.docs.length - 1];
        if (snapshot.size < 50) break;
      }
    });

  const rebuildIndexes = withAlgoliaSecret.https.onCall(async (data = {}, context) => {
    if (!context.auth) {
      throw new functions.https.HttpsError('unauthenticated', 'Sign in as an administrator to rebuild marketplace indexes.');
    }
    const firestore = admin.firestore();
    const caller = await firestore.doc(`users/${context.auth.uid}`).get();
    if (!caller.exists || caller.data().role !== 'admin') {
      throw new functions.https.HttpsError('permission-denied', 'Only administrators can rebuild marketplace indexes.');
    }

    const config = getMarketplaceConfig();
    const currentCursor = data.cursor || null;
    const pageSize = 8;

    if (!currentCursor?.initialized) {
      const servicesSettings = await configureIndex(config, config.servicesIndex, 'services');
      const artistsSettings = await configureIndex(config, config.artistsIndex, 'artists');
      await Promise.all([
        waitForTask(config, config.servicesIndex, servicesSettings.taskID),
        waitForTask(config, config.artistsIndex, artistsSettings.taskID),
      ]);
      const servicesClear = await config.client.clearObjects({ indexName: config.servicesIndex });
      const artistsClear = await config.client.clearObjects({ indexName: config.artistsIndex });
      await Promise.all([
        waitForTask(config, config.servicesIndex, servicesClear.taskID),
        waitForTask(config, config.artistsIndex, artistsClear.taskID),
      ]);
    }

    const phase = currentCursor?.phase || 'services';
    if (phase === 'services') {
      const records = [];
      let userCursor = currentCursor?.userId || null;
      let serviceCursor = currentCursor?.serviceId || null;
      let servicesFinished = false;
      let nextCursor = null;

      while (records.length < pageSize && !servicesFinished) {
        let userQuery = firestore.collection('users')
          .orderBy(FieldPath.documentId())
          .limit(50);
        if (userCursor) userQuery = userQuery.startAfter(userCursor);
        const userSnapshot = await userQuery.get();
        if (userSnapshot.empty) {
          servicesFinished = true;
          break;
        }

        for (const userDoc of userSnapshot.docs) {
          if (userDoc.data().role === 'artist') {
            const remaining = pageSize - records.length;
            const shouldResumeUser = userCursor && userDoc.id === userCursor;
            const servicesRef = userDoc.ref.collection('services');
            let serviceQuery = servicesRef
              .orderBy(FieldPath.documentId())
              .limit(remaining);
            if (shouldResumeUser && serviceCursor) {
              serviceQuery = serviceQuery.startAfter(serviceCursor);
            }
            const servicesSnapshot = await serviceQuery.get();
            const profileData = userDoc.data();
            for (const serviceDoc of servicesSnapshot.docs) {
              if (isMarketplaceServiceVisible(serviceDoc.data() || {})) {
                records.push(await buildServiceRecord(serviceDoc, profileData));
              }
            }

            if (servicesSnapshot.docs.length === remaining && servicesSnapshot.docs.length > 0) {
              const lastService = servicesSnapshot.docs[servicesSnapshot.docs.length - 1];
              nextCursor = {
                initialized: true,
                phase: 'services',
                userId: userDoc.id,
                serviceId: lastService.id,
              };
              break;
            }

            if (servicesSnapshot.docs.length > 0) {
              const lastService = servicesSnapshot.docs[servicesSnapshot.docs.length - 1];
              userCursor = userDoc.id;
              serviceCursor = lastService.id;
            } else {
              userCursor = userDoc.id;
              serviceCursor = null;
            }
          }

          if (userDoc.data().role !== 'artist') {
            userCursor = userDoc.id;
            serviceCursor = null;
          }
        }

        if (!nextCursor && userSnapshot.size < 50) servicesFinished = true;
      }

      if (records.length > 0) {
        await config.client.saveObjects({
          indexName: config.servicesIndex,
          objects: records,
          waitForTasks: true,
        });
      }
      if (!nextCursor) {
        nextCursor = servicesFinished
          ? { initialized: true, phase: 'artists', userId: null }
          : { initialized: true, phase: 'services', userId: userCursor, serviceId: null };
      }
      return {
        servicesIndexed: records.length,
        artistsIndexed: 0,
        done: false,
        cursor: nextCursor,
      };
    }

    let userQuery = firestore.collection('users')
      .orderBy(FieldPath.documentId())
      .limit(50);
    if (currentCursor?.userId) userQuery = userQuery.startAfter(currentCursor.userId);
    const userSnapshot = await userQuery.get();
    if (userSnapshot.empty) {
      return { servicesIndexed: 0, artistsIndexed: 0, done: true, cursor: null };
    }

    const artistRecords = await Promise.all(userSnapshot.docs
      .filter((userDoc) => userDoc.data().role === 'artist')
      .map(async (userDoc) => {
        const profileData = userDoc.data();
        const rating = await getArtistRating(firestore, userDoc.id, profileData);
        const currentRating = getStoredRating(profileData);
        if (
          Math.abs(currentRating.rating - rating.rating) > 0.000001
          || currentRating.ratingCount !== rating.ratingCount
        ) {
          await userDoc.ref.set({
            rating: rating.rating,
            ratingCount: rating.ratingCount,
            reviewCount: rating.ratingCount,
          }, { merge: true });
        }
        return buildArtistRecord(firestore, userDoc.id, profileData, rating);
      }));
    if (artistRecords.length > 0) {
      await config.client.saveObjects({
        indexName: config.artistsIndex,
        objects: artistRecords,
        waitForTasks: true,
      });
    }
    const lastUser = userSnapshot.docs[userSnapshot.docs.length - 1];
    return {
      servicesIndexed: 0,
      artistsIndexed: artistRecords.length,
      done: userSnapshot.size < 50,
      cursor: userSnapshot.size < 50
        ? null
        : { initialized: true, phase: 'artists', userId: lastUser.id },
    };
  });

  return {
    searchMarketplace,
    syncMarketplaceService: syncService,
    syncMarketplaceServiceRating: syncServiceRating,
    syncMarketplaceArtist: syncArtist,
    rebuildMarketplaceSearchIndexes: rebuildIndexes,
  };
};

module.exports = makeMarketplaceSearch;
module.exports.buildFilters = buildFilters;
module.exports.isMarketplaceServiceVisible = isMarketplaceServiceVisible;