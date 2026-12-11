# AKZ Cloud Kitchens — Firestore Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **No Self-Assigned Privileged Roles**: A non-admin user creating `/users/{uid}` MUST ONLY create `role: "customer"` and `status: "active"`, and can NEVER modify their own `role` or `status` on update.
2. **Verified Identity**: Every write operation requires `request.auth != null && request.auth.token.email_verified == true`.
3. **PII Isolation**: `/users/{uid}` and `/users/{uid}/addresses/{addressId}` contain phone numbers, emails, and residential addresses; reads are strictly limited to the document owner, Kitchen Manager, or Super Admin.
4. **Order Integrity & Terminal State Locking**: Customers can only create orders with `customerId == request.auth.uid` and initial status `"placed"` or `"confirmed"`. Once an order reaches `"completed"` or `"cancelled"`, non-admins cannot mutate it.
5. **Immutable Audit & Inventory Ledgers**: `/inventory_transactions` and `/activity_logs` are append-only; no non-admin may update or delete historical ledger entries.
6. **Temporal Integrity**: `createdAt` on create and `updatedAt` on update MUST equal `request.time` (server timestamps).
7. **Zero Shadow Fields & Bounded Strings**: Every entity validates exact key sets via `hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update, and `.size() <= MAX` on every string and array.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Privilege Escalation on Signup**: Customer creates `/users/{uid}` with `{ "role": "super_admin", "status": "active", ... }`.
2. **Role Tampering on Update**: Existing customer updates `/users/{uid}` adding `{ "role": "kitchen_manager" }`.
3. **Email Spoofing Without Verification**: Unverified token (`email_verified: false`) matching admin email attempts to read `/expenses`.
4. **Cross-User PII Read**: Customer A calls `get('/users/customerB')` or `get('/users/customerB/addresses/addr1')`.
5. **Shadow Field Injection**: Customer creates `/orders/ord1` with an undeclared ghost key `{ "isFreeOrder": true }`.
6. **Order Impersonation**: Customer A creates `/orders/ord2` with `{ "customerId": "customerB" }`.
7. **Order Status Hijacking**: Customer updates their own order to `{ "status": "delivered", "paymentStatus": "paid" }`.
8. **Terminal State Mutation**: Chef or delivery staff attempts to edit an order whose `status` is already `"completed"`.
9. **ID Poisoning**: Attacker attempts `create` on `/orders/../../../evil$id` or a 200-char document ID.
10. **Denial-of-Wallet String Bomb**: Customer submits a `/reviews` doc with a 50KB `comment` string.
11. **Timestamp Forgery**: User submits a client-forged `createdAt` date instead of `serverTimestamp()`.
12. **Inventory Tampering by Customer**: Customer attempts to write `/ingredients/rice_1` or delete `/inventory_transactions/tx_1`.
