# 공유자원 native TC 통합 결과

2026-10-09 Windows 로컬 통합입니다. 원 leaf c9f5c3e035426b38d84dba1f7aa69914d8d2a691은 fe9dc2e3으로 수신했습니다. 이 보고서는 그 이후 공통 저장·SQL·TC 권한·composition·Next 연결 증거를 기록합니다.

정식0049에서 boundary의 allocationPolicyRevisionId에 조직·모드 복합 FK를 추가했습니다. 기존 policy-null/shared_pool 거부 조건은 고정 정책·pool·원천 비용 사건·수신 service 개정·기간·통화·인식 기준·포함 관계 검증으로 교체했습니다. 쓰기와 strict 복원에서 같은 DB transaction의 typed reader가 비용행을 재생성해 전체 payload/hash를 대사합니다. SQL도 원금·서비스 몫·이벤트·고정 policy/pool/수신자·scope·금액·태그를 대사하며 기존 FX/evidence/unit-charge/projection guard를 유지합니다. 162개 table이며 신규 table은 없습니다.

원 leaf는 고정 ID를 태그에 담았습니다. 통합에서는 allocationHash/poolHash/모든 수신 service ID·hash manifest hash도 `shared-resource-chain/v1` 태그에 고정했습니다. 이 태그는 비용행 payloadHash와 기존 TC inputManifest의 비용행 hash에 포함됩니다. 금액이 같아도 고정 원천 hash가 바뀌면 strict 복원이 거부합니다. TC 엔진·과거 artifact·Input7/Result3 형식을 수정하지 않았습니다.

POST `/api/organizations/:organizationId/enterprise/shared-resource-ledgers/preview`는 읽기 전용입니다. POST 같은 base 경로는 `{dataMode,allocationRevisionId,boundaryRevisionId,previewFingerprint}`를 받고 멱등·같은 tx 감사로 원장을 저장합니다. GET `/:ledgerRevisionId?dataMode=demo`는 고정 원장을 재조회합니다. 클라이언트 금액/가중치/원문/사건은 받지 않습니다. composition과 Next thin export 3개를 등록했습니다. 기존 tca feature flag를 사용하며 기본값은 비활성입니다.

200만원 원금 중 선택 업무 120만원만 native TC에 들어갑니다. 다른 업무 60만원과 미배분 20만원은 고정 대사 결과로 유지합니다. 같은 원금은 조직 helper에서 한 번만 합산하며 기존 조직 화면 전체 연결로 확대하지 않습니다. 현금 관점에 지급일이 없으면 cashDate:null과 native TC unknown을 유지합니다. 배부액 감소를 실현 절감·기술 SLO·지급·승인으로 표시하지 않습니다.

Generic TC read/preview/freeze/export와 원장 read/fresh read, transitive support source, 고객 검토 dispatcher, 반사실 source replay에 같은 고정 원천의 현재 역할 교집합을 연결했습니다. 저장된 TC repository의 직접 신규 insert도 현재 source 역할을 다시 확인합니다. 과거 strict 복원에는 신규 process 권리를 소급 요구하지 않습니다. 현재 leaf 원천은 합성/user_assumption 선언 가정이며 기존 contract.read 정책에 따라 활성 viewer가 이 가정을 읽을 수 있습니다. viewer의 신규 freeze/replay는 거부하고 membership 회수 뒤 조회/CSV는 NOT_FOUND로 차단합니다. 조직 invoice/공개 source의 E02 association은 아직 없으므로 해당 원천을 actual로 승격하지 않고 fail closed 합니다.

정식 memory PGlite의 native9시험은 서비스 몫만 TC 저장/CSV, 원금·미배분·고정 hash 보존, 멱등/409, 자기일치 금액 위조 SQL/저장소 거부, 역할·membership 회수, 암호화 strict 정상 복원, 지급일 없는 cash unknown, 실제 tx 감사 실패 전체 rollback, 같은 원금의 자기일치 poolHash 손상 백업 거부, 실제 Next export→실제 composition→DB 경로를 포함합니다. 실제 인증만 합성 actor로 주입했고 route factory/DB/UoW는 대체하지 않았습니다. 기존 leaf50과 합쳐 6파일59시험이 통과했습니다.

관련8파일63개 고유 회귀 중 최초62개는 통과했고, 지원료 시험의 구형149table 상수가 최신162table과 달라 1개가 실패했습니다. 기대값을 숫자162로 바꾸는 대신 실제 최신 journal snapshot의 전체 table 이름을 대사하도록 보강하여 해당 파일 전체를 재검증했습니다. native 실패 원본을 보존합니다. viewer가 선언 가정을 읽을 수 있다는 기존 권한 계약과 allocation identity의 고정 pool source 계약을 잘못 가정한 중간 시험도 원본을 보존합니다.

타입/소유 lint0/format/arch/정식0049·162table db/static 및 고정 엔진 artifact 결과는 verification.json에 기록했습니다. source/native manifest는 커밋 Git bytes와 대사합니다. 원래 사용자 output과 다른 worktree/process/DB는 변경하지 않았습니다. 이 결과는 로컬 합성·메모리 SQL 국소 검증이며 브라우저 공유자원 선택, 실제 PG 두 세션 경합, 실고객·운영, 전체180 판정과 최신 전체 gate는 별도입니다.
