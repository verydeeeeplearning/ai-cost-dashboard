# 고정 구형 실행 → 계획 원장 서버 연결 계약

2026-10-08 통합 소유. **현재 상태: 3b74f812에 producer factory/composition/Next wrapper 등록 완료. 실제 factory HTTP·PGlite 27개 시험 및 품질 검사 PASS. Next/TCP·브라우저·실인증 연결은 미실행입니다.** UI는 아래 고정 서버 DTO를 소비하며 공통 DTO를 임의 복제하지 않습니다.

기존 모델/API/좌석/GPU 실행의 저장한 원본 runId와 모든 업무의 명시적 project-workload registration이 필요합니다. 구형 run은 mode가 없으므로 registration proof 없이 demo/customer로 추정하지 않습니다. scenario·result·manifest·engine version·고정 catalog/성능·FX release·전체 문서 hash를 실제 원래 산식으로 재현합니다. 원래 합계는 검증용이며 요소별 비용행에 중복 추가하지 않습니다. 기존 좌석 compute 분류를 소급 software로 바꾸지 않습니다. 직접 API 업무와 공유 recurring element를 구분하고, 공유분은 정책이 확정되기 전 unallocated입니다.

## 구현된 HTTP

기본 /api/organizations/:organizationId/enterprise. POST legacy-plan-ledgers/preview와 POST legacy-plan-ledgers는 strict body {dataMode,sourceRunId,selection:selected|baseline,boundaryRevisionId,periods,periodIds}를 받으며 저장에는 previewFingerprint와 Idempotency-Key를 추가합니다. GET legacy-plan-projections/:projectionId?dataMode는 고정 proof를 읽고 저장하지 않습니다. boundary는 이미 고정된 project target 개정이며 source project와 등록 workload ID·통화·기간을 대사합니다.

periods의각항목은{periodId,nativeMonths,servicePeriod:{start,end,timeZone},cashDate:null|ISO,mappingPolicy:calendar_months|explicit_assumption,mappingReason}입니다. calendar_months는 실제 해당 timezone의달력개월을대사합니다. 명시가정은 이유를고정하며분기·730시간·임의근무시간으로 자동환산하지않습니다. 현금일미기록은null, 현금미확인이며0원으로확정하지않습니다. 금액은원래산식의기간비용이고GPU구매현금총액으로추정변환하지않습니다.

preview는 fixed source/classification/boundary/element/period/hash와차이·필요자료를반환합니다. previewFingerprint는서버생성랜덤ID/clock을제외한고정입력과결과에연결합니다. 저장은fresh currentactor/project.read/내부자료read및write·source현재처리권리를다시검사하고같은transaction에immutableprojection/요소행/원장개정/CAS/감사/멱등성공을기록합니다. 응답은projection ID/hash·원장entity/revision/generation·서버가고정원본에서만생성한ScenarioInput7 refs를제공하여기존TCApreview/freeze API로연결합니다. 중단/실패는부분원장없음, 같은키동일본문은같은저장결과, 다른본문은409입니다.

보관된계획이나철회source로새처리는거부합니다. 과거proof/원장/TC는같은정확한engine artifact로strict복원하며응답권한은별도로다시검사합니다. 원장manifest projectionBindings에는원본run/scenario revision/input/result/full-document/manifest hash와registration ID/hash·행key·경제사건ID가고정됩니다. TC·보고의private원본계획·조직catalog·조직측정은현재읽기권한교집합을적용합니다.

현재typed코드는 통합 checkout의application/tca/{legacy-plan-replay,build-legacy-plan-projection,project-legacy-plan-cost-lines,fixed-projections}.ts와domain/tca/legacy-plan-projection.ts입니다. 저장은정식0039/0040과legacy-plan-projection-repository이며기존95fe TC engine archive를따로보존했습니다. SupportCharge1 typed policy와billing facade/current mapping·review signal 소비 연결은별도후속작업이며계획projection완료증거에포함하지않습니다. 고객실제연동과금융실현효과로표시하지않습니다.


## Implemented server checkpoint

The three proposed routes are now registered by createLegacyPlanLedgerRoutes in enterprise-legacy-plan-ledgers-api.ts and enterpriseLegacyPlanLedgerRoute in composition. Exact body schema is legacyPlanLedgerBody. The preview returns projection/boundary/lines/total/previewFingerprint/syntheticDependency; save returns organizationId/dataMode/ledgerId/generation/projection/boundary/revision/total/previewFingerprint/scenario. GET returns the fixed projection record. Existing Bearer and same-origin rules remain required; writes use the existing tca flag and demo mode.

A fixed boundary from the existing ledger API is required. All original workload registrations must exist in the chosen mode. All original periods need explicit mappings; periodIds selects rows inside the fixed boundary. Preview IDs are temporary. Use saved.scenario for existing TC preview, then that document's fingerprint for TC freeze. Source previewFingerprint and TC fingerprint are distinct commands.

Actual factory HTTP/PGlite/UoW checks: 3files27PASS with type/lint/format/artifact/arch PASS. Next/TCP/browser/real Clerk and complete source journey are UNRUN. Evidence: legacy-plan-ledger-api/README.md.
