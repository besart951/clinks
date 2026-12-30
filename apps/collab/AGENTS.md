# apps/collab — collaboration server

Hocuspocus (Yjs) server for the shared planning board. It verifies the API's access token against the JWKS, checks
the current membership in PostgreSQL and stores one document per tenant.

- A room is `planner/<tenantId>` and nothing else. `matchRoom` in `src/room-access.ts` refuses every other name; a
  new kind of room gets its own match function, its own permission and a test for the refusal.
- Access is decided per connection and read again every `accessIntervalMs` (`src/connection-access.ts`): a token past
  its `exp` closes the connection, a lost `planner.write` turns it read-only, a lost `planner.read` or membership
  closes it. Never cache a decision outside that function.
- Permissions come from `roleGrants` in `@clinks/domain/permissions`. Do not compare permission strings here.
- A document is limited to `maxRoomBytes` (`src/room-size.ts`), on the wire and on save. Raising it is an owner
  decision.
- Hocuspocus can save after the connection closed: `planningRooms` in `src/room-store.ts` uses the scope of the
  original change, not of whoever is connected now.
- `src/main.ts` only reads the environment and wires `token`, `room-access`, `postgres` and `server`. Keep provider
  types inside the file that uses them.
- The server imports `@clinks/db` and `@clinks/domain`, never `apps/api` or `apps/web`.

## Checks

```sh
pnpm --filter @clinks/collab check
pnpm --filter @clinks/collab test
```

Time comes in as `now = Date.now`, so access tests run without waiting. Browser coverage is in the remote e2e suite
(`pnpm --filter @clinks/web test:e2e:remote`, with the collaboration server started as in the quality workflow).
