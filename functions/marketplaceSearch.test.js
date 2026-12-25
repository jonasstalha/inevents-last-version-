const assert = require('node:assert/strict');
const test = require('node:test');
const makeMarketplaceSearch = require('./marketplaceSearch');

const makeSearchHarness = (searchClient) => {
  const handlers = [];
  const functions = {
    https: {
      HttpsError: class HttpsError extends Error {
        constructor(code, message) {
          super(message);
          this.code = code;
        }
      },
    },
    runWith: () => ({
      https: {
        onCall: (handler) => {
          handlers.push(handler);
          return handler;
        },
      },
      firestore: {
        document: () => ({ onWrite: (handler) => handler }),
      },
    }),
  };
  const config = {
    servicesIndex: 'services',
    artistsIndex: 'artists',
    searchClient,
  };
  const exported = makeMarketplaceSearch(functions, {}, {
    getMarketplaceConfig: () => config,
  });
  return { searchMarketplace: handlers[0], exported };
};

test('service and artist search retain filters, cursors, and return backend pagination', async () => {
  const calls = [];
  const searchClient = {
    browse: async (request) => {
      calls.push({ kind: 'browse', request });
      return {
        hits: Array.from({ length: 7 }, (_, index) => ({ id: `service-${index}` })),
        nbHits: 31,
        cursor: 'next-browse-cursor',
      };
    },
    searchSingleIndex: async (request) => {
      calls.push({ kind: 'search', request });
      return {
        hits: [{ id: 'artist-1' }, { id: 'artist-2' }],
        nbHits: 22,
        nbPages: 4,
      };
    },
  };
  const { searchMarketplace } = makeSearchHarness(searchClient);
  const originalInfo = console.info;
  console.info = () => {};
  try {
    const serviceResponse = await searchMarketplace({
      kind: 'services',
      pageSize: 7,
      filters: { category: 'Musique', region: 'Casablanca-Settat' },
    }, { auth: { uid: 'client-1' } });
    const artistResponse = await searchMarketplace({
      kind: 'artists',
      query: 'music',
      pageSize: 2,
      cursor: { mode: 'search', value: '1' },
      filters: { category: 'Musique' },
    }, { auth: null });

    assert.equal(serviceResponse.results.length, 7);
    assert.equal(serviceResponse.nextCursor.value, 'next-browse-cursor');
    assert.match(calls[0].request.browseParams.filters, /isPublic:true/);
    assert.match(calls[0].request.browseParams.filters, /categoryKey:"musique"/);
    assert.match(calls[0].request.browseParams.filters, /regionKey:"casablanca-settat"/);

    assert.equal(artistResponse.results.length, 2);
    assert.equal(artistResponse.nextCursor.value, '2');
    assert.equal(calls[1].request.searchParams.page, 1);
    assert.match(calls[1].request.searchParams.filters, /categoryKeys:"musique"/);
    assert.doesNotMatch(calls[1].request.searchParams.filters, /isPublic/);
  } finally {
    console.info = originalInfo;
  }
});

test('service publication visibility excludes drafts and preserves active/approved listings', () => {
  const { exported } = makeSearchHarness({});
  const { isMarketplaceServiceVisible } = require('./marketplaceSearch');

  assert.equal(isMarketplaceServiceVisible({ status: 'active', visibility: 'public' }), true);
  assert.equal(isMarketplaceServiceVisible({ status: 'approved' }), true);
  assert.equal(isMarketplaceServiceVisible({ status: 'pending' }), false);
  assert.equal(isMarketplaceServiceVisible({ status: 'active', visibility: 'private' }), false);
  assert.equal(isMarketplaceServiceVisible({ status: 'active', isPublished: false }), false);
  assert.ok(exported);
});
