# AA 무료 자료를 조직 내부에서 수집한다

2026-10-02에 [최신 Data API 문서](https://artificialanalysis.ai/data-api/docs)와 [무료 내부 이용 범위](https://artificialanalysis.ai/data-api)를 확인했다. 등록부는 `/api/v2/language/models/free`만 호출하고, 현재 무료 경로의 페이지 처리와 제공 필드를 사용한다. 공식 안내의 무료 호출 한도는 하루 100회이며, 서버에서 하루 1회 수집하는 기존 예산을 유지한다. 실제 키를 읽거나 인증한 smoke test를 실행하지 않았다.

서버 환경 변수는 `ARTIFICIAL_ANALYSIS_API_KEY`다. 브라우저·DB 출처 행·응답·로그·원문 근거에 키를 포함하지 않는다. 키가 없으면 `SOURCE_NOT_CONFIGURED`를 반환하고, 다른 Epoch 출처는 계속 사용할 수 있다. 키·계정·이용 조건의 준비와 운영 enabled·예약 설정은 별도 승인 범위다.

AA 출처는 조직 범위의 `model_performance`, connectorType `artificial-analysis-free`, parserVersion `artificial-analysis-free/1`로만 등록한다. 공개 또는 가격 출처에 연결하지 않으며, DB도 공개 AA 등록을 거부한다. 원문·후보·스냅숏은 해당 조직의 자료이고, 조회는 `project.read`, 대응 승인·성능 발행은 `contract.manage`를 확인한다. 현재 구성원 권한을 다시 확인하며, 내부 HTTP 응답은 no-store다.

## 성능의 모델 대응을 승인한다

`POST /api/catalog/model-performance/sources/{sourceId}/mappings`에 `candidateId`, `modelReleaseId`, `modelRevisionId`, `expectedAliasId`, `reason`을 전달한다. 요청에는 기존 인증과 멱등 키가 필요하다. 처음 대응할 때 `expectedAliasId`는 null이며, 이후에는 검토한 현재 대응 ID다. 대상은 같은 조직 또는 공개 범위에서 발행한 불변 모델 개정이어야 한다.

이 승인에는 조직 계약 가격과 가격 현재 포인터가 필요하지 않다. 선택한 대응 ID 집합을 출처에 보관하고, 새 수집 실행은 그 집합을 고정한다. 이미 수집한 실행에는 새 대응을 소급 적용하지 않으며, 해당 실행의 대응 ID 집합은 DB에서 변경을 금지한다. 따라서 대응을 승인한 뒤 새 실행으로 수집하고, 같은 검증 내용과 경고를 확인하여 성능을 발행한다.

로컬 마이그레이션 `0020_performance_model_mappings`는 출처와 실행에 대응 ID 배열을 추가한다. 기존 가격/계약 manifest와 포인터 제약은 유지하고, 출처·범위가 다른 대응과 같은 조건의 중복 대응을 거부한다. 이전 실행과 기존 스냅숏의 바이트·해시는 변환하지 않는다. 운영 DB에 이 마이그레이션을 적용하지 않았다.

## 제공한 값과 누락한 값을 구분한다

무료 응답의 모델 ID를 대응에 사용하고, 이름·slug·공급업체 ID를 원문과 후보에 보존한다. 지수 9개는 각각 별도 지표이며, AA와 ECI의 점수를 같은 척도로 합치지 않는다. 없는 점수·출시일은 null 또는 누락 상태로 유지하고, 0은 실제 0으로 보존한다. Intelligence Index의 제공 버전은 그 지표의 조건에 기록하고, 다른 Capability Index에 같은 버전을 추정 적용하지 않는다.

무료 입력/출력 가격과 전체 공급업체의 중앙 성능값은 출처 값으로 보존한다. 이 가격을 견적 계산 가격으로 발행하거나, 중앙 성능을 개별 공급업체의 확보 용량으로 표시하지 않는다. 무료 응답에 없는 context·가중치·개별 평가·공급업체 세부 자료는 생성하지 않는다. 화면에서 AA 자료를 표시할 때는 Artificial Analysis 출처 링크를 유지해야 한다.

각 페이지의 원문 해시를 보존하며, 여러 페이지는 순서와 원문 해시로 수집 전체 지문을 계산한다. 조회 날짜·run/candidate/evidence ID는 스냅숏 내용 해시에서 제외하므로, 같은 내용의 재확인은 중복 발행하지 않는다. 페이지 종료가 상충하거나, 수집 중 지수 버전이 달라지면 전체 자료로 발행할 수 없다. 401·403·429와 키가 반사된 성공 응답은 원문으로 저장하지 않으며, 기존 현재 포인터를 보존한다.

실제 무료 키 smoke test, 출처 enabled·예약 활성화와 운영 확인은 대기한다. 지정 스냅숏 HTTP reader·현재 정보는 DW2-5, 관리 화면과 일일 수집의 전체 흐름은 DW2-7에서 연결한다.
