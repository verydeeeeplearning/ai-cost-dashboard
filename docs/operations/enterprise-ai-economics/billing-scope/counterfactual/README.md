# 청구 반사실 계산 서버 연결

2026-10-09 Windows 통합 체크포인트입니다. 기준은 a74a63c3648555dce9229e3fd0d95eebd35c1b9e입니다. 실제 고객 연결은 보류하며 모든 청구·수량·단가 자료는 합성 demo입니다.

기존 매핑 create/revise HTTP에 optional `counterfactual`을 추가했습니다. 입력은 `reproducedRunId`와 정확히 7개 `{factor,runId,selectedCostLineRevisionIds?}`입니다. 요인 순서는 `scope → demand → model_mix → price → operations → fx → tax_credits`입니다. 금액·계산 결과·엔진 버전은 클라이언트가 보내지 않습니다.

서버는 저장 TC의 strict reader를 통해 발행한 엔진을 실제 재실행합니다. 같은 조직·demo·서비스 고정 개정·경계·기간·통화·인식 기준·definition 범위와 engine/policy/artifact를 대사합니다. 단계마다 선택 비용행과 원장 전체에서 해당 요인 밖의 의미값 변경을 거부합니다. 수요는 같은 단가·단위의 수량, 모델 조합은 단위별 총수요 보존, 가격은 같은 수량의 단가, 운영은 인건비 수량, 환율은 원통화 원금 보존, 세금·credit은 해당 구성요소만 변경할 수 있습니다. 범위는 포함 관계·선택을 변경합니다. 새 수집·외부 호출·원장 변경은 하지 않습니다.

새 mapping v2에 엔진 artifact와 각 실행의 inputHash/resultHash/fingerprint 및 boundary/ledger/costLine ID·hash를 고정합니다. 기존 v1은 필드와 hash를 그대로 복원합니다. 정식0048은 162개 table을 유지하고 기존 mapping CHECK와 엄격한 문서 trigger를 v2까지 확장합니다. SQL도 실제 저장 TC의 scope/hash/artifact/선택 행을 대사합니다. 기존 불변·head/CAS·원문·권한 guard는 유지합니다.

기존 comparison GET에서 `lineage.counterfactual`과 `variance`를 반환합니다. 25→수요30→가격24, 합성 청구30이면 수요 +5, 가격 −6, 알려진 기여 −1, 잔차6입니다. null 단계 뒤는 모두 null이며 미확인 5요인을 0으로 채우지 않습니다. 명시적으로 고정한 같은 실행을 다시 선택했을 때만 0 기여가 가능합니다. `sourceMode:synthetic`, `saving:null`, `causalEffect:null`, `realizedRoi:unknown`을 유지합니다.

매핑 저장·멱등 replay·신규 비교는 현재 source read/process/internal_report와 역할 교집합을 확인합니다. engine projection 및 support-charge의 transitive 권리도 확인합니다. HTTP read/fresh response는 현재 read를 다시 확인합니다. 과거 매핑·TC의 strict 복원에는 새로운 process 권리를 소급 요구하지 않습니다. 권한 회수 뒤 캐시 replay403, 신규 비교422는 기존 경계의 응답 계약입니다. 둘 다 본문을 공개하지 않습니다.

국소 증거는 domain8 + schema3 + formal memory PGlite HTTP9 = 20시험입니다. HTTP는 원본 원장·v1 보존, 7단계 값/잔차, null 미확인, 요인 혼합422·동일 tx rollback, 멱등/본문409, process 회수, 자기일치 resultHash 위조 strict/SQL 거부, 정정 CAS·조직/모드 격리, 청구 head 변경 fingerprint409, 실제 암호화 백업/strict reader 복원을 포함합니다. 관련 기존4파일47시험도 통과했습니다. 기능 완료를 시험 수로 환산하지 않습니다.

원래 oracle 25→30→24/실제30/잔차6은 유지했습니다. 최초 중간 실행이 B-CASH-BASE(25)를 사용한 fixture 오류는 실제30의 B-CASH-CORRECTED 원문으로 교정했습니다. schema RED, SQL 함수/statement 분리 실패, 중간 기대 fixture와 타입/계층 실패 로그는 native에 보존합니다. 최종 품질 결과와 정확한 bytes/hash는 verification.json/source-manifest.json/native-manifest.json에 기록합니다.

이 체크포인트는 서버/API/SQL/메모리 DB의 국소 검증입니다. 최신 화면의 반사실 선택 연결, 전체55/180 최종 판정, 전체 coverage/build/browser, 실제 PostgreSQL 독립 세션, 고객/운영 연결은 별도입니다. UI build/browser 우선권을 유지하여 대용량 명령을 병렬 실행하지 않았습니다. 기존 UI 수용 상태를 자동으로 PASS로 변경하지 않았습니다.
