# 현재 권리와 출력 저장의 DB write guard

로컬 합성 자료, 실제 PostgreSQL16의 독립 연결A/B로 검증했습니다. 원래 EE-DATA-10 RED는 `evidence-acceptance-v1-v2/`와 worker6ce5a8d에 그대로 보존합니다. 운영 사고나 실제 고객 인수 결과가 아닙니다.

문제는 오래된 repeatable-read write snapshot의 보고 reader가 권리 head를 일반 SELECT로 읽어 회수 후 full 출력 receipt/artifact/audit를 commit한 것입니다. 같은 writer evidence repository의 getSourceControl을 권리·상태 변경과 같은 source-control FOR UPDATE로 결합했습니다. 여러 출처는 일정한 정렬 순서로 guard를 취득합니다. 이전 snapshot 뒤 head 변경이 commit되면 PostgreSQL40001이 발생하고 출력 UoW가 전체 DB transaction을 새 snapshot으로 최대3회 실행합니다. 외부 PDF 렌더링은 이 재시도 경계 전에 완료합니다. 새 snapshot에서 권리 회수는 FORBIDDEN, membership 제거는 NOT_FOUND이며 부분 출력이나 성공 멱등 완료가 남지 않습니다. readSnapshot 의미와 과거 고정 내용·파일은 바꾸지 않았습니다. 신규 role/권한은 추가하지 않았습니다.

| 실제 순서 | scoped 결과 |
| --- | --- |
| 같은 key 성공 replay / 본문 변경 | 원래 receipt 반환 /409, 출력1개 |
| prepare 뒤 B 권리 회수 commit | commit FORBIDDEN, replay/download403, 기존 파일·고정 run 불변 |
| 실제 Chromium PDF 렌더 뒤 B 회수 | route403, 부분 출력0 |
| A 오래된 write snapshot → B 권리 head 회수 commit → A 저장 | A40001 rollback → 새 snapshot FORBIDDEN, attempts2, receipt/artifact/audit/success key 기준선 유지 |
| A source head guard 획득 → B 회수 시도 → A 저장 commit | B55P03 lock timeout, A 먼저 출력 commit, 이후 B 회수 commit 뒤 GET FORBIDDEN |
| 실제 HTTP 멱등 reserve 내부 A snapshot → B 회수 | 실제 Route Handler403, attempts2, 출력/audit/success key 기준선 유지;403 실패 응답 metadata만 별도 저장 |
| A snapshot → B membership 제거 commit | A40001 rollback → 새 snapshot NOT_FOUND, attempts2, 저장 기준선 유지 |

정식 migration과 제약은 그대로 사용합니다. 전용 DB는 localhost5551/acdb_rights_guard이며 다른 세션 DB/프로세스는 변경하지 않습니다. TCP HTTP 서버를 PG에 연결한 시험은 아니며 production Route Handler를 Request로 호출했습니다. 실제 고객/외부 공유, 전체 만료·출처 정정 행렬, 모든180 기준 판정은 이 증거의 범위 밖입니다. EE-DATA-10의 위 반례와 명시한 선형화 순서는 해결했으나 전체 기준 PASS로 승격하지 않았습니다.

최종 owning native1시험은7개 순서 사례를 포함해39.86초PASS입니다. 이 숫자를7개 독립시험 또는 기능7개 완료로 환산하지 않습니다. 관련 현재 접근·근거·출력 저장·HTTP·공유5파일41시험62.76초PASS입니다. typecheck·소유ESLintwarning0·Prettier·architecture1551modules/7815dependencies를 확인했습니다. 중간 HTTP 검사2개 실행은 본문 error.code 대신 code를 써야 하는 새 harness 오류였으며 product 재현 실패로 부르지 않습니다. 첫 양방향 guard1시험35.33초PASS와 최종 native를 구분합니다.

native JSON/로그의 bytes·SHA는 verification.json에 고정합니다. 원본 worker artifact manifest는 원본 worker commit의 Git blob과 별도로 대사합니다. 최종 source/fixture SHA도 함께 고정합니다.
