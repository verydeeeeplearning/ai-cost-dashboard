# Enterprise 홈 1차 최적화 결과

2026-10-15, [실행 계획](../../plans/PLAN_enterprise-home-first-optimization.md)의 P0~P2 구현·집중 회귀·전후 측정을 마쳤습니다. **같은 읽기 snapshot의 중복 SELECT와 수입 원문 파싱·무결성 검증을 줄였으며 기존 응답과 현재 접근 검사 횟수를 보존했습니다.** 일반 홈 응답 지연은 기준선의 변동 폭이 커서 일관된 개선을 확인하지 못했습니다. 큰 원문의 반복 읽기에서는 개선을 확인했습니다.

## 1. 실제 변경

제품 변경은 다음 두 곳입니다. 기존 미커밋 작업본을 기준으로 원문을 별도 보존했으며, 원문과 현재본의 차이가 아래 변경뿐인지 직접 대조했습니다.

- [readonly-query-snapshot.ts](../../../src/infrastructure/db/readonly-query-snapshot.ts): 기존 명시 SELECT 캐시에 `measurement_imports`를 추가했습니다.
- [enterprise-measurement-repository.ts](../../../src/infrastructure/db/repositories/enterprise-measurement-repository.ts): getImport의 실제 전체 row를 `measurement_import/1` 종류·조직·모드와 함께 기존 proof memo에 등록했습니다. 원문 바이트·payload·state·generation·validation_hash와 parserVersion이 키에 포함됩니다.

lockImport와 쓰기 경로는 직접 파싱·검증합니다. 현재 권리·멤버십·목적 검사, 두 읽기 snapshot, 전체 fingerprint·마스킹·집계·정렬·cursor는 변경하지 않았습니다. 현재 source hash는 [manifest](../../../output/enterprise-home-first-optimization-20261015/source-manifest.json)와 [독립 코드 검토](code-review.md)에 기록했습니다.

## 2. 기존 기능 확인

실제 격리 PGlite의 SQL·저장소·HTTP와 단위 회귀를 연결한 **8개 파일·44개 시험이 통과**했습니다. 주요 경계는 다음과 같습니다.

| 확인 내용 | 결과·경계 |
| --- | --- |
| 같은 snapshot의 동일 조회·동시 호출 | SELECT와 parser가 각각 1회 실행됐습니다. 조직·모드·다른 키는 구분합니다. |
| 새 snapshot·상태 전이 | preview 이후 validated/generation=1을 새로 읽고 검증했습니다. |
| 반환 객체 격리 | 한 호출의 records를 변경해도 다른 호출 결과는 유지됐습니다. |
| 쓰기·잠금 | 원본 DB·쓰기 경로의 반복 호출은 매번 검사하고 FOR UPDATE는 공유하지 않습니다. |
| 현재 권리 | RO cache를 사용한 뒤에도 회수된 process 권리로 확정을 거부했습니다. |
| 변조·실패 | bytes·records·권리 문서 hash·parser·상태가 손상된 저장 응답을 거부하고 정상 새 snapshot에서 복구했습니다. |
| 홈·작업·평가 | 기존 홈 SQL/HTTP, 작업 관리, 혼합 공급망 평가와 현재 권리 회귀가 통과했습니다. |
| 전체 응답 동등성 | 정상 완료한 네 성능 실행에서 각 100회 응답이 고정 기준 응답과 같았습니다. all/limit1/mine/unassigned/overdue 다섯 진단 응답도 전후 같았습니다. |
| 권리 검사 횟수 | 홈 all/limit25의 현재 접근 검사 144회가 그대로 유지됐습니다. 다른 네 진단 조합도 같은 횟수입니다. |
| 조회 무쓰기 | GET 상세 SQL 계측에서 금지 쓰기 0, 실제 감사·작업 개정·평가·수입 개수 불변을 확인했습니다. RO transaction과 no-store는 기존 경로를 유지합니다. |

변조 시험은 실제 DB 보호를 해제하지 않았습니다. 정상 SQL 저장 row를 바탕으로 decoder에 들어오는 응답을 바꾼 대역 시험입니다. 실제 SQL의 불변·상태 전이 보호와 이 대역 경계를 구분합니다.

변경 전 RED에서는 raw 재사용 2건과 parser 재사용 1건이 실패했습니다. 추가 변조 fixture 5건은 DB trigger가 직접 UPDATE를 거부했기 때문에 시험 구성을 위와 같이 수정했습니다. raw만 적용한 단계에서는 24통과·parser 기대 1실패, 최종 단계에서는 44통과였습니다. 최초 실패도 [RED 로그](../../../output/enterprise-home-first-optimization-20261015/red.log)에 보존했습니다.

## 3. 중복 작업 감소

합성 3건의 홈 GET 한 번에 대한 상세 계측입니다. 실제 3201 서버의 SQL 스트림이나 운영 PG wire 전체 계수가 아니라, 격리 메모리 PGlite의 실제 route factory·저장소 실행입니다.

| 지표 | 변경 전 | 조회만 재사용 | 조회·검증 재사용 |
| --- | ---: | ---: | ---: |
| SQL logger callback | 259 | 220 | 220 |
| SELECT | 257 | 218 | 218 |
| measurement_imports SELECT | 45 | 6 | 6 |
| 측정 원문 parser 실행 | 45 | 45 | 6 |
| 현재 접근 검사 호출 | 144 | 144 | 144 |

수입 SELECT와 parser 실행은 각각 **86.7% 감소**했습니다. 전체 SQL callback은 **15.1% 감소**했습니다. 조회만 재사용할 때는 parser 호출이 줄지 않았으므로 두 변경의 효과를 분리했습니다. 검증 재사용은 실제 원문·row를 키로 삼으며 현재 권리 판단을 캐시하지 않습니다.

## 4. 일반 홈 지연·CPU·메모리 비교

각 실행은 동시1, 동일 합성 ID·고정 기준 시각, 같은 정상 fixture 생성 절차를 사용한 별도 메모리 DB입니다. warm-up을 제외한 100회를 33/33/34개 block으로 실행했습니다. SQL/parser 상세 계측은 지연 측정 뒤에 별도로 수행했습니다. 모든 400회 비교 응답이 성공했으며 전체 JSON 응답 해시는 `b54a5941a6826de8da60d34660016877dd7d4ed953ff59c5de8a9de96eba6a17`로 같았습니다.

| 실행 순서·버전 | 요청·오류 | p50 | p95 | 100회 구간 프로세스 CPU |
| --- | --- | ---: | ---: | ---: |
| 변경 전 A | 100회·오류0 | 565.8ms | 969.3ms | 61.64초 |
| 조회만 재사용 | 100회·오류0 | 541.6ms | 758.7ms | 58.28초 |
| 최종 후보 | 100회·오류0 | 511.9ms | 757.5ms | 57.73초 |
| 변경 전 B 재측정 | 100회·오류0 | 499.2ms | 591.1ms | 52.72초 |

첫 기준선 A와 비교하면 후보가 빠르지만, 뒤의 기준선 B보다 후보 지연과 CPU가 높습니다. **일반 홈 지연·CPU의 일관된 개선이나 무회귀를 이 결과만으로 확정하지 않습니다.** 후보가 반드시 느려졌다고 인과 관계를 확정하는 근거도 부족합니다. 순차 실행에서 환경·GC·JIT·자원 경쟁이 영향을 줄 수 있으며, 이들의 기여도는 따로 분리하지 않았습니다. 다음 구조 개선을 판단할 때 이 결과를 기준선 변동과 함께 사용해야 합니다.

프로세스 전체 peak RSS는 변경 전 A 1,067.1MiB, 조회만 재사용 1,032.7MiB, 후보 906.0MiB, 변경 전 B 1,139.9MiB였습니다. seed·warm-up·GET·일부 실행의 큰 원문 실험이 포함된 프로세스 최대치이므로 요청별 메모리나 통계적 절감률로 표현하지 않습니다. block별 memory와 CPU 원문은 비교 JSON에 있습니다.

변경 전 실행은 보존한 두 제품 파일을 원래 모듈 경로에 로드해 재현했습니다. 제품 작업본을 과거 코드로 복원하지 않았습니다. 각 개별 JSON의 sourceHashes는 당시 디스크 파일이며, 실제 baseline/raw-only의 로드 원문 매핑은 [최종 비교 JSON의 loadedSources](../../../output/enterprise-home-first-optimization-20261015/comparison.json)에 별도로 확정했습니다.

## 5. 큰 원문 반복 읽기

정상 합성 JSON에 1MiB 공백을 추가한 1,049,158바이트 원문을 기존 previewImport 명령으로 실제 격리 SQL DB에 저장했습니다. 한 RO transaction에서 같은 import를 15회 읽었습니다. parser·원문 해시·결과 정의 검증은 실제 구현을 사용했으며, 이 실험은 홈 GET 100회의 상태·개수 대조가 끝난 뒤 별도 자료로 수행했습니다.

| 지표 | 변경 전 B | 최종 후보 |
| --- | ---: | ---: |
| 15회 합계 지연 | 1,109.1ms | 145.6ms |
| parser 실행 | 15회 | 1회 |
| 실험 구간 CPU | 1,077ms | 141ms |

이 사례에서는 지연이 약 **86.9% 감소**했습니다. 큰 raw bytes의 키 생성·복사 비용을 포함한 결과입니다. 한 번의 별도 실험이며 다양한 실제 대형 파일의 p95나 모든 원문 크기의 개선 보장은 아닙니다.

첫 큰 원문 fixture는 늘어난 bytes의 해시와 workloadResultMetadata.sourceHash가 달라 제품의 보호 조건에 의해 거부됐습니다. fixture 메타데이터를 바로잡은 뒤 후보를 새 고유 실행명으로 다시 측정했고, 제품 검증을 완화하지 않았습니다. 당시 홈 100회는 성공했지만 보조 실험이 실패해 첫 후보 실행을 최종 완료 결과로 집계하지 않았습니다. 해당 경과는 [검증 요약](../../../output/enterprise-home-first-optimization-20261015/validation-summary.json)에 남겼습니다.

## 6. 정적 검사·독립 검토

- `pnpm typecheck`: 통과했습니다.
- 변경한 제품·시험 4개 파일의 ESLint와 Prettier: 통과했습니다.
- `pnpm lint:arch`: 2,501개 모듈·14,268개 의존 관계에서 위반 없이 통과했습니다.
- [독립 코드 검토](code-review.md): 두 제품 변경에서 수정이 필요한 결함을 찾지 못했습니다. 캐시 수명·mutable 열·실패 제거·객체 분리·쓰기·현재 권리 경계를 읽기 검토했습니다. 검토자가 시험을 재실행한 것은 아닙니다.

기존 전체 coverage·380개 E2E·플랫폼 E2E·생산 build·운영 PG 부하 목표는 이번 집중 검증으로 대체하거나 통과로 표시하지 않습니다. 새 라이브러리·schema·migration·고객 연결 변경도 없습니다.

## 7. 증거와 현재 적용 범위

| 증거 | 위치 |
| --- | --- |
| 변경 원문·현재 해시 | [source-manifest.json](../../../output/enterprise-home-first-optimization-20261015/source-manifest.json), 같은 폴더의 before.ts 2개 |
| RED·중간·최종 회귀 | [red.log](../../../output/enterprise-home-first-optimization-20261015/red.log), [raw-stage.log](../../../output/enterprise-home-first-optimization-20261015/raw-stage.log), [green-regression.log](../../../output/enterprise-home-first-optimization-20261015/green-regression.log) |
| 네 실행·응답·진단·자원 | [comparison.json](../../../output/enterprise-home-first-optimization-20261015/comparison.json), 같은 폴더 before-a/raw-only/after-v2/before-b JSON |
| 실행 코드·실패 구성 기록 | 같은 폴더 benchmark-entry.cjs·benchmark.ts와 [validation-summary.json](../../../output/enterprise-home-first-optimization-20261015/validation-summary.json) |
| 타입·계층 | [typecheck.log](../../../output/enterprise-home-first-optimization-20261015/typecheck.log), [architecture.log](../../../output/enterprise-home-first-optimization-20261015/architecture.log) |

실행 환경은 Node 22.20.0·PGlite 0.5.8의 로컬 합성 DB이며, 모델 호출이나 실제 고객 자료는 사용하지 않았습니다. 각 실행 runId와 capturedAt은 원문 JSON에 있습니다. DB는 각 실행의 finally에서 정상 close했고, 기존 3201 서버를 재시작·정리하지 않았습니다.

변경은 통합 작업 폴더의 미커밋 소스에 있습니다. 기존 미커밋 내용을 포함해 일괄 commit/push하지 않았습니다. 3201은 기존 프로세스와 메모리 자료를 유지하므로 새 소스가 그 실행본에 전부 적용됐다고 보고하지 않습니다. 이번 속도 비교에는 Next·실제 Clerk·브라우저·운영 PostgreSQL이 포함되지 않습니다.

1차의 중복 억제·기능 회귀·전후 측정은 완료했습니다. 일반 홈의 응답 속도 개선과 50업무·동시20 목표는 남아 있습니다. 설계 P3의 전체 목록 의미를 보존하는 일괄 조회는 별도 후속 범위입니다.
