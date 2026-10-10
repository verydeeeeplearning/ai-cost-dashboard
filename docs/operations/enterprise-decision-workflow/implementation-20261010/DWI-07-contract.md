# DWI-07 원천 수집·재전송 저장 계약

2026-10-10 [DWI-07](../../../plans/enterprise-decision-workflow/01-foundation-and-data.md)의 국소 구현·검증을 마쳤습니다. 실제 합성 feed를 애플리케이션 use-case와 Drizzle UoW에 연결하고, 격리 PGlite에서 수집·저장·재시작을 검증했습니다. 이번 완료 범위는 **정규화 원천 사실의 수집 저장**입니다. 경제 원장 생성, 정정 개정의 선택, 화면·HTTP·CSV 연결은 후속 작업입니다.

## 1 변경 위치와 저장 책임

| 위치 | 책임 |
| --- | --- |
| `src/application/enterprise/use-cases/ingest-decision-facts.ts` | 현재 권한 확인, 외부 feed 호출, 제한된 재시도, 검증·정렬·내용 hash, 원자적 저장·감사 |
| `src/application/enterprise/ports/decision-fact-repository.ts` | checkpoint·사실·receipt 조회와 batch 확정 포트 |
| `src/infrastructure/db/repositories/decision-fact-repository.ts` | 원천별 잠금·generation·멱등·충돌 격리·엄격한 사실 복원 |
| `src/infrastructure/db/schema/enterprise-decision-facts.ts` | 원천 위치, 처리 결과, 불변 사실의 3개 저장 책임 |
| `drizzle/0056_enterprise_decision_facts.sql` | scope FK·자연키·hash·불변성·같은 transaction 내 확정 검사 |
| `src/infrastructure/db/enterprise-unit-of-work.ts` | 읽기 전용 조회 포트와 쓰기 포트의 분리 |
| `src/domain/platform/audit/audit-action.ts`, `src/presentation/copy.ts` | `enterprise.fact_batch_recorded` 감사 계약과 한국어 표시 |

기존 0000~0055와 journal의 기존 항목은 그대로 유지했습니다. 새 schema는 총 174개 테이블이며 `db:check`로 schema/snapshot 일치를 확인했습니다. 0056은 격리 시험 DB에만 적용했습니다.

## 2 수집·확정 순서

1. 현재 actor의 조직 권한을 확인하고 실제 고객 어댑터를 차단합니다. 원천이 제공할 사실군에 필요한 관리 권한과 자료 조회 권한도 확인합니다.
2. 원천별 checkpoint를 읽고 DB transaction 밖에서 다음 batch를 요청합니다. 최대 500개 기록과 현재 clock 이전의 `through`를 허용합니다.
3. batch의 조직·mode·source·cursor·기간·합성 의존을 확인합니다. 다른 scope의 기록은 격리 원문에도 보관하지 않습니다.
4. record key·revision·payload hash 순서로 정렬하고, strict codec으로 정규화합니다. 같은 내용의 순서 변경은 같은 batch hash가 됩니다. batch 원문은 UTF-8 2MiB로 제한합니다.
5. writeSnapshot에서 현재 역할과 접근을 다시 확인합니다. 원천 checkpoint를 잠근 뒤 generation과 cursor를 대조합니다.
6. 사실·receipt·checkpoint·audit를 함께 저장합니다. 감사나 SQL 검증이 실패하면 모두 rollback합니다. 저장 후 반환에도 현재 접근을 확인합니다.

`syncOnce`는 저장한 위치에서 다음 묶음을 읽습니다. `ingestBatch`는 명시한 같은 형식의 batch를 처리합니다. 두 경로는 같은 검증·저장·권한 책임을 사용합니다. 이번 단계에는 신규 HTTP route나 자동 스케줄러를 추가하지 않았으며, 이 연결은 DWI-10과 화면 조회 작업에서 수행합니다.

## 3 중복·정정·오류의 의미

| 입력/상태 | 처리 결과 |
| --- | --- |
| 동일 batch 재전송 | 같은 receipt 반환, 추가 사실·audit·checkpoint 변경 없음 |
| 다른 batch에 이미 저장된 같은 키·개정·hash | duplicate로 집계하고 사실은 추가하지 않음 |
| 같은 키·개정의 다른 내용 | 전체 batch를 `FACT_REVISION_CONFLICT`로 격리, 정상 부분도 확정하지 않음 |
| codec/hash 오류 | 전체 batch를 `INVALID_FACT_BATCH`로 격리, cursor 유지 |
| 이전 위치의 다른 batch | `REVISION_CONFLICT`, 새 위치를 건너뛰거나 과거로 되돌리지 않음 |
| watermark/dataThrough 후퇴 또는 신규 사실의 cursor 미진행 | `FACT_CURSOR_INVALID`로 격리 |
| 원본보다 먼저 도착한 정정 | 불변 사실로 보존, `parentPresent=false`; 원본 도착 후 true |
| 공급 일시 오류 | `DecisionFeedUnavailableError`만 최대 3회 시도, 대기 후 현재 권한 재검사 |
| 긴 retry-after | 5초를 넘으면 기다리지 않고 재시도 가능 시각을 반환; 최대 24시간으로 제한 |
| 공급 영구 오류 | 1회 시도, 안전한 코드만 저장; 외부 예외 전문은 저장하지 않음 |

원본 개정의 존재는 경제적으로 최신/유효하다는 뜻이 아닙니다. 정정·취소 사슬, 현재 사용할 개정, 영향 평가의 판단은 DWI-08에서 구현합니다. billing의 금액은 원천 사실에 보존하지만, 이를 경제 원장의 확정 원가·실제 지급으로 자동 반영하지 않습니다.

거부된 batch도 이후 정상 수집이 진행된 뒤 같은 receipt로 재조회할 수 있습니다. 형식 검증기를 수정해 이전 `INVALID_FACT_BATCH`를 유효하게 처리할 수 있게 된 경우에는 같은 원문의 applied receipt를 별도로 만들 수 있습니다. 이때도 현재 cursor와 모든 사실 검증을 다시 통과해야 하며, 이전 rejected 기록은 보존합니다.

## 4 SQL과 복원 검증 경계

SQL은 원천 범위와 정규화 payload의 메타데이터·hash 일치, 부모 식별 hash, 개정 operation·합성 의존, 수집 시점과 자료 시점의 순서를 검사합니다. 이미 닫힌 batch에 사실을 덧붙일 수 없습니다. batch가 commit될 때 실제 저장 건수·참조·정규화 원문 hash와 checkpoint의 발행 여부를 함께 검사합니다.

fact와 receipt는 UPDATE/DELETE/TRUNCATE를 금지합니다. checkpoint는 같은 원천의 다음 applied receipt로만 전진하고 DELETE/TRUNCATE를 금지합니다. 사실군별 수치·누락·단위의 상세 검증은 strict codec에서 수행하고, 저장소가 기록할 때와 다시 읽을 때 재검증합니다. DB hash 검사를 모든 도메인 의미 검증과 같은 것으로 설명하지 않습니다.

NUL 또는 단독 surrogate를 포함한 문자열은 사실 codec이 거부합니다. 거부 원문은 JSONB 대신 canonical JSON **text**로 저장해 원래 escape를 보존합니다. 격리 manifest에는 잘못된 기록의 key를 복사하지 않으며, receipt 조회는 원문 전체를 반환하지 않습니다.

## 5 현재 증거

[실행 결과](DWI-07/result.json)에는 명령·결과·로그 hash·제품 파일 hash를 기록합니다. 초기 SQL 제약 부재, 거부 결과 재전송, 요청 시각 이후의 watermark/dataThrough 수용 결함을 RED로 확인한 뒤 수정했습니다. 최종 회귀는 8개 파일·74개 시험이며, 수집 SQL 24개와 codec 8개를 포함합니다. 타입, 변경 파일 lint/format, 계층 검사, DB 정합성 검사를 통과했습니다.

수집 SQL 시험에는 10회 재전송, 순서 변경, 재시작, 범위 중복, 충돌 격리, 감사 rollback, 외부 호출의 transaction 분리, 현재 역할 회수, 다른 조직/mode, 제한된 재시도, 직접 SQL 변조, 늦은 부모, 격리 문자열, 고객 어댑터 차단, read-only 포트, commit 무결성, 빈/중복 batch를 포함합니다. 합성 clock을 2026-10-10에서 2026-10-27로 진행해 9개 사실군의 지연 정정·부분 적용·롤백을 저장하고 다시 읽었습니다.

## 6 후속 작업과 완료 한계

- DWI-06의 SQL 저장·합성 의존 검증 근거를 추가했습니다. 최종 화면·CSV 검증이 남아 있어 DWI-06은 `implemented_local`을 유지합니다.
- DBE-07은 원천 논리 사건의 SQL 중복 방지까지 검증했습니다. 경제 원장 확정 금액의 중복 방지는 DWI-09·17과 전체 여정에서 대사해야 하므로 제품 전체 PASS가 아닙니다.
- DWI-08은 정정 사슬과 유효 개정·영향 추적, DWI-09는 업무 매핑·배부, DWI-17은 추정/청구 대사 책임입니다.
- 실제 PostgreSQL의 다중 연결 경합은 DWI-44에서 검증합니다. PGlite 결과를 실제 PostgreSQL 동시성 증거로 사용하지 않습니다.
- 전체 coverage·브라우저·성능·백업 복원·전체 build는 이번 국소 검증에 포함하지 않았습니다. 실제 고객 연결과 운영 반영은 보류 상태를 유지합니다.
