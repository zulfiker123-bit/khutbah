# Security Specification — Khutbatu Zulfikar

## 1. Data Invariants
1. **Strict Ownership**: Every `/khutbas/{khutbaId}` document must have `ownerId == request.auth.uid` on creation, and `ownerId` is immutable on update.
2. **PII Isolation**: `/users/{userId}` contains user email and preferences and is strictly readable and writable only by `request.auth.uid == userId`.
3. **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
4. **No Shadow Fields**: Both `create` and `update` reject any unexpected keys via `keys().hasAll(...) && keys().hasOnly(...)` and `affectedKeys().hasOnly(...)`.
5. **Temporal Integrity**: `createdAt` must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time` on both create and update.
6. **Bounded Payloads & Valid IDs**: All document IDs match `^[a-zA-Z0-9_\-]+$` (`size() <= 128`), and every string field has strict length bounds matching `firebase-blueprint.json` (`content` `0..100000` allowing title-only drafts, `arabicIntro <= 10000`, `summary <= 1000`).
7. **Immutable Starter Override Key**: Optional `starterId` (when editing a built-in khutba in place) matches `^[a-zA-Z0-9_\-]*$` (`size() <= 128`) and cannot be modified or added/removed on update.
8. **Bounded Pinned List**: Optional `pinnedIds` on `/users/{userId}` is a list of at most 100 valid IDs (`^[a-zA-Z0-9_\-]+$`, `size() <= 128`), owner-only.
9. **Secure List Queries**: `allow list` on `/khutbas` enforces `resource.data.ownerId == request.auth.uid`, preventing cross-user scraping.
10. **Bounded Google Docs Link Metadata**: Optional `googleDocId` matches `^[a-zA-Z0-9_\-]*$` (`size() <= 128`) and optional `googleDocName` has `size() <= 200`; only the document owner may set, update, or clear them alongside verified owner updates, while `starterId`, `ownerId`, and `createdAt` remain immutable.
11. **PDF Index Metadata Only (No Binaries)**: `/pdfBooks/{bookId}` stores only owner-scoped metadata (`name <= 200`, `fileName <= 255`, `fileSize` `0..262144000`, `totalPages` `1..10000`, `pageOffset` `-500..500`); raw PDF binaries stay strictly in the user's browser IndexedDB.
12. **Master Gate on PDF Chapters**: `/pdfBooks/{bookId}/chapters/{chapterId}` enforces `bookId` path equality, `ownerId == request.auth.uid`, parent `/pdfBooks/{bookId}` existence and ownership via `exists()`/`get()`, `startPage` `1..10000`, and `endPage == 0 || (endPage >= startPage && endPage <= 10000)`. `ownerId`, `bookId`, `createdAtMs`, and `createdAt` are immutable on update.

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
13. **Cross-User PDF Chapter Injection**: `auth = u2`, create `/pdfBooks/b1/chapters/c1` under `u1`'s book `b1` (even with `ownerId: "u2"`) -> `PERMISSION_DENIED`.
14. **Orphan / Mismatched PDF Chapter `bookId`**: `auth = u1`, create `/pdfBooks/b1/chapters/c1` with `bookId: "b2"` or non-existent parent `b1` -> `PERMISSION_DENIED`.
15. **Invalid PDF Page Range**: `auth = u1`, create `/pdfBooks/b1/chapters/c1` with `startPage: 20, endPage: 10` -> `PERMISSION_DENIED`.
