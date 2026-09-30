# 환율 수집과 선택 운영 안내

**상태**: 2C 단계 6(6-1~6-5)의 로컬 구현을 마쳤다(2026-10-01). 운영 DB의 출처 등록(`frankfurter-ecb-rates`), 마이그레이션 0015의 운영 적용, `vercel.json`의 `exchange-rates` 예약 작업은 사용자 승인을 받은 뒤 진행한다.
**관련 계획**: [2C 계획](../plans/PLAN_phase2c-data-integration.md)의 단계 6(Task 6.1~6.15), [출처 그룹별 예약 수집](scheduled-ingestion.md), [가격 자동 수집 운영 절차](price-ingestion.md)

## 출처

공개 환율은 Frankfurter v2 API의 ECB(유럽중앙은행) 기준 환율만 사용한다. 요청 주소는 `https://api.frankfurter.dev/v2/rates?base=USD&quotes=KRW&providers=ECB&from=<오늘-14일>&to=<오늘>`이고, 날짜는 UTC 기준이다. 또한 `providers=ECB`가 없으면 Frankfurter는 여러 제공자의 값을 혼합해 반환하고 응답에는 제공자 필드가 없으므로, ECB 기준은 요청 주소로만 보장한다. 따라서 커넥터(`src/infrastructure/ingestion/fx/frankfurter-ecb-connector.ts`)의 요청 주소를 바꾸면 안 되며, 시험(`ecb-fx-connector.test.ts`)이 주소의 제공자·방향·기간을 확인한다. 원문 근거에는 조회 문자열을 제외한 주소를 기록한다.

| 항목 | 값 |
| --- | --- |
| 출처 그룹 | `exchange-rates`(예약 시각 UTC 00:05, 한국 시간 09:05) |
| `connector_type` | `frankfurter-ecb-rates` |
| `parser_version` | `frankfurter-ecb/1` |
| 출처 종류 | `fx` |
| 방향 | USD→KRW(1 USD당 KRW) |
| 논리 키 | `fx:USD:KRW` |

## 휴일과 주말

ECB는 영업일에만 기준 환율을 발표한다. 따라서 응답에는 주말과 ECB 휴일의 날짜가 없고, 각 행의 `date`는 실제 발표일이다. 수집은 요청한 날짜가 아니라 응답 행의 날짜를 기준일(`asOf`)로 저장하므로, 주말에 수집해도 직전 영업일의 개정이 된다. 예를 들어 2026-09-17~2026-10-01을 요청한 2026-10-01의 실제 응답은 9월 19·20일과 26·27일이 없고, 10월 1일 값은 아직 발표 전이어서 마지막 기준일이 2026-09-30이었다. 시험 자료(`test/support/ingestion/fx/*.json`)의 값은 이 실제 응답과 같다.

## 검증과 개정

수집한 행은 정규화 단계에서 방향(USD→KRW가 아니면 `FX_DIRECTION_UNEXPECTED`), 값(0 이하나 10진 표기가 아니면 `FX_RATE_INVALID`), 날짜(형식 오류나 수집일 이후면 `FX_DATE_INVALID`), 같은 기준일의 다른 값(`SOURCE_DUPLICATE_ROW`)을 확인한다. 차단 문제가 없는 행만 원문 근거와 연결한 참고 fx 개정으로 추가하며, 개정은 수정하거나 삭제할 수 없다. 또한 같은 기준일과 같은 값을 다시 수집하면 새 개정을 만들지 않고, 같은 기준일의 정정 값은 새 개정으로 추가한다. 따라서 과거에 선택한 개정은 정정 뒤에도 그대로 남는다.

## 오래된 자료

기준일이 오늘(UTC)보다 7일 넘게 오래된 환율은 오래된 자료로 표시한다. 공개 환율 조회(L1)와 조직 환율 조회(L2)는 각 개정의 `stale` 값을 반환하고, 문맥 막대와 조직 설정의 환율 탭은 '(7일 초과)'를 표시한다. 수집이 여러 날 실패하면 최신 개정도 오래된 자료가 되므로, 운영자는 수집 실행 기록과 출처 상태를 확인해야 한다. 반면 오래된 개정을 이미 선택한 견적은 자동으로 바뀌지 않으며, 사용자가 새 개정을 선택해야 적용 환율이 바뀐다.

## 조직 수동 기준과 기본 환율

`contract.manage` 권한이 있는 조직 관리자는 조직 설정의 환율 탭에서 수동 기준(값, 기준일, 사유)을 추가할 수 있다(L3). 수동 기준은 조직 범위의 fx 개정이며, 감사 기록 `fx.manual_created`에 사유를 남긴다. 또한 관리자는 공개 ECB 개정이나 조직 수동 기준 중 하나를 조직 기본 환율로 정할 수 있다(L4). 기본 환율 변경은 현재 정책을 예상 값으로 전달하므로, 다른 관리자가 먼저 바꿨으면 409 `FX_POLICY_CONFLICT`로 거부하고 감사 기록 `fx.policy_changed`를 남긴다.

조직 기본 환율은 자동으로 적용하지 않는다. 대신 로그인한 사용자의 문맥 막대가 현재 조직의 기본 환율을 '조직 기본 환율 · ...'로 첫 개정 선택지에 표시한다. 이 방식은 이미 불러온 입력을 기본 환율 변경에 맞춰 소급해 바꾸지 않기 위한 결정이다. 따라서 기본 환율을 바꿔도 저장한 견적, 보고서, 승인한 예산의 적용 환율은 바뀌지 않는다.

## 선택 고정과 기록

사용자가 환율 개정을 선택하면 시나리오 입력(형식 5)의 `references.exchangeRateRevisionId`와 `references.exchangeRate`(값, 기준일, 제공자)에 고정한다. 서버는 계산 전에 개정의 공개 범위(공개 또는 같은 조직), 방향, 기준일, 제공자, 값이 입력과 같은지 확인하고, 다르면 `FX_SELECTION_MISMATCH`나 `FX_REVISION_NOT_FOUND`로 거부한다. 계산 기록(manifest)의 `exchangeRateRevisionId`, 보고서의 `currency.exchangeRate.selected`, JSON 파일, CSV 파일의 환율 열 4개(적용 환율, 환율 기준일, 환율 출처, 환율 개정)는 같은 선택을 기록한다. 또한 환율 개정이 다른 두 실행은 가정 변경이므로, 가격 갱신 비교(`price_refresh`)로 저장할 수 없고 `KIND_MISMATCH`로 거부한다.

## 운영 적용 절차

운영 적용은 다음 순서로 진행하며, 각 단계는 사용자 승인이 필요하다. 먼저 main 반영으로 마이그레이션 0015(`organization_fx_policies`)를 운영 DB에 적용한다. 다음으로 운영 DB에 `frankfurter-ecb-rates` 출처를 자동 발행 끔으로 등록하고, 수동 수집 1회로 개정 추가와 `stale` 값을 확인한다. 마지막으로 `vercel.json`에 `exchange-rates` 예약 작업을 추가하고, `INGESTION_CRON_ENABLED`와 `CRON_SECRET`을 설정한다.

## 검증 기록

- 실제 응답 대조(2026-10-01): 2026-09-17~2026-10-01 요청의 응답 10행은 제공자 ECB, 방향 USD→KRW, 주말 제외를 확인했고, 시험 자료 9행의 값과 같았다.
- 변이 4개(2026-10-01): `providers=ECB` 제거, 방향 검사 제거, 응답 날짜 대신 수집일을 기준일로 사용, 선택 값 대조 제거는 각각 시험 2개, 3개, 5개, 1개가 실패했다. 모든 원래 파일은 복구 뒤 SHA-256이 같았고, 결과는 `.omc/reviews/phase2c-6-mutations.json`에 보존했다.
- 플랫폼 E2E(`fx-selection.spec.ts`): ECB와 조직 수동 기준으로 저장한 견적은 새 ECB 개정(2026-10-01, 1,360.2)을 추가한 뒤에도 적용 환율 1,355.4를 유지했다. 캡처는 `captures/phase2c-6-4/`의 `context-bar-fx-*`, `organization-fx-*`(해상도 5개)다.
