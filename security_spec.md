# TemPad Firestore Security Specification

## 1. Data Invariants
1. Every document in TemPad lives strictly under `/users/{userId}` and carries an immutable `uid` field matching both `{userId}` and `request.auth.uid`.
2. Users must be authenticated with a verified email (`request.auth != null && request.auth.token.email_verified == true`) for all reads and writes.
3. No collection is publicly readable, and `/users` root listing is strictly forbidden to prevent user enumeration or PII exposure.
4. All document IDs (`userId`, `prefId`, `jobId`, `taskId`, `noteId`, `reminderId`, `activityId`, `deviceId`, `subscriptionId`) must pass `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
5. Push subscriptions under `/users/{userId}/pushSubscriptions/{subscriptionId}` validate `https://` endpoint bounds, bounded `keys` (`p256dh`, `auth`), and strict owner isolation (`isOwner(userId)`).
6. All string fields enforce explicit `.size()` bounds and all arrays enforce bounded `.size()` limits with element type checks.
7. `createdAt` and `updatedAt` timestamps are strictly enforced against `request.time` on creation/update, and `createdAt` + `uid` + `id` are immutable after creation.
8. Update operations use explicit action branches with `affectedKeys().hasOnly(...)` combined with full `isValid[Entity]` schema validation.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Cross-User Read**: User B attempts `get(/users/userA/jobs/job1)`.
2. **Cross-User Write**: User B attempts `create(/users/userA/jobs/job1)` with `uid: "userB"`.
3. **UID Spoofing**: User A attempts `create(/users/userA/jobs/job1)` with `uid: "userB"`.
4. **Unverified Email**: Authenticated user with `email_verified: false` attempts to read or write `/users/userA`.
5. **Shadow / Ghost Field**: User A attempts `create` or `update` on a job injecting `{ isAdmin: true }` or `{ role: "superadmin" }`.
6. **Blanket User Enumeration**: User A attempts `list(/users)`.
7. **ID Poisoning**: User A attempts `create(/users/userA/jobs/bad$id/../../../etc)` or a 500-char ID.
8. **Immutable Field Tampering**: User A attempts `update(/users/userA/jobs/job1)` changing `createdAt` or `uid`.
9. **Client Timestamp Forgery**: User A attempts `create(/users/userA/jobs/job1)` with `createdAt: Timestamp(2099-01-01)` instead of `serverTimestamp()`.
10. **Unbounded String Exhaustion**: User A attempts `create` with a 20,000-character `clientName` or `title`.
11. **Invalid Enum Injection**: User A attempts `update` setting `priority: "SUPER_CRITICAL"` or `status: "HACKED"`.
12. **Unbounded Array / Wrong Type**: User A attempts `update` setting `checklist` to 500 items or `checklist: ["not_a_map"]`.
