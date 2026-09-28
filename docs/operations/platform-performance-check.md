# 플랫폼 운영 성능 확인

단계 5의 운영 확인은 마이그레이션 0004를 적용한 배포에서 수행한다. GitHub CI는 사용하지 않고, 로컬 품질 검사와 사용자가 승인한 직접 배포를 사용한다. 현재 문서는 확인 절차와 기록 양식이며, 운영 측정 결과를 대신하지 않는다.

## 저장 시간과 서버 계산 시간

1. 편집 권한이 있는 시험 계정으로 시험 프로젝트와 시나리오를 만든다.
2. 직원 수를 매번 다른 값으로 바꾸고, 새 개정본 저장을 20회 실행한다. 같은 입력의 변경 없음 응답과 같은 멱등 키의 재전송은 표본에서 제외한다.
3. 각 요청의 브라우저 시작부터 응답 완료까지의 시간과 `Server-Timing: calc;dur=` 값을 기록한다. 요청 본문·인증 토큰·DB 주소는 기록하지 않는다.
4. 저장 시간을 오름차순으로 정렬하고, 19번째 값으로 20개 표본의 95번째 백분위수를 계산한다. 콜드 시작이 있으면, 해당 표본을 표시하며, 임의로 제외하지 않는다.
5. 저장 시간의 95번째 백분위수가 5초 이하인지 확인하고, 서버 계산 시간과 네트워크 시간을 구분해 계획 Notes에 기록한다.

| 배포 커밋 | 표본 수 | 저장 p95(ms) | 서버 계산 p95(ms) | 콜드 시작 수 | 판정 |
|-----------|:-------:|-------------:|------------------:|:------------:|------|
| 확인 대기 | 20 | | | | |

## 행과 결과 문서 크기

다음 SQL은 읽기만 수행한다. 운영 DB에서 조회한 집계 값만 기록하고, 개별 시나리오 입력과 결과 문서는 출력하지 않는다. `pg_column_size`는 PostgreSQL 저장 표현의 크기이므로, JSON 전송 바이트 수와 다를 수 있다.

```sql
BEGIN READ ONLY;
SELECT count(*) AS revisions,
       round(avg(pg_column_size(r))) AS average_revision_bytes,
       max(pg_column_size(r)) AS maximum_revision_bytes
FROM scenario_revisions r;

SELECT count(*) AS runs,
       round(avg(pg_column_size(r))) AS average_run_bytes,
       max(pg_column_size(r)) AS maximum_run_bytes,
       round(avg(pg_column_size(result_document))) AS average_result_bytes,
       max(pg_column_size(result_document)) AS maximum_result_bytes
FROM calculation_runs r;
ROLLBACK;
```

행 크기의 평균·최댓값과 표본 수로 계획의 저장 용량 추정을 갱신한다. 사용량 한도는 운영 표본과 Neon 용량을 확인한 뒤 조정한다. 로컬 PGlite의 값은 운영 측정으로 표시하지 않는다.

## 동시 저장과 응답 손실

동시 저장에는 같은 조직의 편집자 2명과 같은 예상 개정 ID를 사용한다. 각 요청에는 서로 다른 멱등 키를 지정하고, 동시에 요청한다. 응답은 201 1개와 `REVISION_CONFLICT` 409 1개여야 하며, 새 개정본은 1개만 추가되어야 한다.

응답 손실 확인에서는 서버가 저장한 첫 응답을 버리고, 같은 멱등 키와 같은 본문으로 다시 요청한다. 서버는 처음 응답을 재전송하고, 개정본·계산 실행을 추가하지 않아야 한다. 확인 결과에는 상태 코드, 개정 수, 계산 실행 수와 요청 ID만 기록한다.
