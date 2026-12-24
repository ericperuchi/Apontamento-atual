# Security Specification — Apontamento PCP

## 1. Data Invariants
1. Every document lives inside `/users/{userId}` and MUST have `ownerId == request.auth.uid` matching the path `{userId}`.
2. All writes require `request.auth != null && request.auth.token.email_verified == true`.
3. No unauthenticated or cross-user read, list, create, update, or delete is permitted.
4. `ownerId` and `serverCreatedAt` are immutable after creation.
5. `serverCreatedAt == request.time` on create; `serverUpdatedAt == request.time` on create and update.
6. Every document ID must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
7. Every string and array field has strict upper size bounds; `stops` array on `ProductionEntry` is capped at 20 items.
8. Unknown/shadow fields are rejected on create (`hasOnly`) and on update (`affectedKeys().hasOnly(...)`).
9. Users can only list documents where `resource.data.ownerId == request.auth.uid` under their own `/users/{userId}` path.
10. No PII (email, phone, home address) is stored in Firestore workspace documents.

## 2. "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read**: `GET /users/uidA/orders/1` with `auth = null`.
2. **Cross-user read**: `GET /users/uidA/orders/1` with `auth.uid = uidB`.
3. **Unverified email write**: `CREATE /users/uidA/orders/1` with `email_verified = false`.
4. **Spoofed ownerId**: `CREATE /users/uidA/orders/1` with `ownerId: "uidB"`.
5. **Shadow field on create**: `CREATE /users/uidA/orders/1` adding `isAdmin: true`.
6. **Shadow field on update**: `UPDATE /users/uidA/orders/1` adding `role: "super"`.
7. **Mutate immutable ownerId**: `UPDATE /users/uidA/orders/1` changing `ownerId`.
8. **Mutate immutable serverCreatedAt**: `UPDATE /users/uidA/orders/1` changing `serverCreatedAt`.
9. **Spoofed timestamp**: `CREATE /users/uidA/orders/1` with client-provided `serverCreatedAt` != `request.time`.
10. **Poisoned ID**: `CREATE /users/uidA/orders/bad$id%20space` or ID > 128 chars.
11. **Oversized string**: `CREATE /users/uidA/orders/1` with `notes` > 2000 chars.
12. **Oversized stops array / negative quantity**: `CREATE /users/uidA/entries/1` with `stops.size() > 20` or `quantity: -5`.
