const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');

const rulesPath = `${__dirname}/firestore.rules`;
const rules = fs.readFileSync(rulesPath, 'utf8');

test('open verification and reset collections are denied', () => {
  assert.match(rules, /match \/verificationCodes\/\{phoneNumber\}[\s\S]*?allow read, write: if false;/);
  assert.match(rules, /match \/emailVerifications\/\{tokenId\}[\s\S]*?allow read, write: if false;/);
  assert.match(rules, /match \/passwordResets\/\{tokenId\}[\s\S]*?allow read, write: if false;/);
});

test('test collections require admin access', () => {
  assert.match(rules, /match \/test\/\{docId\}[\s\S]*?allow read, write: if isAdmin\(\);/);
  assert.match(rules, /match \/testCollection\/\{docId\}[\s\S]*?allow read, write: if isAdmin\(\);/);
});

test('orders require unpaid pending creation and only client/admin deletion', () => {
  assert.match(rules, /request\.resource\.data\.get\('paymentStatus', 'unpaid'\) == 'unpaid'/);
  assert.match(rules, /allow delete: if isAdmin\(\) \|\|\s*\(isAuthenticated\(\) && request\.auth\.uid == resource\.data\.clientId\);/);
});

test('invoice clients can read and update their own invoice documents', () => {
  const invoiceRules = rules.match(/match \/invoices\/\{invoiceId\} \{([\s\S]*?)\n\s*\}/)?.[1];
  assert.ok(invoiceRules);
  assert.match(invoiceRules, /allow get:[\s\S]*?request\.auth\.uid == resource\.data\.clientId/);
  assert.match(invoiceRules, /allow update:[\s\S]*?request\.auth\.uid == resource\.data\.clientId/);
});

test('admin user deletion is implemented through a server callable', () => {
  const functionsIndex = fs.readFileSync(`${__dirname}/../functions/index.js`, 'utf8');
  const adminService = fs.readFileSync(`${__dirname}/../src/firebase/adminAccountService.ts`, 'utf8');
  const adminPanel = fs.readFileSync(`${__dirname}/../src/components/admin/AdminPanel.tsx`, 'utf8');
  assert.match(functionsIndex, /exports\.deleteAdminUser\s*=/);
  assert.match(functionsIndex, /Admin access is required/);
  assert.match(functionsIndex, /admin\.auth\(\)\.deleteUser\(userId\)/);
  assert.match(adminService, /deleteAdminUserCallable/);
  assert.match(adminPanel, /await deleteAdminUser\(userId\)/);
});

test('admin startup and large collections use bounded reads', () => {
  const adminPanel = fs.readFileSync(`${__dirname}/../src/components/admin/AdminPanel.tsx`, 'utf8');
  const nestedServices = fs.readFileSync(`${__dirname}/../src/firebase/fetchAllServices.ts`, 'utf8');
  assert.match(adminPanel, /limit\(500\)/);
  assert.match(adminPanel, /limit\(300\)/);
  assert.match(adminPanel, /limit\(2000\)/);
  assert.match(adminPanel, /limit\(200\)/);
  assert.doesNotMatch(adminPanel, /setInterval\(/);
  assert.match(nestedServices, /query\(collection\(db, 'users'\).*where\('role', '==', 'artist'\).*limit\(pageSize\)/s);
  assert.doesNotMatch(nestedServices, /commentsRef/);
});

test('admin coupon mutations use a server callable', () => {
  const functionsIndex = fs.readFileSync(`${__dirname}/../functions/index.js`, 'utf8');
  const couponService = fs.readFileSync(`${__dirname}/../src/firebase/adminCouponService.ts`, 'utf8');
  const adminPanel = fs.readFileSync(`${__dirname}/../src/components/admin/AdminPanel.tsx`, 'utf8');
  assert.match(functionsIndex, /exports\.manageAdminCoupon\s*=/);
  assert.match(functionsIndex, /Coupon code is invalid/);
  assert.match(functionsIndex, /Only admin coupons may be managed/);
  assert.match(couponService, /createAdminCoupon|updateAdminCoupon|deleteAdminCoupon/);
  assert.doesNotMatch(adminPanel, /addDoc\(collection\(db, 'coupons'\)/);
  assert.doesNotMatch(adminPanel, /deleteDoc\(doc\(db, 'coupons'/);
});
