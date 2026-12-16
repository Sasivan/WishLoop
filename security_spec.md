# WishLoop Security Specification

## 1. Data Invariants
1. **Master Gate Membership**: Every resource under `/spaces/{spaceId}` derives read and write authorization from `/spaces/{spaceId}/members/{request.auth.uid}`. Revoking a member immediately revokes access to all collections, Loop nodes, messages, and decisions.
2. **PII Isolation**: User email addresses and private preferences reside strictly in `/users/{userId}/private/{docId}` and are readable/writable only by `request.auth.uid == userId`. `/users/{userId}` stores only public-safe display fields (`uid`, `displayName`, `photoUrl`).
3. **Immutable Discussion & Decision History**: Messages (`/messages/{messageId}`) and Decision Events (`/decisions/{decisionId}`) can never be deleted (`allow delete: if false`). Decision history entries can never be edited (`allow update: if false`).
4. **Terminal State Locking**: Once a Loop node reaches `decisionStatus == 'finalized'`, editors cannot modify its core metadata or status; only the Space owner can re-open it.
5. **Atomicity Guarantee**: Creating a Space atomically creates the owner's `/spaces/{spaceId}/members/{ownerId}` and `/users/{ownerId}/memberships/{spaceId}` records. Posting a message atomically updates the parent node's `updatedAt` and counters.
6. **Temporal Integrity & Path Hardening**: All `createdAt`/`updatedAt` timestamps must equal `request.time`. All document IDs are validated against `^[a-zA-Z0-9_\-]+$` with max length 128.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Email Write**: Authenticated user with `email_verified: false` tries to create a Space -> `PERMISSION_DENIED`.
2. **Shadow Field Injection**: Member creates a `LoopNode` with extra field `isAdmin: true` -> `PERMISSION_DENIED` (`keys().hasOnly(...)`).
3. **Author/Owner Spoofing**: User A creates a `Space` with `ownerId: "userB"` -> `PERMISSION_DENIED`.
4. **Path ID Poisoning**: User creates a node with 500-character ID or invalid characters `../admin` -> `PERMISSION_DENIED` (`isValidId()`).
5. **PII Scraping**: User B tries to `get` `/users/userA/private/profile` -> `PERMISSION_DENIED`.
6. **Blanket List Query**: User tries to `list` `/spaces` or `/spaceInvites` created by others -> `PERMISSION_DENIED`.
7. **Viewer Escalation**: Member with `role: 'viewer'` tries to create a `LoopNode` or change `decisionStatus` -> `PERMISSION_DENIED`.
8. **Role Self-Upgrade**: Member with `role: 'editor'` tries to update `/spaces/{spaceId}/members/{uid}` to `role: 'owner'` -> `PERMISSION_DENIED`.
9. **Terminal State Bypass**: Editor tries to modify a `LoopNode` whose existing `decisionStatus` is `'finalized'` -> `PERMISSION_DENIED`.
10. **Orphaned Node Creation**: User tries to create a `LoopNode` in a `spaceId` that does not exist or where they are not a member -> `PERMISSION_DENIED`.
11. **Timestamp Forgery**: User creates a `BranchMessage` with backdated `createdAt` (`!= request.time`) -> `PERMISSION_DENIED`.
12. **Discussion Deletion**: User tries to delete a `BranchMessage` or `DecisionEvent` to erase conversation history -> `PERMISSION_DENIED`.
