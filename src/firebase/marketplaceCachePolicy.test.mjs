import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isMarketplaceCacheFresh,
  shouldRevalidateMarketplaceCache,
} from './marketplaceCachePolicy.ts';

test('marketplace cache is fresh through its TTL boundary', () => {
  assert.equal(isMarketplaceCacheFresh(1_000, 61_000, 60_000), true);
  assert.equal(isMarketplaceCacheFresh(1_000, 61_001, 60_000), false);
});

test('marketplace cache rejects future timestamps as stale', () => {
  assert.equal(isMarketplaceCacheFresh(2_000, 1_000, 60_000), false);
});

test('fresh cache serves without a request unless refresh is explicitly forced', () => {
  assert.equal(shouldRevalidateMarketplaceCache(true, false), false);
  assert.equal(shouldRevalidateMarketplaceCache(true, true), true);
});

test('stale cache is displayed and scheduled for revalidation', () => {
  assert.equal(shouldRevalidateMarketplaceCache(false, false), true);
});
