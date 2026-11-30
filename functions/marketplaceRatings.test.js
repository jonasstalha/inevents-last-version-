const assert = require('node:assert/strict');
const test = require('node:test');
const {
  getArtistRating,
  getServiceRating,
  getStoredRating,
} = require('./marketplaceRatings');

const makeServiceRef = (reviews) => ({
  collection: () => ({
    get: async () => ({
      forEach: (callback) => reviews.forEach((review) => callback({
        data: () => review,
      })),
    }),
  }),
});

const makeArtistFirestore = (services) => ({
  collection: () => ({
    doc: () => ({
      collection: () => ({
        get: async () => ({
          docs: services.map(({ data, reviews }) => ({
            data: () => data,
            ref: makeServiceRef(reviews),
          })),
        }),
      }),
    }),
  }),
});

test('reads aliases, numeric strings, and aggregate totals without inventing ratings', () => {
  assert.deepEqual(getStoredRating({
    averageRating: null,
    avgRating: '4.2',
    ratingCount: null,
    reviewCount: '3',
    totalRating: '12.6',
  }), { rating: 4.2, ratingCount: 3 });
  assert.deepEqual(getStoredRating({ rating: null, avgRating: 'invalid' }), {
    rating: 0,
    ratingCount: 0,
  });
  assert.deepEqual(getStoredRating({
    rating: '4.1',
    ratingCount: 2,
    totalRating: 14,
  }), { rating: 4.1, ratingCount: 2 });
});

test('calculates service averages from valid reviews and includes newly added reviews', async () => {
  const reviews = [{ rating: 5 }, { rating: '3' }, { rating: 0 }, { rating: 'invalid' }];
  const serviceRef = makeServiceRef(reviews);

  assert.deepEqual(await getServiceRating(serviceRef, {}), {
    rating: 4,
    ratingCount: 2,
    totalRating: 8,
  });

  reviews.push({ rating: 1 });
  assert.deepEqual(await getServiceRating(serviceRef, {}), {
    rating: 3,
    ratingCount: 3,
    totalRating: 9,
  });
});

test('uses stored values only when no valid individual reviews exist', async () => {
  assert.deepEqual(await getServiceRating(makeServiceRef([]), {
    avgRating: '4.5',
    reviewCount: '6',
  }), {
    rating: 4.5,
    ratingCount: 6,
    totalRating: 27,
  });
  assert.deepEqual(await getServiceRating(makeServiceRef([{ rating: 0 }]), {}), {
    rating: 0,
    ratingCount: 0,
    totalRating: 0,
  });
});

test('calculates artist rating as a review-weighted average across services', async () => {
  assert.deepEqual(await getArtistRating(makeArtistFirestore([
    { data: {}, reviews: [{ rating: 5 }] },
    { data: {}, reviews: [{ rating: 3 }] },
    { data: {}, reviews: [] },
  ]), 'artist-1', { rating: 0 }), {
    rating: 4,
    ratingCount: 2,
  });
});
