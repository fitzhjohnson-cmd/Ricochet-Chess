# Ricochet Chess Security Specification

## 1. Data Invariants
1. **No PII in Public Profiles**: `/profiles/{uid}` stores only `uid`, `displayName`, `photoURL`, and rating/record integers. Emails, phone numbers, and addresses are never stored in Firestore.
2. **Identity Integrity**: On profile creation, `uid == request.auth.uid`, `rating == 1200`, `wins == 0`, `losses == 0`, `draws == 0`, `bounceWins == 0`, `gamesPlayed == 0`, `lastSettledGameId == ''`, and timestamps equal `request.time`.
3. **Verified Rating Settlement**: A player may update their rating/record fields ONLY once per finished game (`lastSettledGameId != existing().lastSettledGameId`), where that game document exists, has `status == 'finished'`, includes `request.auth.uid` as White or Black, and changes `rating` by at most 45 points and `gamesPlayed` by exactly `+1`.
4. **Strict Game Lifecycle & Terminal Lock**: Games move `waiting -> active -> finished` (or `waiting -> aborted`). Once `status` is `finished` or `aborted`, ONLY `rematchGameId` (linking a newly created rematch room) may be set by a participant — board, winner, clocks, and status are permanently locked.
5. **Turn Enforcement**: Only the player whose UID matches `existing().turn` may submit a move, and the move must strictly flip `turn`, increment `plyCount` by 1, keep `creatorUid` and `hostColor` immutable, and pass server timestamp `request.time`.
6. **Master Gate on Subcollections**: `/games/{gameId}/moves/{moveId}` and `/games/{gameId}/messages/{messageId}` check the parent `/games/{gameId}` document via `get()` / `getAfter()`. Chat messages are strictly restricted to the two players in the match.
7. **Atomic Move Sync**: Creating a move document enforces `getAfter(/games/{gameId}).data.plyCount == incoming().ply` so orphan move records cannot be created out of band.

## 2. The "Dirty Dozen" Attack Payloads
1. **Self-assigned 3000 Elo on profile create**: `{ uid: attacker, rating: 3000, wins: 99, ... }` -> DENIED (`rating == 1200 && wins == 0` required).
2. **Spoofed profile UID**: Creating `/profiles/victim` with `uid: victim` as `attacker` -> DENIED (`uid == request.auth.uid`).
3. **Double-settled game rating farm**: Updating `/profiles/me` twice with the same `lastSettledGameId` -> DENIED (`incoming().lastSettledGameId != existing().lastSettledGameId`).
4. **Unrelated game rating boost**: Setting `lastSettledGameId` to a finished game the attacker didn't play in -> DENIED (`whiteUid == uid || blackUid == uid`).
5. **Ghost / shadow field injection on game create**: Adding `isAdmin: true` to `/games/{gameId}` -> DENIED (`data.keys().hasOnly([...])`).
6. **Out-of-turn move injection**: Black updating `boardFen` when `existing().turn == 'w'` -> DENIED (`existing().turn == 'w' && existing().whiteUid == request.auth.uid`).
7. **Mutating a finished game's winner**: Updating `winner` when `existing().status == 'finished'` -> DENIED (terminal state lock).
8. **Poisoning document ID**: Creating `/games/bad!id$with*symbols` or 500-char ID -> DENIED (`isValidId()`).
9. **Spoofed timestamp**: Setting `createdAt` or `updatedAt` to a client-chosen year 2099 timestamp -> DENIED (`== request.time`).
10. **Sneaking into opponent's game chat**: Third-party reading or writing `/games/{gameId}/messages` -> DENIED (Master Gate checks `whiteUid == uid || blackUid == uid`).
11. **Oversized chat message / DoW**: Submitting a 10,000-char chat `text` -> DENIED (`text.size() <= 240`).
12. **Blanket move creation without updating parent game**: Creating `/games/{gameId}/moves/0099` without incrementing `plyCount` in the same batch -> DENIED (`getAfter()` atomicity check).
