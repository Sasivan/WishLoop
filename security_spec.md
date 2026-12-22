# WishLoop Security Specification

This specification reflects the currently implemented Firestore Security Rules in `firestore.rules`.

## 1. Data Invariants
1. **Authentication Baseline**: All Firestore reads and writes require a signed-in user (`request.auth != null`). Global `email_verified` enforcement is **explicitly deferred** and is only required when reading or accepting email-restricted `spaceInvites`.
2. **Space Membership & Visibility**:
   - Private and shared Spaces, plus all member lists (`/spaces/{spaceId}/members`), discussion messages, decision history, and chat channels/messages, are restricted strictly to members present in `/spaces/{spaceId}/members/{request.auth.uid}`.
   - Public Spaces (`/spaces/{spaceId}` with `visibility == 'public'`) allow signed-in non-members to `get` the Space and `list` `/spaces` only when querying `where('visibility', '==', 'public')`.
   - Inside a public Space, non-members can `list` `/collections` and `/nodes` **only** with `where('visibility', '==', 'public')`, and can `get` an individual document only if `visibility == 'public'` (or if a legacy document omits `visibility`). `private` and `shared` subitems are denied to non-members.
   - Non-members cannot `get` or `list` `/spaces/{spaceId}/members` even on a public Space, protecting member `inviteCode` values.
3. **Invite Protection**:
   - `/spaceInvites/{inviteCode}` `get` is permitted only for open invites (`invitedEmail == ''`), the invite creator, or a verified recipient whose `request.auth.token.email` matches `invitedEmail`.
   - `invitedEmail` must be empty or match a valid email pattern.
   - Accepting an invite to join `/spaces/{spaceId}/members/{uid}` requires that the target Space is currently not `'private'`.
4. **PII Isolation**: User email addresses and private preferences reside strictly in `/users/{userId}/private/{docId}` and are readable/writable only by `request.auth.uid == userId`. `/users/{userId}` stores only public-safe display fields.
5. **Immutable Discussion & Decision History**: Branch messages (`/messages/{messageId}`) and Decision Events (`/decisions/{decisionId}`) can never be deleted (`allow delete: if false`). Decision history entries can never be edited (`allow update: if false`).
6. **Terminal State Locking**: Once a Loop node reaches `decisionStatus == 'finalized'`, editors cannot modify its core metadata or status; only the Space owner can re-open it.
7. **Atomicity Guarantee**: Creating a Space atomically creates the owner's `/spaces/{spaceId}/members/{ownerId}` record. Posting a branch message atomically updates the parent node's `updatedAt` timestamp.
8. **Temporal Integrity, Path & Schema Hardening**:
   - All `createdAt`/`updatedAt` writes must equal `request.time`.
   - Document IDs are validated against `^[a-zA-Z0-9_\-]+$` (max length 128; invite codes 6–64; usernames `^[a-z0-9_]+$` 3–24).
   - `sharedWithUids` validates **every** element (up to 50 entries) against `^[a-zA-Z0-9_\-]{1,128}$` via `join(',')` regex plus exact split list equality (`arr.join(',').split(',') == arr`), rejecting non-strings (including numeric coercion), commas, empty strings, and >128-char entries in O(1) expressions.
   - `LoopNode.mediaItems` enforces list type and max length 20, and validates exact keys (`id`, `name`, `url`, `mimeType`, `kind`, `size`), `kind` enum, integer `size` (`0..10485760`), and safe media URL schemes on indices `0` and `n - 1` (covering every element when `n <= 2` and any appended item when `n <= 20`).
   - URL and avatar fields enforce safe schemes (`https?://...` for websites/links; `https?://...`, `/api/media/med_...`, `/api/proxy-image?...`, or `/src/assets/...` for media/attachments; `https?://...` or `avatar:dicebear:...` for photo URLs), blocking `javascript:`, `data:`, and `vbscript:`.

## 2. Adversarial Scenarios Verified by Emulator Tests (`firestore.rules.test.ts`)
1. **Unauthenticated Access**: Unauthenticated `get` on Spaces, nodes, public profiles, and private profiles -> `PERMISSION_DENIED`.
2. **Shadow Field Injection**: Member creates a `LoopNode` with extra field `isAdmin: true` -> `PERMISSION_DENIED` (`keys().hasOnly(...)`).
3. **Author/Owner Spoofing**: User creates a `Space` with `ownerId != request.auth.uid` -> `PERMISSION_DENIED`.
4. **Path ID Poisoning**: Node ID over 128 chars or containing spaces/symbols -> `PERMISSION_DENIED`.
5. **PII Scraping**: Non-owner `get` or `list` of `/users/{uid}/private` -> `PERMISSION_DENIED`.
6. **Blanket List Queries**: Unfiltered `list` on `/spaces`, `list` on `/spaces` missing `ownerId`, or unfiltered `list` on `/collections` / `/nodes` in a public Space by a non-member -> `PERMISSION_DENIED`.
7. **Subitem & Member Leakage in Public Spaces**: Non-member `get` on `private` or `shared` subitems or on `/members` in a public Space -> `PERMISSION_DENIED`.
8. **Viewer Escalation & Role Self-Upgrade**: Viewer creating a node, or editor updating own member doc to `role: 'owner'` -> `PERMISSION_DENIED`.
9. **Terminal State Bypass**: Editor modifying a `LoopNode` with `decisionStatus == 'finalized'` -> `PERMISSION_DENIED`.
10. **Orphaned Node Creation**: Creating a `LoopNode` in a nonexistent Space -> `PERMISSION_DENIED`.
11. **Timestamp Forgery & History Deletion**: Backdated `createdAt`, deleting branch messages, or editing/deleting decision events -> `PERMISSION_DENIED`.
12. **Malicious Lists, Media & URLs**: Bad element at index 1/25/49 (including int `12345`), comma injection, empty string, >128-char UID, >50 UIDs, invalid `mediaItems` schema/size/kind/appended bad item at index 19/>20 count, and `javascript:`/`data:`/`vbscript:` URLs -> `PERMISSION_DENIED`.
13. **Invite Exposure & Stale Joins**: Outsider or unverified recipient `get` on email-restricted invite, invite creation on private Space, invalid `invitedEmail`, non-creator update/delete, or joining a Space reverted to `private` -> `PERMISSION_DENIED`.

## 3. Known Limitations & Deferred Items
- **Global `email_verified` Enforcement**: Deferred; verified email is checked only on email-restricted invite read/acceptance.
- **Middle Elements of `LoopNode.mediaItems` (`1..n-2` when `n >= 3`)**: Firestore Security Rules has no loops and caps rule evaluation at 1,000 expressions per request. Rules validate indices `0` and `n - 1` (plus `arr.size() <= 20`) so combined 50-UID + 20-mediaItem `LoopNode` writes stay safely under the expression budget. Full server-side per-item validation for arbitrary middle indices requires migrating `mediaItems` to a subcollection (deferred; would change client schema).
- **Legacy Subitems Without `visibility`**: Direct `get` by a non-member inside a public Space remains allowed for legacy documents missing the `visibility` field. Firestore's `list` query analyzer requires `visibility == 'public'` on the document itself, so legacy documents omitting `visibility` are excluded from non-member `list` queries until migrated.
- **Inherited Folder Visibility in `list` Rules**: Firestore Security Rules cannot recursively traverse arbitrary `parentId` chains during `list` evaluation; non-member `list` rules enforce explicit `visibility == 'public'` on each document, while inherited parent visibility is additionally filtered client-side.
