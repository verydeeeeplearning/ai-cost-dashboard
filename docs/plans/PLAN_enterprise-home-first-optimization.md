# Enterprise 홈 1차 성능 최적화 실행 계획

작성일: 2026-10-15. 상태: 1차 구현·집중 회귀·전후 측정 완료입니다. [최종 결과](../operations/enterprise-home-first-optimization-20261015/README.md)에 실제 결과와 남은 범위를 기록했습니다. 사용자가 [최적화 설계](../design/DESIGN_enterprise-home-performance.md)의 1차 구현, 기존 기능 유지 확인, 변경 전후 성능 비교를 요청했습니다. 이번 범위는 P0 기준선, P1 측정 수입 raw 조회 재사용, P2 파싱·무결성 검증 재사용입니다. 일괄 목록 조회·페이지 계약 변경·인증 hook·DB schema는 후속 범위입니다.

기존 2026-10-14 UI/UX 완료 범위의 성능 제외 결정과 실패 이력은 보존합니다. 이번 요청에 따른 별도 1차 작업이며, 공급망 제품 최적화 계획의 전체 완료나 운영 성능 목표 달성을 뜻하지 않습니다. 실제 폴더는 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration`입니다.

## 작업과 검증

| 단계 | 상태 | 내용 |
| --- | --- | --- |
| P0 | 완료 | 기존 파일 원문 보존·소스 해시, 고정 합성 ID/시각의 변경 전 응답, 세 block·100회 요청을 기록합니다. |
| P1 RED | 확인 | 동일 측정 SELECT의 1회 기대가 실제 2/3회로 실패했습니다. |
| P1 GREEN | 확인 | 기존 SELECT 허용 목록에 measurement_imports를 추가해 raw 회귀가 통과했습니다. 조회만 적용한 버전은 수입 SELECT 45→6회이며 파서는 45회가 남습니다. |
| P2 RED | 확인 | SQL 재사용 이후에도 동일 원문 parser의 1회 기대가 3회로 실패했습니다. |
| P2 GREEN | 완료 | 기존 measurement proof memo에 `measurement_import/1` 종류·조직·모드·실제 전체 row로 수입 검증을 등록했습니다. |
| 회귀·정적 검사 | 완료 | snapshot 경계·현재 권리·전이·변조·혼합 형식·홈 HTTP와 타입·대상 lint·서식·계층을 확인합니다. |
| 성능 대조·인계 | 완료 | 원문 보존 baseline과 raw-only·최종 후보를 비교하고, 같은 응답·SQL·parser·현재 접근 검사 수와 지연·메모리를 보고합니다. |

## 변경 범위

제품 변경은 `src/infrastructure/db/readonly-query-snapshot.ts`와 `src/infrastructure/db/repositories/enterprise-measurement-repository.ts`입니다. 전자는 같은 RO snapshot의 단순 SELECT를 재사용하고, 후자는 기존 getImport의 순수 파싱·무결성 검사만 재사용합니다. lockImport와 쓰기 경로는 기존 검증을 그대로 실행합니다.

원문·payload·상태·generation·validation hash가 키에 포함됩니다. 호출자가 EnterpriseScope보다 큰 객체를 전달하더라도 키의 scope는 조직·모드만 취합니다. 현재 권리·목적·멤버십 판단과 두 snapshot·전체 fingerprint·집계·정렬은 변경하지 않습니다.

## RED/GREEN 및 의미 보존

- [x] 변경 전에 새 raw 재사용 반례가 실패하는지 확인합니다.
- [x] raw 변경만 적용한 뒤 파싱 반례가 계속 실패하는지 확인합니다.
- [x] 실제 SQL·저장소에서 동시 동일 호출의 조회·파싱을 한 번으로 줄입니다.
- [x] 반환 객체 변경이 다른 호출을 오염시키지 않는지 확인합니다.
- [x] 새 snapshot에서 validated 상태·generation을 다시 읽고 검사합니다.
- [x] 쓰기 경로의 반복 읽기는 memo를 공유하지 않는지 확인합니다.
- [x] warm 이후 현재 process 권리 회수 시 확정을 계속 거부합니다.
- [x] 원문·records·권리 문서·parser·상태의 손상된 저장 응답을 거부합니다.
- [x] 기존 홈 응답 전체·필터·limit·혼합 평가·현재 권리 회귀를 확인합니다.
- [x] 소형 합성 GET과 큰 원문 검사 비용을 구분해 기록합니다.

초기 변조 반례에서 실제 DB의 불변·전이 trigger가 직접 UPDATE를 거부했습니다. 이 사실을 RED 원본에 보존하고, 보호 조건을 해제하지 않았습니다. 손상된 저장 응답의 decoder 검증은 실제로 저장한 정상 row를 바탕으로 adapter 응답만 대체해 확인하며, 실제 SQL 보호·상태 전이와 대역 경계를 구분합니다.

## 성능 비교 방법

모든 실행은 서로 다른 메모리 PGlite와 고유 저장 run ID를 사용합니다. 제품 fixture의 합성 ID와 기준 시각만 같게 고정해 변경 전후 전체 JSON 응답을 직접 비교합니다. 변경 전 두 제품 파일 원문을 보존하고, baseline/raw-only 실행에서는 해당 원문 모듈을 원래 경로에만 로드합니다. 제품 파일을 과거 코드로 덮어쓰거나 3201 서버를 재시작하지 않습니다.

동시1·홈 GET 100회를 33/33/34개 block으로 나누고, warm-up과 SQL/parser 상세 계측을 분리합니다. baseline A → raw-only → 최종 후보 → baseline B 순으로 환경 변동을 확인합니다. 각각 총 시도·오류·응답 동일성·CPU·메모리와 종료를 기록합니다. 동시20·50업무·운영 PG·생산 Next·Clerk의 목표를 이 작은 시험으로 대체하지 않습니다.

큰 원문은 정상 합성 JSON에 1MiB 공백을 추가하고 기존 previewImport 명령으로 실제 격리 SQL DB에 따로 저장합니다. 같은 RO transaction에서 parser·원문 해시·정의 검증을 15회 읽으며, 키 직렬화·복사·원문 전송의 불리한 경우를 확인합니다. 홈 GET 100회의 상태·개수 대조를 마친 뒤 수행하는 별도 저장소 실험입니다.

## 증거와 Notes & Learnings

증거 폴더는 [고유 작업 출력](../../output/enterprise-home-first-optimization-20261015/)입니다. before-a/raw-only/after/before-b 응답·계측, RED·raw 단계·GREEN 회귀·정적 검사 로그와 소스 원문을 보존합니다. 변경 전후 결과가 다르거나 자원·지연이 악화하면 그 원인을 기록하고 다음 단계를 판단합니다.

저장 상한 120,000,000,000바이트·최소 여유16GiB·기존 자료 보존을 유지합니다. 시험 생성·측정과 기존 운영/고객 DB는 분리합니다. 기존 미커밋 변경이 많은 통합 폴더이므로 다른 작업을 포함해 일괄 commit/reset/push하지 않습니다.

최종 Notes: raw 단계에서는 수입 SELECT 45→6회·parser45회였고, 최종 단계에서는 모두6회였습니다. 44개 회귀와 타입·대상lint/서식·계층이 통과했습니다. 정상 종료한4개 profile의400회 응답과 다섯 진단 조합은 같았습니다. 큰 원문15회 읽기는1109.1→145.6ms로 줄었으나 일반홈 p50은 변경전565.8/499.2ms와 후보511.9ms로 일관된 개선이 확인되지 않았습니다. 전체 품질·운영·동시20 목표를 완료 처리하지 않습니다.
