# 고정 모델 대응으로 성능 스냅숏을 생성한다

신규 Epoch 파일은 형식 2이며, ID는 출처와 정규 내용 해시로 결정한다. 기존 `epoch-YYYY-MM-DD` 형식 1은 그대로 읽는다. 기존 파일을 수정하거나 삭제하지 않는다.

`pnpm models:snapshot`에는 `--mapping`으로 형식 2의 고정 대응 JSON을 전달해야 한다. 대응 파일은 `sourceId`, `scope`, `parserVersion`, `mappings`를 포함한다. 각 대응에는 실제 원문 ID·채널·리전·모델 ID·모델 개정 ID·대응 ID가 필요하다. 단순 이름 유사도나 임의 UUID로 승인한 대응을 생성하지 않는다. 파일 생성은 DB의 발행 승인을 대체하지 않으며, 실제 발행은 DB의 후보·승인·범위를 다시 검증해야 한다.

```text
pnpm models:snapshot --mapping <고정 대응 JSON 경로>
pnpm models:snapshot --mapping <고정 대응 JSON 경로> --archive <보존한 ZIP 경로> --output <새 출력 경로>
```

`--archive`를 생략하면 등록한 Epoch 공개 ZIP을 조회한다. 새 파일은 기본적으로 `src/infrastructure/reference-data/model-benchmarks/mperf-epoch-<해시>.json`에 생성한다. 같은 출력 경로가 이미 있으면 실패하고 기존 바이트를 보존한다. 모델 목록·가격 현재 포인터·운영 출처의 enabled 설정은 변경하지 않는다.

내용 해시는 scope·출처 ID·파서 버전·ZIP 원문 해시·고정 모델/대응 개정·지표·평가 조건을 포함한다. 조회 시각·자신의 ID/해시·실행/후보/근거 ID는 제외한다. 따라서 같은 원문과 대응을 다른 날짜에 조회해도 같은 ID이며, 같은 날 원문이 바뀌면 새 ID다.

ECI 없는 모델도 선택한 개별 벤치마크를 기록한다. 없는 지표·출시일은 생성하지 않으며, 미대응·지표 없음은 제외 사유로 남긴다. 범위 밖·모호한 대응, 잘못된 점수·신뢰 구간, 같은 지표의 상충하는 평가 조건은 검토해야 한다. 이 절차는 DW2-2의 로컬 생성이며 운영 발행·철회 경로는 DW2-3에서 연결한다.
