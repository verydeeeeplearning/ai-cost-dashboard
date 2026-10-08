# Fixed ledger revision detail lookup

`GET /api/organizations/:organizationId/enterprise/tca-ledger-revisions/:revisionId?dataMode=demo&expectedLedgerHash=<64-lowercase-hex>`

Returns the existing `TcaLedgerView`: `{organizationId,dataMode,ledgerId,generation,boundary,revision}`. The server resolves `ledgerId` from the strict immutable ledger revision, never a caller guess. `generation` is the current ledger identity generation; the returned `revision` and all its lines/boundary are the requested fixed historical revision. The query hash comes from the TC's fixed scenario/manifest and must match the stored revision.

The response is private/no-store. Duplicate/unknown query keys or malformed UUID/hash return400; missing/wrong organization/mode return404; authorized hash mismatch409; denied current source read403 or organization concealment404. No source identity or detail is returned on denial. Current actor/membership and all source read rights are checked in the snapshot and freshly before returning. Historical read does not impose process permission retrospectively. Fixed plan references and transitive support source ledgers also require their current read access.

The existing entity-based `GET tca-ledgers/:ledgerId?dataMode&revisionId` uses the same strengthened read guard. Policy/ledger/line/TC heads and audit/idempotency are not written by these GETs. No new table or migration is added. Factory and thin Next wrapper are registered; actual Next TCP/composition and UI client adoption are not verified by the PGlite HTTP tests.

UI unknown-entity TC detail may use `document.scenario.tca.ledgerRevisionId/ledgerHash` to call this route, then feed the returned `ledgerId` and exact historical view to its existing source detail path. Keep the fixed hash checks and hide details on denial; do not replace the displayed historical row with the current head.
