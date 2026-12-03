# VYNEX Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Identity Integrity**: Every user document `/users/{userId}`, `/users/{userId}/private/{docId}`, `/posts/{postId}`, `/stories/{storyId}`, `/comments/{commentId}`, and `/messages/{messageId}` must bind its owner/author UID field strictly to `request.auth.uid`.
2. **PII Isolation**: User email addresses and private preferences reside solely in `/users/{userId}/private/account` and are readable/writable only by the account owner (`request.auth.uid == userId`) or platform admin. Public profiles at `/users/{userId}` never contain email, phone, or password data.
3. **Unique VYNEX Number & Username Atomicity**: Creating a `/users/{userId}` profile requires atomic batch creation of `/usernames/{username}` and `/vynexNumbers/{vynexDigits}` verified via `existsAfter()`.
4. **Participant Isolation**: Conversations, messages, and WebRTC calls (`/conversations/{id}`, `/calls/{id}`) are accessible exclusively to listed participants (`request.auth.uid in resource.data.participantIds` or `callerId`/`calleeId`).
5. **Privilege Escalation Prevention**: Regular users cannot write to `/admins/{userId}` or alter `isSuspended` on `/users/{userId}`. Admin privileges are verified exclusively via `/admins/{request.auth.uid}` or verified admin email.
6. **Temporal Integrity**: Creation and update timestamps (`createdAt`, `updatedAt`, `viewedAt`) must equal `request.time`.
7. **Strict Payload Boundaries**: Every string field enforces `.size()`, every array enforces `.size() <= MAX` plus element type validation, and every update uses `affectedKeys().hasOnly([...])` wrapped in `isValid[Entity](incoming())`.

## 2. The "Dirty Dozen" Attack Payloads (Expected: `PERMISSION_DENIED`)
1. **Self-Assigned Admin**: Unprivileged user attempts `setDoc(/admins/{uid}, { uid, email, createdAt })`.
2. **PII Scraping**: User A attempts `getDoc(/users/{userB}/private/account)` to read User B's email.
3. **Author Spoofing**: User A attempts `addDoc(/posts, { authorId: userB, ... })`.
4. **Ghost Field / Shadow Update**: User A sends `{ caption: 'ok', isVerified: true, updatedAt: serverTimestamp() }` to `/posts/{id}`.
5. **Email Spoofing**: Unverified user (`email_verified: false`) attempts to claim admin or publish a post.
6. **Conversation Eavesdropping**: User C (not in `participantIds`) attempts `getDoc(/conversations/{convId})` or `list` on `/conversations/{convId}/messages`.
7. **ID Poisoning**: Attacker writes `/posts/${'a'.repeat(500)}` with oversized/invalid document ID.
8. **Counter Tampering**: Attacker updates `/posts/{id}` with `{ likesCount: 999999, updatedAt: serverTimestamp() }` without an atomic like document.
9. **Terminal State Bypass**: User tries to mutate a `calls/{id}` document after `status == 'ended'` or `'rejected'`.
10. **Immutable Field Tampering**: User updates `/users/{uid}` trying to reassign `vynexNumber` or `createdAt`.
11. **Backdated Timestamp**: Attacker submits a story with `createdAt: new Date(0)` or `expiresAt` 10 years in the future.
12. **Unbounded Array Exhaustion**: Attacker submits `hashtags` with 50 items or `participantIds` with 100 entries.
