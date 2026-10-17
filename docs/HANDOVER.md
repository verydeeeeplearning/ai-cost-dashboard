# AI Cost Dashboard 작업 인수인계

**2026-10-17 main 운영 배포 지시:** 사용자가 추가 검사를 중단하고 main 원격 반영·운영 배포를 지시했습니다. P05의 E2E 286건은 통과했고 나머지 94건·전체 coverage 재실행·플랫폼과 최종 공통 검증은 미완료입니다. 구현 반영과 품질 완료를 구분하며 [배포 기록](operations/reference-data-pipeline-p05-20261017/release-20261017.md)을 따릅니다. 환경 설정과 실제 고객 연결은 변경하지 않습니다. 아래의 운영 배포 보류 문구는 각 시점의 기록입니다.

**2026-10-17 다른 PC 작업 인계:** 사용자가 원격 push를 승인했습니다. `codex/windows-enterprise-integration` 브랜치와 [새 PC 재개 안내](handoff/20261017-other-pc.md)를 기준으로 이어갑니다. 공개 자료 파이프라인 P05와 고객 시연 공통 품질 검증은 미완료이며 운영 반영·환경 변경·별도 배포·고객 연결은 계속 보류합니다. 아래 기록의 미커밋·push 미실행 표기는 당시 상태입니다.

**2026-10-17 고객 시연 검증 확정:** 60개 사례의 화면·정상 API·CSV와 독립 수치 대사, 12개 대표 조작을 확인했습니다. 전체 84개 기준은 로컬 확인 완료 79개·미완료 5개이며 28개 작업은 25개 확인 완료·3개 미완료입니다. 미완료는 CDA-064·065·074·075·076(간헐 CSV 통신, GET 감사 쓰기, 성능, 최종 버전 5세션 부하, 공통 품질)입니다. 실제 고객·Clerk/운영 PG·외부 배포·실모델은 미검증이고 push·태그·운영 DB 이행은 하지 않았습니다. [검증 보고서](operations/customer-presentation-scenarios/verification-20261016/verification-report.md), [84개 기준표](operations/customer-presentation-scenarios/verification-20261016/acceptance-review.md), [남은 문제](operations/customer-presentation-scenarios/verification-20261016/remaining-issues.md), [실행 안내](operations/customer-presentation-scenarios/verification-20261016/execution-guide.md)를 먼저 확인합니다. 실제 구현은 통합 worktree이며 source-checkpoint-26과 최종 생산 build12를 사용합니다. 아래 기록은 각 시점의 이력입니다.

**2026-10-11 투자 승인·현금 검토·실행 증거:** GPT-6.1 Sol 병렬 작업으로 DWI-30의 양수 승인·예산 SQL/HTTP 경로, DWI-31의 고정 D03 화면과 G06 지급 일정, DWI-32의 실행 계획·불변 적용 증거 API를 연결했습니다. 관련 회귀 25개 파일·117건과 타입·lint·format·계층·정적·DB 스키마 검사를 통과했습니다. [최신 통합 기록](operations/enterprise-decision-workflow/implementation-20261010/approval-review-execution-20261011/README.md)을 먼저 읽습니다. 48 DWI는 verified_local 7개/implemented_local 2개/in_progress 25개/planned 14개이며 기존 55/180 범위를 유지합니다. 승인 명령 UI·초기/자본 지급 분류·자동 실행 feed·D04와 전체 검증은 남았습니다. 8GiB·고객 연결 보류를 유지했고 push·운영 반영은 하지 않았습니다.

**2026-10-11 검토 요청·투자 조합 구현 재개:** 사용자의 재개 지시로 DWI-28의 고정 검토 요청과 DWI-36의 저장 투자 조합 조회·화면·API·페이지를 연결했습니다. 25개 파일·106건 회귀와 타입·계층·정적 검사, 합성 SQL/HTTP·React 브라우저에서 저장·충돌·권리 회수·링크 복원을 확인했습니다. [최신 통합 기록](operations/enterprise-decision-workflow/implementation-20261010/review-portfolio-20261011/README.md)을 먼저 읽습니다. 48 DWI는 verified_local 7개/implemented_local 2개/in_progress 23개/planned 16개입니다. 기존 55개 작업/180개 기준, 8GiB 상한과 고객 연결 보류를 유지합니다. 전체 빌드·실제 Next/Clerk·운영 검증은 남았으며 push·배포는 하지 않았습니다. 아래 중단 기록은 재개 전 상태입니다.

**2026-10-11 사용자 요청으로 구현 중단:** 마지막 검증 완료 커밋은 `e859ab53`입니다. 이후 검토 요청(DWI-28)·투자 조합 조회와 화면(DWI-36)의 소스·시험 25개는 미커밋 상태로 보존했습니다. 마지막 전체 타입 검사 오류 2건, 페이지·API 연결과 통합 검증이 남았습니다. [최신 중단 인수인계](handoff/20261011-pause/README.md)에 파일·해시·시험 결과·재개 순서를 기록했습니다. 이번 문서 작성은 구현 재개 승인이 아닙니다. 병렬 세션과 진행 중 시험은 중지했으며 기존 사용자 서버·자료·8GiB 상한을 유지합니다. 아래 통과 기록은 각 커밋의 범위에 한정합니다.

**2026-10-11 담당 작업·검토 홈·투자 원가 연결:** 담당·기한·보류·상태 관리와 고정 안건의 비용 추이를 검토 홈에 연결했습니다. portfolio v1을 보관하고 v2에 workflow/TCA 원가와 현재 권리 검사를 연결했습니다. [통합 기록](operations/enterprise-decision-workflow/implementation-20261010/work-home-20261011/README.md)의 최종 증거와 남은 항목을 따릅니다. 전체 현황·자동 변화 소비자·G08/G09·전체 승인 여정과 최종 검증은 남았습니다. 48 DWI는 verified_local 7개/implemented_local 1개/in_progress 22개/planned 18개이며 기존 55/180 범위는 유지합니다. 실제 고객·운영 DB·push·배포는 하지 않습니다. 앞으로도 병렬 작업은 GPT-6.1 Sol을 사용합니다.

**2026-10-11 공개 임금 선택·결정 화면·신호 저장:** 공개 임금의 후보 조회·명시 선택과 고정 근거 재조회, D02 선택·보류·기각 화면, workflow 보고 조회와 변화 신호의 저장 명령을 연결했습니다. [통합 기록](operations/enterprise-decision-workflow/implementation-20261010/decision-actions-20261011/README.md)의 최종 증거를 따릅니다. 다중 역할·거시, 신호 목록·담당·우선순위, 투자 조합의 workflow 원가 소비와 전체 검증은 남았습니다. 실제 고객·운영 반영은 하지 않으며 전체 48 DWI·기존 55/180 범위를 유지합니다. 병렬 작업 모델은 GPT-6.1 Sol입니다.

**2026-10-11 공개 임금·고정 검토·결정 기록:** 공개 임금을 명시 채택한 모델2에서 확인된 임금 부분과 미확인 사용자 부담을 원장·TCA·후속 평가로 연결했습니다. 기존 운영 단가와 고정 결과는 보존합니다. D03 미리보기·충돌 처리와 workflow 결정 기록 지원도 추가했습니다. [통합 기록](operations/enterprise-decision-workflow/implementation-20261010/labor-review-20261011/README.md)을 따릅니다. 신호 정책의 실제 저장·화면, 임금 선택 화면·다중 역할, 보고 경로와 전체 검증은 남아 있습니다. CUA 브라우저 연결 부재로 실화면 검증은 미완료이며 운영 반영은 하지 않았습니다. 전체 48 DWI·기존 55/180 범위와 GPT-6.1 Sol 병렬 작업을 유지합니다.

**2026-10-11 공식 공개 자료 연결:** 고용노동부 임금·근로시간을 실제 출처 등록·현재 권리·공통 계산 입력에 연결했습니다. AWS GPU 가격과 한전 요금 자료도 고정 등록부에 수록했으며 효력·사용권·적용 조건 미확인은 계산 차단으로 보존했습니다. 역할별 임금·안건 모델 적용, GPU·국내 요금의 완전한 계산 연결과 거시·전체 검증은 남아 있습니다. [통합 기록](operations/enterprise-decision-workflow/implementation-20261010/public-sources-20261011/README.md)을 따르며 48 DWI와 기존 55개 작업/180개 기준의 상태를 유지합니다. 실제 고객 연결·운영 DB·push·배포는 하지 않았습니다. 병렬 작업 모델은 GPT-6.1 Sol입니다.

**2026-10-11 모델 대안의 native 원장·후속 평가 연결:** 고정 모델 대안의 부분 원장·TCA를 새 E1에 저장하고 E0의 기준안·품질·G05 모델을 보존했습니다. 금액 재입력 없이 검토·저장·재조회하며 미분류 고정비와 비교 제한을 표시합니다. [통합 기록](operations/enterprise-decision-workflow/implementation-20261010/native-model-20261011/README.md)과 result.json의 최종 시험·브라우저·소스 해시를 따릅니다. 0068은 격리 DB에만 적용했습니다. 전체 48 DWI와 기존 55개 작업/180개 기준을 유지하며 verified_local 7개/implemented_local 1개/in_progress 15개/planned 25개입니다. 공식 GPU·국내 전력·임금·거시 자료의 발행/소비, 다른 모델/품질과 나머지 화면·자동 갱신·전체 검증은 남아 있습니다. 실제 고객 연결·운영 DB/환경·push·배포는 하지 않았으며 8GiB·기존 자료·사용자 서버를 보존합니다. 병렬 작업은 GPT-6.1 Sol입니다.

**2026-10-11 품질 그래프·분석 소비자 연결:** G04의 정책 저장·철회·정량 품질·그래프/표/상세와 제한된 분석 작업 소비자를 연결했습니다. 고정 모델의 native 비용 분해·정합성·현재 권리 기반도 추가했지만 v4 원장 SQL 저장·후속 평가는 남아 있습니다. [통합 기록](operations/enterprise-decision-workflow/implementation-20261010/quality-20261011/README.md)과 result.json의 최종 시험·브라우저·소스 해시를 따릅니다. 48 DWI와 기존 55개 작업/180개 기준을 유지하며 verified_local 7개/implemented_local 1개/in_progress 15개/planned 25개입니다. 실제 Next·Clerk·모바일·전체 빌드·운영 검증은 미완료입니다. 0067은 격리 DB에만 적용했고 고객 연결·push·배포는 하지 않았습니다. 8GiB·사용자 서버·기존 자료를 보존하며 병렬 작업은 GPT-6.1 Sol을 사용합니다.

**2026-10-11 공개 가격·고정 운영 모델 연결:** 공식 API·FX와 합성 운영 개정을 불변 모델로 고정해 G05 작업·결과·D02에 연결했습니다. 기준안의 정량 품질 reader도 검증했으며 제품 G04의 정책 등록·자동 연결은 남았습니다. [통합 기록](operations/enterprise-decision-workflow/implementation-20261010/planning-20261011/README.md)의 result.json에 최종 명령·시험·소스 해시와 브라우저 경계를 기록합니다. 기존 48 DWI·55개 작업/180개 기준·8GiB·사용자 서버를 유지합니다. 전체 TCA·나머지 공개 자료·자율 소비자·실제 PG·Next/Clerk·모바일·전체 품질은 미완료이며, 원장 상태는 verified_local 7개/implemented_local 1개/in_progress 15개/planned 25개입니다. 0066은 격리 DB에만 적용했고 고객 연결·push·배포는 하지 않았습니다. 병렬 세션은 GPT-6.1 Sol입니다.

**2026-10-11 고정 분석 저장·화면 연결:** G01/G02 고정 원천 조회→작업 저장→계산→결과 복원과 화면을 연결했습니다. 27개 파일·172개 시험, 전체 타입·변경 lint/format·계층·DB·엔진 아티팩트·정적 경로 검사가 통과했습니다. 합성 실제 HTTP/PGlite 브라우저에서 1,232만 원의 부분 비용과 비교 평가 선택·새로고침 저장 증가 없음·390px 화면을 확인했습니다. G05 실제 모델, 정량 품질·공개 추정·다른 대안 자동 계산, 자율 작업 소비자·실제 PostgreSQL 경쟁, 실제 Next·Clerk·전체 품질·운영 검증은 남았습니다. 상태는 verified_local 7개, implemented_local 1개, in_progress 15개, planned 25개입니다. [통합 증거](operations/enterprise-decision-workflow/implementation-20261010/jobs-20261011/result.json)를 따릅니다. 병렬 세션은 GPT-6.1 Sol을 사용하며 원래55/180·8GiB·사용자 서버·기존 자료를 보존했습니다. 0065는 격리 DB에만 적용했고 push·배포·고객 연결은 하지 않았습니다.

**2026-10-11 대사·분석 기반 연결:** 부분 청구 대사를 native 비용·TCA·자동 안건 평가에 연결하고, D02에 고정 평가 원천의 현재 수집 시각을 표시했습니다. G01/G02 비용 변화와 G05 증설·복수 교차의 계산 기반 및 실제 소스 아티팩트를 추가했습니다. 통합38개 파일·304개 시험과 추가 SQL 경계2개, 타입·변경 lint/format·계층·DB·아티팩트 검사가 통과했습니다. 합성 실제 HTTP/PGlite 브라우저에서 대사 후1,232만 원과 저장·재조회를 확인했습니다. G01/G02/G05 서버·저장·화면 연결, 정량 품질·공개 추정·다른 대안 자동 계산, 실제 Next·Clerk와 전체 품질·운영 검증은 남았습니다. 상태는 verified_local 7개, implemented_local 1개, in_progress 14개, planned 26개입니다. [통합 증거](operations/enterprise-decision-workflow/implementation-20261010/analysis-20261011/result.json)를 따릅니다. 0064는 격리 DB 시험에만 적용했습니다. 원래55/180·8GiB·사용자 서버와 기존 자료를 보존하며 고객 연결·운영 push는 하지 않았습니다.

**2026-10-11 D02 화면·입력 고정 통합:** 전체 입력 고정·제외 자료의 파생값 권한·실제 청구 수량 대사·D02 조회와 첫 그래프 화면을 연결했습니다. 통합 30개 파일·255개 시험과 타입·변경 lint/format·계층·아티팩트 검사를 통과했습니다. G01·G02·G05, 정량 품질·공개 추정·다른 대안 자동 계산과 전체 통합 검증은 남아 있습니다. 상태는 verified_local 7개, implemented_local 1개, in_progress 12개, planned 28개입니다. [화면 범위](operations/enterprise-decision-workflow/implementation-20261010/DWI-23-screen.md)와 [통합 증거](operations/enterprise-decision-workflow/implementation-20261010/workspace-20261011/result.json)를 따릅니다. 브라우저는 실제 HTTP·격리 PGlite를 연결한 React 도구에서 확인했으며 실제 Next·Clerk 검증과 구분합니다. 새 병렬 세션은 GPT-6.1 Sol을 사용합니다. 8GiB 상한·기존 자료·사용자 서버·고객 연결 보류를 유지하며 운영 반영은 하지 않았습니다.

**2026-10-11 GPT-6.1 Sol 병렬 통합:** 정정 영향 조회·부분 청구 대사·고정 평가 그래프 API와 서비스 기준안의 자동 원장→TCA→안건 평가를 연결했습니다. 통합 110개 시험과 정적·아티팩트 검사가 통과했습니다. 청구 수량 범위 저장·전체 입력 manifest·공개 추정 연결·다른 대안 자동 계산·정량 품질/추정 범위·화면·전체 검증은 남아 있습니다. 상태는 verified_local 7개, implemented_local 1개, in_progress 10개, planned 30개입니다. [통합 증거](operations/enterprise-decision-workflow/implementation-20261010/parallel-20261011/result.json)를 따릅니다. 새 병렬 세션은 `gpt-6.1-sol`을 지정하며 실제 고객 연결·운영 반영·기존 자료·시연 서버·8GiB 상한을 보존합니다.

**2026-10-11 병렬 구현과 자동 비용 저장:** 독립 작업을 병렬로 진행해 DWI-10 자동 tick·로컬 호출기(37개 시험), DWI-11 고정 공개 입력 조회(50개), DWI-16 자동 원천→비용 원장 저장→기존 TCA 소비(115개 통합 회귀)를 연결했습니다. [최신 비용 계약](operations/enterprise-decision-workflow/implementation-20261010/DWI-16-costs.md)과 [실행 기록](operations/enterprise-decision-workflow/implementation-20261010/README.md)을 따릅니다. 0062는 격리 PGlite에만 적용했고 기존 엔진 5aca/735는 보관했습니다. 상태는 7개 verified_local, 1개 implemented_local, 8개 in_progress, 32개 planned입니다. 전체 manifest/영향 추적·실제 공개 출처/권리·자동 안건 평가·나머지 비용·그래프/화면·전체 검증은 남았습니다. **이후 독립 작업은 파일 소유권을 나눠 병렬로 진행하고, 새 병렬 세션의 모델은 사용자 요청에 따라 `gpt-6.1-sol`로 지정합니다.** 기존 자료·시연 서버·8GiB 상한·운영 환경을 보존합니다.

**2026-10-11 서비스 원천 자동 조회:** `d675c0f7`의 고정 평가 저장에 서비스·기간 기반 원천 조회를 추가했습니다. 현재 매핑·정정 이력·고정 근거·현재 권한으로 확인된 청구 부분합을 반환합니다. 신규 14개 포함 58개 시험과 정적 검사는 [현재 입력 계약](operations/enterprise-decision-workflow/implementation-20261010/DWI-16-inputs.md)을 따릅니다. 조회 결과의 원장/TCA 자동 저장과 공개 입력 연결, 나머지 비용 기준·설계 oracle·그래프·검토/승인/성과 추적은 남아 있습니다. 상태는 7개 verified_local, 1개 implemented_local, 8개 in_progress, 32개 planned입니다. 전체 목표·기존 자료·시연 서버·운영 환경을 보존했습니다.

**2026-10-10 공통 평가 고정 저장:** `3bc323d4`의 비교 미리보기에 고정 저장·조회·원천 연결·현재 권리·정확 엔진 재현을 추가했습니다. 124개 시험과 정적/DB/아티팩트 검사 증거는 [최신 저장 계약](operations/enterprise-decision-workflow/implementation-20261010/DWI-16-storage.md)을 따릅니다. 기존 가격 코드 재사용 뒤의 TCA/계획 투영 원본 불일치는 a906/b93 원본을 보관한 뒤 현행 식별자를 갱신했습니다. 0061은 격리 PGlite에만 적용했습니다. 자동 사실/매핑/공개 입력 조립·나머지 인식 기준·설계 oracle·선택/승인/보고·화면은 남아 있습니다. 상태는 7개 verified_local, 1개 implemented_local, 8개 in_progress, 32개 planned입니다. 기존 자료·시연 서버·운영 환경을 보존하고 전체 목표를 유지합니다.

**2026-10-10 저장 TCA 기반 공통 비교:** DWI-15를 `433a0633`에 커밋한 뒤 DWI-16의 실제 저장 TCA·현재 처리 권리·안건 비교 HTTP를 연결했습니다. 현금/기간 원가를 구분하고 누락·품질·비용 범위·분모 차이의 전체 순위를 제한합니다. 신규 17개 포함 48개 시험과 정적 검사 증거는 [현재 계약](operations/enterprise-decision-workflow/implementation-20261010/DWI-16-evaluation.md)을 따릅니다. 새 공통 평가 저장과 사실/매핑/공개 입력 자동 조립, 나머지 인식 기준·36개월 설계 oracle·화면은 남아 있습니다. 상태는 7개 verified_local, 1개 implemented_local, 8개 in_progress, 32개 planned입니다. 다음 작업은 DWI-16의 자동 입력·고정 저장 연결입니다. 기존 평가·자료·시연 서버·운영 환경을 보존했습니다.

**2026-10-10 추정 범위·확인 우선순위:** DWI-14를 `4416985f`에 커밋한 뒤 DWI-15의 범위·허용 조합·우위 전환·단일/공동 변수와 확인 우선순위를 구현했습니다. 기존 운영 엔진의 수요/FX 지점을 재계산하고 고정 입력·정책·지점 hash를 검증합니다. 신규 19개 포함 67개 시험과 정적 검사 증거는 [현재 계약](operations/enterprise-decision-workflow/implementation-20261010/DWI-15-estimation.md)을 따릅니다. 분석은 정의한 지점의 조건부 비용이며 구매 추천·전체 준비 상태가 아닙니다. 전체 비용 엔진·현재 접근·안건 저장·다른 축·화면은 남아 있습니다. 상태는 7개 verified_local, 1개 implemented_local, 7개 in_progress, 33개 planned입니다. 다음은 DWI-16 공통 평가·비교 범위·고정 입력 연결입니다. 전체 목표와 기존 자료·시연 서버·운영 환경 보존을 유지합니다.

**2026-10-10 임금·FX·거시 가정과 비용 연결:** DWI-13을 `167a9748`에 커밋한 뒤 DWI-14의 시간 원가·원통화 환산·거시 기준과 고정 비용 문서를 구현했습니다. Main의 고정 FX reader·환산·유리수·할인 계산을 재사용하고 DWI-12/13 공급·전력 문서를 검증해 인건비와 연결합니다. 신규 27개를 포함한 81개 시험과 정적 검사 증거는 [현재 계약](operations/enterprise-decision-workflow/implementation-20261010/DWI-14-labor-fx.md)을 따릅니다. 공식 임금/거시 자료 발행·현재 사용권과 안건 저장·화면 소비는 남아 있습니다. DWI-14는 in_progress이며 상태는 7개 verified_local, 1개 implemented_local, 6개 in_progress, 34개 planned입니다. 다음은 DWI-15 추정 범위·확인 우선순위와 DWI-16 고정 평가입니다. 전체 목표와 기존 자료·시연 서버·운영 환경 보존을 유지합니다.

**2026-10-10 국내 전력 계산·공급 경계 연결:** DWI-12를 `669c13ac`에 커밋한 뒤 DWI-13의 시간대·효력일 구간 계산, 기본요금/배부, PUE·포함 전력 중복 방지와 고정 계산 문서를 구현했습니다. DWI-12의 문서 hash·기간을 확인하고 전력 포함 조건을 소비합니다. 신규 20개를 포함한 51개 시험과 정적 검사 증거는 [현재 계약](operations/enterprise-decision-workflow/implementation-20261010/DWI-13-electricity.md)을 따릅니다. 공식 2026년 개편 공지는 확인했지만 실제 요금표 고정·발행·현재 권리와 안건/화면 소비는 남아 있습니다. DWI-13은 in_progress이며 상태는 7개 verified_local, 1개 implemented_local, 5개 in_progress, 35개 planned입니다. 다음은 DWI-14 임금·환율·거시 가정입니다. 전체 목표와 기존 자료·시연 서버·운영 환경 보존을 유지합니다.

**2026-10-10 GPU·API 원문 단위 계산:** DWI-11을 `e74bf949`에 커밋한 뒤 DWI-12의 공급 사용료 계산·조건 비교·고정 계산 문서를 구현했습니다. Main 가격 선택·단위 정규화·API 산식을 재사용했으며 신규 22개를 포함한 219개 회귀와 타입 검사가 통과했습니다. [구현 계약·범위·남은 연결](operations/enterprise-decision-workflow/implementation-20261010/DWI-12-unit-cost.md)을 따릅니다. 이 문서 생성기는 현재 권리 확인·안건 저장을 수행하지 않으며 DWI-11·16에서 연결해야 합니다. DWI-12는 in_progress이고 전체 상태는 7개 verified_local, 1개 implemented_local, 4개 in_progress, 36개 planned입니다. 다음은 국내 전기요금·임금·FX·추정·고정 평가이며 첫 화면 목표 DWI-23과 전체 48개 목표를 유지합니다. 기존 자료·시연 서버와 운영 환경은 보존했습니다.

**2026-10-10 공개 자료 등록부·적용 조건 검사:** DWI-10 HTTP를 `1c2c66ac`에 커밋한 뒤 DWI-11의 8종 자료 목록·기존 고정 자료 3종 조회·현재 이용권·읽기 전용 HTTP를 연결했습니다. 신규 21개를 포함한 64개 시험과 타입·변경 lint/format·계층 검사가 통과했습니다. [구현 범위와 남은 연결](operations/enterprise-decision-workflow/implementation-20261010/DWI-11-registry.md)을 따릅니다. 기존 고정 자료는 출처 개정·권리 연결이 없어 참고용이며 나머지 5종은 미확보입니다. 수치 정규화·신규 수집/발행·평가·새 화면은 아직 미완료입니다. DWI-11은 in_progress이며 전체 48개 중 7개 verified_local, 1개 implemented_local, 3개 in_progress, 37개 planned입니다. 다음은 DWI-12~15 계산 입력과 DWI-16 고정 평가를 거쳐 DWI-23의 첫 그래프 화면을 연결합니다. 기존 자료·시연 서버·운영 미반영 경계를 유지합니다.

**2026-10-10 합성 갱신 HTTP·재개 연결:** DWI-10의 실행 요청 저장, 120초 lease·세대·3회 시도, 재개와 읽기 전용 상태 조회를 서버 구성·Next wrapper 4개에 연결했습니다. 신규 HTTP/SQL12개·Date 반환형2개를 포함한69개 회귀와 타입·변경 lint/format·계층·DB 정합성이 통과했습니다. [HTTP 계약·현재 범위](operations/enterprise-decision-workflow/implementation-20261010/DWI-10-http.md)를 따릅니다.0060은 격리 PGlite에만 적용했고 총176개 테이블입니다. writer의 기본값은 비활성이며 실제 환경을 변경하지 않았습니다. 주기 호출·새 평가·D02/D01·실제 PG/브라우저 연결이 남아 DWI-10은 in_progress입니다. 전체48개 목표와 기존 자료·사용자 시연 서버 보존을 유지합니다.

**2026-10-10 자동 갱신 서비스·자료 상태 구현:** DWI-09를 `fb1e202a`에, 상세 계획 보완을 `c4c978b7`에 커밋했습니다. 이어 DWI-10의 합성 갱신 서비스·원천별 주기/재시도·읽기 전용 상태와 요청 경계 저장을 구현했습니다. 신규 SQL 12개를 포함한 53개 회귀, 타입·변경 lint/format·계층·DB 정합성이 통과했습니다. 빈 수집 성공과 실제 자료 기준일을 구분하고 자료 종류별 지연을 반환합니다. [구현 계약과 다음 연결](operations/enterprise-decision-workflow/implementation-20261010/DWI-10-synchronization.md)을 따릅니다.0059는 격리 PGlite에만 적용했으며 DWI-10은 실행기·HTTP·새 평가·화면 연결이 남아 in_progress입니다. 전체 목표와 실제 고객 연결 보류·운영 미반영·기존 시연 서버/자료 보존을 유지합니다.

**2026-10-10 원천 업무 매핑·배부 구현:** DWI-09의 유효기간별 외부 업무 키 매핑과 배부·미배부, 고정 개정 재현을 구현했습니다. 새 도메인10개·SQL11개를 포함한75개 회귀와 타입·변경 lint/format·계층·DB 정합성이 통과했습니다. [매핑 계약](operations/enterprise-decision-workflow/implementation-20261010/DWI-09-contract.md)과 [실행 기록](operations/enterprise-decision-workflow/implementation-20261010/README.md)을 따릅니다.0058은 로컬 시험에만 적용했습니다. 다음은 DWI-10 자동 갱신과 DWI-11~15 공개 추정이며, DWI-16의 고정 평가 입력으로 DWI-08 영향 추적을 연결합니다. 전체7개 작업이 verified_local이고 실제 고객 연결·운영 반영·전체 제품 검증은 남아 있습니다.

**2026-10-10 정정 사슬 조회 구현:** DWI-08의 현재 원천 개정 판정과 SQL 조회를 구현했습니다. 명시적 정정·취소, 원본 미도착, 분기·순환·연결 없는 개정, 현재 자료 권한과 조회 한도를 구분합니다. [구현 범위와 남은 연결](operations/enterprise-decision-workflow/implementation-20261010/DWI-08-lineage.md)을 따릅니다. DWI-08 전체는 in_progress이며, 영향 안건·신호·평가/승인 불변 검증에는 DWI-09·16의 고정 입력 참조가 필요합니다. 다음은 DWI-09 매핑·배부입니다.0057은 조회 인덱스 추가이며 운영에는 적용하지 않았습니다. 전체 목표·고객 연결 보류·사용자 시연 자료 보존을 유지합니다.

**2026-10-10 증분 수집·재전송 저장 구현:** DWI-07의 원천 사실·처리 결과·수집 위치와 감사 기록을 같은 transaction에 연결했습니다. 격리 PGlite의 수집 SQL24개를 포함한74개 시험, 타입·변경 lint/format·계층·DB 정합성 검사를 통과했습니다. [수집 저장 계약](operations/enterprise-decision-workflow/implementation-20261010/DWI-07-contract.md)과 [실행 기록](operations/enterprise-decision-workflow/implementation-20261010/README.md)을 따릅니다.0056은 로컬 시험에만 적용했으며 원천 수집과 경제 원장 반영을 구분합니다. 다음은 DWI-08 정정·영향 추적과 DWI-09 매핑·배부입니다. DWI-06은 SQL 증거를 추가했지만 화면/CSV가 남아 implemented_local입니다. 나머지41개 작업·제품 통합 검증은 미완료이며 고객 연결·운영 반영은 보류입니다.

**2026-10-10 구현계획 상세화:** 사용자 요청에 따라 [48개 작업 계획](plans/PLAN_enterprise-decision-workflow-implementation.md)에 [개발 착수 순서·기능별 인계 기준](plans/enterprise-decision-workflow/07-development-sequence-and-handoff.md)을 추가했습니다. DWI-07의 수집 저장 세부 순서, 필요한 선행 산출물, 6개 화면·10개 그래프의 인계, 최소 연동·공개 추정·Main 재사용·legacy 제거 조건을 구체화했습니다. 확인 HEAD는 `5685b6c0`이며 기존 원장 상태와 미커밋 제품 초안을 보존했습니다. 이번 요청의 변경은 문서이며 제품 코드·DB·배포·시연 서버를 변경하지 않았습니다.

**2026-10-10 최소 연동·합성 원천 구현:** DWI-05 프로필·정규화 포트와 DWI-06 합성 공급기를 구현했습니다. 관련68개 시험·타입·변경 lint/format·계층 검사를 통과했습니다. [실행 기록](operations/enterprise-decision-workflow/implementation-20261010/README.md)을 따릅니다. DWI-05는 verified_local이고 DWI-06은 실제 SQL 수집/CSV 검증이 남은 implemented_local입니다. 다음은 DWI-07 증분 수집·재전송이며 생성기 계약·단위 검증을 기준으로 착수합니다. 실제 고객 연결·운영 변경은 없고 기존 시연 서버와 자료를 유지합니다.

**2026-10-10 의사결정 저장·UoW 구현:** DWI-04의 작업·검토·실행·분석 typed 개정 저장과 기존 UoW 연결,0055 추가형 migration을 구현했습니다. 관련71개 시험·타입·변경 lint/format·DB 정합성·계층 검사를 통과했습니다. [저장 계약](operations/enterprise-decision-workflow/implementation-20261010/DWI-04-contract.md)과 [실행 원장](plans/enterprise-decision-workflow/execution-ledger.csv)을 확인합니다. 기존0000~0054와 이전 journal 항목을 보존했고 운영 DB는 적용하지 않았습니다. 다음은 DWI-05~07 최소 자동 연동·합성 자료·증분 수집이며, 전체44개 작업과 실제 SQL 운영 환경·브라우저·전체 품질은 계속 남아 있습니다.

**2026-10-10 의사결정 계획 구현 착수:** 사용자 지시로 DWI-01 기준선, DWI-02 공통 화면 DTO·값/비교 변환, DWI-03 현재 권한과 파생값 반환 경계를 구현했습니다. 신규41개와 기존63개를 합친104개 시험, 전체 타입·변경 lint/format·계층 검사를 통과했습니다. [실행 기록](operations/enterprise-decision-workflow/implementation-20261010/README.md)을 따릅니다. 다음은 DWI-04 저장 책임과 UoW 및 DWI-05 최소 자동 연동입니다. 새 조회 API·화면 소비자·전체 품질·나머지45개 작업은 아직 미완료이며 기존 원장·시연 서버·고객 연결 보류를 유지합니다.

**2026-10-10 Enterprise 상세 구현계획:** [8개 단계·48개 작업 계획](plans/PLAN_enterprise-decision-workflow-implementation.md)을 작성했습니다. 상세 설계와 Main 재사용 commit `51567fc9`를 기준으로 최소 합성 자동 연동·공개 추정·네 화면·그래프·선택/승인·실행/성과를 연결합니다. 신규40개와 기존180개 기준의 연결표, 기존55개 작업의 후속 책임을 포함합니다. 이번 변경은 계획 작성이며 제품 코드·DB·운영 설정을 변경하지 않았습니다. 기존 coverage·P06·전체 검증의 미완료 상태와 고객 연결 보류는 유지합니다.

**2026-10-10 Main 공통 UI 재사용:** 사용자 지시에 따라 Enterprise의 별도 화면 틀·탭 제어·중복 표시와 스타일을 정리하고 Main AppShell·PlatformTabs·디자인 토큰을 재사용했습니다. [정리 결과](operations/enterprise-ai-economics/main-reuse-20261010/README.md)와 [계획](plans/PLAN_enterprise-main-reuse.md)을 확인합니다. 관련 회귀 297개·타입·변경 파일 lint/format·계층 검사는 통과했으며 브라우저는 컴포넌트 harness 범위입니다. 전체 Next E2E·빌드·coverage 완료를 뜻하지 않습니다. Main 계산 연결·고정 결과 재현·저장·권한 계약과 사용자 시연 서버를 유지합니다.

**2026-10-10 Enterprise 구현 재개:** 실제 작업 폴더는 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration`입니다. 사용자가 구현 재개와 시험 저장 상한 8GiB를 승인했습니다. 공급 가격·상품 조건·승인 한도·TC 복원 수정과 실제 브라우저 5개 여정, 격리 webpack 빌드 결과는 [재개 기록](operations/enterprise-ai-economics/resume-20261010/README.md)에 있습니다. 전체 시험은 8,245 PASS/실패 0/보류 48이지만 분기 커버리지 기준 미달입니다. P06 공급 입력→승인 연결과 11화면·55개 작업·180개 기준 최종 검증은 남아 있으며 운영 반영은 하지 않았습니다.

**2026-10-07 Enterprise 구현 실행계획 상세화**: 대표 시안 확인 뒤 사용자가 추천안 유지를 선택하고 아주 상세한 구현계획을 요청했습니다. [실행 자료 안내](plans/enterprise-ai-economics/README.md)에 실제 코드·DB·API 계약, E55 작업별 파일/반례/완료 증거, 11화면 구현, 검증·이행 문서와 실행 원장·180개 개별 기준 연결표를 추가했습니다. 기존 TC52와 선행116개·원본 TC90/EE90은 유지합니다. 계약 준비·국소 구현·통합 검증을 구분해 수집/발행·비교 UI/API의 순환 대기를 방지합니다. 조사 기준 HEAD는 1a2d908, 마지막 로컬 migration은0020이며 실제 착수 때 다시 확인합니다. 이번 작업은 계획 문서이고 제품 코드·DB·배포·구성 검토 receipt는 변경하지 않았습니다.

**2026-10-07 Enterprise 전체 화면 시안·구현계획 완료**: 사용자 요청으로 데스크톱 11개·모바일 11개·공통 상태 9개·출력물 1개를 작성하고 정적 독립 검토를 마쳤습니다. [전체 시안 PDF](design/enterprise-ai-economics/uiux-design/output/pdf/enterprise-screen-design-book.pdf)는 표지 포함 33페이지이며 [화면 명세](design/enterprise-ai-economics/uiux-design/SCREEN-CATALOG.md)와 [상세 구현계획](plans/PLAN_enterprise-ai-economics-implementation.md)을 연결했습니다. E01~E08의 하위 작업, 기존 TC52 연결표, TC90+EE90 수용 기준 연결표를 작성했습니다. 정적 이미지·문서의 완료이며 제품 코드·DB·브라우저·운영 반영은 미착수입니다. 코드 전 구성 요소 검토 상태는 UI README에 보존했고, 기존 사용자 방향 선택은 재사용합니다. 상업 계약의 신규 권한명은 기존 가격 카탈로그의 contract 행동과 충돌하지 않도록 commercial_contract.read/manage로 분리했습니다.

**2026-10-07 Enterprise UI/UX 설계 진행**: 사용자가 구현 계획보다 Design Autopilot을 사용하는 UI/UX 설계를 먼저 요청했습니다. 대표 과업은 **전사 투자·예산 배분**이며 [화면 구성안](design/enterprise-ai-economics/uiux-design/UX-BRIEF.md)과 **제약을 먼저 확인하는 배치**를 사용자가 선택했습니다. [설계 작업 자료](design/enterprise-ai-economics/uiux-design/README.md)에 제품 정보·11개 화면·8개 검사 시나리오 초안과 배치 후보 이미지 3개·방향 계약을 저장했습니다. 선택 이미지의 107개 영역과 글자 크기를 측정했습니다. 플러그인의 구성 요소 검토가 답변 없이 시간 만료로 닫혀 시안 코드는 작성하지 않았고, 제어기는 사용 보류로 종료했습니다. 재개 시 기존 선택을 재질문하지 않고 README의 보류 세션과 확정 방향을 재사용합니다. 제어기는 해당 하위 폴더의 실행 `20261007-005907-a15b`를 사용하고 저장소 루트의 이전 종료 실행과 구분합니다.

**2026-10-07 Enterprise 최종 제품 상세 설계**: 사용자 결정에 따라 단계별 순차 진행 대신 [최종 제품 통합 설계](design/DESIGN_enterprise-ai-economics.md)를 먼저 작성했습니다. 7개 상세 문서에서 12개 결정의 사용자 흐름, 지속 업무·안건·공유 자원·상업 계약·투자 모델, 계산·합성 사례, 화면·자료·API·권한·호환·검증을 정의했습니다. [로드맵](plans/ROADMAP_enterprise-ai-economics.md)의 R1~R5는 기능 범위이며 개발을 막는 순차 판매·실증 조건이 아닙니다. 기존 TC 52개 작업·90개 기준은 보존하고 기술 의존 관계로 연결합니다. 이번 범위는 문서이며 제품 코드·DB·배포는 변경하지 않았습니다.

**2026-10-07 판매 전 합성 시연 데이터 기준**: 사용자 요청으로 [시연 데이터 설계](design/DEMO_enterprise-ai-economics.md)를 작성하고 [로드맵](plans/ROADMAP_enterprise-ai-economics.md) 2절에 연결했습니다. 공개 기준정보와 합성 고객 자료를 구분하고, 한 업무의 사용량·호출·토큰·검수 공수를 연결한 기본·불리·미확인 조건과 R1~R5 확장을 정리했습니다. 숫자는 합성 가정이며 고객 효과·업계 대표성을 입증하지 않습니다. 데이터 파일·앱 연결·운영 반영은 미착수입니다.

**2026-10-07 Enterprise 고객 가치 검증 기준**: 사용자 요청으로 [로드맵](plans/ROADMAP_enterprise-ai-economics.md) 2절과 8절에 첫 고객 안건, 예비 견적 검토서, 최소 입력, 기존 Excel·공급자 계산기와의 비교 및 진행·보류·재선정 조건을 추가했습니다. [공개 데이터 조사](research/PUBLIC_DATA_enterprise-ai-economics.md) 8절은 첫 안건에 필요한 자료를 우선하고, 57개 출처군 전체 연결을 선행 조건으로 두지 않습니다. 실제 고객 인터뷰·효과·도입 의향은 아직 검증되지 않았습니다. 기존 TC1~TC7의 범위와 기술 착수는 유지하며 실제 고객 검증을 병행합니다.

**2026-10-07 공개 데이터 조사 반영**: [공개 데이터 조사](research/PUBLIC_DATA_enterprise-ai-economics.md)에 57개 출처군의 필드·접근·이용 조건·실제 확인 범위를 정리하고, [Enterprise 로드맵](plans/ROADMAP_enterprise-ai-economics.md) 5절과 9절에 단계별 활용·조직 자료·확보 순서를 연결했습니다. 모델·인프라 외 SaaS·지원·임금·전력·직무·평가·공시·공공 구매·거시 자료를 포함합니다. 직접 응답·첫 페이지·metadata·인증 API 명세를 구분하며, FRED 저장 조건 등 미해결 항목은 보류합니다. 신규 제품 커넥터·운영 수집·발행·계산 기본값은 변경하지 않았습니다.

**2026-10-06 Enterprise 제품 로드맵**: 사용자 요청에 따라 [Enterprise AI 경제성 의사결정 제품 로드맵](plans/ROADMAP_enterprise-ai-economics.md)을 현재 구현된 대시보드에서 출발하는 순서로 작성했습니다. 현재 제품 → TCA 기반 대안 비교(R1) → 업무 운영과 성과(R2) → 공유 역량(R3)·계약과 자본(R4) → 전사 투자(R5)로 확장합니다. 바로 다음 구현은 기존 TCA·ClusterMAX의 TC1부터 TC7까지 4개 영역·52개 작업이며, 실제 안건·자료 확인은 병행합니다. 새 확장 단계는 미착수이며, 첫 실행 항목은 로드맵 9절입니다. R2는 R1의 결과·실적·가치 기반을 재사용해 업무 단계·사람 기준안·운영 재검토를 추가합니다. 제품 코드와 운영 설정의 변경은 포함하지 않습니다.

**2026-10-04 전역 Graft 연결**: 후속 사용자 요청으로 기존 전역 Graft 0.21.1을 본 저장소의 `.codex/config.toml` MCP 서버로 연결했다. `codex mcp get graft --json`의 enabled=true와 실제 전역 MCP 도구 6개·검색·호출 관계를 확인했다. 전역 추출기에도 입력 범위를 지정했고, 임시 코드 추가·제거의 자동 갱신 뒤 최종 코드 1,547개·범위 밖 파일 0개를 확인했다. 컴퓨터별 연결 파일은 Git·Vercel에서 제외하며 사용자 전역 설정·설치·hook과 제품 코드는 변경하지 않았다. 기존 `pnpm graft`는 로컬 대체 경로로 유지하고, 현재 채팅에 새 MCP 도구가 제공된 것으로 표시하지 않는다. 상세 절차와 증거는 [적용 계획](plans/PLAN_graft-integration.md)의 7-12와 [사용 절차](operations/graft-code-navigation.md)를 따른다.

**2026-10-04 Graft 코드 탐색**: 사용자 요청으로 Graft 0.21.1의 로컬 적용과 검증을 마쳤다. 지정 작업 브랜치에서 고정 의존성·Windows 파서 지연 로딩 패치·입력 범위를 제한한 `pnpm graft` 명령을 추가했다. 구조 그래프는 API 키 없이 생성하며, 비활성 보관 자료·비밀 파일·초기 자료는 제외한다. 실제 코드 1,547개 분석과 검색·호출 관계·편집 후 갱신·로컬 MCP 도구 6개 응답을 확인했고, 공통 품질 명령 11개·502개 파일·5,217개 시험·일반 E2E 252개·플랫폼 E2E 46개가 통과했다. [적용 계획](plans/PLAN_graft-integration.md)과 [사용 절차](operations/graft-code-navigation.md)를 따른다. 기존 정리 작업은 보존하며 push·운영 설정 변경은 실행하지 않았다.

**2026-10-03 Scrapling 전환**: 사용자가 웹 스크래핑에 Scrapling을 사용하고 기존 HTML 가격표 수집도 전환하도록 요청했다. Python 함수와 HTML 수집기 8개의 연결을 구현했고, 사용자 main push 승인 뒤 원격 main `de8e26a`를 통합한 `e404658`을 운영에 반영했다. 통합 품질 명령 11개·501개 파일·5,215개 시험·일반 E2E 252개·플랫폼 E2E 46개·Python 10개 시험이 통과했다. 배포 `dpl_CAGgq2juia4u7ZWYFxfNKTWYF6XD`는 READY이고, 공개 HTTP 9개·모델 712개·기존 자료·DB·Python 인증 없는 요청의 401을 확인했다. Vercel sensitive 키는 다운로드 대체 값만 제공하며 기존 로컬 파일에도 실제 CRON_SECRET이 없어, 실제 인증 수집·발행은 미확인으로 남긴다. [전환 계획](plans/PLAN_scrapling-integration.md)과 [운영 절차](operations/scrapling-ingestion.md)를 먼저 확인한다. 작업 브랜치·태그 push와 환경/예약/출처/자료 변경은 실행하지 않았다.

**2026-10-03 최신 운영 결과**: 사용자 승인으로 DW 구현과 최신 데이터의 main 운영 반영을 마쳤다. 빈 그래프·실적 메뉴·분석 도구를 보완한 제품 코드 `20dcdd4`는 READY이며 데이터 반영의 0000~0020 적용 기록 21개를 유지한다. 새 출처 4개와 AA Production sensitive 키를 등록했고 모델 712개·공개 Epoch 270개·조직 AA 46개를 현재 자료로 전환했다. 공개 카탈로그는 `pub-20261003-68ea22a8adec`, generation 8이다. HTTP 24개·브라우저 4개 화면과 기존 계산/GPU/환율·출처 8개·과거 원문 보존을 확인했다. 데이터 반영 태그 `decision-workflow-2026-10-03`은 기존 `8b6fef7`을 보존하며 [데이터 운영 기록](operations/decision-workflow-data-activation.md)을 따른다. 실제 화면 낭독·사용자 인쇄/J01~J03은 사용자 요청으로 보류했고 아래의 과거 승인 대기 문구보다 최신 기록을 우선한다.

**2026-10-03 최신 작업**: DW1~DW6 구현과 DW7 자동 통합·화면·보안 검증을 지정 브랜치 `codex/phase2c-data-integration`에서 마쳤다. 최신 제품 코드·시험 `20dcdd4`의 품질 명령 11개, 499개 파일·5,194개 테스트·일반 E2E 251개·플랫폼 E2E 46개·고정 HTTP 2개가 통과했다. 일괄 후보 저장과 raw 모델/표시 정규화의 읽기 무결성, 점이 없는 그래프 안내, 실적 메뉴의 프로젝트 문맥 전달을 보완했다. DW7의 수동 수용 확인은 보류 상태이며 현재 시작점은 [DW 인수인계 4.3절](HANDOFF_decision-workflow.md#43-착수-시-실행할-첫-작업)이다. 아래의 2B·2C·2D 이력과 기존 운영 승인 기록은 보존한다.

**기준 시점**: 2026-09-30(한국 시간). 사용자 승인으로 2C 단계 3의 하위 단계 3-4까지 구현한 코드를 main에 반영했다(c033b64). 반영 범위는 2C 단계 2(수동 수집·검토·승인·발행·철회), 2D 단계 5(변경 등급과 자동 발행), 2C 단계 3의 3-1~3-4(참조 선택, HTTP 기준정보, 버전 선택, 가격 갱신 비교 규칙)이고, 마이그레이션 0008~0010을 포함한다. 현재 작업은 2C 단계 3의 하위 단계 3-5(저장 비교 DB와 API)이며, 다음 에이전트는 3.0절부터 읽는다.
**작성 배경**: 사용자가 2B 계획의 남은 작업을 다른 에이전트가 이어받는다고 알렸다. 따라서 현재 상태, 남은 작업, 작업 규칙, 환경 정보, 주의 사항을 문서 1개에 정리한다.
**원본 계획**: 현재 구현은 2C 단계 2 이전에 삽입한 [PLAN_phase2c-hardware-summary.md](plans/PLAN_phase2c-hardware-summary.md)(2C-H, 2026-09-29 승인)를 따른다. 2C의 나머지 범위는 [PLAN_phase2c-data-integration.md](plans/PLAN_phase2c-data-integration.md)를 따르고, 2B 완료·운영 기록은 [PLAN_phase2b-platform.md](plans/PLAN_phase2b-platform.md)를 따른다. 계획 문서와 인수인계 문서의 내용이 다르면, 계획 문서의 Notes & Learnings를 먼저 확인하고, 계획 문서와 인수인계 문서를 함께 수정한다.

## 1. 먼저 읽을 문서

| 순서 | 문서                                                                 | 확인할 내용                                                                                                    |
| :--: | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
|  1   | `docs/HANDOVER.md`                                                   | 현재 상태, 남은 작업, 사용자 확인이 필요한 작업                                                                |
|  2   | `AGENTS.md`                                                          | 작업 규칙 요약(TDD, 품질 명령, 문체, 금지 작업)                                                                |
|  3   | `docs/plans/PLAN_phase2b-platform.md`                                | 'Implementation Phases'의 단계 1 잔여 작업과 단계 2 이후 작업, 'Notes & Learnings'의 단계 1 기록               |
|  4   | `docs/operations/platform-runbook.md`                                | 마이그레이션 규칙, 로컬 DB, 배포 절차, Neon 연동, 운영 확인 방법                                               |
|  5   | `docs/plans/PLAN_phase2-roadmap.md`                                  | 2A, 2B, 2C의 범위와 의존 관계                                                                                  |
|  6   | `docs/plans/PLAN_phase2a-wide-dashboard.md`                          | 완료한 2A의 기록과 2B로 넘긴 항목                                                                              |
|  7   | `docs/plans/PLAN_phase2c-data-integration.md`                        | 가격·성능·환율·실적 연동의 상세 초안, 승인할 결정, 2B 운영 완료 조건                                           |
|  8   | `docs/plans/PLAN_phase2c-hardware-summary.md`                        | 현재 진행 중인 2C-H(요약 화면 정리와 GPU 하드웨어 비교)의 결정 D1~D4·H1~H7과 7단계                             |
|  9   | `docs/plans/PLAN_phase2d-enhancement.md`                             | 2026-09-30 승인한 2D(데이터 자동 반영, 공급업체별 가격, 모델 성능 비교, 화면 개선)의 결정 E1~E14·F1~F4와 7단계 |
|  10  | `docs/operations/benchmark-snapshot.md`                              | InferenceX 벤치마크 스냅숏의 갱신 명령, 검토 항목, 번들 등록, 이용 조건과 출처 표시                            |
| 참고 | `AI-Cost-Web-Plan.ko.md`, `AI-Cost-Module-Design.ko.md`, `DESIGN.md` | 서비스 구성안, 모듈 설계서(M01~M08), 화면 디자인 기준                                                          |

## 2. 현재 상태

2026-09-29 기준으로 2B 단계 2~7과 2C 단계 1은 main(3f347a8)에 반영했다. 원격 main은 같은 날 2C-H 단계 7-3의 최종 커밋으로 반영했고, 반영 전의 운영 배포는 2C-H 단계 5-3의 8bfd2dc다. 2C-H(3.5절)는 운영 확인과 태그가 남았고, 2026-09-30부터 현재 작업은 2D 단계 1(3.6절)이다. 2B 단계 2~7과 2C 단계 1의 운영 확인은 3.3절과 3.4절을 따른다. 아래 표와 설명은 2B 단계 1 완료 시점의 기록이다.

2차 개발은 2A, 2B, 2C의 3개 계획으로 구성된다. 먼저 2A(넓은 화면 개편과 계산 기능 확장)는 7단계를 모두 마쳤고, 태그는 `phase2a-1`~`phase2a-7`이다. 다음으로 2B(플랫폼)는 7단계 중 단계 1을 main에 반영했다(커밋 c59c7c5, 태그 `phase2b-1`). 사용자는 2026-09-28에 GitHub CI 없이 진행하기로 결정했고, 로컬 품질 검사 뒤 직접 배포하는 방식으로 결정 D12를 변경했다. 따라서 원격 CI를 비활성화하고, 기존 운영 확인과 로컬 품질 기록으로 단계 1 Quality Gate를 확인해 단계 1을 완료했다. 마지막으로 2C(데이터 연동)는 상세 계획 작성 뒤 구현 승인을 받았다. 2B 로컬 코드를 기반으로 구현하며, 2B 운영 완료 조건은 별도로 확인한다.

| 2B 단계 | 내용                                             | 완료 항목 | 예상 시간 |
| :-----: | ------------------------------------------------ | :-------: | :-------: |
|    1    | DB 기반과 배포 구성                              |   45/45   | 10~14시간 |
|    2    | 기준정보 DB 저장소와 조회 API                    |   23/25   |  6~9시간  |
|    3    | 권한 모델, 조직과 초대, 감사 기록, API 공통 처리 |   39/40   | 14~18시간 |
|    4    | Clerk 로그인, 계정과 조직 관리 화면              |   35/50   | 16~22시간 |
|    5    | 프로젝트, 시나리오, 개정본, 계산 실행            |   44/51   | 24~32시간 |
|    6    | 승인 예산, 전망 비교, 실험 시나리오              |   21/24   | 14~18시간 |
|    7    | 공개 링크, 가져오기, 보안과 운영                 |   35/38   | 16~22시간 |

완료 항목은 계획 문서의 체크박스 수이고, 예상 시간은 계획 작성 시점의 추정치다. 단계 1은 플랫폼 설정 해석, DB 연결과 오류 분류, 마이그레이션 도구와 배포 절차, PGlite 통합 테스트 도구, 상태 확인 API(`/api/health`), 계층 규칙, `vercel.json`, CI 워크플로를 추가했다. 또한 main 반영 전에 증거, 코드, 문체의 3개 관점으로 재검토했고, 결함은 실패하는 테스트를 먼저 추가한 뒤 수정했다. 반영 직전의 품질 명령은 모두 통과했다(테스트 파일 147개, 테스트 2,146개, 문장 커버리지 98.68%, 분기 커버리지 91.95%, 공개 E2E 184개). 운영 배포에서는 빌드가 운영 DB에 `0000_foundation`을 적용했고(Postgres 18), `/api/health`가 `database: ok`, `region: sin1`, `commit: c59c7c5`를 반환했다.

## 3. 남은 작업과 처리 순서

### 3.0 다음 에이전트의 시작점(2026-09-30)

2026-10-03의 최신 모델 의사결정 흐름은 [DW 인수인계](HANDOFF_decision-workflow.md)와 [DW 계획](plans/PLAN_decision-workflow.md)을 먼저 따른다. 아래의 이전 ‘push 전’ 일괄 문구는 과거 기록이며, 0011~0016의 실제 적용은 [2C 운영 기록](operations/phase2c-7-release-review.md), 0017~0020 적용은 [DW 운영 검토](operations/decision-workflow-release-review.md), 최신 데이터 전환은 [데이터 운영 기록](operations/decision-workflow-data-activation.md)으로 구분한다.

**전체 순서와 현재 위치**: 계획의 전체 순서는 2D 단계 1~4, 2C 단계 2, 2D 단계 5, 2C 단계 3, 2D 단계 6, 2C 단계 4(단계 5 병행), 2D 단계 7, 2C 단계 6~7이다. 2026-10-01에 위 순서의 로컬 구현을 모두 마쳤다(2D 단계 1~7, 2C 단계 2~7). 마지막 커밋은 작업 브랜치의 로컬 커밋이며, e0cfb73 이후 push하지 않았다. 2D 단계 6에서 이관한 Task 6.11 일부와 6.12는 2D 7-5(공급업체 가격 선택)로 추가해 완료했다. 최종 상태에서 품질 명령 11개가 통과했다(단위·통합 458개 파일·4,663개, 공개 E2E 236개, 플랫폼 E2E 42개). 따라서 남은 작업은 모두 사용자 승인이 필요한 push, 운영 적용, 환경 변수, 실제 계정 확인, 태그다. main 반영 전의 확인 항목과 승인 순서는 [2C 단계 7 운영 반영 검토](operations/phase2c-7-release-review.md)에 있다. 사용자는 2026-09-30에 '7단계까지 구현 끝내줘'로 위 순서의 연속 구현을 요청했다.

| 계획 | 단계 | 상태                                                                                                                                                                                                                                    |
| ---- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2C-H | 1~7  | 완료. 플랫폼 E2E 35개 통과, 운영 확인, 태그 `phase2c-h1`~`phase2c-h7` push(2026-09-30)                                                                                                                                                  |
| 2D   | 1~4  | 완료. 운영 확인, 태그 `phase2d-1`~`phase2d-4` push(2026-09-30)                                                                                                                                                                          |
| 2C   | 2    | 구현 완료(5293ee9에서 main 반영). 운영의 가격 관리 기능은 Production 로그인 설정 뒤 확인한다                                                                                                                                            |
| 2D   | 5    | 구현 완료, 0010 운영 적용 완료. 운영 DB에서 `catalog_sources.auto_publish`의 기본값(false) 확인과 태그가 남았다                                                                                                                         |
| 2C   | 3    | 3-1~3-7 로컬 완료, 로컬 품질 명령 11개 통과. 운영 확인(Task 3.21 나머지)과 main 반영·태그가 남았다                                                                                                                                      |
| 2D   | 6    | 로컬 완료. main 반영과 운영 확인이 남았다                                                                                                                                                                                               |
| 2C   | 4    | 4-1~4-7 로컬 완료, 로컬 품질 명령 11개 통과. AWS 실제 조회(Task 4.8, 4.21)와 예약 수집 적용(Task 4.18)은 사용자 승인이 필요하다                                                                                                         |
| 2C   | 5    | 5-1~5-7 로컬 완료(구현 체크박스 21개), 로컬 품질 명령 11개 통과(플랫폼 E2E 39개). 운영 DB의 성능 출처 등록과 예약 수집은 사용자 승인이 필요하다                                                                                         |
| 2D   | 7    | 7-1~7-5 로컬 완료, 로컬 품질 명령 11개 통과. 공급업체 가격 선택은 기본 공개 버전에 가격 선택이 없어 운영 화면에 표시되지 않는다(계획 Notes의 7-5 제약). `vercel.json` 예약 작업, 0014 운영 적용, 미리보기 확인은 사용자 승인이 필요하다 |
| 2C   | 6    | 6-1~6-5 로컬 완료. 0015 운영 적용, 운영 DB의 환율 출처 등록, 예약 작업은 사용자 승인이 필요하다                                                                                                                                         |
| 2C   | 7    | 7-1~7-11 로컬 완료, 품질 명령 11개 통과(beeb35f, 플랫폼 E2E 42개), 변이 6개 검출, 실적 100,000행 조회 P95 507ms. 0016 운영 적용, 청구 등록부·관리자 키 등록, 실제 계정의 자료 대조(Task 7.32)는 사용자 승인이 필요하다                  |

**아시아 지역 GPU 가격 기준(2026-10-01, main에서 진행)**: 사용자 승인으로 [아시아 GPU 가격 계획](plans/PLAN_asia-gpu-pricing.md)의 4단계를 main에서 진행해 로컬 완료했다. 하드웨어 비교 화면에서 가격 지역(기본, 아시아(서울·도쿄·싱가포르))을 선택할 수 있고, 번들 GPU 가격 목록은 `gpu-prices-2026-10`(아시아 항목 16개 추가)이다. AWS EC2 수집기는 서울·도쿄·싱가포르 가격 파일을 지역별 페이지로 수집하고, Azure 수집기는 japaneast를 추가했으며, OCI 수집기는 지역을 `global`로 기록한다. 품질 명령 11개가 통과했다. 2026-10-01 사용자 승인으로 main(e9eaa20)을 push했고 운영 배포를 확인했다. 같은 날 이전 코드로 실행한 수집 기록이 있어 예약 수집의 중복 방지 규칙으로 재실행되지 않았으므로, 운영 DB의 아시아 후보는 2026-10-02 00:25 UTC 정기 수집에서 생성된다(로컬 실제 원문 실행으로 수집기 동작은 확인했다). 남은 작업은 해당 수집 결과 확인과 `/settings/data`의 후보 검토다. 커밋 메시지는 `(아시아 가격 <단계>단계)` 형식을 사용했다.

**단계 5의 설계 메모**: 공개 발행 릴리스의 성능 곡선은 스냅숏 ID `release-<릴리스 ID>`로 제공한다(`src/infrastructure/reference-data/release-benchmark-snapshots.ts`, K4 `GET /api/benchmarks/snapshots/:snapshotId`). 서버 계산과 현재 자료 묶음은 곡선이 있는 공개 현재 버전의 스냅숏을 사용하고, 브라우저는 HTTP 배포에서 `HttpBenchmarkRepository`로 같은 스냅숏을 읽는다. 형식 5의 성능 선택은 하드웨어 대안 곡선의 발행 개정 ID와 같아야 하고, 선택한 가동률을 대안에 적용한다. 운영 절차는 `docs/operations/benchmark-snapshot.md`의 '발행 성능 곡선' 절에 있다. 또한 플랫폼 E2E의 로컬 PGlite 최대 연결 수를 3개로 늘렸다(작업자 2개와 서버 풀 1개).

**3-5의 설계 메모**: 계획의 '저장 비교와 성능' 절(UC21~UC23), J1~J4 API 표, 'comparisons'·'comparison_runs' 테이블 설명을 따른다. 다음 마이그레이션 번호는 0011이다(계획 문서는 0009로 적었으나, 0009·0010은 이미 사용했다). 비교 종류·비교 가능성·금액 차이는 3-4의 `src/domain/platform/comparisons/comparison.ts`를 사용하고, 실행의 가격 참조와 비교 기준은 `use-cases/comparisons/comparison-mappers.ts`의 `comparisonFactsOf`로 만든다. 3-5는 2026-09-30에 로컬 커밋으로 완료했다. 요청 종류와 실제 변경이 다르면 `requestedKindIssues`의 KIND_MISMATCH로 422를 반환한다. 저장 결과는 불변이며, 조회할 때 다시 계산하지 않는다.

**3-3·3-4에서 남긴 후속 작업**: 첫째, 로그인 기능이 있는 배포에서 문맥 막대의 `contractAccess`는 항상 signed_in이다. 로그인 세션 상태를 전달하는 작업은 3-6 화면 작업에서 함께 처리한다. 둘째, 기준정보 버전의 GPU 기본 처리량(gpuSizing) 변화는 비가격 fingerprint에 포함되지 않는다. 셋째, 운영의 `NEXT_PUBLIC_CATALOG_MODE`는 http로 전환했다(아래 운영 기록). Task 3.21의 나머지(가격 발행에서 새 견적·저장·복제·비교까지의 운영 확인)는 Production 로그인 설정 뒤에 수행한다.

**품질 기록(c033b64)**: 품질 명령 11개가 통과했다. 테스트 파일 367개와 테스트 3,992개, 공개 E2E 236개, 플랫폼 E2E 35개를 확인했다. 첫 실행에서 `src/application`의 분기 커버리지가 89.79%로 기준(90%)에 미달해, 3-4의 가격 갱신 복제에 분기 테스트 4개를 추가하고 도달할 수 없는 분기를 제거했다. `pnpm audit --prod`는 알려진 취약점이 없다.

**운영 기록(2026-09-30)**: 2026-09-30 사용자 승인으로 main을 e6b342d로 반영했다. 운영 배포(dpl 주소 ai-cost-dashboard-6w615sivc)는 Ready이고, 빌드가 운영 DB에 0009_vendor_price_dimensions와 0010_auto_publish_policy를 새로 적용했으며, 기존 공개 포인터를 유지했다. `/api/health`는 database=ok, region=sin1, commit=e6b342d를 반환했다. 공개 화면 8개와 가격 조회 API 2개가 200이고, P2는 `public, max-age=31536000, immutable`로 원문과 해시를 반환하며, 없는 버전은 404다. 1920×1080에서 요약·하드웨어 비교·모델 성능 비교·보고서 화면의 가로 넘침과 콘솔 오류가 없었다. 다음으로 운영 P2 자료를 HTTP 어댑터로 읽어 해시 검증과 번들과 같은 계산 키를 확인한 뒤, Production에 `NEXT_PUBLIC_CATALOG_MODE=http`를 등록하고 같은 커밋을 재배포했다(ai-cost-dashboard-1vmyxpcfv, Ready). 재배포 뒤 첫 화면은 A2(현재 버전), P2(발행 자료), P1(철회 포함 목록)을 조회했고, 계산 실행 ID는 번들 방식과 같은 run-4eba08f4b9039d80이다. 운영 확인 뒤 태그 11개를 push했다. phase2c-h1~h3은 c432260, phase2c-h4는 1234f69, phase2c-h5는 9562445, phase2c-h6은 2dac342, phase2c-h7은 74ca3ef이고, phase2d-1은 e72bbae, phase2d-2는 9adef51, phase2d-3은 b4f76cb, phase2d-4는 80558b9다.

**사용자 확인이 남은 작업**: 2026-09-30 사용자 요청으로 Production에 `PLATFORM_ADMIN_EMAILS`(사용자 본인 이메일 1개, 값은 기록하지 않음)를 등록했다. 같은 날 사용자가 Production에 Clerk 공개 키, 비밀 키, 웹훅 서명 비밀 값(`CLERK_WEBHOOK_SIGNING_SECRET`)을 직접 등록했고, Clerk 웹훅은 `/api/webhooks/clerk`의 `user.updated`, `user.deleted`를 구독한다. 변수 이름과 대상 환경만 확인한 뒤 사용자 승인으로 운영 커밋 e0cfb73을 코드 변경 없이 재배포했다. 재배포 뒤 `/api/health`는 database=ok, auth=configured, sin1, e0cfb73이고, 익명 보호 API 2개는 503 대신 401이며, 서명 없는 웹훅 요청은 400 WEBHOOK_SIGNATURE_INVALID다. 운영 로그인 화면에는 Google 로그인과 이메일 입력이 표시된다. 반면 사용자의 실제 로그인, 관리자 화면 접근, 운영 기능 확인과 태그는 남아 있다. 따라서 2B 단계 2~7, 2C 단계 1~2, 2D 단계 5의 운영 기능 확인과 해당 태그는 Production 로그인 설정 뒤에 진행한다. 백업 주기·보관 위치, WAF 규칙 게시, 실제 Google 로그인, Windows 내레이터 확인도 3.3절대로 남아 있다.

**운영 로그인 확인(2026-10-01)**: 운영 로그인 뒤에도 보호 API가 401을 반환했다. 응답의 Clerk 거부 사유는 처음에 `unexpected-error`, 비밀 키를 교체한 뒤에 `jwk-kid-mismatch`였다. 원인을 확인하려고 사용자 승인으로 ae27814(키 값 없이 비밀 키의 형식과 Clerk 서명 키 응답을 서버 로그에 기록하는 진단)를 main에 반영했다. 진단 결과, Production의 `CLERK_SECRET_KEY`에 실제 키 대신 Clerk 화면의 가림 문자(`•`, 문자 코드 8226)가 저장되어 있었다. 또한 중간에 교체한 값은 Clerk Production 인스턴스의 키였으므로, 공개 키의 Development 인스턴스(`present-bear-6330`)와 맞지 않았다. 사용자가 Development 인스턴스 API keys 화면의 복사 아이콘으로 비밀 키를 다시 등록하고, 빌드 캐시 없이 재배포한 뒤 운영 로그인과 보호 API가 정상으로 동작한다. 이어서 사용자가 플랫폼 역할 관리 화면에서 본인 계정에 가격 발행자 역할을 부여했다. 남은 작업은 다음 3가지다. 첫째, `/settings/data`에서 아시아 가격의 수집, 변경 세트 작성, 검증, 승인, 발행을 수행한다. 둘째, Clerk Production 인스턴스에는 웹훅 끝점이 없으므로, Development 인스턴스의 웹훅 끝점과 `CLERK_WEBHOOK_SIGNING_SECRET`의 짝을 확인한다. 셋째, 앱에 저장된 사용자 이름이 Clerk 계정 이름과 다르므로, 웹훅 확인과 함께 이름 동기화를 확인한다.

### 3.1 단계 1의 남은 작업

| 순서 | 작업                                                    | 현재 상태                              | 처리 방법                                                                                                                                                                                                                    | 필요한 사람      |
| :--: | ------------------------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
|  1   | 미리보기 DB 설정 확인(Task 1.35의 N8, 코드 검토 확인 9) | 설정 화면 확인 완료                    | Production과 Preview 연결, Preview 브랜치 생성, 배포 전 리소스 확인을 확인했다. Production 브랜치 생성도 선택되어 있고, 사용자는 현재 설정 유지를 결정했다. 실제 미리보기 DB 호스트 분리는 작업 브랜치 push 승인 뒤 확인한다 | 사용자, 에이전트 |
|  2   | 미리보기 배포 보호(Task 1.35의 S12)                     | 사용자 결정 완료                       | 사용자는 운영에 이어 미리보기 공개 유지를 선택했다. Neon의 자동 미리보기 브랜치는 운영 스키마와 데이터를 함께 복사하므로, 실제 사용자 데이터 저장 전에 공개 경로를 다시 검토한다                                             | 사용자           |
|  3   | Neon 연결 프록시의 오류 코드(코드 검토 확인 7)          | 공식 자료 확인 완료                    | Neon과 PostgreSQL 18 문서에서 확인한 연결 예외(08), 자원 부족(53), 종료와 재시작(57P01~57P03)은 현재 `errors.ts`에 포함된다. 확인한 자료에서 추가할 Neon 오류 코드는 찾지 못했다                                             | 에이전트         |
|  4   | CI 적용 제외와 Linux 스크롤 막대 E2E(Task 1.40)         | 사용자 결정 반영, Linux 로컬 확인 완료 | GitHub CI는 적용 대상에서 제외한다(Task 1.39). 원격 CI를 비활성화했고(`disabled_manually`), 작업 브랜치에서 CI 파일을 제거해 다음 main 반영에 포함한다. Ubuntu 24.04 공개 E2E 184개 통과 기록은 유지한다                     | 에이전트         |
|  5   | 단계 1 Quality Gate                                     | 완료                                   | CI 통과 조건을 제외하고, 단계 1 운영 확인과 5-3 커밋의 로컬 품질 기록으로 Quality Gate와 Progress Tracking을 갱신했다                                                                                                        | 에이전트         |

### 3.2 단계 2 이후의 진행

계획의 단계 2 선행 조건은 단계 1 완료다. 사용자가 2026-09-28에 2B 계획 전체의 구현 완료를 요청해, 단계 2의 로컬 작업을 시작했다. 이후 사용자는 GitHub CI 없이 진행하기로 결정했으므로, GitHub 결제 해결을 기다리지 않는다. 각 하위 단계는 계획의 RED, GREEN, REFACTOR 순서로 수행한다. 하위 단계 2-1은 기준정보 스키마와 마이그레이션 0001을, 2-2는 내용 해시와 적재 절차를, 2-3은 DB 조회 저장소와 계산 동일성 테스트를, 2-4는 기준정보 조회 API A2~A4를, 2-5는 로컬 배포 적재를 추가했다. 단계 2의 남은 체크박스 3개는 사용자 확인을 받은 main 반영, 운영 DB 적용, 공통 Quality Gate다.

단계 3의 로컬 작업도 전체 구현 요청에 따라 시작했다. 하위 단계 3-1은 조직 역할 4개, 플랫폼 역할 2개, 권한 6개와 동작별 요구 조건을 도메인에 추가했다. 하위 단계 3-2는 조직 역할 정규화, 마지막 관리자 보호, 초대 상태, 조직 이름, 감사 동작 표를 도메인에 추가했다. 하위 단계 3-3은 플랫폼 오류 코드, 조직 대상 접근 확인, 멱등 명령, 감사 기록과 공통 포트를 추가했다. 하위 단계 3-4는 마이그레이션 0002와 신원·조직·감사·멱등 키 저장소, 트랜잭션 작업 단위를 로컬에서 검증했다. 하위 단계 3-5는 계정 등록, 조직·구성원·초대 유스케이스와 감사 조회를 로컬에서 검증했고, 만료 초대의 재발급 차단 결함을 보완했다. 하위 단계 3-6은 변경 요청의 공통 HTTP 검증과 멱등 재전송 처리를 추가했다. 하위 단계 3-7은 조직 API 14개를 PGlite와 가짜 행위자로 검증했다. 단계 3의 변이 7개도 관련 테스트가 모두 검출했다. 운영 DB 마이그레이이션 0002 적용과 main 반영은 남아 있다.

단계 4-0은 Clerk 설치로 시작하고, 계정 생성과 약관 동의는 사용자가 직접 수행해야 한다. 또한 결정 D10에 따라 도메인을 구매하지 않고, Clerk 개발 인스턴스의 키로 운영 배포를 실행한다(사용자 100명 한도 등 제약을 사용자가 수용했다). 계획의 '사용자가 직접 수행하는 작업' 표가 단계별 사용자 작업과 확인 방법을 정리한다. 계정 생성과 기본 설정 절차는 [Clerk 설치 안내](operations/clerk-setup.md)에 있다.

사용자의 전체 구현 요청에 따라 4-0을 기다리는 동안 4-1~4-8의 로컬 코드를 선행했다. Clerk 세션을 DB의 사용자, 활성 구성원 자격, 플랫폼 역할에 연결하는 어댑터와 신원 공급자 어댑터를 추가했고, 서버 구성 루트가 설정에 따라 어댑터를 선택한다. 또한 보호 API의 Proxy, 조건부 ClerkProvider, 계정 영역, 정적 경로와 클라이언트 번들 검사, 로그인 화면, API 클라이언트와 첫 로그인 등록 호출을 추가했다. 웹훅은 마이그레이션 0003과 서명·중복 검증, 계정 삭제·변경 처리를 PGlite에서 확인했다. 내 계정, 관리 메뉴, 현재 조직 선택, 조직 설정과 감사 기록 화면을 추가했고, 초대·역할 변경 E2E를 작성했다. 개인정보 처리 안내의 초기 화면은 공개한 미연결 환경의 쿠키·요청 측정과 함께 작성했다. 사용자는 Clerk Marketplace 설치와 Development·Preview 연결, 시험 사용자 5명 생성을 마쳤다. 실제 Clerk 세션의 로그인·권한·저장 흐름을 플랫폼 E2E로 확인했다. Production 키·웹훅 연결, 실제 Google 로그인과 단계 4의 운영 Quality Gate는 남아 있다.

단계 5의 로컬 작업은 5-9까지 진행했다. 프로젝트·시나리오·개정본·계산 실행의 도메인 자료형과 이름·보관·복제·예상 개정 규칙, 입력 차이와 완전성, 사용량 한도, 개정본 입력 해시를 추가했다. 2A 계산 입력과 개정본 입력의 공통 정규화 부분을 추출하고, 기존 계산 키 2개를 고정값 테스트로 확인했다. 마이그레이션 0004는 프로젝트·시나리오·불변 개정본·계산 실행 테이블과 조직 범위 외래키, 지연 확인 최신 개정 외래키, 트리거를 추가했다. PGlite 스키마와 저장소 테스트가 통과했고, 새 저장소를 트랜잭션 작업 단위에 연결했다. 서버 계산 서비스는 2A JSON 결과 문서를 다시 만들고, 입력 준비·계산 중 실패를 구분하며, 결과 해시·요약·비교 기준·manifest와 계산 시간을 기록한다. `Server-Timing` 응답 머리글은 계산 API를 연결하는 5-6에서 추가한다.

5-4는 입력 검증·정규화와 사용량 한도, 원자적 개정본 저장, 프로젝트·시나리오 유스케이스 U22~U37, 감사·개정본·계산 이력 병합을 추가했다. 동시 저장의 충돌과 복제 뒤 원본 유지, 보관 뒤 조회, 활동 커서의 마이크로초 보존을 PGlite에서 확인했다. 단위·통합 테스트 2,630개, 공개 E2E 186개, 실제 Clerk 세션 플랫폼 E2E 10개와 모든 공통 품질 명령이 통과했다. 5-5는 U38~U42의 계산 재사용·재시도, 저장 보고서와 JSON·CSV 파일 내보내기, 실패 목록을 추가했다. 저장 CSV와 2A CSV는 시나리오 7개의 모든 셀이 같았으며, 저장 조회에서 기준정보를 다시 호출하지 않는 테스트가 통과했다. 5-6은 D1~D17와 E1~E5의 API, 계산 시간 머리글과 원문 파일 응답을 연결했다. 단위·통합 테스트 2,663개, 공개 E2E 186개, 플랫폼 E2E 10개와 모든 공통 품질 명령이 통과했다. 5-7은 프로젝트 목록·상세, 개정 이력, 저장 보고서와 계산 실패 탭을 실제 Clerk 세션에 연결했다. 새 화면 4개와 5개 해상도의 캡처 20개에서 가로 넘침이 없었고, 활성 계정의 빈 이름과 계정 삭제를 구분했다. 단위·통합 테스트 2,674개와 플랫폼 E2E 15개가 통과했다. 5-8은 개정 주소와 보기 상태, 변경 입력 복원, 저장·충돌 창, 로그인 전 입력 유지와 멱등 재시도를 추가했다. 실제 계정 2개의 충돌 처리와 최신 개정을 연 뒤의 변경 복원, 응답 손실 재시도 E2E가 통과했다. 문맥 막대 상태 3개와 5개 해상도의 캡처 15개에서 가로 넘침이 없었고, 늘어난 막대 아래의 고정 위치를 확인했다. 공통 품질 명령과 정적·플랫폼 검사, 단위·통합 테스트 2,687개, 공개 E2E 187개, 플랫폼 E2E 21개가 통과했다. 5-9는 다운로드 중복, 다른 탭의 저장 알림, 역방향 초점 이동, 배분값 설명, 행 머리글 이름과 스크롤 막대 공간을 보완했다. 비동기 HTTP 불러오기를 기다리는 중 창을 닫는 E2E도 확인했다. 사용자는 요약 실패 표시의 현재 방식 유지를 선택했다. 실제 Windows 내레이터 확인은 사용자 검증을 기다린다. 품질 검사와 테스트 2,693개, 공개 E2E 193개, 플랫폼 E2E 21개가 통과했다. 5-10의 변이 6개도 테스트가 모두 검출했고, 원래 코드로 복구했다. 운영 저장·행 크기·동시 저장의 절차를 docs/operations/platform-performance-check.md에 기록했다. 운영 확인은 승인 이후 수행하고, 단계 6의 6-1은 승인 예산 상태 전이·불변 금액 스냅숏·전망 비교를 추가했고, 새 테스트 27개와 기존 예산 비교 테스트 7개, 타입·계층 검사가 통과했다. 6-2는 마이그레이션 0005와 승인 예산 저장소를 추가했고, 로컬 DB와 기존 저장 흐름 테스트 163개, 타입·계층·스키마 검사가 통과했다. 6-3은 승인·철회·전망 비교·실험 복제 유스케이스와 API를 연결했고, 유스케이스 13개와 HTTP 10개가 통과했다. 6-4는 승인 예산 화면, 개정 이력의 승인 창, 실험 복제를 연결했다. 화면 테스트 11개와 실제 Clerk 흐름 4개, 해상도 5개의 캡처 20개를 확인했다. 6-5는 근거 입력의 기간·업무 이름과 API 고정비 배분 표시를 보완했고, 관련 테스트 493개가 통과했다. 6-6은 변이 5개, 단위·통합 테스트 2,775개, 공개 E2E 193개, 플랫폼 E2E 25개와 모든 품질 명령이 통과했다. 단계 6의 로컬 구현은 끝났고, 운영 반영·태그·동시 승인과 운영 마이그레이션 확인이 남아 있다. 단계 7의 7-1은 공개 링크 도메인·난수 토큰·마이그레이션 0006·저장소를 추가했고, 새 테스트 9개와 타입·계층·스키마 검사가 통과했다. 7-2는 공개 링크 유스케이스와 API, 익명 조회의 SQL 읽기 확인과 보안 머리글을 연결했다. G2는 토큰을 최초 응답에만 반환하며, 멱등 재전송의 token·url은 null이다. 관련 테스트 36개가 통과했다. 7-3은 발급·보기·폐기·프로젝트 복사를 실제 Clerk·익명 문맥에서 확인했다. 공개 화면 5개 해상도와 관련 화면 테스트 55개, 타입·린트·계층 검사가 통과했다. 7-4는 버전 변환·중복·항목 오류·한도 초과 전체 롤백과 실제 브라우저 가져오기·선택 삭제를 확인했다. 관련 테스트 95개와 타입·린트·계층 검사가 통과했다. 7-5는 버전 1·2·3의 고정 공유 문자열을 로그인 뒤 저장하는 실제 E2E 3개가 통과했다. 입력과 share_link 출처가 유지되며, 제품 코드 변경은 필요하지 않았다. 7-6은 보안 머리글과 멱등 재전송의 현재 권한 확인을 추가했다. 익명 요청 제한은 Vercel WAF를 선택했고, 규칙 게시와 실제 429 확인은 사용자 승인을 기다린다. SQL DB 역할은 브랜치에 복사되지만, 배포별 비밀 값 주입 검증 전에는 앱 역할을 분리하지 않는다. 7-7은 개인정보 공개·가져오기·백업 안내와 운영 절차를 추가했다. 계정 삭제 때 멱등 응답의 프로필을 정리하고, 모든 조직의 주간 실패·사용량 SQL을 검증했다. 관련 테스트 14개와 공개 E2E 2개, 타입·린트·계층 검사가 통과했다. 7-8은 CI 없이 실행하는 암호화 백업·복원 CLI와 실제 pg_dump의 초기·전체 스키마 시험을 추가했다. 앱 테이블 18개의 행·내용 해시·제약과 계산 결과 해시를 비교했고, 관련 테스트 8개가 통과했다. 운영 백업의 비밀 값·주기·보관 위치와 네이티브 실행은 대기한다. 7-9는 다른 조직의 API 40개·초대 2개·혼합 참조·화면의 차단과 변이 5개를 확인했다. 모바일 로그인의 7px 넘침과 보호 화면 머리글을 보완했고, 전체 품질 명령·테스트 2,832개·공개 E2E 194개·플랫폼 E2E 32개·캡처 105개가 통과했다. 단계 2~7의 로컬 구현과 검증은 끝났다. 다음 작업은 운영 반영 검토 문서의 승인·비밀 값·수동 확인 항목을 처리하는 것이다.

### 3.3 로컬 구현 완료 뒤의 다음 작업

단계 2~7의 로컬 코드와 검증을 마쳤다. [운영 반영 검토](operations/phase2b-release-review.md)에 적용 범위, 테스트 근거, 승인과 사용자 작업을 정리했다. 다음 작업은 AGENTS.md에 따른 작업 브랜치·main·태그 push와 Vercel 설정 변경의 승인을 받고, 미리보기와 운영의 확인 절차를 수행하는 것이다.

사용자 확인을 기다리는 항목은 백업 결정 D8의 주기·보관 위치·비밀 값 등록, 개인정보 운영자 문의처, 실제 Google 로그인, Windows 내레이터다. Clerk의 Production 키·웹훅과 실제 관리자 이메일, WAF 게시, 운영 마이그레이션·저장·배포별 DB 유지도 확인해야 한다. GitHub CI와 결제 해결은 진행의 선행 조건이 아니다.

### 3.4 2C 구현 진행

사용자는 2026-09-28에 2B 계획과 같은 해상도의 2C 계획 수립을 요청한 뒤 '좋아 2c 계획대로 구현 진행하자'로 구현을 승인했다. [2C 상세 계획](plans/PLAN_phase2c-data-integration.md)은 가격 개정·조직 계약·검토와 발행·저장 비교·자동 수집·InferenceX·환율·청구와 실적을 7단계, 하위 작업 53개로 정리한다. 2C 브랜치는 로컬 구현을 마친 2B의 554163a에서 생성했고, 기존 2B 브랜치는 유지한다. 2B 운영 완료 조건과 외부 변경 승인은 미완료이며, 공급업체 우선순위 응답 전에는 CSV+OpenAI·Anthropic 추천안을 사용한다.

하위 단계 1-1은 원문 가격·단위·조건 검증과 정확한 모델 대응을 추가했고, 관련 테스트 323개와 타입·린트·계층 검사가 통과했다. 1-2a는 조건·평가일·조직 계약 정책과 고정 환율에 따른 가격 선택을 추가했고, 관련 테스트 163개가 통과했다. 1-2b는 배치 항목별 단가와 GPU 약정·선납·과금 시간을 실제 산정·릴리스 JSON·시나리오 모델에 연결했고, 엔진을 1.2.0으로 올렸다. GPU 선납액은 약정 시작·갱신의 현금 지출로 계상하며, 독립적인 월별 계산 100개와 전체 테스트 2,969개가 통과했다. 이후 독립 검토의 결함 3건을 실패 테스트 4개로 확인해 수정했다. 미산정 구간에서도 기존 약정의 확인된 비용과 GPU 기준 반복 비용을 부분합으로 유지하고, 0시간을 거부하며 실제 GPU·시간을 근거에 기록한다. 관련 테스트 135개와 타입·린트·계층 검사가 통과했고, 재검토의 잔여 결함은 0개다(architect CLEAR, code-reviewer COMMENT). 다음 작업은 1-2b의 조건 선택·계산 연결과 형식 2 모델 목록이며, 1-2b의 체크박스와 단계 전체 품질 기준은 아직 미완료다.

형식 2 모델 목록의 읽기·대표 계산 가격·정보용 이력·묶음 평균 구분과 다중 조건 안내도 추가했다. 입력과 출력 가격 개정은 별도 ID로 연결하며, 교차 문서 검증은 목록과 U6 초기 적재가 공유한다. 같은 개정·같은 금액의 다중 대안 재사용은 허용하고, 모델·항목·금액·통화 변경은 거부한다. GPU 목록도 실제 약정·선납·과금 시간을 표시한다. 전체 테스트 2,997개 뒤 독립 검토 보완의 관련 테스트 219개와 타입·린트·형식·계층 검사가 통과했고, 재검토는 APPROVE·CLEAR다. 1-2b의 실제 조건별 계산 호출자와 신규 발행 문서 연결은 계속 진행하며, 체크박스는 미완료로 유지한다.

실제 API 가격 개정도 JSON·시나리오·Mix·Crossover·실험에 연결했다. 컨텍스트·배치·캐시·요청당 단가를 각각 선택하며, 누락·미지원 조건은 사유와 부분합을 보존한다. 목록의 입력·출력 조건 쌍과 평가일, 대안 소유권, 같은 실제 개정 ID의 원문 동일성, 선택한 업무의 가격 표시를 검사한다. 전체 테스트 3,039개와 타입·린트·형식·계층 검사가 통과했다. 다음 작업은 GPU 가격 개정 연결과 신규 발행 문서 연결이다. 단계 전체 품질 검사와 운영 적용은 아직 수행하지 않았다.

GPU 가격 개정의 계산·JSON·시나리오·목록 연결도 완료했다. 구성 단가·선납·시간·고정 환율과 선택 실패를 보존하고, 4-GPU·8-GPU 후보를 구분한다. 가격 없이 조건과 과금 시간만 있는 신규 행도 허용한다. 관련 계산 테스트 318개·구형 DB와 JSON 등 39개·최종 보완 87개, 타입·린트·형식·계층 검사와 APPROVE·CLEAR 재검토를 확인했다. 1-2b의 로컬 체크박스를 완료했으며, 다음 작업은 1-3의 조직 계약·실적 권한과 가격 발행자 관리다. 신규 발행 문서·단계 전체 품질 기준·운영 적용은 남아 있다.

1-3은 조직 계약·실적 권한 3개와 플랫폼 관리자 전용 발행자 관리 R1~R3를 연결했다. 현재 DB 권한·삭제 상태를 확인하고, 같은 역할의 중복 감사와 권한 회수 뒤 과거 응답 반환을 방지한다. 정확한 앱 사용자 조회만 허용하며 계정 생성·관리자 환경 변경은 수행하지 않았다. 전체 테스트 3,078개와 UUID 보완 뒤 관련 테스트 38개, 타입·린트·형식·계층 검사, APPROVE·CLEAR 검토가 통과했다. 다음 작업은 1-4의 발행 DB 기반과 기존 자료의 업그레이드다. 역할 관리 화면과 실제 Clerk 검증은 1-7에 남아 있다.

1-4는 마이그레이션 0007과 발행 테이블 7개를 추가했다. 기존 번들의 호환 manifest·항목·공개 포인터를 만들고, 원문·해시·범위·항목·철회·포인터의 제약을 적용했다. 기존 2B 개정·결과·승인·공개 링크·감사의 원래 열과 해시가 유지됐다. 전체 테스트 3,094개 뒤 마지막 범위·원문 수치 보완 77개, 타입·린트·형식·계층·db:check와 APPROVE·CLEAR 검토를 확인했다. 다음 작업은 1-5의 범위별 저장소·새 릴리스 문서·P1/P14 읽기와 1-6의 재배포 포인터 보존이다. 승인·근거 FK는 0008에서 연결하며, 운영 DB에는 아직 적용하지 않았다.

1-5는 범위별 저장소와 공개 발행 목록 P1·조직 계약 목록 P14를 연결했다. 형식 3의 가격·환율·항목 참조와 정규 해시를 실제 DB 항목과 대조하며, 권한 회수 뒤 캐시 반환을 차단한다. 좌석 구독도 계약 정책과 실제 가격 개정을 적용한다. 철회 과거 원문은 보존하고, 현재·조직 조회는 no-store다. 전체 테스트 3,136개와 타입·린트·형식·계층·DB 검사, APPROVE·CLEAR 검토가 통과했다. 다음 작업은 1-6의 재배포 시드와 1-7의 역할 관리 화면이다. 단계 전체 품질 기준과 운영 적용은 남아 있다.

1-6은 재배포의 현재 포인터 초기화를 차단했다. 초기 포인터만 추가하고, 기존 버전·generation·시각·개정·출처 설정을 유지한다. 신규 형식 3은 승인한 발행 경로를 요구하며, 같은 해시 조직 자료도 공개 번들로 처리하지 않는다. A2는 ID와 generation을 같은 조회에서 읽는다. 관련 테스트 43개와 타입·린트·형식·계층·DB 검사, APPROVE·CLEAR 검토가 통과했다. 다음 작업은 1-7의 역할 관리 화면과 단계 전체 품질 기준이며, 운영 적용은 남아 있다.

1-7은 플랫폼 역할 관리 화면을 기존 관리 메뉴에 연결했다. 정확한 앱 사용자 조회, 사유·확인에 따른 가격 발행자 부여·회수, 환경 출처 역할의 읽기 상태, 권한 없음·빈·오류 상태를 추가했다. 계정 전환 중 이전 사용자의 역할과 조직 표시를 제거하고, 실제 Clerk 세션의 키보드 조작·권한 거부와 5개 해상도의 캡처 20개를 확인했다. 독립 검토의 최종 결과는 APPROVE·CLEAR다.

단계 1의 로컬 구현과 품질 명령 11개가 모두 통과했다. 테스트 3,155개, 공개 E2E 194개, 플랫폼 E2E 33개와 변이 3개 검출·원본 해시 복구를 확인했다. 원문 읽기 warm P95는 대표 3.98ms·약 1MiB 13.21ms이며, 공개 초기 JS의 gzip 증가량은 보존한 2B 개발 빌드 대비 최대 12.53KiB다. [2C 단계 1 운영 반영 검토](operations/phase2c-1-release-review.md)에 적용 범위와 남은 확인을 정리했다. 다음 작업은 2B 운영 선행 조건, 2C 0007의 승인한 Neon 적용·배포·역할 확인, 기존 Neon의 원문 보관 계획과 배포·관리자 설정의 사용자 확인이다. 운영 확인이 남아 있으므로, 단계 1은 In Progress로 유지하고 단계 2 구현은 아직 시작하지 않는다.

2026-09-29 사용자 요청에 따라 별도 Private Blob 설치·연결의 선행 조건과 승인 요청을 취소했다. 원문은 기존 Neon DB에 바이트·길이·해시·조직 범위와 함께 보관하고, 현재 권한을 확인한 API로 제공하는 계획이다. 단계 2는 0008 스키마 → DB 원문 저장소 → CSV 순서로 조정하며, 기존 파일·행 한도와 원문·근거·백업 요구를 유지한다. 실제 DB 변경과 단계 2 구현은 아직 시작하지 않았다.

2026-09-29의 읽기 전용 운영 조회에서도 main과 최신 READY 배포는 ca28ac4다. 운영 /api/health는 DB 정상·sin1·ca28ac4를 반환하며, 2B·2C 작업 브랜치는 원격에 없다. Clerk 키의 변수 이름은 Development·Preview에만 있고, Production 인증·웹훅·플랫폼 관리자·발행자·Blob 변수의 이름은 현재 목록에 없다. Preview의 실제 역할 검증에는 기존 시험 관리자 이메일의 환경 설정 승인이 추가로 필요하며, 모든 운영 gate는 미완료로 유지한다.

2026-09-29 사용자 승인 뒤 작업 브랜치를 push해 커밋 e6a36f3의 [최초 미리보기 배포](https://ai-cost-dashboard-3uwemltpy-verydeeeeplearnings-projects.vercel.app)를 확인했다. 상태는 READY이며, Postgres 18·0001~0007 적용·공개 현재 버전 2026-06-workbook·generation 1과 익명 보호 API의 401을 확인했다. 실제 브라우저의 요약·Google 버튼·이메일 입력이 표시됐고, 콘솔 오류는 0개다. Production 프로젝트 변수의 기본 DB에는 새 기준정보·공개 포인터 테이블이 없으나, 실제 배포별 호스트·브랜치 ID의 직접 대조는 남아 있다. 사용자가 관리자 설정 방법을 질문해 [설정 안내](operations/clerk-setup.md#5-preview-플랫폼-관리자-설정)를 추가했으며, 최초 배포 확인 시점에는 관리자 이메일 등록도 남아 있었다.

이후 사용자가 본인 이메일로 로그인했다고 알렸고, PLATFORM_ADMIN_EMAILS를 Preview에 직접 저장했다. 변수 이름·대상 환경을 확인한 뒤 같은 커밋을 [새 미리보기 주소](https://ai-cost-dashboard-5ghsrh4g4-verydeeeeplearnings-projects.vercel.app)로 재배포했다(dpl_2bhmPcbyXbdGHE3WFpNNvrS19u1w, READY). 새 배포에 관리자 변수 이름이 포함됐고, DB 상태·공개 화면·가격 조회·익명 보호 API의 401이 정상이다. 이메일 값은 출력하거나 기록하지 않았으며, 사용자의 새 주소 재로그인과 실제 관리자 화면 접근 확인은 남아 있다. main 반영·운영 완료·태그는 미완료로 유지한다.

### main 반영과 운영 확인(2026-09-29)

사용자의 main 반영·push 요청으로 원격 main을 3f347a8까지 반영했다. 운영 배포 dpl_DX1Mf2DFpM2a7cnqETrLaSbvfCmT는 READY이며, 빌드가 Postgres 18에 0001~0007을 적용했다. 품질 명령 11개·단위와 통합 테스트 3,155개·공개 E2E 194개·실제 Clerk 플랫폼 E2E 33개가 다시 통과했다. 운영 상태 API의 DB·sin1·3f347a8과 공개 화면 6개·가격 조회 2개의 200을 확인했다.

Production에는 Clerk 공개 키·비밀 키·관리자 이메일 변수가 없으며, 보호 API는 503 PLATFORM_NOT_CONFIGURED다. Preview의 3개 변수를 Production에도 적용하는 별도 승인을 요청했고, 아직 외부 설정은 변경하지 않았다. 운영 인증·저장·승인·공개 링크·DB 유지·백업·사용자 검증과 태그는 미완료로 유지한다. 기존 feat/phase2b-platform과 작업 브랜치의 이력은 보존했다.

### 3.5 2C-H 요약 화면 정리와 GPU 하드웨어 비교(2026-09-29)

사용자는 2026-09-29에 main 기준 화면을 UI/UX 관점과 기업 담당자 관점으로 검토하도록 요청했다. 검토 결과는 [AI 비용 대시보드 의사결정 점검](https://claude.ai/artifact/SdFArPDD1ZnBfSUNMshbfX)에 있다. 검토는 요약 화면의 표시 4가지(UX1~UX4)와 하드웨어 비교 부재를 우선 과제로 정리했다. 사용자는 과제 2개를 계획 1개로 작성하도록 선택했고, [2C-H 계획](plans/PLAN_phase2c-hardware-summary.md)을 승인했다. 따라서 2C-H를 2C 단계 2 이전에 수행하고, 2C 단계 5는 2C-H가 구현한 기반 위에서 자동 수집과 검토·발행 연결을 완성한다.

사용자 결정은 D1~D4와 H1~H7이다. 예를 들어 하드웨어 비교는 2C 단계 5의 일부를 먼저 구현하고(D1), 업무 길이와 측정 길이가 다르면, 가장 가까운 시나리오를 근사값으로 계산에 사용한다(D2). 또한 자체 운영 후보 모델은 InferenceX 측정 모델로 다시 선정하고(D3), 참고 추정가는 사용자가 명시적으로 선택할 때만 계산에 사용한다(D4, H4). 곡선 그래프는 ECharts(Apache-2.0)를 비교 화면에서만 동적으로 불러온다(H7). 마지막으로 가격이 '검증 전'이면, 결론을 '조건부'로 표시하고(H1), InferenceX 스냅숏은 번들 JSON으로 시작한다(H6).

커밋 메시지 형식은 `<유형>: <한국어 설명>(2C-H<단계>단계 <하위 단계>)`이다. 운영 배포를 확인한 뒤에는 `phase2c-h<단계>` 태그를 추가한다. 2C 단계 1의 운영 Quality Gate와 Production 로그인 설정은 기존 절차로 계속 추적한다.

2026-09-29에 사용자 요청으로 작업 환경을 macOS로 이전했다. 원격 main(8bfd2dc)을 가져와 로컬 작업 브랜치를 다시 만들었고, 이후 2C-H의 로컬 구현을 단계 7-3까지 진행했다. 단계 7-1은 보고서, JSON, CSV에 하드웨어 대안의 측정 출처와 가격 출처를 기록했고, 7-2는 [벤치마크 스냅숏 갱신 절차](operations/benchmark-snapshot.md)와 문서 갱신을 마쳤다. 7-3은 증거, 코드, 문체의 3개 관점으로 전체를 재검토했고, 결함 8건(코드 7건, 증거 1건)을 테스트 우선으로 수정했으며, [2C-H 운영 반영 검토](operations/phase2c-h-release-review.md)를 작성했다. 운영 반영 검토는 운영 배포와의 차이(커밋 목록), 재검토 결과, 로컬 품질 근거, 사용자 확인 항목 5개, 운영 승인과 확인 순서, 태그 제안을 포함한다.

단계 1~4는 로컬 Quality Gate를 통과했다. 단계 5는 플랫폼 E2E를 제외한 품질 명령 10개와 5개 해상도 캡처를 확인했고, 단계 6은 단계 5와 같은 항목에 더해 변이 시험 3개를 확인했다. 단계 7은 코드의 최종 커밋 cc01680을 기준으로 같은 품질 명령 10개(테스트 3,557개, 공개 E2E 220개)를 확인했고, 5개 해상도 캡처는 소스 코드가 같은 16732bc에서 확인했다. 캡처 검토에서 찾은 표시 결함 1건은 16732bc에서 수정했다. 반면 플랫폼 E2E는 macOS 작업 환경에 `.env.platform.local`(Clerk 개발 키와 테스트 사용자 이메일 5개)이 없으므로, 사용자가 파일을 준비한 뒤 실행한다. 따라서 단계 5~7의 Quality Gate는 플랫폼 E2E를 실행할 때까지 미완료로 유지한다.

운영 상태 API는 반영 전인 2026-09-29에 commit 8bfd2dc를 반환했다. 따라서 반영 전의 운영에는 하드웨어 비교 화면이 있었지만, 단계 5-3의 수정 1건(측정점 정보 상자의 가격 출처와 운영점 값 행의 측정 출처), 단계 6의 하드웨어 대안 적용, 단계 7의 보고서·파일 기록과 7-3의 결함 수정은 없었다. 2C-H는 DB 마이그레이션을 추가하지 않았다. SC6의 병렬 구성 처리와 하드웨어 비교의 기본 가격 규칙은 2026-09-29에 사용자가 권장안을 선택했고, 4-0의 확정 후보 표와 가격 조사 대상은 같은 날 그대로 확정했다. 또한 사용자는 원격 main 8bfd2dc의 반영을 승인했다고 확인했고, 같은 날 플랫폼 E2E 전의 main 반영을 승인했다. 남은 작업은 운영 배포와 화면 확인의 기록, 플랫폼 E2E(사용자가 `.env.platform.local`을 준비한 뒤 실행), `phase2c-h1`~`phase2c-h7` 태그(별도 승인)다.

8bfd2dc 반영 시점의 기록은 다음과 같다. 2C-H 단계 1~5는 Windows 환경에서 로컬 Quality Gate(품질 명령 11개, 공개 E2E 211개, 플랫폼 E2E 33개)를 통과했고, 사용자 요청으로 원격 main을 8bfd2dc까지 반영했다. 또한 운영 상태 API의 DB 정상·sin1·8bfd2dc, 공개 화면 7개(`/hardware` 포함)와 가격 조회 API 2개의 200, 운영 `/hardware`의 그래프 표시를 확인했다. 따라서 플랫폼 E2E 33개의 통과는 8bfd2dc 기준이며, 이후 단계 5-3 수정과 단계 6·7을 포함한 main에서는 플랫폼 E2E를 다시 실행해야 한다.

### 3.6 2D 데이터 자동 반영, 공급업체별 가격, 모델 성능 비교와 화면 개선(2026-09-30)

사용자는 2026-09-30에 배치 수집과 동적 반영, 추론 서비스 기업·Neocloud·CSP의 공급업체별 가격 비교, 다른 관점의 개선점을 요청했고, 모델 성능 지표를 비교하는 별도 화면을 추가로 제안했다. 조사 4건의 결과와 결정 항목은 [AI 비용 대시보드 고도화 검토](https://claude.ai/artifact/YLEWZaSyGvuqF5TeZCgq7o)에 있다. 사용자는 결정 항목 E1~E14의 권장안 전체를 채택했고, [2D 계획](plans/PLAN_phase2d-enhancement.md)과 F1~F4의 권장안을 승인했다.

2D의 단계는 2C 단계 사이에 들어간다. 먼저 2D 단계 1~4(화면 판단 오류 수정, 모델 성능 스냅숏, 모델 성능 비교 화면, 첫 방문 안내와 임원 요약)를 2C 단계 2 전에 진행한다. 다음으로 2C 단계 2, 2D 단계 5, 2C 단계 3, 2D 단계 6, 2C 단계 4(단계 5 병행), 2D 단계 7, 2C 단계 6~7의 순서로 진행한다. 또한 2D 단계 2는 사용자의 Artificial Analysis 키 발급과 이용 조건 확인이 선행 조건이며, 키 값은 `.env.local`에만 등록하고 채팅과 커밋에 포함하지 않는다.

커밋 메시지 형식은 `<유형>: <한국어 설명>(2D<단계>단계 <하위 단계>)`이고, 운영 배포를 확인한 뒤에는 `phase2d-<단계>` 태그를 추가한다. 작업 브랜치는 `codex/phase2c-data-integration`을 계속 사용한다.

## 4. 작업 규칙

### 4.1 계획 문서와 진행 기록

- 현재 원본 계획은 `docs/plans/PLAN_phase2c-hardware-summary.md`(2C-H)이고, 2C의 나머지 범위는 `docs/plans/PLAN_phase2c-data-integration.md`다. 2C-H 계획과 2C 계획 파일을 직접 수정한다. 2B 기록은 `docs/plans/PLAN_phase2b-platform.md`에 보존한다.
- 하위 단계마다 RED에서 실패한 테스트 이름과 수를 기록한 뒤 구현한다. 또한 GREEN과 REFACTOR 뒤 품질 명령을 실행하고, 체크박스를 표시하며, Notes & Learnings의 단계 기록에 결과와 계획과 다르게 구현한 사항을 기록한다.
- 하위 단계를 마칠 때마다 `codex/phase2c-data-integration`에 커밋한다. 커밋 메시지 형식은 `<유형>: <한국어 설명>(2C-<단계>단계 <하위 단계>)`이고, 2C-H 계획의 작업은 `(2C-H<단계>단계 <하위 단계>)`를 사용한다.
- 단계를 마치면, 공통 품질 기준과 단계별 Quality Gate를 확인한다. 2B 단계 1은 main 반영 전에 증거(완료 표시와 기록의 근거), 코드(동작 오류와 보안), 문체의 3개 관점으로 재검토했고, 이후 단계도 같은 방식을 권장한다. 마지막으로 사용자 확인을 받아 main에 fast-forward로 반영하고, 운영 배포를 확인한 뒤 `phase2c-<단계>` 태그를 추가한다.

### 4.2 품질 명령

```bash
pnpm typecheck
pnpm lint
pnpm format:check
pnpm lint:arch
pnpm db:check
pnpm test:coverage
pnpm test:e2e
pnpm test:e2e:platform
pnpm check:static
pnpm build
pnpm audit --prod
```

`pnpm test:e2e`는 `pnpm build`와 `pnpm start --port 3100`으로 서버를 시작한다. 2C의 각 단계는 품질 명령 11개를 모두 실행한다. 커버리지 기준은 도메인과 애플리케이션 90% 이상, DB 어댑터 80% 이상, HTTP 경로 70% 이상이다.

### 4.3 사용자 확인이 필요한 작업

에이전트는 표의 작업을 실행하기 전에 사용자의 명시적인 동의를 받아야 한다.

| 작업                                    | 이유                                                                         |
| --------------------------------------- | ---------------------------------------------------------------------------- |
| main push와 태그 push                   | main push는 운영 배포를 실행하고, 빌드가 운영 DB에 마이그레이션을 적용한다   |
| 작업 브랜치 push                        | 미리보기 배포가 실행되고, 빌드가 미리보기 환경 변수로 `db:deploy`를 실행한다 |
| Vercel 환경 변수의 추가, 변경, 삭제     | 다음 배포의 동작이 달라진다                                                  |
| Marketplace 연동과 프로젝트 설정의 변경 | 외부 서비스의 설정이 달라진다                                                |
| 저장소 공개 범위 변경                   | 저장소는 비공개로 유지한다                                                   |

반면 에이전트가 수행할 수 없고, 사용자가 직접 수행해야 하는 작업도 있다. 예를 들어 공급업체 계정 생성과 약관 동의(단계 4-0의 Clerk 설치), 결제와 요금제 변경(GitHub 결제 문제 포함), DB 삭제 같은 영구 삭제, 로그인 승인(`vercel login`의 기기 코드 승인), Clerk E2E 고정 사용자 5명 생성이 사용자 작업이다. 따라서 에이전트는 절차를 안내하고, 사용자가 작업을 마치면, 결과를 확인한다.

### 4.4 비밀 값 처리

- `.env.local`, `.env.platform.local`, DB 연결 주소, Clerk 키, `VERCEL_OIDC_TOKEN`은 출력하거나 커밋하지 않는다.
- `vercel env ls`로는 변수 이름, 형식, 환경만 확인하고, 값 열의 문자열도 인용하지 않는다.
- 연결 주소의 형식은 운영 문서의 '운영 환경 변수 확인' 절의 방법으로 확인한다. 확인 명령은 값 대신 사실(연결 풀 여부, 지역)만 출력한다.
- 로컬에서 운영 환경 변수로 `pnpm db:deploy`를 실행하면, 운영 DB에 마이그레이션이 적용된다. 따라서 운영 마이그레이션은 main 배포의 빌드 명령으로만 실행한다.

### 4.5 한국어 문체

문서, 주석, 커밋 메시지, 테스트 이름, 대화는 사용자의 한국어 문체 규칙을 따른다. 전체 규칙은 `C:\Users\aquap\.claude\CLAUDE.md`의 '한국어 문체 규칙'이고, 관리자가 직접 고친 기준 예시는 `C:\Users\aquap\Documents\Codex\2026-09-02\ek\outputs\ACP_지미설계_설명_v0.2_쉬운문장.html`이다. 핵심 규칙은 8가지다.

1. 문서는 평서체 '~다', 대화 답변은 '~습니다'를 사용한다.
2. 동작은 뜻이 드러나는 한자어 동사로 표기한다. 예를 들어 '걸다' 대신 '설정한다', '가르다' 대신 '구분한다'를 사용한다.
3. 업계 표준 용어를 사용하고, 프로젝트 안에서만 통하는 조어를 사용하지 않는다.
4. 숫자는 아라비아 숫자와 단위로 표기한다(예를 들어 28개, 4주).
5. 주어와 목적어를 생략하지 않고, 지시어('그 자리', '여기서') 대신 구체적인 명사를 사용한다.
6. 인과와 대조는 '따라서', '반면', '또한', '예를 들어', '먼저·다음으로·마지막으로'로 드러낸다.
7. 연결어미 뒤에는 쉼표를 표기하고, 열거는 'A, B, C'로 표기하며, 인용 부호는 ' '를 사용한다.
8. 줄표, 비유, 경구, 2인칭 '당신'을 사용하지 않고, 문단은 3~5문장으로 구성한다.

### 4.6 설계와 외부 자료 규칙

- Clean Architecture의 의존 방향을 지킨다. 도메인은 외부 패키지를 가져오지 않고, 유스케이스는 포트에만 의존하며, DB 패키지는 `src/infrastructure/db/`에서만 가져온다. `pnpm lint:arch`가 계층 규칙을 검사한다.
- 화면을 바꾸는 단계는 1920×1080을 기준으로 먼저 설계하고, 5개 해상도의 캡처를 검토한다(`pnpm screens`, 해상도는 계획의 CRITICAL INSTRUCTIONS 참고).
- 2C의 InferenceX 연동은 공개 API와 출처 표시만 사용하고, InferenceX 앱 코드(GPL-3.0)를 복사하지 않는다.

## 5. 환경 정보

| 항목          | 값                                                                                                                                                                                                                                                                                           |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GitHub 저장소 | `verydeeeeplearning/ai-cost-dashboard`(비공개), 기본 브랜치 `main`                                                                                                                                                                                                                           |
| 작업 브랜치   | `codex/phase2c-data-integration`. 로컬 브랜치는 main(c033b64)과 같은 커밋이다. 원격 작업 브랜치는 e6a36f3에 남아 있으며, 작업 브랜치 push는 미리보기 배포를 실행하므로 별도 승인을 받는다. 2B의 `feat/phase2b-platform`은 554163a에서 유지한다                                               |
| Vercel        | 팀 `verydeeeeplearnings-projects`, 프로젝트 `ai-cost-dashboard`, Hobby 요금제. main push는 운영 배포, 다른 브랜치 push는 미리보기 배포를 실행한다                                                                                                                                            |
| 운영 주소     | https://ai-cost-dashboard-six.vercel.app, https://ai-cost-dashboard-verydeeeeplearnings-projects.vercel.app                                                                                                                                                                                  |
| 빌드와 함수   | 빌드 명령 `pnpm db:deploy && pnpm build`, 함수 지역 `sin1`(`vercel.json`), Vercel의 Node.js 24.x(로컬과 CI는 22)                                                                                                                                                                             |
| 배포 보호     | Vercel 배포 보호 꺼짐(`ssoProtection: null`), Git fork 보호 켬                                                                                                                                                                                                                               |
| Neon          | 리소스 `neon-erin-house`, 지역 `sin1`(`ap-southeast-1`), Free 요금제, Neon Auth 끔, Postgres 18, Production과 Preview에 연결                                                                                                                                                                 |
| 환경 변수     | Neon 변수 16개(Config 형식)와 `PLATFORM_REQUIRED=database`, Production과 Preview에만 등록                                                                                                                                                                                                    |
| Clerk         | 설치와 Development·Preview 연결 완료. Google OAuth와 이메일 인증 코드 사용, 시험 사용자 5명과 플랫폼 E2E 33개 확인(3f347a8 반영 시점). Production 키와 웹훅은 대기                                                                                                                           |
| CI            | 사용하지 않는다(2026-09-28 사용자 결정). 원격 CI 비활성화 완료, CI 파일은 작업 브랜치와 main(3f347a8 반영)에서 제거                                                                                                                                                                          |
| 로컬 환경     | 2026-09-30의 작업은 Windows 11(PowerShell과 Git Bash, Node.js 22.20.0, Vercel CLI 60.1.3 인증 완료, GitHub CLI 설치)에서 수행했다. `.env.local`(Artificial Analysis 키 포함)과 `.env.platform.local`이 준비되어 있다. 2026-09-29에는 macOS(Darwin 25.5, zsh, Node.js 22.23.2)에서도 작업했다 |

## 6. 자주 사용하는 명령

로컬 DB와 플랫폼 개발 서버의 실행 명령은 3개이고, 자세한 절차는 운영 문서의 '로컬 개발' 절에 있다.

```bash
pnpm db:local
pnpm dev:platform
pnpm db:deploy --local
```

운영 배포와 설정의 확인 명령은 6개이고, 모두 읽기 전용이다.

```bash
vercel env ls
vercel ls ai-cost-dashboard
vercel inspect <배포 주소> --wait --timeout 5m
vercel inspect <배포 주소> --logs
curl -s https://ai-cost-dashboard-six.vercel.app/api/health
gh run list --limit 3
```

InferenceX 벤치마크 스냅숏의 갱신 명령은 1개이고, 검토와 번들 등록 절차는 [벤치마크 스냅숏 갱신 절차](operations/benchmark-snapshot.md)에 있다.

```bash
pnpm benchmarks:snapshot
```

## 7. 주의 사항

- **작업 브랜치 push**: 다른 브랜치의 push는 미리보기 배포를 만들고, 빌드가 `db:deploy`를 실행한다. 따라서 Neon의 Preview 설정(3.1의 1)을 확인하기 전에는, 미리보기 배포가 운영 DB에 마이그레이션을 적용할 수 있다.
- **Neon 대시보드 설치의 기본값**: 대시보드 설치 화면의 기본값은 지역 Washington, D.C.(`iad1`)와 Neon Auth 켬이다. 첫 설치(`neon-erin-pillow`)가 기본값으로 생성되었고, Neon은 생성 뒤 지역을 변경할 수 없으므로, 사용자가 DB를 삭제한 뒤 CLI 명령으로 다시 만들었다(운영 문서의 'Neon 연동' 절).
- **`vercel integration add`의 스킬 설치**: 명령이 공급업체의 AI 에이전트용 스킬을 `.agents/skills/`, `skills-lock.json`, `.claude/skills/`(연결 폴더)에 설치한다. 사용자는 2026-09-27에 Neon 스킬 삭제를 선택했다. 연결 폴더(junction)는 `cmd //c rmdir <경로>`로 먼저 해제한 뒤, 연결 대상 폴더를 삭제해야 한다.
- **빌드 로그의 비밀 값 표시**: Vercel 빌드 로그는 환경 변수 값과 같은 문자열을 `[REDACTED]`로 표시한다. 따라서 `db:deploy`가 출력한 대상 호스트 이름은 로그에서 확인할 수 없다.
- **Node.js 주 버전**: Vercel 빌드는 Node.js 24.x를 사용하고, 로컬과 CI는 22를 사용한다. 또한 `package.json`의 `engines`(`>=22.12.0`)는 빌드 로그에 주 버전 자동 상향 경고를 출력한다.
- **Windows 파일 편집**: Python의 `write_text`는 줄바꿈을 CRLF로 저장하므로, `write_bytes`로 LF를 유지한다. 또한 Git Bash의 heredoc은 백슬래시를 변환하므로, 스크립트는 파일로 작성하고, `vercel api` 호출에는 `MSYS_NO_PATHCONV=1`을 지정한다.
- **E2E 서버 재사용**: Playwright는 CI가 아니면 포트 3100에서 실행 중인 서버를 재사용한다. 따라서 이전 빌드의 서버가 실행 중이면, 새 코드 대신 이전 서버를 테스트하므로, 실행 전에 포트 3100을 확인한다.
- **Vitest 테스트 이름**: `$변수` 바로 뒤에 한글이 이어지면, 보간이 한글까지 변수 이름으로 해석한다. 따라서 변수 뒤는 ')'나 공백으로 끝낸다.
- **조건 표의 여유 폭**: CSS를 수정한 뒤 17px 세로 스크롤 막대가 있는 1440×900 화면의 조건 표 여유 폭은 Windows 38.2px, Ubuntu 24.04 27.6px이다. Ubuntu 공개 E2E 184개가 통과했다. GitHub Actions 실행 환경의 확인은 사용자 결정 D12에 따라 적용 대상에서 제외한다(Task 1.39, 1.40).
- **PGlite 테스트**: Vitest `db` 프로젝트는 동시 실행 파일 2개, 테스트 제한 시간 30초를 사용한다. PGlite 인스턴스 생성에 1.8~4.9초가 필요하므로, 부하가 높으면, 제한 시간 초과가 발생할 수 있다.
- **Neon 사용량**: `/api/health`는 인증 없이 요청마다 DB 질의를 실행한다. 따라서 주 1회 compute 사용 시간을 점검하고, 월 한도(100 CU-hour)의 70%를 초과하면, 계획의 위협 S8 대응을 적용한다.
- **다른 제품 주소**: https://ai-cost-dashboard.vercel.app 은 AI Cost Dashboard와 관련 없는 다른 회사의 제품이다. 운영 확인에는 5절의 운영 주소만 사용한다.
- **벤치마크 스냅숏 파일**: 배포한 스냅숏 파일과 `bundled-benchmarks.ts`의 불러오기 항목은 수정하거나 삭제하지 않는다. 형식 4 시나리오가 스냅숏 ID와 내용 해시를 고정하므로, 항목이 없으면, `UNKNOWN_SNAPSHOT`으로, 내용이 바뀌면, `SNAPSHOT_HASH_MISMATCH`로 저장 개정본의 재계산이 거부된다.
- **macOS 셸**: macOS에는 `timeout` 명령이 없다. 또한 zsh는 `--include=*.ts` 같은 인자의 `*`를 파일 이름으로 확장하므로, 인자를 따옴표로 감싸거나 경로를 직접 지정한다.

## 8. Claude Code로 이어받는 경우

Claude Code는 저장소의 `CLAUDE.md`(`AGENTS.md`를 가져온다)를 자동으로 읽는다. Windows 환경에서는 전역 규칙 `C:\Users\aquap\.claude\CLAUDE.md`도 읽고, 프로젝트 메모리는 `C:\Users\aquap\.claude\projects\C--Users-aquap-Desktop-AI-Cost-Dashboard\memory\`에 있으며, `MEMORY.md`가 색인이다. 반면 macOS 작업 환경에는 전역 규칙 파일이 없으므로, 문체 규칙은 4.5절의 요약을 따르고, 프로젝트 메모리는 `~/.claude/projects/-Users-second-brain-Desktop-ai-cost-dashboard/memory/`를 사용한다.

서브에이전트를 사용하면, 결과를 파일로 받고, 에이전트 1개에 질문 1개를 배정한다. Windows 환경에서 결과가 누락되면, `C:\Users\aquap\.claude\tools\read_subagent_report.py`로 트랜스크립트에서 회수한다. 단계 1 재검토 보고서 3건은 이전 세션의 임시 폴더에만 있으므로, 계획 문서 Notes의 요약을 참고한다.
