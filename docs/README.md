# 문서 안내

**2026-10-17 고객 시연 검증 확정:** 60개 사례의 화면·정상 API·CSV와 독립 수치 대사, 12개 대표 조작을 확인했습니다. 전체 84개 기준은 로컬 확인 완료 79개·미완료 5개이며 28개 작업은 25개 확인 완료·3개 미완료입니다. 미완료는 CDA-064·065·074·075·076(간헐 CSV 통신, GET 감사 쓰기, 성능, 최종 버전 5세션 부하, 공통 품질)입니다. 실제 고객·Clerk/운영 PG·외부 배포·실모델은 미검증이고 push·태그·운영 DB 이행은 하지 않았습니다. [검증 보고서](operations/customer-presentation-scenarios/verification-20261016/verification-report.md), [84개 기준표](operations/customer-presentation-scenarios/verification-20261016/acceptance-review.md), [남은 문제](operations/customer-presentation-scenarios/verification-20261016/remaining-issues.md), [실행 안내](operations/customer-presentation-scenarios/verification-20261016/execution-guide.md)를 먼저 확인합니다. 실제 구현은 통합 worktree이며 source-checkpoint-26과 최종 생산 build12를 사용합니다. 아래 기록은 각 시점의 이력입니다.

**2026-10-15 Enterprise 홈 P3·P4:** [남은 실행 계획](plans/PLAN_enterprise-home-completion.md)과 [결과](operations/enterprise-home-completion-20261015/README.md)에 배치·고정 검증 재사용·조직 요청 공유, 146개 회귀와 같은 Next 생산 전후 비교를 기록합니다. 실제 브라우저 새로고침 p50/p95는 888/1223→462/730ms이며 최댓값 악화·측정 도구 차이·PC 동시 부하·개발 서버 종료도 구분합니다. 25/50/500개·501거부와 동시 요청의 기능 검증, 새 합성 DB의 3201 복원을 마쳤습니다. 동시20 batch 속도는 악화됐고 기존 전체 품질·운영 성능 목표 완료를 뜻하지 않습니다.

**2026-10-13 최적화 설계 구현 계획:** [마스터 계획](plans/PLAN_token-supply-chain-optimization.md)에 현재 설계 개정 2의 4단계·24개 planned 작업을 작성했습니다. 실제 소스·시험·SQL 제약을 읽어 파일/계약·기존 재사용·신규 제안·RED/GREEN·파일 소유/병렬 인계와64개 기준의 주 책임을 연결했습니다. 신규 HTTP는 네 개이며 별도 요구/검증 플랫폼·DAG·튜닝·scheduler·최적화를 되살리지 않습니다. 실제 구현·시험·빌드·고객/DB·운영 반영은 진행하지 않았습니다.

**2026-10-13 Enterprise 의사결정 범위 축소:** [현재 설계](design/token-supply-chain-optimization/README.md)는 구매/FinOps·운영/최소 연동·UX의 독립 검토를 반영한 개정 2입니다. [축소 근거](design/token-supply-chain-optimization/09-enterprise-scope-reduction.md)에 핵심 9개·통합 4개·신규 비범위 2개·기존 재사용 1개, 신규 HTTP 4개·현재 수용 기준 64개/제외 16개를 정리했습니다. 범용 DAG·개선곡선 solver·튜닝·scheduler·신규 투자 최적화·독립 검증 운영을 덜고 품질/SLO·총원가·공급·현금·권리·관측과 기존 Main/Enterprise를 유지합니다. 코드·고객·운영 변경이 아닙니다.

**2026-10-13 이전 전체 원안 기록:** 원안은 24개 결정·16개 보강 기능·7개 화면 책임·16개 그래프를 제품·화면·데이터·계산·API/저장·합성 검증·구현 순서로 연결했습니다. 원안의 80개 기준은 [현재 설계](design/token-supply-chain-optimization/README.md)의 64개 planned/16개 retired로 개정했고 원안 ZIP을 보존했습니다. 기존 Main/Enterprise와 ACP 시각 계약·완료 기록은 유지하며 신규 구현·고객 연결·운영 검증을 뜻하지 않습니다.

**2026-10-13 METR·의사결정·앱 보강 조사:** [통합 보강 목록](research/token-supply-chain-20261012/13-application-enhancement-backlog.md)에 METR 시간 지평·예산 대비 개선과 종합 자료를 연결한 24개 결정·16개 정식 기능 후보를 정리했습니다. [현재 앱 소스 대조](research/token-supply-chain-20261012/11-application-coverage.md)로 기존 비용·승인·성과 책임과 공개 분석→D02 전달 간극을 구분했습니다. 조사·제안이며 제품 구현·고객 연결·운영 검증은 진행하지 않았습니다.

**2026-10-12 Token Supply Chain 데이터 조사:** [종합 조사와 확보 우선순위](research/token-supply-chain-20261012/README.md)에 AA 공개 API 31개·InferenceX 공개 GET 50개와 품질·공급 가격·국내 전력/임금/경제·최소 관측 연동·공급 정책 자료를 정리했습니다. 명세 확인·소규모 응답 확인·미확인 수치와 권리를 구분합니다. GPT-6.1 Sol 병렬 조사와 독립 검토 결과이며 제품 구현·실제 고객 연결·운영 검증 완료를 뜻하지 않습니다.

**2026-10-12 ACP 제품군 UI/UX 로컬 구현:** Enterprise 우선의 [설계안](design/acp-token-supply-chain-optimizer/README.md)에 따라 브랜드·셸·테마·상단 네 기능과 D01~D04·X01의 정보 순서를 적용했습니다. Main의 계산·경로를 보존하면서 공통 체계를 연결했습니다. [구현 계획](design/acp-token-supply-chain-optimizer/05-implementation-plan.md)과 [검증 기록](operations/acp-ui-20261012/README.md)에서 구현·검증·남은 범위를 구분합니다. 실제 제품 간 연결·운영 반영과 기존 전체 Enterprise 검증의 완료를 뜻하지 않습니다.

**2026-10-11 투자 승인·현금 검토·실행 증거:** GPT-6.1 Sol 병렬 작업으로 DWI-30의 양수 승인·예산 SQL/HTTP 경로, DWI-31의 고정 D03 화면과 G06 지급 일정, DWI-32의 실행 계획·불변 적용 증거 API를 연결했습니다. 관련 회귀 25개 파일·117건과 타입·lint·format·계층·정적·DB 스키마 검사를 통과했습니다. [최신 통합 기록](operations/enterprise-decision-workflow/implementation-20261010/approval-review-execution-20261011/README.md)을 먼저 읽습니다. 48 DWI는 verified_local 7개/implemented_local 2개/in_progress 25개/planned 14개이며 기존 55/180 범위를 유지합니다. 승인 명령 UI·초기/자본 지급 분류·자동 실행 feed·D04와 전체 검증은 남았습니다. 8GiB·고객 연결 보류를 유지했고 push·운영 반영은 하지 않았습니다.

**2026-10-11 구현을 재개했습니다.** [검토 요청·투자 조합 통합 기록](operations/enterprise-decision-workflow/implementation-20261010/review-portfolio-20261011/README.md)에서 현재 구현·검증·남은 범위를 확인합니다.

**아래는 2026-10-11 재개 전 중단 기록입니다.** [2026-10-11 중단 인수인계](handoff/20261011-pause/README.md)에 마지막 검증 완료 커밋과 후속 미커밋 작업, 실패·중지 시험, 재개 순서를 기록했습니다. 다음 담당자는 이 기록을 먼저 확인합니다.

현재 구현 상태는 [HANDOVER](HANDOVER.md)의 상단과 주제별 인수인계에서 확인한다. 각 계획은 요구사항·결정·검증·남은 작업의 원본이며, 운영 기록은 실제 적용과 확인 범위를 기록한다. 과거 기록의 승인 대기·로컬 완료 문구가 상단의 최신 기록과 다르면, 기록 날짜와 적용 범위를 함께 확인한다. 이 목록은 문서의 역할을 안내하며 승인·운영 결과를 새로 확정하지 않는다.

## 먼저 읽을 문서

1. [루트 시작 문서](../README.md)와 [AGENTS.md](../AGENTS.md)에서 실행·작업 규칙을 확인한다.
2. [HANDOVER](HANDOVER.md)와 [의사결정 흐름 인수인계](HANDOFF_decision-workflow.md)에서 현재 상태와 남은 작업을 확인한다.
3. [제품 설계](../DESIGN.md), [상세 설계](design/DESIGN_decision-workflow.md), [DW 실행 계획](plans/PLAN_decision-workflow.md)에서 제품 조건과 구현 범위를 구분한다.
4. 변경할 영역의 계획과 운영 문서를 확인한다. 기존 AGENTS가 요구하는 2B·2C·2C-H·2D·아시아 GPU·Scrapling 계획의 읽는 규칙도 유지한다.

## 계획과 설계

| 문서 | 역할 |
| --- | --- |
| [Enterprise 홈 성능 최적화 설계](design/DESIGN_enterprise-home-performance.md) | 동일 snapshot 조회·검증 재사용과 전체 목록 계약 보존의 설계입니다. 2026-10-15 [1차 결과](operations/enterprise-home-first-optimization-20261015/README.md)에 이어 [목록 배치 계획](plans/PLAN_enterprise-home-batch-optimization.md)과 [배치 결과](operations/enterprise-home-batch-optimization-20261015/README.md)에 네 evidence 테이블의 조회 감소·75개 회귀·현재 원천 제한·페이지 대조와 실제 지연의 확인 범위를 기록합니다. 이후 [P3·P4 결과](operations/enterprise-home-completion-20261015/README.md)에 안건·평가·서비스 배치·146개 회귀·생산 전후·규모/동시성·3201 복원을 연결했습니다. |
| [최적화 설계 구현 계획](plans/PLAN_token-supply-chain-optimization.md) | 4단계·24개 planned 작업, 실제 파일/계약·호환/저장 gate·병렬 소유권·64개 기준 주 책임입니다. 현재 설계 범위를 유지하며 기존 완료 기록은 보존합니다. |
| [Token Supply Chain 현재 상세 설계](design/token-supply-chain-optimization/README.md) | Enterprise 의사결정 개정 2입니다. 핵심 9개·통합 4개·신규 비범위 2개·기존 재사용 1개, 신규 HTTP 4개, 64개 planned/16개 retired입니다. 원안·연구·기존 완료 기록과 공급·총원가·현금·관측을 유지합니다. |
| [Enterprise 의사결정 시스템 상세 구현계획](plans/PLAN_enterprise-decision-workflow-implementation.md) | 2026-10-10 상세 설계와 Main 재사용 기준의 8개 단계·48개 작업입니다. 수정 파일·API/DB·RED/GREEN·완료 증거와 신규40/기존180 기준을 연결합니다. 계획 작성이며 신규 구현 완료 기록이 아닙니다. |
| [Enterprise 의사결정 화면과 백엔드 상세 설계](design/DESIGN_enterprise-decision-backend.md) | 2026-10-10 후속 설계 제안입니다. 네 화면·최소 자동 연동·공개 추정·그래프·API·저장·검증을 연결하며 기존 55개 작업·180개 기준과 고객 연결 보류를 유지합니다. |
| [2차 개발 로드맵](plans/PLAN_phase2-roadmap.md), [2A](plans/PLAN_phase2a-wide-dashboard.md) | 개발 순서와 앞선 화면·계산 구현 기록이다. |
| [2B](plans/PLAN_phase2b-platform.md) | DB, 인증·권한, 프로젝트, 시나리오, 승인 예산의 계획이다. |
| [2C](plans/PLAN_phase2c-data-integration.md) | 가격·성능·환율·실적 데이터 연동의 계획이다. |
| [2C-H](plans/PLAN_phase2c-hardware-summary.md), [2D](plans/PLAN_phase2d-enhancement.md) | 요약·GPU 비교와 자동 반영·공급업체 가격·모델 비교의 계획이다. |
| [아시아 GPU 가격](plans/PLAN_asia-gpu-pricing.md), [Scrapling 전환](plans/PLAN_scrapling-integration.md) | 지역 가격과 HTML 수집 경로의 후속 계획이다. |
| [사용 가이드 제작](plans/PLAN_user-guide-html.md) | 문서 제작·검증·수동 확인의 계획이다. |
| [초기 MVP](plans/PLAN_decision-dashboard-mvp.md) | 앞선 MVP의 계획과 구현 근거다. 현재 완료 상태는 최신 인수인계와 대조한다. |
| [TCA·ClusterMAX 구현계획](plans/PLAN_tca-clustermax-implementation.md), [상세 설계](design/DESIGN_tca-clustermax.md) | 전체 4개 영역의 7단계·52개 작업, 데이터·권한·호환·UI·검증·운영 전환 계획이다. 구현은 미착수다. |

## 운영과 사용자 안내

| 문서 | 역할 |
| --- | --- |
| [플랫폼 운영](operations/platform-runbook.md), [Clerk 설정](operations/clerk-setup.md) | 로컬 DB·로그인·배포·마이그레이션·복원 절차다. |
| [가격 수집](operations/price-ingestion.md), [예약 수집](operations/scheduled-ingestion.md), [Scrapling](operations/scrapling-ingestion.md) | 원문 조회·후보 검토와 수집 경로의 운영 절차다. |
| [벤치마크 스냅숏](operations/benchmark-snapshot.md), [모델 성능](operations/model-performance-snapshot.md), [AA 무료 경로](operations/artificial-analysis-free.md) | 스냅숏·출처·이용 범위·발행·철회 절차다. 배포한 원문을 유지한다. |
| [환율](operations/exchange-rates.md), [청구 실적](operations/billing-actuals.md) | 환산·실적 자료의 등록·검증 절차다. |
| [2B 운영 검토](operations/phase2b-release-review.md), [2C-1](operations/phase2c-1-release-review.md), [2C-H](operations/phase2c-h-release-review.md), [2C-7](operations/phase2c-7-release-review.md) | 단계별 승인·운영 적용의 기록이다. |
| [DW 운영 검토](operations/decision-workflow-release-review.md), [수용 검증](operations/decision-workflow-acceptance.md), [데이터 운영 기록](operations/decision-workflow-data-activation.md) | DW 기능·현재 자료·실제 배포·수동 확인의 근거다. |
| [브라우저 기능 검토](operations/browser-functional-audit-2026-10-03.md) | 2026-10-03 화면 보완과 실제 확인 기록이다. |
| [Private Blob 설정](operations/private-blob-setup.md), [플랫폼 성능 확인](operations/platform-performance-check.md) | 비공개 백업과 성능 확인 절차다. |
| [사용 가이드](user-guide/README.md) | 실제 HTML 가이드, 촬영·제작 파일, 검증과 남은 수동 확인을 안내한다. |

## 초기 자료와 정리 기록

[초기 서비스 구성안](../AI-Cost-Web-Plan.ko.md)과 [모듈 후보](../AI-Cost-Module-Design.ko.md)는 확정 제품 명세와 구분한다. 다만 현재 계획의 계약·수식 근거가 이 문서들을 참조하므로 원래 경로를 유지한다. `sources/batch-1~7`, [셀 기록](../source-cells.json), [대조 결과](../source-review.json), [검토 설명](../sources/reviewed-sources.json)은 출처·추출·대조의 증거다. 루트 Python 스크립트는 이 재현 경로를 사용하고, 외부 원문 DOCX는 이번 저장소 조사 범위에 포함하지 않는다.

[20261003-232638 정리 기록](maintenance/repository-cleanup/20261003-232638/REPORT.md), [단일 원장](maintenance/repository-cleanup/20261003-232638/MANIFEST.csv), [복원 안내](maintenance/repository-cleanup/20261003-232638/RESTORE.md)는 검토 폴더 밖에 보존한다. `_DELETE_REVIEW/`는 활성 문서·코드·Agent 지침의 출처가 아니다. 원본 보관본과 원위치 HOLD 목록은 사람이 검토해야 하며, 폴더 생성이나 파일 이동은 삭제 승인이 아니다.
