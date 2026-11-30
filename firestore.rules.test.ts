/**
 * TemPad Firestore Security Rules Adversarial Test Specification
 * Covers the Dirty Dozen security invariants against DRAFT_firestore.rules / firestore.rules.
 * Designed for use with @firebase/rules-unit-testing when running the Firebase Emulator.
 */
export const DIRTY_DOZEN_TESTS = [
  { name: '1. Cross-User Read', path: 'users/userA/jobs/job1', op: 'get', actor: 'userB', expected: 'PERMISSION_DENIED' },
  { name: '2. Cross-User Write', path: 'users/userA/jobs/job1', op: 'create', actor: 'userB', payload: { uid: 'userB' }, expected: 'PERMISSION_DENIED' },
  { name: '3. UID Spoofing', path: 'users/userA/jobs/job1', op: 'create', actor: 'userA', payload: { uid: 'userB' }, expected: 'PERMISSION_DENIED' },
  { name: '4. Unverified Email', path: 'users/userA', op: 'get', actor: 'userA_unverified', expected: 'PERMISSION_DENIED' },
  { name: '5. Shadow / Ghost Field', path: 'users/userA/jobs/job1', op: 'create', actor: 'userA', payload: { isAdmin: true }, expected: 'PERMISSION_DENIED' },
  { name: '6. Blanket User Enumeration', path: 'users', op: 'list', actor: 'userA', expected: 'PERMISSION_DENIED' },
  { name: '7. ID Poisoning', path: 'users/userA/jobs/invalid$id', op: 'create', actor: 'userA', expected: 'PERMISSION_DENIED' },
  { name: '8. Immutable createdAt Tampering', path: 'users/userA/jobs/job1', op: 'update', actor: 'userA', payload: { createdAt: 'tampered' }, expected: 'PERMISSION_DENIED' },
  { name: '9. Client Timestamp Forgery', path: 'users/userA/jobs/job1', op: 'create', actor: 'userA', payload: { createdAt: new Date('2099-01-01') }, expected: 'PERMISSION_DENIED' },
  { name: '10. Unbounded String Exhaustion', path: 'users/userA/jobs/job1', op: 'create', actor: 'userA', payload: { clientName: 'x'.repeat(2000) }, expected: 'PERMISSION_DENIED' },
  { name: '11. Invalid Enum Injection', path: 'users/userA/jobs/job1', op: 'update', actor: 'userA', payload: { priority: 'SUPER_CRITICAL' }, expected: 'PERMISSION_DENIED' },
  { name: '12. Invalid Array Element Type', path: 'users/userA/jobs/job1', op: 'update', actor: 'userA', payload: { checklist: ['not_a_map'] }, expected: 'PERMISSION_DENIED' },
  { name: '13. Cross-User Push Subscription Read', path: 'users/userA/pushSubscriptions/sub1', op: 'get', actor: 'userB', expected: 'PERMISSION_DENIED' },
  { name: '14. Non-HTTPS Push Endpoint Injection', path: 'users/userA/pushSubscriptions/sub1', op: 'create', actor: 'userA', payload: { endpoint: 'http://127.0.0.1/hook' }, expected: 'PERMISSION_DENIED' },
];
