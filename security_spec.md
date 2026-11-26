# Security Specification & Threat Model — E&I Team Web App

## 1. Data Invariants
1. **Verified Identity Gate**: Every read and write on operational collections (`work_orders`, `equipment`, `calibrations`, `shift_logs`, `team_members`, `admins`) requires an authenticated Firebase user with `request.auth.token.email_verified == true`.
2. **PII Isolation**: Email, phone number, and employee ID are stored exclusively in `/team_members/{userId}/private/contact`, never in the shared `/team_members/{userId}` document. Only the profile owner or an admin can read or write `/team_members/{userId}/private/contact`.
3. **Owner & Author Immutability**: `ownerId` (on `work_orders`, `equipment`), `authorId` (on `shift_logs`), `technicianId` (on `calibrations`), `uid` (on `team_members`, `admins`), and `createdAt` cannot be spoofed at creation (`== request.auth.uid`, `== request.time`) and cannot be altered on update.
4. **Master Gate Integrity**: A `CalibrationLog` under `/equipment/{equipmentId}/calibrations/{calibrationId}` cannot exist without a valid parent `/equipment/{equipmentId}` document, and `data.equipmentId` must match `{equipmentId}`.
5. **Terminal State Locking**: Once a `WorkOrder` reaches `status == 'Completed'` or `status == 'Cancelled'`, non-admin users cannot mutate it further. Only an admin can reopen or adjust a terminal work order.
6. **Strict Payload Boundaries**: Every string field enforces strict min/max length limits and every document enforces `keys().hasAll(...)` and `keys().hasOnly(...)` on create, plus `affectedKeys().hasOnly(...)` on update.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read**: `GET /work_orders/wo-1` with `auth == null`.
2. **Unverified Email Write**: `CREATE /work_orders/wo-1` with `auth.token.email_verified == false`.
3. **Shadow Field Injection**: `CREATE /work_orders/wo-1` containing valid fields plus `"isAdmin": true`.
4. **Identity Spoofing on Create**: `CREATE /work_orders/wo-1` where `ownerId != request.auth.uid`.
5. **Owner Mutation on Update**: `UPDATE /equipment/eq-1` attempting to change `ownerId` to another UID.
6. **Temporal Forgery**: `CREATE /shift_logs/log-1` with backdated `createdAt` (`!= request.time`).
7. **PII Cross-User Snooping**: `GET /team_members/userB/private/contact` authenticated as `userA` (non-admin).
8. **PII List Scraping**: `LIST /team_members/userA/private` even by `userA` (must be `allow list: if false`).
9. **Self-Admin Escalation**: `CREATE /admins/userA` by `userA` (non-admin).
10. **Terminal Work Order Tampering**: `UPDATE /work_orders/wo-done` where `existing.status == 'Completed'` by non-admin owner.
11. **Orphan Calibration Creation**: `CREATE /equipment/nonexistent-id/calibrations/cal-1` where parent `/equipment/nonexistent-id` does not exist.
12. **Resource Exhaustion / ID Poisoning**: `CREATE /equipment/<200-char-invalid-id>` or `title` exceeding 140 chars.
