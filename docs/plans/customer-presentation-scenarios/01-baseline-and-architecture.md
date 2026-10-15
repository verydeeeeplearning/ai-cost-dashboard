# 01 기존 구현과 연결 설계

이 문서는 2026-10-16 소스 조사 기준입니다. 구현 파일의 존재와 실제 실행 통과는 구분합니다. 현재 제품 시험을 실행한 결과가 아닙니다.

## 1. 작업 위치와 보존 대상

실제 통합은 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration`, Desktop 원본은 `C:/Users/aquap/Desktop/AI Cost Dashboard`입니다. 조사 HEAD는 `ca176a641ec14bd0edee45ea78e32f881e7f7d38`이며 Next 16.3.8·React 19.3.0·TypeScript 6.0.3·PGlite 0.5.8이 package.json에 지정돼 있습니다. 설치본·lockfile은 착수 시 다시 대조합니다.

기존 미커밋, 시연 서버, DB, 출력·사진·고정 원문을 보존합니다. 작업 시작에 소유 파일·실행 프로세스·저장량을 기록합니다. 현재 브랜치를 다른 worktree의 과거 브랜치로 바꾸거나 무차별 cherry-pick하지 않습니다. 제품 수정은 최신 통합에서 하고 Desktop에는 안내 문서만 연결합니다.

Next 페이지·route 코드를 수정하기 전에 설치된 node_modules/next/dist/docs에서 해당 라우팅·서버/클라이언트 경계·검색 인자 가이드를 읽습니다. 이 계획의 제안 경로를 설치본 검증을 마친 코드 계약으로 간주하지 않습니다.

## 2. 재사용할 구현과 남은 연결

| 기능 | 확인한 기존 파일 | 확인한 내용 | 이번 변경 |
|---|---|---|---|
| 업무·안건 | [services](../../../src/application/enterprise/use-cases/services.ts), [decisions](../../../src/application/enterprise/use-cases/decisions.ts) | 생성·개정·목록·평가·고정·선택 메서드 | 여러 업무·안건의 seed와 이름 기반 선택 |
| 운영 공수 | [operating-time](../../../src/domain/enterprise/operating-time.ts), [operations](../../../src/application/enterprise/use-cases/enterprise-operations.ts) | 채택·재시도·검수·재처리·운영 시간, 개정·감사 저장 | 사례별 입력·서비스 참조 연결 |
| 공유 자원 | [allocation](../../../src/domain/enterprise/resource-allocation.ts), [서버 원장](../../../src/app/enterprise/server/server-shared-resource-ledger-panel.tsx) | 가중/비율·미배분·반올림, 배부 원장 | 다양한 자원·기간·소비자 선택 |
| 계약·투자 | [investments](../../../src/application/enterprise/use-cases/investments.ts), [전환](../../../src/domain/enterprise/contract-transition-timeline.ts) | 개정·조합 평가·고정·선택·한도·예산 | 사례별 계약·조합과 기존 미완 연결 대사 |
| 실적·상품 | [observations](../../../src/application/enterprise/use-cases/observations.ts), [상품 계산](../../../src/domain/enterprise/product-unit-economics.ts) | 관측/매출 검증·확정·정정, 구간 가격·지원비 | 여러 업무·상품 조건의 자료 공급 |
| 작업 홈 | [home DTO](../../../src/application/enterprise/dtos/decision-home.ts), [home client](../../../src/app/enterprise/decision-home-client.tsx) | authorized_work_items 집계, 연결 안건 추이 | 현재 집계 유지, 전체 사례 목록 별도 연결 |
| 기존 단일 시연 | [demo-screen-clients](../../../src/app/enterprise/demo-screen-clients.tsx), [화면 경로](../../../src/application/enterprise/dtos/screen-context.ts) | support·assist·PF-Q4 등 고정 대상, 일부 브라우저 저장 | 회귀 보존, 새 자료의 주 저장 경로로 혼용하지 않음 |
| 서버 화면 | [server-workspace-client](../../../src/app/enterprise/server-workspace-client.tsx), [bootstrap 타입](../../../src/app/enterprise/server/server-workspace-types.ts) | 11개 서버 화면, 단일 bootstrap | 선택 사례의 고정 참조로 초기화 |
| 세션 참조 | [server-workspace-session](../../../src/app/enterprise/server/server-workspace-session.ts) | URL/sessionStorage 참조, localhost 전용 토큰 | 사례·세션별 key와 오래된 링크 처리 |
| 고객 보류 | [customer-page](../../../src/app/enterprise-customer-page.tsx), [customer-client](../../../src/app/enterprise-customer-client.tsx) | 전역 보류·Clerk·customer scope | 실제 고객 진입 유지, 전용 demo 경로에서 기존 패널 연결 |
| 관측 profile | [profile DTO](../../../src/application/enterprise/dtos/synthetic-company-settings.ts), [fixed reader](../../../src/infrastructure/enterprise/fixed-synthetic-company-profiles.ts) | 고정 선택·고객지원 모집단/role 계약 | 지원 사례만 이용, 다른 업무는 기존 관측 입력 경로 |
| 로컬 Next | [uiux-next-server](../../../test/support/uiux-next-server.ts), [fixture](../../../test/support/enterprise-ui-v6v7-fixture.ts) | 합성 인증·단일 bootstrap·현재 격리 DB | 시험 코드 의존을 분리한 전용 구성, 디스크 저장 |

## 3. 선택한 구현 방향

기존 domain 계산·application use-case·repository·HTTP factory·UI 패널을 사용합니다. 새로 필요한 것은 준비 자료, 자료를 넣는 실행 도구, 사례 조회와 선택 문맥, 표시 정리입니다. 엔진·승인 정책·새 역할 체계·새 업무 이벤트를 만들지 않습니다.

사례 목록은 presentation catalog의 얇은 조회입니다. 하나의 항목은 기존 service/case/resource/contract/portfolio/commercial-plan/observation 중 주 대상과 관련 참조를 가집니다. 상세 ID를 가진 정식 자료가 저장의 원본이며 catalog는 결과나 권한의 원본이 아닙니다. 새 DB 테이블은 기본안에서 필요하지 않습니다. 현행 저장소의 목록 기능으로 충족하지 못하는 경우에만 최소 조회 port/adapter를 추가합니다.

## 4. 제안 파일과 책임

아래 파일은 현재 존재한다고 주장하는 경로가 아닙니다. 구현 때 같은 책임의 기존 파일이 있으면 그 파일을 확장하고 원장의 경로를 갱신합니다.

| 제안 경로 | 책임 |
|---|---|
| src/infrastructure/reference-data/enterprise-presentation/2026-10-v1/ | 12개 업무·60개 사례의 원시 입력·기간·참조 manifest |
| src/application/enterprise/dtos/presentation-cases.ts | 목록 항목과 대상 참조의 typed 계약 |
| src/application/enterprise/ports/presentation-case-catalog.ts | 현재 권한을 적용할 catalog 조회 port |
| src/application/enterprise/use-cases/read-presentation-cases.ts | 조직·세션·자료판·권한을 적용한 목록/대상 조회 |
| src/infrastructure/enterprise/presentation-case-catalog.ts | 고정 manifest와 저장 ID 매핑 adapter |
| src/infrastructure/config/enterprise-presentation-container.ts | 전용 loopback 실행의 조립. domain 규칙은 포함하지 않음 |
| src/infrastructure/db/enterprise-presentation-storage.ts | 전용 디스크 PGlite·migration·close. DB import 책임 |
| scripts/enterprise-presentation-seed.ts | 기존 쓰기 유스케이스 호출을 시작하는 CLI |
| scripts/enterprise-presentation-server.ts | 전용 로컬 실행 시작·종료, 기본 Next/API 경로 연결 |
| src/presentation/enterprise/presentation-case-list.tsx | 기존 표·검색·필터로 사례를 찾는 목록 |
| test/integration/enterprise-presentation/ 및 test/e2e/enterprise-presentation/ | 이번 범위의 실제 저장·탐색 검증 |

scripts는 DB 패키지를 직접 가져오지 않고 infrastructure 진입점을 사용합니다. src는 test/support를 import하지 않습니다. 기존 시험의 자료 생성을 공유해야 하면 최소 순수 builder/전용 infrastructure 책임으로 옮기고 시험이 이를 가져오게 합니다. 인증이 생략된 시험 서버를 이름만 바꿔 운영 서버로 배포하지 않습니다.

## 5. 런타임과 권한

기본 전달은 담당자 PC의 loopback 전용 실제 Next 화면입니다. 고객에게 화면을 보여주거나 같은 장치에서 조작할 수 있습니다. customerConnectionOnHold를 false로 바꾸지 않습니다. demo scope에 허용된 세션·조직만 기존 API로 접근하며 전용 실행이 아닌 환경에서는 준비/seed 진입을 열지 않습니다.

외부 URL로 고객이 원격 접속하려면 실제 인증·호스트·보존·배포 구성이 추가로 필요합니다. localhost 토큰과 /__fixture 경로를 외부로 확장하지 않습니다. 그 요청이 생기면 준비된 자료·계산·화면을 재사용하는 별도 배포 작업으로 다룹니다.

## 6. 현재 범위에서 보장하지 않는 항목

현행 전체 Enterprise 수용·운영 PG·Clerk·전체 품질 완료를 보장하지 않습니다. 60개 사례의 모든 연결이 현재 구현돼 있다고 단정하지 않습니다. CDP-02에서 간극을 파일·작업·수용 기준으로 연결하고 해당 연결이 끝나야 완료로 처리합니다. 새 엔진이 필요한 사례는 기존 비교 제한 상태까지 구현하고, 새로운 계산을 몰래 추가하지 않습니다. 요구한 사례의 의미를 충족하지 못하면 그 사례는 미완료로 남겨 보고합니다.
