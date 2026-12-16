# Security Specification — Khutbatu Zulfikar

## 1. Data Invariants
1. **Strict Ownership**: Every `/khutbas/{khutbaId}` document must have `ownerId == request.auth.uid` on creation, and `ownerId` is immutable on update.
2. **PII Isolation**: `/users/{userId}` contains user email and preferences and is strictly readable and writable only by `request.auth.uid == userId`.
3. **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
4. **No Shadow Fields**: Both `create` and `update` reject any unexpected keys via `keys().hasAll(...) && keys().hasOnly(...)` and `affectedKeys().hasOnly(...)`.
5. **Temporal Integrity**: `createdAt` must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time` on both create and update.
6. **Bounded Payloads & Valid IDs**: All document IDs match `^[a-zA-Z0-9_\-]+$` (`size() <= 128`), and every string field has strict length bounds matching `firebase-blueprint.json`.
7. **Secure List Queries**: `allow list` on `/khutbas` enforces `resource.data.ownerId == request.auth.uid`, preventing cross-user scraping.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Khutba Create**: `auth = null`, create `/khutbas/k1` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: `auth = { uid: "u1", token: { email_verified: false } }`, create `/khutbas/k1` -> `PERMISSION_DENIED`.
3. **Identity Spoofing on Create**: `auth = u1`, create `/khutbas/k1` with `ownerId: "u2"` -> `PERMISSION_DENIED`.
4. **Cross-User Read (Get)**: `auth = u2`, get `/khutbas/k1` owned by `u1` -> `PERMISSION_DENIED`.
5. **Blanket List Query**: `auth = u2`, list `/khutbas` without `where('ownerId', '==', 'u2')` -> `PERMISSION_DENIED`.
6. **Shadow Field Injection on Create**: `auth = u1`, create `/khutbas/k1` with extra `isAdmin: true` -> `PERMISSION_DENIED`.
7. **Shadow Field Injection on Update**: `auth = u1`, update `/khutbas/k1` adding `ghostFlag: true` -> `PERMISSION_DENIED`.
8. **Immutable Field Tampering (`ownerId` / `createdAt`)**: `auth = u1`, update `/khutbas/k1` changing `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
9. **Spoofed Client Timestamp**: `auth = u1`, create `/khutbas/k1` with `createdAt: new Date(0)` instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
10. **ID Poisoning**: `auth = u1`, create `/khutbas/invalid$id..` or 200-char ID -> `PERMISSION_DENIED`.
11. **Value Poisoning / Resource Exhaustion**: `auth = u1`, create `/khutbas/k1` with `title: ""` or `title.length > 200` or `hijriOffset: 99` in `/users/u1` -> `PERMISSION_DENIED`.
12. **Cross-User PII Access**: `auth = u2`, get or write `/users/u1` -> `PERMISSION_DENIED`.
