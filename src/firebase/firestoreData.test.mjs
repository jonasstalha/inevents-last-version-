import assert from 'node:assert/strict';
import test from 'node:test';
import { omitUndefinedValues } from './firestoreData.ts';

test('omitUndefinedValues removes undefined fields recursively and preserves null', () => {
  const result = omitUndefinedValues({
    name: 'Artist',
    optional: undefined,
    profile: { city: undefined, region: null },
    categories: ['music', undefined, 'events'],
  });

  assert.deepEqual(result, {
    name: 'Artist',
    profile: { region: null },
    categories: ['music', 'events'],
  });
});

test('omitUndefinedValues preserves Firestore sentinel instances', () => {
  class FirestoreSentinel {}
  const sentinel = new FirestoreSentinel();

  assert.equal(omitUndefinedValues({ acceptedAt: sentinel }).acceptedAt, sentinel);
});
