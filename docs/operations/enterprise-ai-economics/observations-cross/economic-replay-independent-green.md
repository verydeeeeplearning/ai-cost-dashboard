# Economic1 멱등 재전송 수리 독립 GREEN 인계

독립 실행에서 실제 E02 관측 교차시험 **17개 PASS**와 기존 Economic1 DB 회귀 **4개 PASS**, 합계 **21개 PASS/0 fail**을 확인했다. 저장 성공 이후 현재 process 권리 회수에 따른 403, 저장된 JSONB와 완료 상태 불변, 과거 GET 동일, 권리 복원 후 원래 성공 응답의 replay를 실제 production 경로로 확인했다. 550dbc의 원본 RED 기록은 그대로 보존했다. 이 문서가 수리 이후 독립 검증의 최신 기록이다.

## Git 기준과 소유권

- 최초 기준선: `9ecd04f0880eb49439c6bc4a73ed4c444fbde82b`.
- 독립 RED: `550dbc8919db69800cbe90b1dd9ae6d4bf7084f1`.
- 통합의 RED 반영: `b1333cd0b0e9d5be06439667de5effa98517d1f8`. 소유 시험/fixture/RED 보고 디렉터리는 550dbc와 diff가 없음을 확인했다. 중복 적용하지 않았다.
- 승인된 통합 수리: `9be412f65f29ecb4f291870c98c8b980d5e37073`.
- 전용 worktree의 수리 반영: `d4f73b140e1cbbaed9caec483dee94cfcebccccd`, parent는 550dbc다. 통합 담당의 공식 진행 원장 충돌은 기존 전용 기준선 원본을 보존해 해결했다. 수리의 제품 2개·시험·수리 보고 4개 파일을 적용했다. 제품 파일은 9be412f와 diff가 없다.
- 그 위의 최종 독립 검증 SHA는 인계 답변에 기록한다. 최종 checkpoint는 소유 시험 보강과 신규 GREEN 증거만 포함한다. 이미 b1333cd와 9be412f가 있는 통합에서는 최종 checkpoint만 반영하며 d4f73b1을 중복 적용하지 않는다.

전용 worktree/branch는 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-observations-cross`, `codex/windows-enterprise-observations-cross`다. 기존 원본 RED 보고·결과·로그·quality 파일과 official 진행 원장은 변경하지 않았다. 공통 제품 코드를 추가로 수정하지 않았다.

## 실제 재현과 저장 불변 증거

기존 실제 fixture를 유지했다. 시험마다 `.data/observations-cross/<UUID>` 파일 PGlite에 번호 migration을 적용하고 `DrizzleEnterpriseObservationUnitOfWork`, 실제 E02 source/state/rights/capture/evidence/applicability, 현재 membership, 등록 감사와 DrizzleIdempotencyStore를 사용한다. 권리·참조 reader와 감사 sink를 mock으로 대체하지 않았다. 3187은 합성 config의 전용 포트이며 listener를 실행하지 않았다.

1. 고정 ledger/dataset/value/evidence로 Economic1을 저장한다. 같은 key 성공 replay의 201 문서가 최초 고정 개정과 동일하다.
2. idempotency_keys의 `status=completed`, `response_status=201`, 원본 JSONB 문서를 읽고 최초 고정 개정과 대사한다.
3. E02 saveRightsRevision으로 process=denied를 저장한다. 동일 key/body replay가 `EVIDENCE_ACCESS_REVOKED` 403이다. observation/dataset/audit/idempotency count는 동일하다.
4. 원본 response_body의 text 표현과 SQL `response_body=$3::jsonb`를 모두 대사한다. JSONB 동등성=true, status=completed, response_status=201이다. 실패 응답으로 바뀌지 않는다.
5. 과거 Economic1 GET은 read 권리가 허용되므로 200이며 전체 개정·manifest·hash가 최초 저장과 같다. GET 이후에도 같은 JSONB/상태를 확인한다.
6. E02 권리를 process=allowed로 복원한다. 같은 key/body replay는 원래 201 개정과 동일하다. 저장 JSONB·완료 상태·응답 상태도 그대로다.

생성과 replay가 같은 authorizedInputs를 사용하는 수리의 2개 제품 파일은 통합 수리와 동일하다. 위 runtime 결과는 현재 처리 권리와 과거 읽기 권리의 구분, 재계산/새 고정 개정 없이 기존 성공 응답을 보존하는 경로를 확인한다. 모든 role/data 권한 조합을 별도 매트릭스로 확대해 검증한 결과는 아니다.

## 독립 실행 결과

- 전체 owning: 교차17 + Economic DB4 = **21 PASS**, 2개 시험 파일, exit0. 원문 stdout/경고·UTC·개별 판정은 replay-green-owning.log, replay-green-owning-result.json, replay-green-results.json.
- 전체 owning 이후 저장 조회 row의 타입 선언만 추가했다. 실행 SQL이나 assertion 동작은 바꾸지 않았다. 최초 추가 SQL 조회의 typecheck 오류는 replay-green-typecheck-attempt-1.log/-result.json에 보존했다.
- 최종 정확 소스에서 관련 멱등 시험 추가 재실행: **1 PASS / 16 filter 제외**, exit0. 이 filter 재실행이 전체21 실행을 대체하지 않는다. replay-green-focused.log/-results.json/-result.json.
- 최종 typecheck·해당 ESLint·lint:arch·포맷 판정과 정확 명령/시각은 replay-green-quality.json. 아키텍처: 1394 modules/6934 dependencies, 위반0.
- 개별 시험의 mock/actual 판정은 replay-green-workflow-evidence.csv, 입력 소스 SHA256은 replay-green-source-hashes.csv, 최종 checkpoint의 변경 파일은 replay-green-changed-files.txt.

교차17은 실제 E02 권리·참조·등록 감사 경로다. 별도로 함께 실행한 기존 Economic DB4는 실제 격리 in-memory PGlite leaf 저장 회귀이며 기존 rights/reference/audit adapter fixture를 사용한다. 이 4개를 실제 E02 통합 검증으로 확대하지 않는다. 두 묶음의 입력·currentActor/config/시각은 모두 합성이며, 시연/가정 결과다.

기존 backup의 pg_dump search_path 형식 경고는 삭제하지 않았다. 정상 복원 및 변조 거부 시험은 실제로 통과했다. 원본 RED 결과는 여전히 수리 전 기준선의 16 PASS/1 fail을 보존한다. 이는 이후 GREEN 결과와 기준 SHA가 다르다.

## 남은 미검증 범위

독립 PostgreSQL 다중세션 경합, 실제 Next/Clerk 인증/listener, 전체11화면·모바일 여정, 실제 고객 인수, 모든 role/data 권한 조합·전체 format dispatcher·전체180개 수용 기준은 이번 독립 검증 범위 밖이다. 운영 DB·고객 자료·새 credentials·외부 API/모델·외부 발송·push/merge/배포는 실행하지 않았다. 이 결과를 전체 제품 또는 고객 인수 완료로 표시하지 않는다.