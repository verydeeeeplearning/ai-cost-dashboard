# 문서 안내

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
