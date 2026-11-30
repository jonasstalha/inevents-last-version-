const assert = require('node:assert/strict');
const test = require('node:test');
const { getLocationFields } = require('./marketplaceAddress');

test('uses the location artists enter as the service-card address', () => {
  assert.deepEqual(getLocationFields({
    locationName: 'Palais des Congrès, Casablanca',
    city: 'Casablanca',
    region: 'Casablanca-Settat',
  }), {
    location: 'Palais des Congrès, Casablanca',
    city: 'Casablanca',
    region: 'Casablanca-Settat',
  });
});

test('keeps legacy address fields as fallbacks and infers the city', () => {
  assert.deepEqual(getLocationFields({
    address: 'Agadir, Morocco',
  }), {
    location: 'Agadir, Morocco',
    city: 'Agadir',
    region: 'Souss-Massa',
  });
  assert.deepEqual(getLocationFields({ location: 'Rabat' }), {
    location: 'Rabat',
    city: 'Rabat',
    region: 'Rabat-Salé-Kénitra',
  });
});
