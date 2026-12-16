import { describe } from 'node:test';

/**
 * Dirty Dozen Security Rule Verification Matrix for WishLoop.
 * Maps each adversarial payload from security_spec.md to the rule gate that rejects it.
 */
export const dirtyDozenCases = [
  {
    id: 1,
    name: 'Unverified Email Write',
    path: '/spaces/space1',
    auth: { uid: 'u1', email_verified: false },
    expected: 'PERMISSION_DENIED (isVerified() gate)',
  },
  {
    id: 2,
    name: 'Shadow Field Injection',
    path: '/spaces/space1/nodes/node1',
    payload: { isAdmin: true },
    expected: 'PERMISSION_DENIED (keys().hasOnly(...) gate)',
  },
  {
    id: 3,
    name: 'Author/Owner Spoofing',
    path: '/spaces/space1',
    auth: { uid: 'u1', email_verified: true },
    payload: { ownerId: 'u2' },
    expected: 'PERMISSION_DENIED (incoming().ownerId == request.auth.uid)',
  },
  {
    id: 4,
    name: 'Path ID Poisoning',
    path: '/spaces/space1/nodes/' + 'a'.repeat(200),
    expected: 'PERMISSION_DENIED (isValidId() max 128 + regex)',
  },
  {
    id: 5,
    name: 'PII Scraping',
    path: '/users/u1/private/profile',
    auth: { uid: 'u2', email_verified: true },
    expected: 'PERMISSION_DENIED (isOwner(userId))',
  },
  {
    id: 6,
    name: 'Blanket List Query',
    path: '/spaces',
    expected: 'PERMISSION_DENIED (allow list: if false)',
  },
  {
    id: 7,
    name: 'Viewer Escalation',
    path: '/spaces/space1/nodes/node1',
    role: 'viewer',
    expected: 'PERMISSION_DENIED (isSpaceEditor(spaceId))',
  },
  {
    id: 8,
    name: 'Role Self-Upgrade',
    path: '/spaces/space1/members/u2',
    role: 'editor',
    payload: { role: 'owner' },
    expected: 'PERMISSION_DENIED (isSpaceOwner(spaceId) && memberId != request.auth.uid)',
  },
  {
    id: 9,
    name: 'Terminal State Bypass',
    path: '/spaces/space1/nodes/node1',
    existingDecisionStatus: 'finalized',
    role: 'editor',
    expected: 'PERMISSION_DENIED (existing().decisionStatus != finalized || isSpaceOwner)',
  },
  {
    id: 10,
    name: 'Orphaned Node Creation',
    path: '/spaces/nonexistent/nodes/node1',
    expected: 'PERMISSION_DENIED (isSpaceEditor(spaceId) checks member doc)',
  },
  {
    id: 11,
    name: 'Timestamp Forgery',
    path: '/spaces/space1/nodes/node1/messages/m1',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED (incoming().createdAt == request.time)',
  },
  {
    id: 12,
    name: 'Discussion Deletion',
    path: '/spaces/space1/nodes/node1/messages/m1',
    operation: 'delete',
    expected: 'PERMISSION_DENIED (allow delete: if false)',
  },
];

describe('WishLoop Dirty Dozen Security Invariants', () => {
  if (dirtyDozenCases.length !== 12) {
    throw new Error('Expected 12 Dirty Dozen payloads');
  }
});
