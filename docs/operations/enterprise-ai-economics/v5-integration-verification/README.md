# V5 strict restore integration verification

The verification leaf 278a930 and repair 77e2b16 are integrated as 89984df and e42bef3 after the current-rights guard 8b692ba. The actual current checkout ran the six owning files: **78 PASS, 0 FAIL**, native duration 100.07 seconds. [Native results](owning.json), [command and UTC](owning-command.json), and [log](owning.log) are preserved without rewriting the worker RED/GREEN records.

[Committed artifact comparison](committed-artifact-check.json) checks 46 predecessor and 35 repair artifact entries against the original commits and their declared SHA256/byte counts. All 81 match. The product patch registers existing resource, commercial-contract and portfolio-evaluation strict readers in backup restore. Schema, transactions and approval policies are unchanged by this patch.

The earlier whole run at 999283e passed 6,950 tests with 0 failures and 2 skips, but exited 1: application branches 8234/9219 (89.3155%) fall 64 branches short of the 90% requirement. A whole gate for e42bef3 and subsequent consumers is **UNRUN**. Resource usage/source/allocation, portfolio selection/authorization and the complete restored-family matrix still require explicit coverage. This integration proof does not promote complete criteria or customer acceptance.
