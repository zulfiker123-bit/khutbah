/**
 * Security Rules Specification Verification (Dirty Dozen Test Matrix)
 * Designed for verification against @firebase/rules-unit-testing when Firestore Emulator is running.
 */
export interface DirtyDozenCase {
  id: number;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; emailVerified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Khutba Create',
    path: '/khutbas/k1',
    operation: 'create',
    auth: null,
    payload: { ownerId: 'u1', title: 'Test' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    path: '/khutbas/k1',
    operation: 'create',
    auth: { uid: 'u1', emailVerified: false },
    payload: { ownerId: 'u1', title: 'Test' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Identity Spoofing on Create',
    path: '/khutbas/k1',
    operation: 'create',
    auth: { uid: 'u1', emailVerified: true },
    payload: { ownerId: 'u2', title: 'Spoofed' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Cross-User Get on Khutba',
    path: '/khutbas/k1',
    operation: 'get',
    auth: { uid: 'u2', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Unscoped List Query on Khutbas',
    path: '/khutbas',
    operation: 'list',
    auth: { uid: 'u2', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow Field Injection on Create',
    path: '/khutbas/k1',
    operation: 'create',
    auth: { uid: 'u1', emailVerified: true },
    payload: { ownerId: 'u1', title: 'Valid', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Shadow Field Injection on Update',
    path: '/khutbas/k1',
    operation: 'update',
    auth: { uid: 'u1', emailVerified: true },
    payload: { ghostFlag: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Immutable ownerId Mutation',
    path: '/khutbas/k1',
    operation: 'update',
    auth: { uid: 'u1', emailVerified: true },
    payload: { ownerId: 'u2' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Spoofed Client Timestamp',
    path: '/khutbas/k1',
    operation: 'create',
    auth: { uid: 'u1', emailVerified: true },
    payload: { ownerId: 'u1', title: 'Valid', createdAt: '1970-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'ID Poisoning on Path Variable',
    path: '/khutbas/bad$id',
    operation: 'create',
    auth: { uid: 'u1', emailVerified: true },
    payload: { ownerId: 'u1', title: 'Valid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Value Poisoning / Out-of-Range Hijri Offset',
    path: '/users/u1',
    operation: 'create',
    auth: { uid: 'u1', emailVerified: true },
    payload: { uid: 'u1', displayName: 'A', email: 'a@b.com', hijriOffset: 99 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Cross-User PII Access on /users/u1',
    path: '/users/u1',
    operation: 'get',
    auth: { uid: 'u2', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Immutable starterId Mutation on Update',
    path: '/khutbas/k1',
    operation: 'update',
    auth: { uid: 'u1', emailVerified: true },
    payload: { starterId: 'khutbatul-islam-99' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 14,
    name: 'Invalid pinnedIds Element in UserProfile',
    path: '/users/u1',
    operation: 'update',
    auth: { uid: 'u1', emailVerified: true },
    payload: { pinnedIds: ['bad$id'] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 15,
    name: 'Cross-User PDF Chapter Injection',
    path: '/pdfBooks/b1/chapters/c1',
    operation: 'create',
    auth: { uid: 'u2', emailVerified: true },
    payload: { ownerId: 'u2', bookId: 'b1', title: 'Hijack', startPage: 1, endPage: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 16,
    name: 'Mismatched bookId on PDF Chapter Create',
    path: '/pdfBooks/b1/chapters/c1',
    operation: 'create',
    auth: { uid: 'u1', emailVerified: true },
    payload: { ownerId: 'u1', bookId: 'b2', title: 'Mismatch', startPage: 1, endPage: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 17,
    name: 'Inverted endPage on PDF Chapter Create',
    path: '/pdfBooks/b1/chapters/c1',
    operation: 'create',
    auth: { uid: 'u1', emailVerified: true },
    payload: { ownerId: 'u1', bookId: 'b1', title: 'Bad Range', startPage: 20, endPage: 10 },
    expected: 'PERMISSION_DENIED',
  },
];
