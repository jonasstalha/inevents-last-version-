import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveAuthProfileResolution } from './authProfileResolution.ts';

test('existing profile is ready even if a write is pending', () => {
  assert.equal(resolveAuthProfileResolution(true, true), 'ready');
});

test('missing profile stays pending during registration writes', () => {
  assert.equal(resolveAuthProfileResolution(false, true), 'pending');
});

test('missing profile is reported only when no write is pending', () => {
  assert.equal(resolveAuthProfileResolution(false, false), 'missing');
});
