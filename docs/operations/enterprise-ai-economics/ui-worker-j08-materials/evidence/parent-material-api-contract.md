# J08 material and evaluation HTTP contract

Integration owns SQL, native repositories, dispatcher, audit registration, UoW and HTTP. Application/domain source is worker ccb1c90b, received as fbe9543d. Base is `/api/organizations/:organizationId/enterprise/customer-reviews/:reviewId`. The initial receipt stays immutable and supplies requirement definitions only.

| Method/path | Strict input and response |
| --- | --- |
| POST `/material-revisions` | `{serviceId,period:{start,end,timeZone},expectedRevisionId:null|UUID,expectedGeneration:0|positive,changes:[{requirementKey,references:[{kind,revisionId,payloadHash}]}]}`. `kind=tca_ledger|measurement_dataset|commercial_contract|revenue_dataset`. UUID Idempotency-Key supplies logicalCommandId. Returns native `CustomerReviewMaterialRevision` (201). First expected head is null/0. |
| GET `/material-revisions/:revisionId` | Required query `dataMode=customer`. Returns the exact fixed material revision (200). |
| POST `/evaluations` | `{materialRevisionId,expectedGeneration,evaluationKind:'tca'|'economic'}` plus UUID Idempotency-Key. Returns native `CustomerReviewEvaluationLink` (201), including new native run ID/inputHash/resultHash/material manifest. |
| GET `/evaluations/:evaluationLinkId` | Required query `dataMode=customer`. Returns the exact saved link after native run reconciliation (200). |

Unknown fields and duplicate query keys are rejected. Current actor comes from the existing authentication boundary and DB membership. Writer uses default-off `ENTERPRISE_CUSTOMER_REVIEW_WRITES_ENABLED`. Native TC/Economic capabilities remain separately enforced. Stored customer-mode records in local tests are synthetic, never evidence of live customer ingestion. Client amounts, roles, providedFields, completeness, approval, missingFields, engine results and source rights are not accepted.

CAS conflicts retain UI drafts; stale response `details.currentHead` has `{revisionId,generation}`. The same logical key returns its fixed result, while a different body or operation with that key conflicts. All material/native engine/link/command/audit writes share one transaction. Responses and replay check fresh current membership/read/process rights after commit. GET requires current read access and checks fixed hashes without retroactive process authorization. All responses use private, no-store.

Only actual typed source semantics satisfy requirements. The initial fixture is audit_only; no numeric fixture field is promoted. A missing typed engine input is explicit unknown/blocked and must never be filled with a fabricated customer amount. Remaining adapter and compiled HTTP/browser evidence is tracked in the production report; this contract alone is not completion evidence.

The resolver only accepts fixed typed sources with native evidence pins. Measurements must match sourceRevisionId, raw bytes hash and captured rights; discovery requires one service applicability. Existing revisions retain their saved pin even after a new applicability review. Contract references additionally require a service applicability for the same fixed evidence. Missing typed Economic ledger/outcome is 422 with explicit missing fields; no fabricated Economic1 is stored. TC without material cost stores an explicit missing-cost unknown result. Verified adapters/SQL/native engines are described in [the materials production report](materials/README.md); compiled TCP/browser and commercial/revenue journeys remain separate evidence.
