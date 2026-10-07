# E06 공통 통합 결함 재현

- 기준 SHA: `9ecd04f0880eb49439c6bc4a73ed4c444fbde82b`.
- 대상: `src/infrastructure/http/routes/enterprise-observations-api.ts`, `guard(c,'economic')`와 `authorizeReplay`.
- 재현 시험: `test/integration/http/enterprise/observation-cross-workflows.test.ts`의 `RED 현재 E02 process 권리 회수 뒤 Economic1 동일키 재전송도 거부해야 한다`.
- 실제 경로: 번호 migration을 적용한 전용 파일 PGlite → `DrizzleEnterpriseObservationUnitOfWork` → 실제 E02 source/state/rights/evidence/applicability 저장과 reader → 등록 감사 → `DrizzleIdempotencyStore`.
- 입력·인증: 합성 demo 자료, 합성 currentActor만 사용한다. 권리/참조/audit sink 대체는 없다.

1. 같은 업무의 고정 원장·확정 dataset·value/evidence로 Economic1을 POST한다. key K와 body B, 응답 201을 보존한다.
2. E02 `saveRightsRevision`으로 해당 원천의 새 권리 개정을 저장한다. read=allowed, process=denied다.
3. B를 새 키로 보내면 `EVIDENCE_ACCESS_REVOKED` 403이다.
4. B와 K를 재전송하면 기존 고정 결과를 **201로 반환한다**. 기대는 같은 현재 process 권리 재검사에 따른 403이다.

`guard`는 economic에서 현재 membership와 value/measurement/billing 권한을 확인하지만 body의 fixed ledger/dataset/value 참조를 따라 원천 권리를 확인하지 않는다. fields.sourceRevisionId와 params.importId 기반 분기에는 economic 요청이 들어가지 않는다. handler의 Economic1 계산 경로는 새 요청에서 실제 현재 권리를 검사하므로 새 요청만 차단된다.

수정 제안: economic replay guard에서 엄격한 고정 참조·같은 업무 scope를 읽고, dataset source와 TCA evidence 및 value evidence의 현재 read/process/internal_report 이용권을 handler와 같은 transaction 안에서 재검사한다. writer flags와 현재 자료 접근 검사도 유지한다. 과거 GET의 read 목적과 새 처리/replay의 process 목적을 구분한다. 교차검증 담당은 공통 제품 코드를 수정하지 않았다.

첫 실제 재현은 `owning-attempt-2.log`/`results-attempt-2.json`에 보존했다(13 pass/3 fail 중 1 제품 결함, 나머지 2건은 시험 SQL 오류). 앞선 attempt-1은 신규 fixture 폴더 준비/타입 오류이며 제품 판정에 사용하지 않는다. 분리한 RED 시험을 최종 owning 결과에도 남긴다.

현재 세션에 thread 메시지 도구가 노출되어 있지 않다. 통합 thread ID로 collaboration 메시지를 시도했으나 `agent ... not found`를 반환했다. 즉시 commentary로 결함을 알리고 이 소유 보고 파일을 작성했으며, 최종 응답의 자동 부모 통지에 재현과 SHA를 포함한다.