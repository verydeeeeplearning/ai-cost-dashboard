# 고정 모델 대응으로 성능 스냅숏을 생성한다

신규 Epoch 파일은 형식 2이며, ID는 출처와 정규 내용 해시로 결정한다. 기존 `epoch-YYYY-MM-DD` 형식 1은 그대로 읽는다. 기존 파일을 수정하거나 삭제하지 않는다.

`pnpm models:snapshot`에는 `--mapping`으로 형식 2의 고정 대응 JSON을 전달해야 한다. 대응 파일은 `sourceId`, `scope`, `parserVersion`, `mappings`를 포함한다. 각 대응에는 실제 원문 ID·채널·리전·모델 ID·모델 개정 ID·대응 ID가 필요하다. 단순 이름 유사도나 임의 UUID로 승인한 대응을 생성하지 않는다. 파일 생성은 DB의 발행 승인을 대체하지 않으며, 실제 발행은 DB의 후보·승인·범위를 다시 검증해야 한다.

```text
pnpm models:snapshot --mapping <고정 대응 JSON 경로>
pnpm models:snapshot --mapping <고정 대응 JSON 경로> --archive <보존한 ZIP 경로> --output <새 출력 경로>
```

`--archive`를 생략하면 등록한 Epoch 공개 ZIP을 조회한다. 새 파일은 기본적으로 `src/infrastructure/reference-data/model-benchmarks/mperf-epoch-<해시>.json`에 생성한다. 같은 출력 경로가 이미 있으면 실패하고 기존 바이트를 보존한다. 모델 목록·가격 현재 포인터·운영 출처의 enabled 설정은 변경하지 않는다.

내용 해시는 scope·출처 ID·파서 버전·ZIP 원문 해시·고정 모델/대응 개정·지표·평가 조건을 포함한다. 조회 시각·자신의 ID/해시·실행/후보/근거 ID는 제외한다. 따라서 같은 원문과 대응을 다른 날짜에 조회해도 같은 ID이며, 같은 날 원문이 바뀌면 새 ID다.

ECI 없는 모델도 선택한 개별 벤치마크를 기록한다. 없는 지표·출시일은 생성하지 않으며, 미대응·지표 없음은 제외 사유로 남긴다. 범위 밖·모호한 대응, 잘못된 점수·신뢰 구간, 같은 지표의 상충하는 평가 조건은 검토해야 한다. 로컬 파일 생성과 DB의 발행 검토는 별도 절차다.

## 번들 성능 스냅숏을 형식 1로 갱신한다

번들 모드와 로컬 시연 화면은 `model-benchmarks/<조회일>-epoch.json`(형식 1)을 읽는다. 형식 2 도구는 DB에서 승인한 모델 개정 ID를 요구하므로, 승인 ID가 없는 로컬 번들은 형식 1 생성기(`buildModelPerformanceSnapshot`)와 이름 대응표(`model-mapping.json`)로 갱신한다. 이름 대응표는 이름이 정확히 일치하는 모델만 연결한다. 따라서 DB 발행과 별개이며, 운영의 현재 포인터를 바꾸지 않는다.

1. 사용자 승인을 받아 `https://epoch.ai/data/benchmark_data.zip`을 새 빈 폴더에 보존하고 SHA-256을 계산한다. 번들 최신 스냅숏의 `source.request.sha256`과 같으면 갱신하지 않는다.
2. `EpochBenchmarkConnector.parseArchive`로 ZIP을 검증하고, `mappingCoverageIssues`로 대응표가 모델 목록과 자체 운영 후보를 모두 포함하는지 확인한다. 다음으로 `buildModelPerformanceSnapshot`의 결과를 `modelPerformanceSnapshotSchema`로 검사하고, `writeJsonFile(path, snapshot, true)`로 새 파일을 만든다. 배타 생성이므로 기존 스냅숏을 덮어쓰지 않는다. 원래 생성기는 커밋 3589282e의 `scripts/model-performance-snapshot.ts`에 있다.
3. `bundled-model-performance-documents.ts`의 `MODEL_PERFORMANCE_LOADERS`에 새 ID를 추가하고 `LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID`를 바꾼다. 배포한 이전 ID의 항목은 삭제하지 않는다.
4. 최신 ID나 최신 ECI 값을 기대하는 시험을 새 값으로 갱신한다. 2026-10-15 갱신에서는 `current-data`, `catalog`, `container`, `public-analysis-services` 시험이 해당했다.

2026-10-15 갱신 결과는 다음과 같다. 원문 ZIP은 2,408,606바이트(ECI 277행, 벤치마크 2,987행)이며 SHA-256은 `8424887f11ff5d5faec1bcec1be11d598313e506caf2453b8326ffcd19f02316`이다. 이전 스냅숏(`epoch-2026-09-30`, 2,321,616바이트, ECI 268행)과 대응 모델 25개는 같지만, 25개 중 24개의 ECI 값이 Epoch AI의 개정으로 달라졌다. 예를 들어 Claude Fable 5는 163.6에서 162.13으로 바뀌었다. 주소에 이전 스냅숏 ID를 고정한 화면은 이전 값을 유지하며, '새 성능 자료 조회' 버튼을 선택하면 최신 스냅숏으로 이동한다.

## 성능 후보를 검토하고 발행한다

| 요청 | 경로                                                                                      | 확인할 내용                                                                                                                     |
| ---- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| POST | `/api/catalog/model-performance/sources/{sourceId}/runs/{runId}/validate`                 | expectedHead, excluded(candidateId/reason), acknowledgedWarnings를 전달한다. 응답의 검증 해시와 경고를 검토한다.                |
| POST | `/api/catalog/model-performance/sources/{sourceId}/runs/{runId}/publish`                  | 같은 본문에 validationHash와 reviewed=true를 추가하고, 모든 경고를 확인한다. 멱등 키를 유지한다.                                |
| POST | `/api/catalog/model-performance/sources/{sourceId}/publications/{publicationId}/withdraw` | expectedHead, replacementPublicationId(null 허용), reason을 전달한다. 멱등 키를 유지한다.                                       |
| GET  | `/api/catalog/model-performance/publications/{publicationId}`                             | 공개 과거 발행의 원문과 철회 상태를 조회한다. 조직 자료는 scope=organization과 organizationId를 지정하고, 현재 권한을 확인한다. |

expectedHead는 최초 발행 전에는 null이며, 이후에는 publicationId(null 허용)와 generation이다. 완전 수집한 같은 실행과 파서·원문·고정 대응·후보 집합을 다시 검사하므로, 검토 뒤 후보나 현재 포인터가 바뀌면 다시 검증해야 한다. 미대응·지표 없음의 제외는 사유를 기록한다. 부분 수집과 잘못된 점수는 제외 처리로 통과시킬 수 없다.

발행·철회·후보 상태·감사는 같은 트랜잭션으로 저장한다. 최초 발행을 철회하고 대체 자료가 없으면, 현재 포인터는 명시적인 null로 전환하고 generation을 증가시킨다. 과거 원문과 가격/계약 포인터는 보존한다. 동일 내용 재확인은 새 성능 발행을 생성하지 않는다. 공개 발행은 catalog.publish, 조직 관리는 contract.manage, 조직 조회는 project.read를 요구하며, 멱등 재전송도 현재 권한을 다시 확인한다.

이 경로들은 로컬 구현 상태이며 운영 활성화는 별도 승인한다. 본문·응답에 출처 키를 포함하지 않는다. `/settings/data`에서 모델 후보의 검토한 ID·이름·제작사·원문 대응·사유로 변경 세트를 만들고, 기존 검증·검토·승인·발행을 수행한다. 모델·성능 후보는 가격 후보의 기본 선택에 포함하지 않는다. 성능 출처의 후보 보기에서는 모델 대응 승인과 새 실행, 지표·평가 조건의 검증·경고 확인·명시적 발행을 수행한다.

`GET /api/catalog/sources/{sourceId}/health`는 현재 관리 권한을 확인하고 출처의 관측·완전 성공·등록/가격 확인/평가/발행 시점, 48시간 상태, 경로별 완전 성공 3회 누락과 등록 모델 분모의 연결률을 반환한다. 같은 가격 재확인과 성능 발행은 등록일을 바꾸지 않는다. 실패·부분 수집은 최신 목록 확인이나 종료 판단에 포함하지 않으며, 공식 근거 없는 누락은 종료 검토로 유지한다.

DeepInfra의 기존 원문 제공 종료일은 등록한 공식 목록 URL의 근거와 발행에 포함한 모델 후보를 확인한 경우에만 해당 ID·채널·지역의 종료 예정·종료로 표시한다. 다른 출처의 deprecated 값, 미검토 후보, 다른 URL의 근거는 종료 확정에 사용하지 않는다. 종료 표시로 모델·가격·과거 성능을 삭제하지 않는다.

## 지정 성능과 현재 정보를 조회한다

`GET /api/model-performance/snapshots/{snapshotId}`는 불변 원문이다. 공개 Epoch는 장기 immutable 캐시이고, 조직 자료는 실제 발행 scope와 현재 project.read를 확인하여 no-store로 반환한다. `GET /api/model-performance/snapshots/{snapshotId}/status`는 현재/철회 상태이며, 공개 자료도 캐시하지 않는다. 철회한 과거 원문은 그대로 조회할 수 있다.

공개 현재 포인터 목록은 `/api/model-performance/current`, 조직 목록은 `/api/organizations/{organizationId}/model-performance/current`다. 공개 A2의 기본 성능은 최초 발행한 공개 Epoch 출처의 현재 ID이고, 그 head가 null이면 null을 유지한다. 다른 출처나 번들 최신값으로 자동 대체하지 않는다. 첫 성능 발행 전에는 기존 공개 번들 조회를 유지한다.

HTTP reader는 권한/상태를 매번 확인하고, 공개 불변 내용만 최대 32개 보관한다. 조직 값은 요청마다 다시 읽고, 공개 캐시와 혼합하지 않는다. 비교 화면은 조회한 성능 ID를 탐색 설정과 주소에 고정하고, 새 자료 버튼을 선택할 때만 변경한다. 이 조회는 견적 입력·가격·저장 개정·승인 예산을 변경하지 않는다.
