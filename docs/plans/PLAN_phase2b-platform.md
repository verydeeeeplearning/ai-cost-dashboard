# Implementation Plan: 2차 개발 2B 플랫폼(DB, 로그인과 권한, 프로젝트·시나리오 관리, 승인 예산)

**Status**: In Progress (2026-09-29 단계 2~7 코드의 main 반영·운영 DB 적용 완료, 운영 인증·기능·사용자 확인 대기)
**Started**: 2026-09-27
**Last Updated**: 2026-09-29
**인수인계**: 다음 담당자는 [인수인계 문서](../HANDOVER.md)를 먼저 읽는다(2026-09-27 작성).

**CRITICAL INSTRUCTIONS**: 각 단계를 마친 뒤 다음 순서를 지킨다.
1. 완료한 작업의 체크박스를 표시한다.
2. 품질 기준 검증 명령을 모두 실행한다.
3. 모든 품질 기준 항목의 통과를 확인한다.
4. 화면을 변경한 단계는 5개 해상도(1920×1080, 2560×1440, 1440×900, 1536×864, 390×844)의 캡처를 검토하고, 결과를 기록한다.
5. DB 스키마를 변경한 단계는 PGlite 통합 테스트 결과와, 미리보기 또는 프로덕션 DB의 적용 결과를 함께 기록한다.
6. 'Last Updated' 날짜를 갱신하고, Notes & Learnings 절에 확인한 사항을 기록한다.
7. 1~6번을 모두 마친 뒤 다음 단계로 진행한다.

품질 기준을 생략하거나, 실패한 검사가 남은 상태로 다음 단계를 진행하지 않는다.

## 문서 구성

| 절 | 내용 |
|----|------|
| Overview | 기능 설명, 성공 기준, 범위, 확정한 결정과 승인 시 확정할 결정, 사용자 작업, 용어 |
| Architecture Decisions | 전체 구성, 계층별 구성 요소, 주요 결정, 폴더 구성, 계층 규칙, 요청 처리 흐름, 트랜잭션과 동시성 |
| Dependencies | 시작 전 필요 조건, 외부 패키지와 버전 |
| 도메인 모델 | 행위자와 권한, 조직과 구성원, 프로젝트, 시나리오와 개정본, 계산 실행, 승인 예산과 전망 비교, 공개 링크, 감사 기록, 사용량 한도 |
| 데이터 모델 | 테이블, 열, 제약, 인덱스, 무결성 트리거, 마이그레이션 계획, 저장 용량 추정 |
| API 명세 | 공통 규칙, 엔드포인트 53개의 요청과 응답, 오류 코드 |
| 유스케이스 명세 | 유스케이스 54개의 입력, 출력, 권한, 감사 기록, 트랜잭션 경계 |
| 화면 명세 | 경로, 공통 틀 변경, 화면별 배치와 상태, 문구 원칙 |
| 주요 흐름 | 첫 로그인부터 공개 링크 조회까지 흐름 15개의 단계별 처리 |
| 보안과 개인정보 | 위협과 대응, 로그 정책, 보안 머리글, 개인정보 항목, 고지 내용 |
| 환경과 설정, 운영 | 실행 환경, 환경 변수, 빌드와 배포, 백업, 모니터링, 장애 대응, 비용 |
| Test Strategy | 테스트 유형, 도구, 고정값 테스트, E2E 사용자, 변이 확인, 성능 기준 |
| Implementation Phases | 공통 품질 기준, 7단계의 RED, GREEN, REFACTOR 작업과 단계별 품질 기준 |
| Risk, Rollback, Progress, Notes | 위험, 조사 확인 항목, 되돌리기, 진행 상황, 확인 기록 |

## Overview

### Feature Description

계획 2A까지의 대시보드는 모든 계산을 브라우저에서 실행하고, 시나리오를 브라우저 저장소와 공유 링크로만 보관한다. 따라서 다른 기기에서 저장한 시나리오를 열 수 없고, 누가 어떤 입력과 가격 기준으로 예산을 정했는지 기록할 수 없다. 계획 2B는 Neon Postgres와 Clerk를 Vercel Marketplace로 설치하고, 로그인한 사용자가 조직 단위로 프로젝트와 시나리오를 서버에 저장하는 기능을 구현한다. 또한 저장할 때마다 불변 개정본과 계산 실행 기록을 보존하고, 완전한 계산 결과를 승인 예산으로 승인하며, 승인 이력과 권한 변경을 감사 기록으로 남긴다.

반면 조회 화면 6개는 로그인 없이 계속 공개하고, 저장, 승인, 구성원 관리, 공개 링크 발급에만 로그인을 요구한다. 전체 로드맵은 [PLAN_phase2-roadmap.md](PLAN_phase2-roadmap.md)에 있고, 기능 계약은 모듈 설계서(`AI-Cost-Module-Design.ko.md`)의 공통 데이터 계약, M04, M05, M06, M07, M08을 따른다. 모듈 설계서나 로드맵과 다르게 정한 항목은 Key Decisions 표의 '계약·로드맵과 다른 점' 열에 근거와 함께 기록한다.

### Success Criteria

- [ ] 조회 화면 6개(의사결정 요약, 업무별 조합, 전환 지점, 비용 절감 실험, 모델·가격 목록, 검토 보고서)는 로그인 없이 동작하고, 빌드 결과에서 정적 렌더링(○)을 유지한다. 또한 로그인하지 않은 방문자의 조회 화면 요청은 DB에 접근하지 않는다.
- [ ] 로그인하지 않은 쓰기 요청은 401, 권한이 없는 요청은 403, 다른 조직의 대상은 404, 입력 오류는 422, 동시 수정과 기준 버전 충돌은 409를 반환한다. 모든 오류 응답은 `{ code, message, fieldErrors?, retryable, requestId }` 형식이다.
- [ ] 조직 역할 4개(조회자, 편집자, 예산 승인자, 관리자), 플랫폼 역할 2개(가격 발행자, 플랫폼 관리자)와 권한 6개(project.read, scenario.write, budget.approve, membership.manage, catalog.edit, catalog.publish)의 대응을 도메인 규칙으로 구현한다. 또한 서버가 요청마다 기능별 권한과 대상 조직을 확인하고, 화면에서 버튼을 숨기는 것과 무관하게 API가 권한을 적용한다.
- [ ] 조직 관리자는 다른 조직의 권한과 공개 단가 권한(catalog.edit, catalog.publish)을 부여할 수 없고, 마지막 관리자의 관리자 역할은 제거할 수 없다.
- [ ] 시나리오를 저장할 때마다 불변 개정본이 생성되고, 두 사용자가 같은 개정본을 기준으로 저장하면, 뒤의 저장은 409로 거부된다. 또한 같은 `Idempotency-Key`와 같은 본문을 다시 보내면, 같은 결과를 반환하고, 같은 키에 다른 본문을 보내면, 409를 반환한다.
- [ ] 복제한 시나리오를 수정해도 원본의 개정본과 계산 실행 기록이 바뀌지 않는다. 또한 보관한 시나리오의 개정본, 계산 기록, 승인 예산을 다시 읽을 수 있다.
- [ ] 저장한 개정본은 서버가 DB 기준정보로 다시 계산해 계산 실행 기록(manifest, 결과, 결과 해시)을 남긴다. 같은 입력, 기준정보 릴리스, 계산 엔진 버전, 환율 기록으로 계산하면, 같은 결과 해시가 나오고, 서버 결과의 금액은 같은 조건의 브라우저 결과와 같다.
- [ ] 미산정(incomplete) 결과와 실패(failed) 실행은 승인 예산으로 승인할 수 없다. 승인 예산은 `approved → superseded | withdrawn` 이력을 가지며, 새 기준정보를 적재해도 승인한 금액은 바뀌지 않는다.
- [ ] 승인 예산과 최근 개정본 전망의 비교는 기간, 업무 범위, 통화, 완전성이 다르면, 비교할 수 없는 이유를 표시하고, 조건이 다른 차이를 가격만의 효과로 표시하지 않는다. 또한 승인 예산 금액이 0이면 증감률은 적용 불가로 표시하고, 절대 차이만 표시한다.
- [ ] 승인 예산의 승인·대체·철회, 역할 변경, 구성원 추가와 제거, 초대, 공개 링크 발급과 폐기, 프로젝트와 시나리오의 보관은 업무 변경과 같은 트랜잭션에서 감사 기록으로 남는다. 감사 기록에는 행위자, 대상, 동작, 시각, 요청 ID, 변경 전후 개정 ID, 사유가 있고, DB에서 수정하거나 삭제할 수 없다.
- [ ] 다른 조직의 계정으로 프로젝트 ID, 시나리오 ID, 개정 ID, 계산 실행 ID, 승인 예산 ID를 요청하면, 조회, 수정, 출력이 모두 404로 차단된다.
- [ ] 편집 권한이 있는 구성원은 개정본의 공개 링크(256비트 난수 토큰, DB에는 해시만 저장)를 발급하고, 폐기할 수 있다. 링크를 아는 사람은 로그인 없이 개정본의 입력과 계산 실행 기록을 조회하고, 폐기한 링크와 없는 토큰은 같은 404 응답을 받는다. 또한 공개 링크 응답에는 조직, 구성원, 감사 기록 정보가 없다.
- [ ] 브라우저에 저장한 시나리오를 로그인 후 프로젝트로 가져올 수 있고, 2A 이전에 만든 공유 링크는 계속 열린다.
- [ ] 백업 파일로 복원한 DB에서 과거 결과, 기준정보 릴리스, 접근 권한의 연결이 유지된다(복원 시험 1회).
- [ ] DB와 인증 환경 변수가 없는 환경에서도 빌드와 공개 화면 E2E가 통과하고, 쓰기 API는 503(`PLATFORM_NOT_CONFIGURED`)을 반환한다.
- [ ] 1차 성공 기준 8개와 2A 성공 기준 10개가 계속 충족된다. 또한 5개 해상도의 캡처에서 가로 넘침이 0px이고, 새 화면의 모든 동작을 키보드만으로 수행할 수 있다.

### Scope

#### 포함

로드맵 2B 항목 5개와, 모듈 설계서가 같은 범위에 정한 계약을 모두 구현한다.

| 로드맵 항목 | 구현 내용 | 단계 |
|-------------|-----------|------|
| 1. Neon 설치, DB 스키마와 이전 절차, 기준정보 DB 저장소 | DB 연결, 마이그레이션 적용 절차, PGlite 통합 테스트 도구, 기준정보 적재와 DB 저장소, 기준정보 조회 API 3개(M01) | 1, 2 |
| 2. Clerk 로그인, 조직과 역할, 서버 권한 검사, 감사 기록 | 권한 도메인 규칙, 조직·구성원·초대, 플랫폼 역할, 추가만 가능한 감사 기록, Clerk 로그인과 사용자 등록, 구성원 관리와 감사 기록 화면 | 3, 4 |
| 3. 프로젝트·시나리오 관리와 계산 실행 기록 | 프로젝트, 시나리오, 불변 개정본, 복제, 보관과 보관 해제, 멱등 키 적용(공통 처리는 단계 3), 서버 계산 실행 기록과 조회 API(M05), 저장한 실행의 보고서 읽기 모델(M07) | 5 |
| 4. 예산 기준안 승인과 이력, 기준 예산과 최신 전망 비교 | 승인 예산(모듈 설계서의 예산 기준안)의 승인, 대체, 철회, 이력, 승인 예산과 최근 개정본 전망의 비교 가능성 확인, 기간별 차이와 증감률, 프로젝트 상세의 승인 예산 요약, 실험 시나리오 저장(M06) | 6 |
| 5. 공개 범위 적용, 브라우저 저장 시나리오와 공유 링크 이전 | 조직 구성원 조회 범위, 개정본 공개 링크, 브라우저 저장 시나리오 가져오기, 공유 링크 시나리오의 프로젝트 저장, 개인정보 처리 안내, 운영 문서 | 7 |

#### 모듈 설계서 계약의 배정

로드맵 항목에 이름이 없던 모듈 설계서의 계약은 다음 단계에서 구현하거나, 계획 2C로 넘긴다.

| 계약 | 배정 | 근거 |
|------|------|------|
| 기준정보 조회 API(M01의 `GET /api/catalog/*`) | 단계 2 | 서버 계산이 DB 기준정보를 사용하므로, 조회 API를 같은 단계에서 구현한다 |
| 저장한 실행의 보고서와 파일(M07) | 단계 5 | 저장한 결과 문서로 보고서와 JSON, CSV 파일을 만든다(K29) |
| 계산 실패 목록(M05의 운영자 조회) | 단계 5 | 조직 설정의 '계산 실패' 탭과 E5 |
| 개정본의 가정 항목(M04의 가정, 메모) | 단계 5 | 개정본 저장 요청의 `note`, `assumptions` |
| 멱등 키(공통 데이터 계약) | 단계 3 | 변경 요청 공통 처리에서 구현한다 |
| 비용 절감 실험의 서버 기록(M06) | 단계 6 | 목적이 `experiment`인 복제 시나리오로 구현한다(K27) |
| 저장형 비교 기록, 조직 계약 단가 | 계획 2C | 가격 발행과 함께 구현한다(K28) |
| 조직 SSO(M08) | 결정 D11 | 2B는 이메일 인증 코드 로그인을 제공한다 |

#### 2A에서 넘긴 항목

2A에서 넘긴 항목 12건은 표의 단계에서 판단하고, 구현하며, 판단 결과는 단계별 Notes에 기록한다. 또한 2A에서 기록만 하기로 판단한 3건은 관련 코드를 바꾸는 단계에서 다시 확인한다.

| 항목 | 내용 | 단계 |
|------|------|------|
| 보강 C4 | 다시 계산이 계속 실패하면, 조합, 전환 지점, 실험 화면이 같은 알림을 다시 추가한다 | 5 |
| 보강 C6 | 요약 화면의 다시 계산 실패 표시 방식(흐림 표시 여부) | 5 |
| 근거 C2 | 행 머리글의 접근성 이름에 버튼 이름이 포함된다(실제 화면 낭독기로 확인) | 5 |
| 보고서 C8 | JSON 내보내기를 사람이 두 번 누르면, 같은 파일을 두 번 내려받는다 | 5 |
| R-C2 | 다른 탭이 저장 항목을 바꾸거나 삭제한 뒤에도 저장 알림 문구가 남는다 | 5 |
| R-C3 | 창 밖 초점에서 Shift+Tab을 누를 때의 초점 순환 | 5 |
| N-C9 | 비동기 저장소의 불러오기 보호를 E2E로 확인한다 | 5 |
| 근거 C10 | 근거 창 입력 이름의 기간 ID('기간 비용 (Y1)')와 업무 ID('토큰 (research)')를 표시 이름으로 바꾼다 | 6 |
| 화면 rev6 관찰 | 조합 셀의 '배분값' 설명이 title로만 제공되어 키보드, 터치, 화면 낭독기 사용자에게 전달되지 않고, 셀 단추의 접근 가능한 이름에 '배분값'이 없다 | 5 |
| 근거 rev6 C2 | 고정비가 있는 API 대안의 셀에는 셀 금액에 고정비 배분액이 포함되어도 '배분값'을 표시하지 않는다. API 고정비가 있는 가격을 발행하는 계획 2C 전에 표시 여부를 결정한다 | 6 |
| 화면 rev8 C3 | 조건 표 CSS 주석과 스크롤 막대 E2E의 여유는 Windows 글꼴(본문 맑은 고딕, 월 토큰 수요 Consolas)의 측정값이다. 따라서 원격 실행 환경(Linux)이나 macOS에서 E2E를 처음 실행하는 단계에서 스크롤 막대 E2E를 실행해, 표 영역의 여유를 확인한다 | 1 |
| 화면 rev9 C2 | 스크롤 막대가 본문 폭을 차지하는 환경의 2560×1440에서 조건 표에 많은 오류를 표시해 세로 스크롤 막대가 새로 나타나면, 입력 칸이 최대 15.23px 이동한다. 문서 요소에 `scrollbar-gutter: stable`을 지정하면, 이동하지 않지만, 모든 화면의 본문 폭이 15~17px 줄어든다. 따라서 새 화면을 추가하는 단계에서 화면 6개의 배치와 함께 적용 여부를 결정한다 | 5 |
| 근거 C3, 보고서 C7, 7-6 보강 C3 | 2A에서 기록만 하기로 판단한 항목이다. 2B에서 관련 코드를 바꾸면, 다시 확인한다 | 관련 코드를 바꾸는 단계 |

#### 계획 2C에서 구현하는 항목

표의 항목은 가격 발행 또는 외부 데이터에 의존하므로, 로드맵에 따라 계획 2C에서 구현한다. 반면 2B는 2C가 사용할 권한, 저장 구조, 계산 실행 계약을 먼저 준비한다.

| 항목 | 2B에서 준비하는 내용 |
|------|----------------------|
| 가격 검토와 발행(M03), 가격 버전 선택 화면, 조직 계약 단가 | 기준정보 릴리스 테이블과 조회 API, 가격 발행자 역할과 catalog.edit, catalog.publish 권한 규칙 |
| 공개 화면의 기준정보를 발행된 가격 버전으로 교체 | JSON 저장소와 DB 저장소의 결과 동일성 테스트 |
| 저장형 비교 기록(`POST/GET /api/comparisons`), 가격 변경 효과 비교(`price_refresh`), 영향 대상 시나리오의 재계산 알림 | 비교 가능성 확인 규칙과 승인 예산 대비 최근 개정본 전망 비교 |
| 가격 발행자 역할을 부여하는 플랫폼 관리 화면 | 플랫폼 역할 테이블과 환경 변수로 지정하는 플랫폼 관리자 |
| 가격 자동 수집, InferenceX 연동, 환율 수집, 실제 청구 연동 | 계산 실행 manifest의 기준정보 릴리스, 환율 기록 필드 |

#### 제외

2차 개발에서 제외하는 항목은 없다. 다만 2026-09-27 사용자 결정에 따라, 프로젝트마다 접근 구성원을 따로 지정하는 기능(모듈 설계서 M04의 '접근 가능한 구성원')은 구현하지 않고, 조직 구성원 전체가 조직의 프로젝트를 조회한다. 프로젝트별 접근 제한이 필요해지면, 권한 범위에 프로젝트를 추가하는 별도 계획으로 진행한다.

#### 화면 기준

새 화면(로그인, 내 계정, 조직 설정, 감사 기록, 프로젝트 목록, 프로젝트 상세, 시나리오와 개정 이력, 저장한 계산 보고서, 승인 예산, 공개 링크 보기, 개인정보 처리 안내)은 1920×1080을 기준으로 설계하고, 2560×1440, 1440×900, 1536×864에서 확인한다. 390×844는 가로 넘침이 없는 수준만 유지한다.

### 사용자 결정 (2026-09-27 확정)

| 항목 | 결정 | 선택하지 않은 안 |
|------|------|------------------|
| 저장 데이터의 공개 범위 | 저장한 프로젝트와 시나리오는 조직 구성원이 조회한다. 또한 편집 권한이 있는 구성원은 개정본마다 추측할 수 없는 공개 링크를 발급해 조직 밖에 공유할 수 있고, 링크를 아는 사람은 로그인 없이 조회한다 | 조직 구성원만 조회하고, 외부 공유는 입력을 포함한 기존 공유 링크로만 한다 |
| 가입과 조직 | 누구나 로그인할 수 있고, 첫 로그인에서 개인 조직을 만들어 관리자 역할을 부여한다. 다른 사람은 초대로 조직에 추가한다 | 운영자가 초대한 사람만 조직에 들어가 저장한다 |
| 역할 저장 위치 | Clerk는 인증만 담당하고, 조직, 역할, 감사 기록은 Postgres에 저장한다 | Clerk 조직 역할(프로덕션에서 월 100달러 추가 기능 필요) |
| DB와 함수 지역 | 싱가포르(`sin1`). 한국 사용자와 가까워 저장 요청의 왕복 지연이 짧다 | 미국 동부(`iad1`, 현재 함수 기본 지역) |

### 승인 시 확정할 결정

사용자가 2026-09-27에 계획을 승인했다. 결정 D1은 다른 안(관리자가 조직의 모든 권한을 포함), 결정 D9는 권장안(Hobby 유지), 결정 D10은 새 안(도메인 없이 Clerk 개발 인스턴스로 운영)을 선택했고, 나머지 결정은 권장안으로 확정했다. 따라서 표의 '확정안' 열은 확정한 내용을 기록하고, 결정 D8은 단계 7-8 시작 전에 다시 확인한다.

| 번호 | 항목 | 확정안 | 다른 안 | 영향 |
|------|------|--------|---------|------|
| D1 | 역할 조합 | 관리자 역할이 조직의 모든 권한(조회, 편집, 예산 승인, 구성원 관리)을 포함한다. 구성원은 역할을 여러 개 가질 수 있고, 편집자, 예산 승인자, 조회자 역할은 관리자가 아닌 구성원에게 부여한다. 첫 로그인으로 만든 개인 조직의 사용자는 관리자 역할을 받는다(2026-09-27 사용자 선택) | 관리자 역할은 구성원 관리와 조회 권한만 포함하고, 편집과 예산 승인은 별도 역할로 부여한다(검토 당시 권장안) | 역할 구성이 단순하다. 반면 관리자의 예산 승인 권한을 편집이나 구성원 관리에서 분리할 수 없다 |
| D2 | 초대 방식 | 관리자가 이메일 주소와 역할로 초대를 만들고, 초대받은 사람이 같은 이메일로 로그인하면, '내 계정' 화면에서 수락한다. 앱은 초대 메일을 발송하지 않고, 초대 유효 기간은 7일이다 | 초대 메일 발송(메일 발송 서비스 추가 설치 필요), 초대 링크 복사 | 메일 발송 서비스의 설치와 비용이 없다. 반면 관리자가 서비스 주소를 직접 안내해야 한다 |
| D3 | 로그인 방식 | Google OAuth와 이메일 인증 코드를 사용한다(2026-09-28 사용자 변경 결정) | 이메일 인증 코드만 사용한다 | Clerk 개발 인스턴스는 기본 Google OAuth 설정을 사용한다. Clerk 운영 인스턴스로 전환할 때는 별도의 Google OAuth 앱 설정이 필요하다 |
| D4 | 공개 링크 만료 | 만료 없음(폐기할 때까지 유효) | 발급 후 90일 만료 | 만료를 설정하면, 링크를 받은 사람이 나중에 조회할 수 없다 |
| D5 | 계산 실행 방식 | 저장 요청 안에서 동기로 실행해 201을 반환한다. 단계 5의 측정에서 실행 시간의 95번째 백분위수가 5초를 넘으면, 모듈 설계서 M05의 비동기 방식(202, queued, running)으로 전환한다 | 처음부터 비동기 방식 | 작업 큐 없이 구현할 수 있다 |
| D6 | 사용량 한도 | 조직당 프로젝트 50개, 프로젝트당 시나리오 100개, 시나리오당 개정본 500개, 조직당 개정본 2,000개와 저장 용량 50MB, 사용자당 하루 저장 200회, 개정본당 활성 공개 링크 20개, 조직당 대기 중인 초대 50개(도메인 모델의 사용량 한도 표, 초과 시 429). 또한 요청 크기 규칙(개정본 입력 256KB, 가져오기 1회 50개)은 위반 시 422다. 단계 5의 저장 용량 측정 뒤 조정한다 | 한도 없음 | 누구나 가입할 수 있으므로, Neon Free 요금제의 저장 용량(0.5GB)을 한 조직이 모두 사용하지 못하게 한다 |
| D7 | 데이터 보존 | 프로젝트, 개정본, 계산 기록, 감사 기록은 삭제하지 않고, 보존한다. 계정 삭제 요청을 받으면, 사용자 행의 이름과 이메일만 삭제한다 | 보존 기간(예를 들어 5년) 후 삭제 | 과거 승인 근거를 계속 확인할 수 있다. 반면 저장 용량이 계속 늘어나므로, 사용량 한도와 용량 측정으로 관리한다 |
| D8 | 백업 방식 | 2026-09-28 CI 제외 결정에 따라 운영자 PC의 직접 실행 스크립트를 준비했다. 추천 주기는 주 1회이고, 암호화 파일을 90일 보관한다. 주기·보관 위치·비밀 값 등록은 사용자 확인을 기다린다 | 월 1회 직접 백업, Neon 유료 요금제로 복원 기간 확대 | 즉시 복원 범위(6시간)를 넘은 오류를 되돌릴 수 있다 |
| D9 | Vercel 요금제 | Hobby 요금제를 유지한다(비상업적 내부 용도, 2026-09-27 사용자 확인) | Pro 요금제 전환 | 서비스를 상업적으로 사용하게 되면, Hobby 약관상 Pro 전환이 필요하다 |
| D10 | Clerk 프로덕션 운영 방식 | 도메인을 구매하지 않고, Clerk 개발 인스턴스로 프로덕션 배포(`*.vercel.app`)의 로그인을 운영한다(내부 용도, 2026-09-27 사용자 선택). 따라서 Clerk 문서의 개발 인스턴스 제약(사용자 100명 한도, 완화된 보안 수준, 메일 제목의 환경 접두사, `accounts.dev` 계정 포털)을 수용한다 | 서비스 도메인을 구매해 Clerk 프로덕션 인스턴스로 운영한다(Clerk 공식 배포 절차이며, `*.vercel.app` 주소는 프로덕션 인스턴스에 사용할 수 없다) | 도메인 비용과 DNS 설정이 없다. 반면 사용자가 100명에 가까워지거나 외부 고객에게 제공하려면, 도메인을 구매해 프로덕션 인스턴스로 전환해야 하고, Clerk 사용자 데이터는 인스턴스 사이에 이전할 수 없으므로, 사용자가 다시 가입해야 한다(S17, 위험 R1) |
| D11 | 조직 SSO(M08) | 2B는 Google OAuth와 이메일 인증 코드 로그인을 제공한다. 조직 고객이 조직 전용 SSO를 요청하면, Clerk의 기업용 연결(유료 요금제 필요) 설정으로 추가한다 | 2B에서 SAML SSO 구성 | 앱은 Clerk 사용자 ID와 확인된 이메일로 사용자를 식별하므로, 로그인 공급자를 추가해도 조직 권한은 서비스 DB에서 확인한다 |
| D12 | CI | GitHub CI를 사용하지 않고, 로컬 품질 명령을 실행한 뒤 직접 배포한다(2026-09-28 사용자 변경 결정). 플랫폼 E2E도 로컬에서 실행한다 | GitHub Actions로 main 반영과 수동 실행 시 품질 명령을 실행한다 | GitHub 결제 문제를 진행의 선행 조건에서 제외한다. 원격 Linux의 지속 검증은 수행하지 않으며, 화면 rev8 C3의 Ubuntu 24.04 확인 기록을 유지한다 |

### 사용자가 직접 수행하는 작업

공급업체 약관 동의, 계정 생성, 요금제 선택은 사용자가 직접 수행해야 한다. 따라서 Claude는 설치 절차와 확인 방법을 안내하고, 설치 뒤의 코드 작업과 검증을 수행한다. 또한 Claude는 비밀 값을 출력하거나 저장소에 커밋하지 않고, Clerk 계정과 E2E 사용자를 만들지 않는다.

| 시점 | 작업 | Claude의 확인 방법 |
|------|------|--------------------|
| 계획 승인(완료) | 2026-09-27에 결정 D1~D12를 확정하고, 서비스가 비상업적 내부 용도임을 알렸다 | 계획 문서의 결정 표를 갱신했다 |
| 단계 1-6 전 | Vercel CLI 설치와 로그인. 설치(`npm i -g vercel`)는 사용자 확인 뒤 Claude가 실행할 수 있고, 로그인(`vercel login`)과 저장소 폴더의 프로젝트 연결(`vercel link`) 확인은 사용자가 수행한다 | `vercel whoami`로 계정 이름만 확인한다 |
| 단계 1-6 | Vercel 대시보드의 Marketplace에서 Neon을 설치한다. 먼저 'Create New Neon Account'를 선택하고, 약관에 동의한 뒤, 요금제 Free, 지역 Singapore(`sin1`), 인증 기능(Auth) 끔을 선택한다. 다음으로 Storage 화면의 'Connect Project'에서 프로젝트 `ai-cost-dashboard`를 연결하고, 환경은 Production과 Preview만 선택한다(Development 제외). 마지막으로 Advanced Options의 Deployments Configuration에서 Preview를 켜고 'Resource must be active before deployment'를 켠다. Postgres 주 버전을 선택할 수 있으면, 18을 선택한다. 설치 화면의 기본값은 지역 Washington, D.C.(`iad1`)와 인증 기능 켬이므로, 두 값을 반드시 변경해야 한다(2026-09-27 기록). 또는 운영 문서의 'Neon 연동' 절의 CLI 명령으로 설치한다 | `vercel env ls`로 변수 이름과 환경만 확인한다(Task 1.35) |
| 단계 1-6 | Vercel 환경 변수 `PLATFORM_REQUIRED=database`를 Production과 Preview에 추가한다(2026-09-27 사용자 허락을 받아 Claude가 CLI로 추가) | 다음 배포의 빌드 로그 |
| 단계 4-0 | Vercel 대시보드의 Marketplace에서 Clerk를 설치한다. 'Create New Clerk Account'와 요금제 Hobby를 선택하고, 환경은 Development와 Preview를 연결한다. 설치 화면이 Production 연결을 요구하면, 연결한 뒤 결정 D10의 행에 따라 Production 값을 바꾼다(조사 확인 항목 C15). 다음으로 'Open in Clerk'로 Clerk 대시보드를 열어, Google OAuth와 이메일 인증 코드를 켜고, 비밀번호와 다른 소셜 로그인, Organizations 기능은 끈다. 또한 `NEXT_PUBLIC_CLERK_TELEMETRY_DISABLED=1`을 3개 환경에 추가한다 | `vercel env ls` |
| 단계 4-0 | `vercel env pull .env.platform.local`로 개발 환경 변수를 받는다. Next.js는 `.env.local`을 모든 빌드에 사용하므로, 플랫폼 값은 `.env.platform.local`에만 보관한다. 파일은 커밋하지 않는다 | 키 접두사(`pk_test_`, `sk_test_`)와 `DATABASE_URL`의 부재만 확인한다(Task 4.2) |
| 단계 4-0 | Clerk 개발 인스턴스의 Users 화면에서 E2E 고정 사용자 5명(`+clerk_test`가 포함된 이메일)을 만들고, 이메일을 `.env.platform.local`의 `PLATFORM_TEST_ADMIN_EMAIL`, `PLATFORM_TEST_EDITOR_EMAIL`, `PLATFORM_TEST_APPROVER_EMAIL`, `PLATFORM_TEST_VIEWER_EMAIL`, `PLATFORM_TEST_OTHER_EDITOR_EMAIL`에 기록한다. `vercel env pull`은 파일을 다시 만들므로, 이메일은 환경 변수를 받은 뒤 기록한다 | 플랫폼 E2E 설정 파일이 변수 이름으로 확인한다 |
| 단계 4-0 | 결정 D10: Clerk 대시보드의 개발 인스턴스 API Keys 화면에서 공개 키와 비밀 키를 확인하고, Vercel 환경 변수 `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`와 `CLERK_SECRET_KEY`의 Production 값으로 추가한다. 비밀 키는 사용자가 직접 입력한다 | `vercel env ls`로 이름과 환경만 확인하고, 공개 키의 접두사(`pk_test_`)를 확인한다(Task 4.3) |
| 단계 4-9 | Clerk 개발 인스턴스에 프로덕션 주소의 웹훅 엔드포인트(`https://<프로덕션 주소>/api/webhooks/clerk`, 이벤트 `user.deleted`, `user.updated`)를 만들고, 서명 비밀 값을 Vercel 환경 변수 `CLERK_WEBHOOK_SIGNING_SECRET`(Production)에 추가한다. 미리보기 배포의 웹훅은 확인이 필요할 때만 별도 엔드포인트로 추가한다 | Clerk 대시보드의 시험 전송 결과가 2xx인지 확인한다 |
| 단계 4-9 | Vercel 환경 변수 `PLATFORM_ADMIN_EMAILS`(운영자의 확인된 이메일)를 Production과 Preview에 추가하고, `PLATFORM_REQUIRED`를 `database,auth`로 바꾼다 | 다음 배포의 `/api/health` |
| 단계 7-8 운영 적용 전 | 결정 D8의 주기·보관 위치를 확정하고, 운영자 PC의 `.env.backup.local`에 `BACKUP_DATABASE_URL`(직접 연결 주소)과 `BACKUP_PASSPHRASE`를 등록한다. 값은 채팅으로 보내지 않는다 | 직접 실행의 암호화 파일과 격리 복원 결과 |
| 단계마다 | 단계 반영(main 병합과 프로덕션 배포)을 승인한다. 작업 브랜치의 원격 반영과 미리보기 배포도 사용자가 요청하거나 승인한 경우만 수행한다 | 승인 뒤 병합과 배포 확인 |
| 서비스 외부 안내 전 | 개인정보 처리 안내의 법률 검토 여부와 문의 연락처를 결정한다(위험 R16) | 개인정보 처리 안내의 문의 절에 반영한다 |

### 용어

| 용어 | 뜻 |
|------|----|
| 조직 | 구성원과 프로젝트를 묶는 단위다. 첫 로그인에서 개인 조직을 만들고, 초대로 다른 사용자를 추가한다 |
| 구성원 | 조직에 속한 사용자와 사용자의 역할 목록이다 |
| 역할 | 화면 편의를 위한 권한 묶음이다. 조직 역할(조회자, 편집자, 예산 승인자, 관리자)과 플랫폼 역할(가격 발행자, 플랫폼 관리자)로 구분한다 |
| 권한 | 서버가 확인하는 기능 단위다. 예를 들어 scenario.write는 입력 개정, 복제, 계산 실행을 허용한다 |
| 플랫폼 관리자 | 조직과 무관하게 서비스를 운영하는 사용자다. 환경 변수 `PLATFORM_ADMIN_EMAILS`의 확인된 이메일로만 지정한다 |
| 행위자 | 요청을 보낸 주체다. 익명 방문자, 로그인한 사용자, 시스템(웹훅, 적재 스크립트)으로 구분한다 |
| 프로젝트 | 고객 또는 부서의 견적을 묶는 단위다. 목적, 기본 통화, 승인 예산을 가진다 |
| 시나리오 | 프로젝트 안의 견적 대안 하나다. 여러 개정본을 가진다 |
| 개정본 | 시나리오 입력의 불변 저장본이다. 저장할 때마다 번호가 1씩 증가한 새 개정본을 만든다 |
| 복제 목적 | 복제한 시나리오의 용도다. 일반 복제(`copy`), 실험(`experiment`), 가격 갱신(`price_refresh`)으로 구분한다 |
| 계산 실행 | 개정본 하나를 특정 기준정보 릴리스와 계산 엔진 버전으로 계산한 기록이다 |
| 계산 키 | `run-`과 16자리 16진수로 구성한 2A의 실행 ID다. 입력, 기준정보, 엔진 버전이 같으면, 같은 값이고, 같은 개정본에 같은 계산 키의 실행은 다시 만들지 않는다 |
| 실행 기록 ID | 서버가 계산 실행 행에 부여한 UUID다. API 경로의 `runId`는 실행 기록 ID다 |
| manifest | 계산을 재현하는 데 필요한 고정 참조(개정 ID, 기준정보 릴리스, 엔진 버전, 엔진 산출물, 환율 기록, 계산 입력 해시)의 목록이다 |
| 개정본 입력 해시 | 실험 설정을 포함한 정규화 입력 전체의 SHA-256 값이다. 변경 없는 저장과 가져오기의 중복을 판단한다 |
| 계산 입력 해시 | 2A의 `prepareScenario`가 계산하는 해시다. 계산 키의 원천이고, 실험 설정과 화면 상태는 포함하지 않는다 |
| 가정 해시 | 계산 입력에서 엔진 버전과 기준정보 릴리스 ID를 제외한 값의 SHA-256 값이다. 승인 예산과 전망의 비교 종류(입력 변경, 가격 변경, 계산식 변경)를 구분한다 |
| 결과 해시 | 결과 문서에서 `scenario` 속성을 제외한 부분의 SHA-256 값이다. 같은 조건의 재계산 결과가 같은지 확인한다 |
| 승인 예산 | 승인한 계산 실행의 금액 스냅숏이다. 모듈 설계서의 예산 기준안(`BudgetBaseline`)이고, 화면과 문서에서 '승인 예산'으로 표시한다(K25). 프로젝트마다 승인 상태의 승인 예산은 1개다 |
| 최근 개정본 전망 | 승인 예산과 같은 시나리오의 최신 개정본을 계산한 결과다. 2B는 기준정보 릴리스가 1개이므로, 전망과 승인 예산의 차이는 입력 변경에서 발생한다 |
| 기준안(2A) | 2A 화면에서 비교 기준으로 정한 조합(`baselineSelection`)이다. 승인 예산과 다른 개념이다 |
| 예산 입력(2A) | 시나리오 입력의 예산 한도(`ScenarioInput.budget`)다. 요약 화면의 '예산 대비'에 사용하고, 승인 예산과 별도로 유지한다(K26) |
| 감사 기록 | 권한 변경, 승인, 공유처럼 추적이 필요한 동작의 기록이다. 추가만 할 수 있다 |
| 공유 링크(2A) | 시나리오 입력 전체를 주소(`?s=`)에 포함한 2A의 링크다. 서버에 저장하지 않는다 |
| 공개 링크 | 서버에 저장한 개정본 하나를 로그인 없이 조회하는 주소다. 주소의 토큰은 발급할 때 한 번만 표시하고, DB에는 토큰의 해시만 저장한다 |
| 기준정보 릴리스 | 모델, 가격, 업무 기본값을 묶은 기준정보 버전이다. 2B에서는 번들 JSON과 같은 릴리스를 DB에 적재한다 |
| 요청 ID | 요청마다 서버가 만드는 식별자다. 오류 응답, 서버 로그, 감사 기록에 같은 값을 기록한다 |
| 멱등 키 | 같은 변경 요청을 다시 보내도 결과가 한 번만 반영되도록 요청 머리글 `Idempotency-Key`로 보내는 값이다 |

## Architecture Decisions (Clean Architecture)

### 전체 구성

2B 이후의 서비스는 브라우저, Vercel, Neon Postgres, Clerk의 4개 구성 요소로 동작한다. 먼저 브라우저는 2A와 같이 조회 화면 6개의 정적 파일과 계산 엔진을 내려받아 계산하고, 로그인한 사용자의 저장, 승인, 관리 요청만 서버 API로 보낸다. 다음으로 Vercel은 정적 파일을 CDN으로 제공하고, `/api/` 요청만 싱가포르(`sin1`) 함수 지역의 Route Handler로 실행한다. 마지막으로 Neon Postgres(`sin1`)는 조직, 프로젝트, 개정본, 계산 실행, 승인 예산, 감사 기록을 저장하고, Clerk는 로그인과 세션 확인만 담당한다.

```text
[브라우저]
  ├─ 조회 화면 6개(정적 HTML, 번들 기준정보, 브라우저 계산) ─── CDN에서 제공, 함수와 DB를 사용하지 않는다
  ├─ 플랫폼 화면(프로젝트, 개정 이력, 승인 예산, 조직 설정, 감사 기록, 내 계정, 공개 링크 보기)
  │     └─ fetch /api/... (Clerk 세션 토큰)
  └─ clerk-js(로그인 창, 세션 갱신) ─── Clerk Frontend API(개발 인스턴스의 `*.clerk.accounts.dev`, 결정 D10)

[Vercel]
  ├─ proxy.ts(clerkMiddleware, matcher: 인증이 필요한 /api/ 경로)
  ├─ Route Handler(src/app/api/**/route.ts, Node.js 런타임, 함수 지역 sin1)
  │     └─ 서버 구성 루트 → 유스케이스 → 포트 → Postgres 어댑터(pg 연결 풀)
  └─ 빌드: pnpm db:deploy(마이그레이션, 기준정보 적재) → pnpm build

[Neon Postgres, sin1]   업무 데이터, 감사 기록, 기준정보 릴리스
[Clerk, 미국]            사용자 계정, 로그인, 세션, 웹훅(user.deleted, user.updated)
```

요청 경로는 3가지로 구분한다. 먼저 공개 조회는 CDN의 정적 파일과 브라우저 계산으로 처리하므로, 함수 호출과 DB 접근이 없다. 다음으로 쓰기와 보호된 조회는 `proxy.ts`를 거친 Route Handler가 처리하고, Clerk 세션으로 사용자를 확인한 뒤 DB의 구성원 자격으로 권한을 확인한다. 마지막으로 Clerk 웹훅과 빌드 단계의 적재 작업은 사용자가 아닌 시스템 행위자로 실행한다.

### Layer Mapping for This Feature

| Layer | Components | Responsibility |
|-------|-----------|---------------|
| Domain | `src/domain/platform/`: 역할과 권한(`authorize`, `requiredPermission`), 조직 규칙(마지막 관리자, 역할 정규화, 초대 상태), 프로젝트와 시나리오 규칙(이름, 보관, 예상 개정 확인), 개정본 입력 비교(`diffScenarioInputs`), 계산 실행 값(완전성, manifest), 승인 예산 상태 전이와 스냅숏, 전망 비교(비교 가능성, 비교 종류, 차이와 증감률), 공개 링크 규칙, 감사 동작 목록, 사용량 한도 | 순수 규칙이다. 외부 패키지, 입출력, 현재 시각에 의존하지 않는다 |
| Application | `src/application/platform/`: 포트(`UnitOfWork`, 저장소 포트 14개, `AuditLog`, `IdempotencyStore`, `CurrentActorPort`, `IdentityProvider`, `TokenGenerator`, `DatabaseHealth`, `ScenarioInputParser`, `ReferenceReleaseParser`, 2A의 `Clock`, `IdGenerator`, `Hasher`, `ReferenceDataRepository`, `ModelCatalogRepository`), 유스케이스 54개, DTO, 오류 코드(`PlatformErrorCode`), 공통 서비스(`AccessGuard`, `RevisionWriter`, `CalculateRevision`, `IdempotentCommand`, `AuditRecorder`), 개정본 입력 해시(`revisionInputHash`) | 흐름 조정, 권한 확인, 감사 기록 작성, 트랜잭션 경계 지정. 포트에만 의존한다 |
| Infrastructure | `src/infrastructure/db/`(Drizzle 스키마, `pg` 연결 풀, 저장소 어댑터, `DrizzleUnitOfWork`, 오류 변환), `src/infrastructure/auth/`(Clerk 어댑터, 웹훅 검증), `src/infrastructure/http/`(Route Handler 공통 처리, 오류 응답), `src/infrastructure/api-client/`(브라우저의 플랫폼 API 클라이언트), `src/infrastructure/config/`(서버 구성 루트, 환경 설정 해석), `src/infrastructure/parsers/`(2A 시나리오 스키마와 기준정보 스키마를 사용하는 입력 해석 어댑터), `src/infrastructure/system/`(난수 토큰, UUID, 시계) | 외부 서비스와 저장 방식을 처리하고, 포트를 구현한다 |
| Presentation | `src/presentation/components/platform/`(프로젝트 목록, 프로젝트 상세, 시나리오 개정 이력, 저장 대화상자, 저장된 계산 보고서, 승인 예산, 조직 설정, 감사 기록, 내 계정, 공개 링크 보기, 가져오기, 개인정보 처리 안내), 문맥 막대와 이동 막대의 변경, `src/presentation/view-models/platform/` | 입력 수집과 출력 형식 변환만 담당한다. Application DTO만 사용한다 |
| Frameworks & Drivers | `src/app/api/**/route.ts`, `src/proxy.ts`, `src/app/**/page.tsx`(플랫폼 화면의 진입점), `src/app/platform-services.ts`(브라우저 구성), `drizzle/`(SQL 마이그레이션), `scripts/db-*.ts`, `vercel.json` | 요청을 유스케이스 입력으로 바꾸고, 결과를 HTTP 응답과 화면으로 바꾸는 연결 코드다 |

### Key Decisions

| Decision | Rationale | Trade-offs | 계약·로드맵과 다른 점 |
|----------|-----------|------------|------------------------|
| K1. Clerk는 인증만 담당하고, 조직, 구성원, 역할, 감사 기록은 Postgres에 저장한다(2026-09-27 사용자 결정) | 조직 역할 4개와 플랫폼 역할 2개를 추가 비용 없이 구현하고, 역할 변경과 감사 기록을 같은 트랜잭션에 저장한다. 또한 권한 규칙을 도메인의 순수 함수로 구현해, 모의 객체 없이 테스트한다 | 초대, 구성원 목록, 역할 지정 화면을 직접 구현해야 한다 | 없음. 모듈 설계서는 인증 공급업체를 배포 환경 결정 사항으로 정했다(M08) |
| K2. 조회 화면 6개는 정적 렌더링과 브라우저 계산을 유지한다. `ClerkProvider`는 `dynamic` 속성 없이 `<body>` 안에 배치하고, 로그인 상태에 따른 표시는 Client Component에서만 처리한다 | 공개 조회의 응답 속도와 비용을 유지한다. 서버 Component에서 `auth()`를 호출하면, 경로가 동적 렌더링으로 바뀐다 | 정적 HTML에는 로그인 버튼이 없고, clerk-js를 불러온 뒤 표시된다. 따라서 버튼 영역의 크기를 고정해 배치 이동을 방지한다 | 없음 |
| K3. 플랫폼 화면은 데이터 없이 렌더링하는 화면 틀과 브라우저의 API 요청으로 구현한다. ID가 있는 경로(예를 들어 `/projects/[projectId]`)는 요청 시 렌더링하지만, 서버에서 DB와 세션을 읽지 않는다 | 데이터 경로를 Route Handler 하나로 통일해, 권한 확인과 오류 변환을 한 곳에서 테스트한다 | 첫 표시 전에 API 요청이 1회 이상 필요하므로, 화면마다 로딩 상태를 설계한다 | 없음 |
| K4. 쓰기와 보호된 조회는 `/api/` 경로의 Route Handler로만 구현하고, Server Action을 사용하지 않는다. `proxy.ts`의 matcher는 인증이 필요한 `/api/` 경로만 포함하고(`/api/((?!health|catalog|shared-revision|webhooks).*)`), 익명 API(상태 확인, 기준정보, 공개 링크 조회)와 웹훅은 제외한다 | 401, 403, 404, 409 응답을 한 곳에서 변환한다. 또한 조회 화면과 익명 API 요청이 proxy 함수를 호출하지 않으므로, Hobby 요금제의 함수 호출 한도를 사용하지 않고, 기준정보 API는 CDN 캐시를 사용한다 | Clerk의 `auth()`는 matcher가 포함한 경로에서만 동작한다. 따라서 인증이 필요한 경로가 matcher에 포함되는지 확인하는 테스트를 추가하고(Test 4.9), Clerk Frontend API 프록시(`/__clerk/(.*)`)는 결정 D10에서 프록시 방식을 선택한 경우에만 추가한다 | 없음 |
| K5. 공개 화면은 2B에서도 번들 JSON 기준정보를 사용하고, 서버 유스케이스는 DB에 적재한 같은 릴리스를 사용한다. 같은 릴리스 ID의 내용이 바뀌면, 적재가 `REFERENCE_DATA_CONFLICT`로 실패하고, 번들 릴리스의 내용 해시 고정 테스트도 실패한다 | 가격 발행(2C) 전에는 기준정보가 바뀌지 않으므로, 공개 화면의 저장소 교체를 2C에서 한 번만 수행한다. 또한 계산 키가 릴리스 ID만 포함하므로, 릴리스 내용을 고정해야 같은 계산 키가 같은 금액을 가리킨다 | 기준정보를 수정하려면, 새 릴리스 ID를 부여해야 한다 | 모듈 설계서 공통 계약은 모든 필드를 검증 없는 JSON 한 셀에 저장하지 않도록 정했다. 2B는 검증을 통과한 릴리스 원문을 릴리스 단위 jsonb로 저장하고, 개정본 단위 행과 현재 버전 포인터는 2C의 가격 발행에서 추가한다 |
| K6. 저장한 개정본은 서버가 DB 기준정보로 다시 계산해 계산 실행 기록을 만들고, 브라우저가 보낸 결과를 저장하지 않는다. 계산은 저장 요청 안에서 동기로 실행하고, 201을 반환한다(결정 D5) | 승인 예산의 근거가 되는 결과를 요청 본문으로 바꿀 수 없어야 한다. 측정한 서버 계산 시간(보고서 전체 약 15~20ms, 첫 호출 약 45ms)이 짧아 작업 큐가 필요하지 않다 | 저장 요청의 함수 실행 시간이 계산 시간만큼 늘어난다 | M05는 202와 `queued → running` 상태를 정했다. 2B는 `completed`와 `failed`만 사용하고, 실행 시간의 95번째 백분위수가 5초를 넘으면, M05 방식으로 전환한다 |
| K7. 계산 실행은 테이블 1개(`calculation_runs`)에 manifest, 결과 문서, 결과 요약, 비교 기준을 열로 저장한다 | 실행과 결과가 항상 함께 생성되고, 함께 조회되므로, 조인과 일관성 확인이 단순하다. 결과 문서의 구조 버전은 `result_schema_version` 열로 관리한다 | 결과 문서가 큰 실행이 늘면 테이블 크기가 커진다. 단계 5에서 행 크기를 측정한다 | 모듈 설계서는 `calculation_runs`, `calculation_manifests`, `calculation_results` 3개 테이블을 제안했다 |
| K8. 실행 기록 ID(UUID)와 계산 키(`calculationKey`, 2A의 계산 실행 ID와 같은 `run-` 형식)를 구분한다. 화면과 파일 이름은 계산 키를, API 경로는 실행 기록 ID를 사용한다 | 2A 화면, CSV, JSON 파일 이름의 계산 실행 ID를 그대로 유지한다. 계산 키가 같으면, 입력, 기준정보 릴리스, 계산 엔진 버전이 같다 | 두 식별자를 구분해 설명해야 한다. 용어 표에 두 식별자를 정의한다 | 없음 |
| K9. 서비스는 현재 계산 엔진만 실행한다. 다른 엔진 버전의 실행을 요청하면, `ENGINE_VERSION_UNAVAILABLE`을 반환하고, 저장한 과거 결과는 그대로 제공한다. 엔진의 실행 산출물은 배포의 Git 커밋 SHA(`engineArtifactHash`)로 식별한다 | 여러 엔진 버전을 함께 배포하면, 번들 크기와 시험 범위가 늘어난다. 과거 커밋은 Git에 보존되므로, 운영 문서의 절차로 같은 결과를 재현할 수 있다 | 과거 엔진으로 다시 계산하려면, 운영자가 과거 커밋을 내려받아 실행해야 한다 | M05는 과거 엔진의 실행 산출물을 보관하고, 버전별 실행을 지원하도록 정했다. 2B는 서비스 안의 버전별 실행 대신 운영 절차로 제공한다 |
| K10. ORM은 Drizzle ORM 0.45.x와 drizzle-kit 0.31.x를 특정 버전(예를 들어 0.45.3, 0.31.11)으로 고정하고, 드라이버는 `pg` 연결 풀과 `@vercel/functions`의 `attachDatabasePool`을 사용한다 | Vercel Fluid compute의 권장 방식이고, 승인 예산과 감사 기록에 필요한 대화형 트랜잭션을 지원한다. HTTP 드라이버(`neon()`)는 대화형 트랜잭션을 지원하지 않는다 | Drizzle v1 정식판으로 옮기면, 마이그레이션 폴더 구조가 바뀌므로, 별도 작업으로 계획한다 | 없음 |
| K11. 마이그레이션은 `drizzle-kit generate`로 SQL을 만들고, 부분 인덱스와 CHECK 제약은 Drizzle 스키마에 선언한다. 반면 트리거와 지연 확인 외래키는 직접 작성한 SQL로 추가하고, 직접 작성한 문장은 `--> statement-breakpoint`로 구분한다(PGlite 적용 함수는 문장을 1개씩 실행한다). Vercel 빌드 명령(`pnpm db:deploy && pnpm build`)이 `DATABASE_URL_UNPOOLED`로 적용한다 | 스키마와 코드가 같은 배포에 반영된다. 또한 모든 마이그레이션은 기존 코드와 호환되는 추가 변경만 포함하므로, 빌드가 마이그레이션 뒤에 실패해도 이전 코드가 동작한다 | 열 삭제처럼 복구하기 어려운 변경은 빌드에서 자동으로 적용하지 않고, 사용자 승인 뒤 수동으로 적용한다 | 없음 |
| K12. DB 통합 테스트는 PGlite 0.5.x(Postgres 18.3)에 운영과 같은 마이그레이션 파일을 적용해 네트워크 없이 실행한다. 로컬 E2E의 DB는 PGlite 소켓 서버로 실행하고, 앱은 운영과 같은 `pg` 드라이버로 연결한다 | 테스트가 외부 서비스와 비밀 값에 의존하지 않고, 로컬 개발 DB가 프로덕션 DB를 가리키는 위험이 없다 | PGlite는 단일 연결이므로, 동시성과 연결 풀 동작을 재현하지 못한다. 따라서 동시 저장과 동시 승인은 프로덕션 배포 뒤 확인 절차로 보완한다 | 없음 |
| K13. 감사 기록은 업무 변경과 같은 트랜잭션(`UnitOfWork`)에서 추가하고, DB 트리거가 UPDATE, DELETE, TRUNCATE를 차단한다 | M08의 '추가만 허용하고, 업무 데이터 변경과 함께 기록한다'를 DB 수준에서 보장한다. Neon 통합의 기본 DB 역할은 모든 테이블의 쓰기 권한을 가지므로, 권한 설정만으로는 차단할 수 없다 | 테이블 소유자는 트리거를 끌 수 있다. 따라서 앱 전용 DB 역할의 분리는 단계 7에서 판단한다 | 없음 |
| K14. DB와 인증 환경 변수가 없으면, 조회 기능만 동작하고, 플랫폼 API는 503(`PLATFORM_NOT_CONFIGURED`)을 반환한다. `PLATFORM_REQUIRED` 환경 변수(`database`, `auth`의 쉼표 목록)에 지정한 구성 요소의 설정이 없으면, 빌드가 실패한다 | 설치 전에도 단계 1~3을 main에 반영할 수 있고, 비밀 값이 없는 환경에서도 공개 화면 E2E를 실행한다. 또한 설치 뒤에는 설정 누락이 조용히 지나가지 않는다 | Production과 Preview의 `PLATFORM_REQUIRED` 값을 사용자가 설치 단계마다 설정해야 한다 | 없음 |
| K15. 사용자는 앱 고유 UUID와 `clerk_user_id`(text, 고유)로 식별하고, 감사 기록에는 이름과 이메일을 복사하지 않는다 | 인증 공급업체를 바꾸면, 사용자 ID 대응만 교체한다. 또한 계정 삭제 요청을 처리할 때 감사 기록을 수정하지 않는다 | 감사 기록 화면은 사용자 표를 조회해 이름을 표시한다 | 없음 |
| K16. 사용자 행은 로그인 뒤 브라우저가 호출하는 `POST /api/me`에서 생성한다. Clerk 웹훅은 `user.deleted`와 `user.updated`만 처리하고, `svix-id`로 중복 수신을 거른다 | Clerk 웹훅은 전달을 보장하지 않으므로, 사용자 생성이 웹훅에 의존하지 않아야 한다. 또한 이메일과 이름은 `POST /api/me`가 24시간마다 Clerk Backend API로 갱신한다 | 삭제 웹훅이 늦게 도착하면, 삭제된 사용자의 행이 잠시 남는다. 또한 서버는 Clerk 세션 토큰의 서명만 확인하고, 토큰의 유효 시간은 60초이므로, 계정 삭제 뒤 최대 60초 동안 요청이 처리될 수 있다. 반면 웹훅 처리 뒤에는 구성원 자격이 없으므로, 조직 데이터에 접근하지 못한다 | 없음 |
| K17. 다른 조직의 대상을 요청하면, 403 대신 404를 반환한다. 같은 조직의 대상에 권한이 없으면, 403을 반환한다 | 다른 조직의 프로젝트 ID 존재 여부를 알리지 않는다(M08 완료 조건) | 권한 부족과 대상 없음을 응답만으로 구분할 수 없으므로, 서버 로그에 판단 사유를 기록한다 | 없음 |
| K18. 조직 구성원 전체가 조직의 프로젝트를 조회하고, 프로젝트별 접근 구성원을 따로 지정하지 않는다(2026-09-27 사용자 결정) | 역할과 권한을 조직 단위로 관리해 구현과 화면이 단순하다 | 한 조직 안에서 고객별로 접근을 제한할 수 없다. 필요하면, 조직을 고객별로 나누어 운영한다 | M08은 권한 범위를 '허용된 프로젝트'로, 테이블 `project_access`를 제안했고, M04는 프로젝트의 '접근 가능한 구성원'과 생성 요청의 '초기 구성원'을 정했다. 2B는 조직 단위로 대체한다 |
| K19. 구성원은 역할을 여러 개 가질 수 있고, 관리자 역할은 조직의 모든 권한을 포함한다(결정 D1) | 사용자가 역할 구성을 단순하게 운영하기로 결정했다(2026-09-27). 편집자, 예산 승인자, 조회자 역할은 관리자가 아닌 구성원의 권한을 제한할 때 사용한다 | 관리자의 예산 승인 권한을 편집이나 구성원 관리에서 분리할 수 없다 | 모듈 설계서는 역할과 권한의 대응을 정하지 않았다 |
| K20. 공개 링크는 개정본 단위로 발급한다. 토큰은 서버가 만든 256비트 난수(base64url 43자)이고, DB에는 SHA-256 해시만 저장한다. 토큰은 주소의 fragment(`/shared#link=<토큰>`)로 전달하고, 화면은 `GET /api/shared-revision` 요청의 `X-Share-Token` 머리글로 토큰을 보낸다(2026-09-27 사용자 결정) | 개정본은 불변이므로, 링크의 내용이 발급 뒤에 바뀌지 않는다. 또한 fragment와 요청 머리글은 서버 접근 로그와 Referer에 포함되지 않는다 | 토큰을 분실하면, 같은 링크를 다시 표시할 수 없으므로, 새 링크를 발급해야 한다 | 없음 |
| K21. 2A의 `ScenarioRepository` 포트와 브라우저 저장소 어댑터는 브라우저 저장 목록과 가져오기에만 사용하고, 서버 저장은 M04 계약(개정본, 예상 개정 ID, 복제, 보관)에 맞춘 새 포트와 유스케이스로 구현한다 | 2A 포트는 이름 기준 저장과 덮어쓰기만 표현하므로, 불변 개정본과 동시 수정 충돌(409)을 표현할 수 없다 | 2A 계획의 '유스케이스를 바꾸지 않는다' 전제를 수정한다 | 로드맵은 '`ScenarioRepository` 포트를 유지하고, Postgres 어댑터로 교체한다'로 정했다. 2B는 새 포트를 추가한다 |
| K22. 저장한 개정본을 조회 화면에서 열면, 주소에는 개정 ID(`?rev=<개정 ID>`)만 포함하고, 편집 중인 입력은 탭의 `sessionStorage`에 보관한다 | 조직 내부 개정본의 입력 전체가 주소(`?s=`), 브라우저 방문 기록, 서버 접근 로그에 기록되지 않는다(M08: 불필요한 고객 입력을 로그에 복제하지 않는다) | 새로 고침하면, 같은 탭의 편집 중 입력을 복원하지만, 다른 탭과 다른 기기에는 전달되지 않는다 | 없음 |
| K23. 상태를 바꾸는 모든 요청(POST, PATCH, DELETE)은 `Idempotency-Key` 머리글을 필수로 받는다. 예외는 자연 멱등인 `POST /api/me`와 `svix-id`로 중복을 확인하는 웹훅이다. 키는 24시간 보관한다 | M08 완료 조건의 '같은 작업을 중복 실행해도 중복 승인으로 이어지지 않는다'와 공통 계약의 멱등 규칙을 구현한다. 규칙이 예외 없이 단순하면, 누락을 테스트로 확인하기 쉽다 | 브라우저 클라이언트가 사용자 동작마다 키를 만들고, 재시도할 때 같은 키를 사용해야 한다 | 모듈 설계서는 변경, 발행, 계산 실행 요청이 키를 '받는다'고 정했다. 2B는 필수로 요구한다 |
| K24. 오류 응답은 `{ code, message, fieldErrors?, retryable, requestId }` 형식이다. 입력 검증 오류는 422, 형식 오류(JSON 해석 실패, 멱등 키 누락)는 400이다 | 공통 계약을 따르고, 형식 오류는 클라이언트 결함이므로, 입력 오류와 구분한다 | 기존 `ApplicationErrorDto`의 `issues`를 `fieldErrors`로 변환한다 | 공통 계약은 입력 오류를 422로만 정했다. 2B는 형식 오류를 400으로 구분한다 |
| K25. 화면 용어로 예산 기준안은 '승인 예산', 비교 대상은 '최근 개정본 전망'으로 표시한다. '기준안'은 2A와 같이 비교 기준 조합만 뜻한다 | 2A 화면에서 '기준안'은 비교 기준 조합(`baselineSelection`)을 뜻하므로, 같은 낱말을 다른 뜻으로 사용하지 않는다. 또한 2B의 기준정보 릴리스는 1개이므로, 전망은 가격이 아니라 개정본의 입력 변경을 반영한다 | 웹 기획서의 문구와 다르다 | 웹 기획서는 '승인된 기준 예산'과 '최근 가격을 적용한 전망'을 제안했다. 가격 발행(2C) 뒤에는 가격이 다른 전망에 '최근 가격을 적용한 전망'을 사용한다 |
| K26. 2A의 예산 입력(`ScenarioInput.budget`, 요약 화면의 '예산 대비')과 승인 예산을 별도 개념으로 유지한다 | 예산 입력은 사용자가 정한 한도이고, 승인 예산은 승인한 계산 결과다. 따라서 한쪽을 다른 쪽으로 교체하면, 한도 비교 기능이 사라진다 | 화면에 비슷한 이름의 기능 2개가 존재한다. 용어 표와 도움말로 구분한다 | 없음 |
| K27. 비용 절감 실험(M06)의 서버 기록은 목적이 `experiment`인 복제 시나리오로 구현한다. `POST /api/optimization-experiments`는 기준 개정본을 복제하고, 요청한 실험 설정을 입력에 반영한 뒤 계산 실행 기록을 만든다 | 원래 시나리오와 승인 예산을 바꾸지 않고(M06 완료 조건), 복제 시나리오의 개정 이력과 계산 기록을 그대로 사용한다 | 실험 목록은 시나리오 목록의 필터로 제공한다 | 모듈 설계서는 `optimization_experiments` 테이블을 제안했다. 2B는 시나리오의 복제 목적 열로 대체하고, 실험 ID는 복제 시나리오 ID다 |
| K28. 승인 예산과 전망의 비교는 요청할 때 계산하고, 저장하지 않는다. 저장형 비교 기록(`POST/GET /api/comparisons`)은 가격 변경 효과 비교와 함께 계획 2C에서 구현한다 | 2B의 비교 대상은 승인 예산 1개와 실행 1개이므로, 요청마다 계산해도 비용이 작다 | 과거 비교 결과를 링크로 공유할 수 없다 | M06의 `comparisons` 테이블과 비교 API는 2C로 넘긴다 |
| K29. 저장한 실행의 보고서는 저장한 결과 문서로 만든다. 보고서 요청마다 읽기 모델을 만들고, 내보내기 작업 테이블(`export_jobs`)은 만들지 않는다 | 보고서의 숫자가 저장한 결과와 같다. 또한 보고서 생성에 최신 기준정보를 조회하지 않는다(M07) | 결과 문서에는 계산 근거가 없으므로, 근거는 대시보드에서 다시 계산해 확인한다 | M07은 보고서 저장이 필요한 경우 `export_jobs`를 두도록 제안했다. 2B는 저장이 필요하지 않으므로, 만들지 않는다 |
| K30. 현재 조직은 브라우저에 보관하고(`localStorage`), API는 요청의 조직 ID를 받으면, 행위자의 구성원 자격을 확인한다. 조직 ID가 없는 대상은 대상 리소스에서 조직을 결정한다 | 한 사용자가 개인 조직과 초대받은 조직에 함께 속할 수 있다. 요청 본문의 조직 ID만으로 권한을 부여하지 않는다(공통 계약) | 다른 기기에서는 현재 조직을 다시 선택해야 한다 | 없음 |
| K31. 함수 지역을 `vercel.json`의 `regions: ["sin1"]`로 지정한다(2026-09-27 사용자 결정) | Neon DB와 같은 지역에서 실행해 DB 왕복 지연을 줄인다. Hobby 요금제는 함수 지역을 1개만 지정한다 | 미국 사용자의 API 지연이 늘어난다 | 없음 |
| K32. 보안 머리글(X-Content-Type-Options, Referrer-Policy, frame-ancestors, Permissions-Policy)을 모든 경로에 적용하고, 콘텐츠 보안 정책(CSP)의 strict 방식은 적용하지 않는다 | Clerk의 strict CSP는 요청마다 nonce를 만드는 동적 렌더링이 필요하므로, 조회 화면 6개의 정적 렌더링과 함께 사용할 수 없다 | 스크립트 삽입 공격을 CSP로 차단하지 못한다. 따라서 React의 문자열 이스케이프를 유지하고, `dangerouslySetInnerHTML` 사용을 린트로 금지한다 | 없음 |
| K33. 로그인이 필요한 E2E는 Clerk 개발 인스턴스와 사용자가 만든 고정 테스트 사용자 5명(`+clerk_test` 주소)을 사용하고, `@clerk/testing`으로 로그인한다 | 공식 테스트 방식이고, 실제 로그인 흐름과 세션 토큰을 확인한다. 테스트 전용 인증 우회 코드를 운영 코드에 추가하지 않는다 | Clerk 개발 인스턴스와 키가 있어야 플랫폼 E2E를 실행한다. 키가 없으면, 플랫폼 E2E는 실행하지 않고, 이유를 출력하며, 단계 4 이후의 품질 기준은 충족되지 않는다 | 없음 |

### 폴더 구성

새 파일은 기존 계층 구조를 따르고, 계층 안에서 기능별 폴더로 구분한다. 다음 목록은 2B가 추가하는 주요 파일이며, 단계별 작업의 파일 경로와 같다.

```text
src/
├── domain/platform/
│   ├── access/            roles.ts, permissions.ts, authorize.ts, required-permission.ts
│   ├── organizations/     organization.ts, membership.ts, invitation.ts, last-admin.ts
│   ├── projects/          project.ts, scenario.ts, revision.ts, scenario-input-diff.ts
│   ├── calculations/      calculation-run.ts, manifest.ts, completeness.ts
│   ├── budgets/           budget-baseline.ts, baseline-snapshot.ts, forecast-comparison.ts
│   ├── sharing/           public-link.ts
│   ├── audit/             audit-action.ts, audit-event.ts
│   ├── quotas.ts
│   └── platform-error.ts
├── application/platform/
│   ├── ports/             unit-of-work.ts, repositories.ts, audit-log.ts, current-actor.ts,
│   │                      identity-provider.ts, token-generator.ts, idempotency-store.ts,
│   │                      database-health.ts
│   ├── dtos/              me.ts, organizations.ts, projects.ts, scenarios.ts, calculations.ts,
│   │                      budgets.ts, sharing.ts, audit.ts, catalog.ts, errors.ts
│   ├── use-cases/         (영역별 폴더: health, identity, organizations, projects, scenarios,
│   │                      calculations, budgets, sharing, imports, catalog, audit)
│   ├── catalog/           content-hash.ts(기준정보 내용 해시)
│   ├── calculation/       calculate-revision.ts, result-hash.ts, result-summary.ts,
│   │                      comparison-basis.ts(가정 해시 포함), result-table.ts(저장 결과의 CSV 표)
│   ├── access-guard.ts, revision-writer.ts, audit-recorder.ts, idempotency.ts
│   ├── revision-input-hash.ts
│   ├── request-context.ts
│   └── platform-errors.ts
├── infrastructure/
│   ├── db/                pool.ts(`server-only` 없는 연결 풀 생성), client.ts(`server-only`),
│   │                      errors.ts, migrate.ts, deploy.ts, unit-of-work.ts,
│   │                      schema/(reference, identity, audit, idempotency, usage, webhooks,
│   │                      projects, budgets, sharing).ts, repositories/*.ts
│   ├── auth/              clerk-current-actor.ts, clerk-identity-provider.ts, clerk-webhook.ts,
│   │                      authorized-parties.ts
│   ├── parsers/           scenario-input-parser.ts, reference-release-parser.ts(2A 스키마 사용)
│   ├── http/              route.ts(공통 처리), responses.ts, request-body.ts, origin.ts,
│   │                      schemas/(요청 본문 스키마), rate-limit.ts(단계 7의 결정에 따라)
│   ├── api-client/        platform-api-client.ts, idempotency-key.ts
│   ├── config/            platform-config.ts, server-container.ts(`server-only`)
│   └── system/            crypto-token-generator.ts
├── presentation/
│   ├── components/        confirm-dialog.tsx(공통 확인 창)
│   ├── components/platform/  project-list.tsx, project-detail.tsx, scenario-page.tsx,
│   │                         save-dialogs.tsx(프로젝트에 저장, 새 개정본 저장, 충돌 창),
│   │                         stored-report.tsx, budget-screen.tsx, organization-settings.tsx,
│   │                         audit-log.tsx, account-screen.tsx, shared-revision.tsx,
│   │                         public-links-panel.tsx, import-dialog.tsx, privacy-notice.tsx
│   ├── state/             scenario-store.tsx(개정본 문맥, 초안 보관 추가)
│   └── view-models/platform/
├── app/
│   ├── api/**/route.ts
│   ├── projects/, calculations/, settings/, account/, shared/, privacy/, sign-in/
│   ├── auth-area.tsx, platform-services.ts
│   └── layout.tsx(설정이 있을 때만 ClerkProvider)
└── proxy.ts
drizzle/                    0000_foundation.sql ~ 0006_public_links.sql, meta/
scripts/                    db-deploy.ts, db-local.ts, db-drift-check.ts, db-restore-check.ts,
                            check-static-routes.mjs, check-client-bundle.mjs
.github/workflows/          db-backup.yml(결정 D8, 방식 확정 전)
docs/operations/            platform-runbook.md
test/
├── unit/domain/platform/, unit/application/platform/
├── unit/infrastructure/    (config, db, http, auth, system, reference-data)
├── unit/presentation/      (platform, state, components, copy-rules)
├── unit/app/               (proxy matcher)
├── integration/db/         (PGlite, Vitest 프로젝트 db)
├── integration/http/       (Route Handler 조립 테스트, Vitest 프로젝트 db)
├── integration/auth/       (Clerk 어댑터, Vitest 프로젝트 db)
├── support/                db.ts, db-seed.ts, platform.ts, platform-fakes.ts, http.ts
├── e2e/                    platform-off.spec.ts, security-headers.spec.ts(공개 설정)
└── e2e/platform/           (Playwright 플랫폼 설정)
```

### 계층 규칙

기존 dependency-cruiser 규칙 7개를 유지하고, 다음 규칙 5개를 추가한다. 규칙마다 위반 파일을 임시로 추가해 `pnpm lint:arch`가 실패하는지 확인하는 변이 확인을 수행한다.

| 규칙 이름 | 내용 |
|-----------|------|
| `db-packages-in-db-adapter-only` | `drizzle-orm`, `pg`, `@vercel/functions`는 `src/infrastructure/db/`에서만 가져온다 |
| `clerk-server-in-auth-adapter-only` | `@clerk/nextjs/server`, `@clerk/nextjs/webhooks`, `@clerk/backend`는 `src/infrastructure/auth/`와 `src/proxy.ts`에서만 가져온다 |
| `clerk-ui-in-app-only` | `@clerk/nextjs`의 화면 구성 요소와 `@clerk/localizations`는 `src/app/`에서만 가져온다. Presentation 계층은 로그인 영역을 속성(slot)으로 받는다 |
| `server-container-not-in-client` | `src/infrastructure/config/server-container.ts`와 `src/infrastructure/db/`는 `src/presentation/`, `src/app/**/*-client.tsx`, `src/app/platform-services.ts`에서 가져오지 않는다. dependency-cruiser는 파일 경로로만 규칙을 적용한다. 따라서 `'use client'` 지시문이 있는 나머지 파일은 서버 구성 루트와 `client.ts`가 가져오는 `server-only` 패키지로 빌드 단계에서 확인한다 |
| `api-client-in-app-only` | `src/infrastructure/api-client/`는 `src/app/`에서만 가져온다. Presentation 계층은 서비스 함수를 속성으로 받는다 |

### 요청 처리 흐름

쓰기 요청은 다음 순서로 처리한다. 각 단계의 실패는 표에 적은 오류 코드로 끝나고, 이후 단계를 실행하지 않는다.

| 순서 | 처리 | 실패 시 응답 |
|------|------|--------------|
| 1 | `proxy.ts`의 `clerkMiddleware`가 세션 토큰(쿠키 또는 `Authorization: Bearer`)을 확인한다. 공개 API는 토큰이 없어도 통과한다 | 없음(인증 판단은 3단계에서 수행한다) |
| 2 | 공통 처리(`src/infrastructure/http/route.ts`)가 요청 ID를 만들고, 플랫폼 설정, `Origin` 머리글, `Content-Type`, 본문 크기, JSON 형식, `Idempotency-Key`를 확인한다 | 503 `PLATFORM_NOT_CONFIGURED`, 403 `ORIGIN_MISMATCH`, 415 `UNSUPPORTED_MEDIA_TYPE`, 413 `PAYLOAD_TOO_LARGE`, 400 `MALFORMED_REQUEST`, 400 `IDEMPOTENCY_KEY_REQUIRED` |
| 3 | `CurrentActorPort`가 Clerk 세션의 사용자 ID로 DB의 사용자, 활성 구성원 자격, 플랫폼 역할을 조회해 행위자를 만든다 | 401 `UNAUTHENTICATED`, 409 `ACCOUNT_NOT_READY` |
| 4 | 멱등 처리가 `(행위자, 키)` 행을 먼저 기록한다. 같은 키의 완료 기록이 있으면, 저장한 응답을 그대로 반환한다 | 409 `IDEMPOTENCY_KEY_REUSED`, 409 `IDEMPOTENCY_KEY_IN_PROGRESS` |
| 5 | 요청 본문을 zod 스키마로 검증해 유스케이스 입력 DTO로 바꾼다 | 422 `VALIDATION_FAILED`, 422 `INVALID_SCENARIO` |
| 6 | 유스케이스가 `UnitOfWork` 트랜잭션 안에서 대상을 잠그고, 권한, 상태, 한도를 확인한 뒤 업무 변경, 감사 기록, 멱등 완료 기록을 함께 저장한다 | 404 `NOT_FOUND`, 403 `FORBIDDEN`, 409 충돌 코드, 422 규칙 위반 코드, 429 `QUOTA_EXCEEDED` |
| 7 | 공통 처리가 결과를 HTTP 상태와 응답 DTO로 바꾸고, `Cache-Control: no-store`와 `X-Request-Id` 머리글을 설정한다. 서버 로그는 보안과 개인정보 절의 로그 정책이 허용한 항목만 기록한다 | DB 연결 실패는 503 `STORAGE_UNAVAILABLE`, 무결성 트리거 오류는 500 `INTEGRITY_VIOLATION`, 나머지 예외는 500 `INTERNAL_ERROR` |

조회 요청은 2단계의 `Origin`, 본문, 멱등 키 확인과 4단계, 6단계의 트랜잭션을 생략한다. 반면 공개 링크 조회는 3단계 대신 `X-Share-Token` 머리글의 토큰 해시로 대상을 찾고, 응답에 `X-Robots-Tag: noindex, nofollow`를 추가한다. 또한 Clerk 웹훅은 2단계의 `Origin`과 멱등 키 확인 대신 Svix 서명과 `svix-id` 중복을 확인하고, 시스템 행위자로 유스케이스를 실행한다.

### 트랜잭션과 동시성

트랜잭션 격리 수준은 Postgres 기본값(READ COMMITTED)을 사용하고, 충돌 가능성이 있는 변경은 행 잠금(`SELECT ... FOR UPDATE`)으로 순서를 정한다. 따라서 동시 요청 2개 중 뒤의 요청은 앞의 요청이 끝난 뒤의 상태로 규칙을 확인하고, 규칙을 위반하면, 409를 반환한다. 또한 DB의 고유 제약과 트리거가 같은 규칙을 한 번 더 확인하므로, 코드 결함이 있어도 잘못된 상태가 저장되지 않는다. 교착 상태를 방지하기 위해, 잠금은 항상 조직, 프로젝트, 시나리오, 승인 예산, 초대, 공개 링크 순서로 획득하고, 조직 사용량 행은 마지막에 잠근다. 예를 들어 초대 수락은 조직 행을 잠근 뒤 초대 행을 잠근다.

| 변경 | 잠금 대상 | DB 제약(두 번째 확인) | 충돌 응답 |
|------|-----------|-----------------------|-----------|
| 새 개정본 저장 | 시나리오 행 | `ux_scenario_revisions_number` | `REVISION_CONFLICT` |
| 시나리오 생성, 이름 변경 | 프로젝트 행 | `ux_scenarios_active_name` | `SCENARIO_NAME_TAKEN` |
| 승인 예산 승인, 철회 | 프로젝트 행 | `ux_budget_baselines_approved`, 전이 트리거 | `BASELINE_CONFLICT`, `INVALID_BASELINE_TRANSITION` |
| 역할 변경, 구성원 제거, 초대 수락 | 조직 행 | `memberships` 기본키 | `LAST_ADMIN_REQUIRED`, `ALREADY_MEMBER` |
| 사용량 증가(개정본 수, 저장 용량) | 조직 사용량 행 | 없음. 한도는 잠근 행의 값으로 확인하고, `CHECK`는 음수만 거부한다 | `QUOTA_EXCEEDED` |

DB 오류는 인프라 계층에서 다음과 같이 변환한다. Drizzle 0.45.x는 Postgres 오류를 `DrizzleQueryError`로 감싸므로, 원래 오류의 `cause.code`를 읽는다. 예를 들어 `23505`(고유 제약 위반)는 제약 이름으로 도메인 충돌 코드를 선택하고, `40P01`(교착 상태)과 `40001`(직렬화 실패)은 같은 요청 안에서 1회 재시도한 뒤 `STORAGE_UNAVAILABLE`로 변환한다. 또한 연결 오류(`ECONNREFUSED`, `57P01`, `08006`)와 저장 용량 초과(`53100`)는 `STORAGE_UNAVAILABLE`로 변환하고, 외래키 위반(`23503`, 지연 확인 외래키는 커밋 시점에 발생)과 CHECK 위반(`23514`)은 `INTEGRITY_VIOLATION`으로 변환한다. 서버 로그에는 `cause.code`, 제약 이름, 테이블 이름만 기록하고, DB 오류 메시지와 `detail`(값을 포함할 수 있음), SQL, 스택 추적은 기록하지 않는다. 마지막으로 트리거의 `P0001`(`IMMUTABLE_ROW:<테이블>`)은 `INTEGRITY_VIOLATION`으로 변환하고, 서버 로그에 테이블 이름을 기록한다.

## Dependencies

### Required Before Starting

- [x] 계획 2A 7단계의 main 반영(`4645804`, 태그 `phase2a-7`)과 Vercel 배포 확인
- [x] 작업 브랜치 `feat/phase2b-platform` 생성
- [x] 계획서 승인과 '승인 시 확정할 결정' D1~D12의 확정(2026-09-27 승인. 결정 D8의 백업 방식은 단계 7-8 시작 전에 다시 확인한다)
- [ ] 함수 지역과 DB 지역(`sin1`)의 최종 확인(Neon 설치 전, DB 지역은 설치 뒤 변경할 수 없다)
- [ ] Neon 설치(사용자 작업, 단계 1의 1-6 전)
- [ ] Clerk 설치와 E2E 사용자 5명 생성(사용자 작업, 단계 4 시작 전)

### External Dependencies

설치 시점의 최신 안정판을 확인하고, 특정 버전으로 고정한다. 다음 표의 버전은 2026-09-27 조사 시점의 값이며, 추가할 때 사유와 버전을 Notes에 기록한다.

| 패키지 | 조사 시점 버전 | 구분 | 용도 | 추가 단계 |
|--------|----------------|------|------|-----------|
| `drizzle-orm` | 0.45.3 | 실행 | 스키마, 쿼리, 트랜잭션, 마이그레이션 적용 | 1 |
| `pg` | 8.23.0 | 실행 | Postgres 연결 풀 | 1 |
| `@vercel/functions` | 3.9.x | 실행 | `attachDatabasePool` | 1 |
| `server-only` | 최신 | 실행 | 서버 구성 루트의 클라이언트 번들 포함 방지 | 1 |
| `drizzle-kit` | 0.31.11 | 개발 | 마이그레이션 SQL 생성 | 1 |
| `@electric-sql/pglite` | 0.5.8 | 개발 | 네트워크 없는 DB 통합 테스트 | 1 |
| `@electric-sql/pglite-socket` | 0.2.11 | 개발 | 로컬 E2E와 개발용 DB 서버 | 1 |
| `@types/pg` | 최신 | 개발 | 타입 | 1 |
| `tsx` | 최신 | 개발 | 스크립트 실행(`db:deploy`, `db:local`). Vercel 빌드는 개발 의존성을 설치하므로, 빌드 명령에서 사용할 수 있다 | 1 |
| `@clerk/nextjs` | 7.9.7(Core 3) | 실행 | 로그인, `auth()`, `clerkMiddleware`, 웹훅 검증 | 4 |
| `@clerk/localizations` | 최신 | 실행 | Clerk 화면의 한국어 문구(`koKR`) | 4 |
| `@clerk/testing` | 2.2.39 | 개발 | Playwright 로그인 | 4 |
| `standardwebhooks` | 1.1.1 | 개발 | 웹훅 테스트 요청의 서명 생성 | 4 |

## 도메인 모델

도메인 계층은 외부 패키지, 입출력, 현재 시각에 의존하지 않는다. 따라서 현재 시각, 난수, 해시 함수는 애플리케이션 포트(`Clock`, `TokenGenerator`, `Hasher`)로 받고, 도메인 함수는 값을 인자로 받는다. 다음 타입은 설계 수준의 정의이며, 구현 파일의 이름과 위치는 'Architecture Decisions'의 폴더 구성을 따른다. 또한 금액과 수량은 2A와 같이 10진 문자열과 도메인의 `Decimal`로 처리하고, 부동소수점으로 바꾸지 않는다.

### 행위자, 역할, 권한

```typescript
type OrganizationRole = 'viewer' | 'editor' | 'budget_approver' | 'admin'
type PlatformRole = 'price_publisher' | 'platform_admin'
type Permission =
  | 'project.read'
  | 'scenario.write'
  | 'budget.approve'
  | 'membership.manage'
  | 'catalog.edit'
  | 'catalog.publish'

type PermissionScope = { kind: 'organization'; organizationId: string } | { kind: 'public' }

type ActiveMembership = { organizationId: string; roles: readonly OrganizationRole[] }

type Actor =
  | { kind: 'anonymous' }
  | {
      kind: 'user'
      userId: string
      verifiedEmail: string | null
      memberships: readonly ActiveMembership[]
      platformRoles: readonly PlatformRole[]
    }
  | { kind: 'system'; source: 'clerk_webhook' | 'reference_seed' }

type AuthorizationResult =
  | { allowed: true }
  | { allowed: false; reason: 'unauthenticated' | 'not_member' | 'missing_permission' }
```

역할과 권한의 대응은 다음 표로 고정한다. 역할 이름은 화면 편의를 위한 묶음이고, 서버는 권한과 범위만 확인한다(M08). 또한 가격 발행자와 플랫폼 관리자는 조직과 무관한 플랫폼 역할이므로, 조직 프로젝트의 조회 권한을 포함하지 않는다.

| 역할 | 구분 | project.read | scenario.write | budget.approve | membership.manage | catalog.edit | catalog.publish |
|------|------|:---:|:---:|:---:|:---:|:---:|:---:|
| 조회자(viewer) | 조직 | O | | | | | |
| 편집자(editor) | 조직 | O | O | | | | |
| 예산 승인자(budget_approver) | 조직 | O | | O | | | |
| 관리자(admin) | 조직 | O | O | O | O | | |
| 가격 발행자(price_publisher) | 플랫폼 | | | | | O(public) | O(public) |
| 플랫폼 관리자(platform_admin) | 플랫폼 | | | | | | |

`authorize(actor, permission, scope)`는 다음 순서로 판단한다.

1. 먼저 익명 행위자는 `unauthenticated`로 거부한다. 시스템 행위자는 사용자 권한 확인의 대상이 아니므로, 시스템 작업은 별도 유스케이스에서만 실행한다.
2. 다음으로 조직 범위의 권한(project.read, scenario.write, budget.approve, membership.manage)은 요청 대상 조직의 활성 구성원 자격을 찾는다. 자격이 없으면, 결과는 `not_member`다. 반면 자격은 있지만, 역할이 권한을 포함하지 않으면, 결과는 `missing_permission`이다.
3. 또한 공개 범위의 권한(catalog.edit, catalog.publish)은 플랫폼 역할만 확인한다. 따라서 조직 관리자는 공개 단가 권한을 가질 수 없고, 가격 발행자 역할은 조직 프로젝트의 조회 권한을 주지 않는다.
4. 마지막으로 플랫폼 관리자 역할은 플랫폼 역할의 부여와 회수만 허용하며(2C 화면), 조직 데이터의 권한을 포함하지 않는다.

애플리케이션 계층은 판단 결과를 HTTP 상태로 바꾼다. 예를 들어 `unauthenticated`는 401, 대상 리소스의 조직에 속하지 않은 `not_member`는 404, `missing_permission`은 403이다. 반면 조직 목록처럼 대상이 행위자 자신인 요청에는 `not_member`가 생기지 않는다.

#### 동작별 필요 권한

모듈 설계서의 권한 6개는 보관, 철회, 공유, 감사 기록 조회를 정하지 않았다. 따라서 2B는 동작마다 필요한 권한을 다음 표로 고정하고, 도메인 함수 `requiredPermission(action)`으로 구현한다. 표에 없는 동작은 권한 확인 없이 실행할 수 없으며, 새 동작을 추가하면, 표와 테스트를 함께 갱신한다.

| 동작 | 필요 권한 | 비고 |
|------|-----------|------|
| 프로젝트, 시나리오, 개정본, 계산 실행, 승인 예산, 비교 결과 조회 | project.read | 조직의 모든 프로젝트에 적용한다(K18) |
| 프로젝트 생성, 정보 변경, 보관, 보관 해제 | scenario.write | |
| 시나리오 생성, 이름 변경, 새 개정본 저장, 복제, 보관, 보관 해제 | scenario.write | 복제는 원본 조회(project.read)도 필요하며, 원본과 같은 조직의 프로젝트에만 만든다 |
| 계산 실행(저장 시 자동 실행과 다시 계산) | scenario.write | |
| 실험 시나리오 생성 | scenario.write | |
| 브라우저 저장 시나리오 가져오기 | scenario.write | |
| 공개 링크 발급 | scenario.write | |
| 공개 링크 폐기 | scenario.write 또는 membership.manage | 관리자 역할은 두 권한을 모두 포함한다. 감사 기록의 `byAdmin`은 폐기한 구성원이 관리자인지 기록한다 |
| 공개 링크 목록(개정본별) | project.read | |
| 공개 링크 목록(조직 전체) | membership.manage | |
| 승인 예산 승인, 대체, 철회 | budget.approve | 모듈 설계서의 '승인·교체'에 철회를 추가한다 |
| 조직 이름 변경, 구성원 목록, 역할 변경, 구성원 제거, 초대 생성과 취소 | membership.manage | |
| 조직 탈퇴(본인) | 활성 구성원 자격 | 마지막 관리자 규칙을 적용한다 |
| 감사 기록 조회, 계산 실패 목록 조회 | membership.manage | |
| 초대 수락과 거절 | 초대 이메일과 같은 확인된 이메일 | 구성원 자격이 필요하지 않다 |
| 기준정보 조회 | 없음 | 공개 API다 |
| 공개 링크로 개정본 조회 | 유효한 토큰 | 로그인이 필요하지 않다 |

### 조직, 구성원, 초대

```typescript
type Organization = {
  id: string
  name: string
  kind: 'personal' | 'team'
  createdBy: string
  createdAt: Date
}

type Membership = {
  organizationId: string
  userId: string
  roles: readonly OrganizationRole[] // 1개 이상, 중복 없음, 표의 순서로 정렬
  status: 'active' | 'removed'
  joinedAt: Date
}

type Invitation = {
  id: string
  organizationId: string
  email: string // 앞뒤 공백 제거, 소문자
  roles: readonly OrganizationRole[]
  status: 'pending' | 'accepted' | 'declined' | 'revoked'
  expiresAt: Date // 생성 시각 + 7일
}
```

| 규칙 | 내용 | 위반 시 오류 |
|------|------|--------------|
| 조직 이름 | 앞뒤 공백을 제거한 1~80자 | `VALIDATION_FAILED`(422) |
| 개인 조직 | 첫 로그인에서 이름 '내 조직', 종류 `personal`로 만들고, 사용자에게 관리자 역할을 부여한다(결정 D1, 관리자는 조직의 모든 권한을 포함한다). 개인 조직에 다른 사용자를 초대하면, 종류를 `team`으로 바꾼다 | 해당 없음 |
| 역할 목록 | 조직 역할 4개 중 1개 이상이다. 관리자를 지정하면, 관리자만 남긴다(관리자가 조직의 모든 권한을 포함한다). 또한 조회자와 다른 역할을 함께 지정하면, 조회자를 제외한다(다른 역할이 조회 권한을 포함한다) | `VALIDATION_FAILED`(422) |
| 마지막 관리자 | 변경 후 조직에 관리자 역할을 가진 활성 구성원이 1명 이상 남아야 한다. 역할 변경, 구성원 제거, 본인 탈퇴에 모두 적용한다 | `LAST_ADMIN_REQUIRED`(409) |
| 삭제된 계정의 관리자 역할 | Clerk에서 계정이 삭제되어 조직에 활성 관리자가 없어지면, 가입 시각이 가장 이른 활성 구성원에게 관리자 역할을 추가하고, 시스템 행위자의 감사 기록을 추가한다. 활성 구성원이 없으면, 조직은 구성원 없이 보존한다(결정 D7) | 해당 없음 |
| 중복 구성원 | 같은 사용자를 같은 조직에 두 번 추가하지 않는다 | `ALREADY_MEMBER`(409) |
| 중복 초대 | 같은 조직의 같은 이메일에는 대기 중인 초대가 1개만 있다 | `INVITATION_EXISTS`(409) |
| 초대 수락 | 초대가 대기 중이고, 만료 전이며, 행위자의 확인된 이메일(수락 시점에 Clerk에서 다시 조회)이 초대 이메일과 같아야 한다. 제거된 구성원 자격이 있으면, 다시 활성화하고, 초대의 역할로 바꾼다 | `INVITATION_EXPIRED`(409), `INVITATION_EMAIL_MISMATCH`(403), `INVITATION_NOT_PENDING`(409) |
| 구성원 제거 | 제거한 구성원의 권한은 다음 요청부터 사라진다. 제거한 구성원이 만든 개정본과 기록은 조직 데이터로 유지한다 | 해당 없음 |

### 프로젝트

```typescript
type Project = {
  id: string
  organizationId: string
  name: string // 1~100자
  purpose: string // 0~500자, 견적 목적
  client: string // 0~100자, 고객 또는 부서
  defaultCurrency: 'USD' | 'KRW'
  status: 'active' | 'archived'
}
```

보관한 프로젝트는 조회할 수 있지만, 새 시나리오와 새 개정본을 만들 수 없고(`PROJECT_ARCHIVED`, 409), 보관을 해제하면, 다시 저장할 수 있다. 또한 프로젝트의 기본 통화는 새 시나리오를 만들 때 표시 통화의 기본값으로만 사용하고, 계산은 기준정보 통화(2B는 USD)로 수행한다. 모듈 설계서의 '기준안과 대안'은 별도 지정 없이 표현한다. 예를 들어 프로젝트 상세 화면은 현재 승인 예산의 시나리오에 '승인 예산' 표시를 추가하고, 다른 시나리오를 대안으로 표시한다.

### 시나리오와 개정본

```typescript
type Scenario = {
  id: string
  organizationId: string
  projectId: string
  name: string // 1~100자, 같은 프로젝트의 활성 시나리오 사이에서 고유
  status: 'active' | 'archived'
  latestRevisionId: string
  latestRevisionNumber: number
  forkedFrom: { scenarioId: string; revisionId: string; purpose: ForkPurpose } | null
}

type ForkPurpose = 'copy' | 'experiment' | 'price_refresh'

type ScenarioRevision = {
  id: string
  scenarioId: string
  number: number // 1부터 1씩 증가
  parentRevisionId: string | null
  input: ScenarioInput // 2A 시나리오 입력(현재 스키마 버전 3), 정규화한 값
  inputSchemaVersion: number
  inputHash: string // 개정본 입력 해시(16진수 64자)
  referenceReleaseId: string
  note: string // 0~500자
  assumptions: { owner: string; memo: string; openItems: readonly string[] }
  source: 'editor' | 'fork' | 'import' | 'share_link' | 'public_link_copy' | 'experiment'
  createdBy: string
  createdAt: Date
  requestId: string
}
```

| 규칙 | 내용 | 위반 시 오류 |
|------|------|--------------|
| 불변 개정본 | 저장한 개정본의 입력, 해시, 참조를 바꾸지 않는다. DB 트리거도 수정과 삭제를 차단한다 | 해당 없음 |
| 예상 개정 확인 | 새 개정본 요청의 `expectedRevisionId`가 시나리오의 최신 개정 ID와 같아야 한다 | `REVISION_CONFLICT`(409, 응답에 최신 개정 ID, 개정 번호, 저장자, 저장 시각 포함) |
| 변경 없는 저장 | 개정본 입력 해시가 최신 개정본과 같으면, 새 개정본을 만들지 않고, 최신 개정본을 `unchanged: true`로 반환한다. 메모와 가정만 바꾼 저장도 새 개정본을 만들지 않는다 | 해당 없음(200) |
| 입력 검증 | 2A 시나리오 스키마의 구조 검증(`parseJsonStrict`, `scenarioInputSchema`)과 의미 검증(`prepareScenario`)을 그대로 적용한다. 예를 들어 참여율 범위, 양수 단위, 업무 안의 모델 비중을 확인한다(M04 완료 조건). 브라우저가 검증을 통과시킨 입력도 서버가 다시 검증한다 | `INVALID_SCENARIO`(422, `fieldErrors` 포함) |
| 스키마 버전 | 이전 스키마 버전(1, 2)의 입력은 2A의 변환 함수로 현재 버전으로 바꾼 뒤 저장한다. 알 수 없는 버전은 거부한다. 저장한 개정본은 저장 당시의 스키마 버전을 기록하고, 이후 스키마가 바뀌면, 읽을 때 변환한다 | `UNSUPPORTED_SCHEMA_VERSION`(422) |
| 보관 | 보관한 시나리오는 새 개정본을 만들 수 없지만, 조회, 복제, 보관 해제를 할 수 있다 | `SCENARIO_ARCHIVED`(409) |
| 복제 | 원본 개정본을 입력으로 새 시나리오의 1번 개정본을 만든다. 원본 시나리오와 개정본은 바뀌지 않는다. 목적이 `price_refresh`이면 원본과 다른 기준정보 릴리스를 지정해야 하므로, 릴리스가 1개인 2B에서는 거부한다 | `VALIDATION_FAILED`(422) |
| 메모와 가정 | 메모(0~500자), 가정 담당자(0~100자), 가정 메모(0~2,000자), 미확정 항목(최대 20개, 각 1~200자). 개정본 입력 해시에 포함하지 않는다 | `VALIDATION_FAILED`(422) |
| 변경 항목 | 두 개정본의 정규화한 입력을 비교해, 바뀐 항목의 경로와 이전 값, 새 값을 반환한다(`diffScenarioInputs`). 개정 이력 화면과 전망 비교의 '바뀐 입력 항목'에 사용한다 | 해당 없음 |

#### 해시와 식별자

2B는 해시 4개와 식별자 2개를 구분한다. 같은 값을 여러 이름으로 부르지 않도록, 다음 표의 이름을 코드, API, 화면에서 똑같이 사용한다.

| 이름 | 계산 대상 | 용도 |
|------|-----------|------|
| 개정본 입력 해시(`revisionInputHash`) | 정규화한 시나리오 입력 전체(실험 설정 포함, 기준정보 릴리스 ID 포함)의 `canonicalJson`에 대한 SHA-256 | 변경 없는 저장 확인, 가져오기의 중복 확인, 브라우저의 '저장하지 않은 변경' 표시 |
| 계산 입력 해시(`inputHash`) | 2A의 `prepareScenario`가 계산하는 해시(계산 엔진 버전, 기준정보 릴리스 ID, 정규화한 계산 입력, 추가 입력). 실험 설정과 화면 상태는 포함하지 않는다 | manifest의 `inputHash`, 계산 키의 원천 |
| 가정 해시(`assumptionHash`) | 계산 입력 해시와 같은 정규화 입력(정규화한 계산 입력, 추가 입력)에서 계산 엔진 버전과 기준정보 릴리스 ID를 제외한 값의 `canonicalJson`에 대한 SHA-256 | 비교 기준(`comparisonBasis`)에 저장하고, 전망 비교의 비교 종류를 정한다. 엔진 버전과 릴리스를 제외하므로, 릴리스만 바뀐 실행과 엔진만 바뀐 실행을 입력 변경과 구분한다 |
| 결과 해시(`resultHash`) | 결과 문서에서 시나리오 입력(`scenario` 속성)을 제외한 부분의 `canonicalJson`에 대한 SHA-256 | 같은 조건의 재계산 결과가 같은지 확인한다(M05) |
| 계산 키(`calculationKey`) | `run-` + 계산 입력 해시의 앞 16자 | 2A와 같은 화면, CSV, JSON의 계산 실행 ID |
| 실행 기록 ID | 서버가 만든 UUID | API 경로와 DB 참조 |

정규화는 2A 코드를 그대로 사용한다. 먼저 구조 검증과 스키마 변환을 마친 입력의 10진 문자열을 `normalizeDecimal`로 정규화한다(예를 들어 '0.50'은 '0.5'). 다음으로 `canonicalJson`이 객체의 키를 코드 단위 순서로 정렬하고, 배열의 순서는 입력 의미를 가지므로, 유지한다. 마지막으로 공백 없는 JSON 문자열의 UTF-8 바이트에 SHA-256을 적용한다. 일반 JSON 정규화 라이브러리(RFC 8785)는 정수 형태의 키 순서가 2A 함수와 다를 수 있으므로, 사용하지 않고, 브라우저와 서버가 같은 함수를 사용한다.

### 계산 실행과 manifest

```typescript
type CalculationManifest = {
  scenarioRevisionId: string
  catalogReleaseId: string // 기준정보 릴리스 ID
  contractReleaseId: null // 조직 계약 단가는 계획 2C에서 추가한다
  resolvedReferenceRevisionIds: readonly string[] // 2B: ['release:<릴리스 ID>@<내용 해시>']
  engineVersion: string // 애플리케이션 상수 ENGINE_VERSION
  engineArtifactHash: string // 배포의 Git 커밋 SHA, 로컬과 테스트는 'development'
  exchangeRateRevisionId: string | null // 원화 표시에 사용한 환율 기록('release:<릴리스 ID>#KRW' 또는 'user-input')
  valuationDate: string // 기준정보 릴리스의 가격 기준 시점(priceAsOf, 예를 들어 '2026-06')
  projectionPolicy: 'constant_at_valuation'
  inputHash: string | null // 계산 입력 해시. 계산 입력 준비 중에 실패하면 null이다
}

type CalculationRun = {
  id: string
  revisionId: string
  calculationKey: string | null // 계산 입력 준비 중에 실패하면 null이다
  calculationKind: 'report' // 2B는 보고서 읽기 모델(reportOf) 전체를 계산한다
  status: 'queued' | 'running' | 'completed' | 'failed' // 2B는 completed와 failed만 사용한다
  completeness: 'complete' | 'incomplete' | null // completed일 때만 값이 있다
  manifest: CalculationManifest
  resultDocument: ResultDocument | null // 2A JSON 내보내기 문서와 같은 구조
  resultSchemaVersion: number | null // 결과 문서의 형식 버전(2A RESULT_DOCUMENT_VERSION)
  resultHash: string | null
  resultSummary: ResultSummary | null // 목록과 승인 스냅숏에 사용하는 기간별 합계와 누적 합계
  comparisonBasis: ComparisonBasis | null // 전망 비교의 비교 가능성 확인에 사용한다
  failureCode: string | null
  durationMs: number
  requestedBy: string
  createdAt: Date
  requestId: string
}

type ComparisonBasis = {
  assumptionHash: string // 가정 해시
  calculationCurrency: string // 기준정보 통화
  displayCurrency: string // 표시 통화
  workloadSetId: string
  periods: readonly { periodId: string; label: string; months: number }[]
  workloadIds: readonly string[]
  pricingCondition: string
  selection: Readonly<Record<string, string>> // 업무 ID → 배포 방식 ID
  costScope: Readonly<Record<string, Readonly<Record<string, 'calculated' | 'bundled' | 'excluded'>>>>
}
```

| 규칙 | 내용 |
|------|------|
| 계산 위치 | 서버가 DB 기준정보로 다시 계산하고, 브라우저가 보낸 결과를 저장하지 않는다. 예산 승인의 근거가 되는 결과를 요청 본문으로 바꿀 수 없게 한다 |
| 기준정보 확정 | 실행을 접수할 때 개정본의 기준정보 릴리스를 한 번 조회해 내용 해시와 함께 manifest에 기록하고, 계산 중에는 다시 조회하지 않는다(M05) |
| 결과 문서 | 2A JSON 내보내기의 결과 문서 변환 함수(`toResultDocument`)를 그대로 사용한다. 따라서 저장한 결과, 저장한 실행의 보고서, 내보내기의 금액이 같은 계산 키에 대응한다(M07) |
| 결과 해시 | 결과 문서에서 시나리오 입력을 제외한 부분의 SHA-256이다. 시나리오 입력은 개정본 입력 해시로 따로 확인한다 |
| 완전성 | 선택 조합의 기간별 합계나 누적 합계 중 하나라도 미산정이면, `incomplete`다. 미산정 금액은 0으로 바꾸지 않고, 확인된 부분 금액은 합계로 표시하지 않는다 |
| 실패 | 계산 입력 준비 중 예외가 발생하면(`PREPARE_ERROR`, 계산 키 없음), 계산 중 예외가 발생하면(`CALCULATION_ERROR`) `failed`로 기록하고, 개정본 저장은 유지한다. 기준정보 릴리스는 개정본의 외래키로 존재가 보장되고, 입력 스키마는 저장 전에 현재 버전으로 변환하므로, 두 경우는 실패 코드를 정의하지 않는다 |
| 엔진 버전 | 계산 결과가 바뀌는 코드 변경은 `ENGINE_VERSION`을 올린다. 기본 시나리오 2개의 계산 키와 고정한 합성 시나리오 5개의 결과 해시를 확인하는 테스트가 실패하면, 같은 커밋에서 엔진 버전과 기대값을 함께 갱신한다 |
| 과거 결과 | 저장한 결과는 엔진 버전이 바뀌어도 저장된 그대로 제공한다. 현재 엔진과 다른 버전의 실행을 요청하면, `ENGINE_VERSION_UNAVAILABLE`(422)을 반환하고, 다른 엔진으로 다시 계산하지 않는다(M05) |
| 중복 실행 | 같은 개정본과 같은 계산 키의 완료 실행이 있으면, 새로 만들지 않고, 기존 실행을 반환한다. 반면 실패 실행만 있으면, 새 실행을 만든다(다시 계산). 따라서 한 개정본에 같은 계산 키의 실패 실행이 여러 개 있을 수 있다 |
| 실패 코드 | `PREPARE_ERROR`(계산 입력 준비 실패, 화면 설명 '계산 입력을 준비하지 못했다. 입력을 확인한 뒤 다시 계산한다'), `CALCULATION_ERROR`(계산 중 예외, 화면 설명 '계산 중 오류가 발생했다. 다시 계산해도 실패하면, 요청 ID를 관리자에게 전달한다') |
| 브라우저 계산과의 비교 | 저장 요청은 브라우저가 계산한 엔진 버전과 계산 키를 함께 보낸다. 서버의 계산 키와 다르면, 저장은 완료하고, 응답의 `matchesClient: false`로 화면이 차이를 안내한다(예를 들어 배포 뒤 새로 고치지 않은 탭) |

### 승인 예산(예산 기준안)과 전망 비교

```typescript
type BudgetBaseline = {
  id: string
  projectId: string
  scenarioId: string
  revisionId: string
  runId: string
  status: 'approved' | 'superseded' | 'withdrawn'
  snapshot: BaselineSnapshot
  previousBaselineId: string | null // 승인 시점의 이전 승인 예산
  approvedBy: string
  approvedAt: Date
  approvalReason: string // 1~500자, 필수
  supersededBy: string | null
  supersededAt: Date | null
  withdrawnBy: string | null
  withdrawnAt: Date | null
  withdrawalReason: string | null // 철회 시 1~500자, 필수
}

type BaselineSnapshot = {
  calculationCurrency: string // 기준정보 통화(2B는 USD)
  periods: readonly { periodId: string; label: string; amount: string }[]
  cumulative: string
  display: {
    currency: string // 승인 당시의 표시 통화
    exchangeRate: string | null // 표시 통화가 계산 통화와 다를 때 적용한 환율
    exchangeRateAsOf: string | null
    userInput: boolean
    periods: readonly { periodId: string; amount: string }[]
    cumulative: string
  }
  calculationKey: string
  engineVersion: string
  catalogReleaseId: string
  resultHash: string
}
```

| 규칙 | 내용 | 위반 시 오류 |
|------|------|--------------|
| 승인 대상 | 같은 프로젝트의 계산 실행만 승인하며, 실행 상태는 `completed`, 완전성은 `complete`여야 한다 | `RUN_INCOMPLETE`(422), `RUN_FAILED`(422), 다른 프로젝트의 실행은 `NOT_FOUND`(404) |
| 예상 이전 승인 예산 | 요청의 `expectedCurrentBaselineId`가 프로젝트의 현재 승인 예산 ID(없으면, null)와 같아야 한다 | `BASELINE_CONFLICT`(409, 응답에 현재 승인 예산 ID 포함) |
| 상태 전이 | `approved`에서만 `superseded` 또는 `withdrawn`으로 바뀐다. 새 승인은 이전 승인 예산을 `superseded`로 바꾸고, `supersededBy`에 새 승인 예산 ID를 기록한다. 철회하면, 프로젝트의 현재 승인 예산은 없다 | `INVALID_BASELINE_TRANSITION`(409) |
| 금액 고정 | 승인할 때 실행 결과의 기간별 금액과 누적 금액을 계산 통화와 승인 당시 표시 통화로 스냅숏에 복사하고, 이후 바꾸지 않는다. 새 기준정보를 적재해도 승인 금액은 바뀌지 않는다(M06) | 해당 없음 |
| 승인 기록 | 누가 어떤 실행을 기준으로 승인했는지 승인 예산 행과 감사 기록에서 확인한다(승인자, 승인 시각, 사유, 실행 기록 ID, 계산 키, 결과 해시) | 해당 없음 |
| 예산 입력과의 구분 | 승인 예산은 2A의 예산 입력(`ScenarioInput.budget`)을 바꾸지 않고, 요약 화면의 '예산 대비'는 계속 예산 입력과 비교한다(K26) | 해당 없음 |

승인 예산과 전망의 비교는 저장된 계산 실행 2개를 비교하며, 계산식을 복제하거나 가격을 다시 읽지 않는다(M06). 전망은 기본적으로 승인 예산과 같은 시나리오의 최신 개정본 실행이고, 요청에서 같은 프로젝트의 다른 실행을 지정할 수 있다. 비교 전에 다음 조건을 확인하고, 차단 항목을 충족하지 않으면, 차이 대신 비교할 수 없는 이유를 반환한다. 반면 안내 항목은 차이와 함께 반환해, 화면이 차이의 원인을 설명한다.

| 확인 항목 | 구분 | 사유 코드 |
|-----------|------|-----------|
| 두 실행이 모두 `completed`이고 `complete`다 | 차단 | `INCOMPLETE_RESULT` |
| 계산 통화가 같다 | 차단 | `CURRENCY_MISMATCH` |
| 기간 구성(기간 ID, 순서, 개월 수)이 같다 | 차단 | `HORIZON_MISMATCH` |
| 업무 범위(견적 방식과 업무 ID 집합)가 같다 | 차단 | `WORKLOAD_SCOPE_MISMATCH` |
| 비용 포함 범위(선택한 배포 방식별 비용 항목의 산정, 포함, 제외 상태)와 단가 조건이 같다 | 안내 | `COST_SCOPE_CHANGED`(바뀐 배포 방식과 비용 항목 목록 포함) |

비교 종류는 두 실행의 비교 기준에 저장한 가정 해시, 기준정보 릴리스, 엔진 버전의 차이로 정한다. 가정 해시만 다르면, `assumption_change`, 기준정보 릴리스만 다르면, `price_refresh`, 엔진 버전만 다르면, `engine_change`, 둘 이상이 다르면, `mixed_change`, 모두 같으면, `no_change`다. 2B는 기준정보 릴리스가 1개이므로, 주로 `assumption_change`가 나타나고, `price_refresh`는 계획 2C의 가격 발행 뒤에 나타난다. 화면은 종류마다 웹 기획서의 변경 원인 문구('사용량 가정 변경', '가격 변경', '계산식 수정', '여러 조건 변경', '변경 없음')를 표시하고, 조건이 다른 비교를 가격 변경 효과로 표시하지 않는다. 또한 `assumption_change`와 `mixed_change`는 두 개정본의 바뀐 입력 항목 목록을 함께 반환한다.

금액 비교는 계산 통화로 기간별과 누적 금액의 절대 차이(전망 - 승인 예산)와 증감률(절대 차이 ÷ 승인 예산)을 반환한다. 승인 예산 금액이 0이면 증감률은 `not_applicable`이고, 절대 차이만 반환한다(M06). 모든 금액은 10진 문자열로 계산하고, 표시 단계에서만 반올림한다.

### 공개 링크

```typescript
type PublicLink = {
  id: string
  organizationId: string
  revisionId: string
  tokenHash: string // 토큰의 SHA-256(16진수 64자)
  createdBy: string
  createdAt: Date
  revokedBy: string | null
  revokedAt: Date | null
}
```

| 규칙 | 내용 |
|------|------|
| 토큰 | 서버가 암호학적 난수 32바이트(256비트)를 만들고, base64url(43자)로 표시한다. DB에는 해시만 저장하고, 토큰은 발급 응답에서 한 번만 반환한다 |
| 주소 | `https://<서비스 주소>/shared#link=<토큰>`이다. 토큰은 주소의 fragment에만 있으므로, HTTP 요청, 서버 로그, Referer에 포함되지 않는다 |
| 조회 범위 | 개정본의 입력, 개정 번호, 저장 시각, 시나리오 이름, 기준정보 릴리스, 계산 실행 기록(manifest, 결과 문서, 결과 해시)만 반환한다. 조직, 프로젝트, 구성원, 감사 기록, 발급자 정보는 반환하지 않는다 |
| 폐기 | 폐기한 링크는 다음 요청부터 조회할 수 없다. 폐기한 링크와 없는 토큰은 같은 404 응답(`PUBLIC_LINK_NOT_FOUND`)을 받는다. 이미 폐기한 링크를 다시 폐기하면, 같은 결과를 반환한다 |
| 만료 | 만료 시각을 설정하지 않는다(결정 D4) |
| 조회 기록 | 익명 조회는 DB에 쓰지 않는다. 따라서 링크별 조회 횟수를 기록하지 않고, 익명 요청이 DB 쓰기 부하를 만들지 않는다 |
| 대상 상태 | 시나리오나 프로젝트를 보관해도 링크는 유지한다. 또한 링크를 발급한 구성원이 조직에서 제거되어도 링크는 유지되므로, 관리자는 조직의 모든 링크를 목록에서 확인하고, 폐기할 수 있다 |
| 계약 단가(2C 준비) | 계획 2C에서 조직 범위의 기준정보(계약 단가)를 사용한 개정본은 공개 링크를 발급할 수 없도록 확인 규칙을 추가한다. 2B의 공개 응답에는 계약 단가 필드가 없다 |

### 감사 기록

```typescript
type AuditEvent = {
  id: number // 발생 순서를 나타내는 증가 값
  organizationId: string | null // 플랫폼 이벤트는 null
  actor: { kind: 'user'; userId: string } | { kind: 'system'; source: string }
  action: AuditAction
  target: { type: string; id: string }
  requestId: string
  beforeRevisionId: string | null
  afterRevisionId: string | null
  reason: string | null
  details: Record<string, string | number | boolean | readonly string[]>
  occurredAt: Date
}
```

감사 기록에는 이름, 이메일, 시나리오 입력을 복사하지 않는다. 따라서 `details`에는 ID, 역할, 개수, 상태처럼 개인정보가 아닌 값만 기록하고, 화면은 ID로 사용자 표와 대상 표를 조회해 이름을 표시한다. 또한 새 개정본과 계산 실행은 저장자, 시각, 요청 ID를 가진 추가 전용 기록이므로, 감사 기록에 중복으로 추가하지 않는다. 감사 기록 화면은 두 기록을 함께 조회해 시간순으로 표시한다.

| 동작 | 대상 | 변경 전 개정 ID | 변경 후 개정 ID | details |
|------|------|-----------------|-----------------|---------|
| `organization.created` | organization | | | `kind` |
| `organization.renamed` | organization | | | 없음 |
| `invitation.created` | invitation | | | `roles` |
| `invitation.revoked` | invitation | | | 없음 |
| `invitation.accepted` | invitation | | | `userId`, `roles` |
| `invitation.declined` | invitation | | | 없음 |
| `membership.roles_changed` | membership | | | `userId`, `rolesBefore`, `rolesAfter`, `cause`('admin' 또는 'last_admin_deleted') |
| `membership.removed` | membership | | | `userId`, `selfRemoval` |
| `platform_role.granted` | user | | | `role`, `source`('environment' 또는 'admin') |
| `platform_role.revoked` | user | | | `role`, `source` |
| `user.deleted` | user | | | `source`('clerk_webhook') |
| `reference_release.loaded` | reference_release | | | `contentHash`, `source`('reference_seed') |
| `project.created` | project | | | 없음 |
| `project.updated` | project | | | `fields`(바뀐 속성 이름 목록) |
| `project.archived`, `project.restored` | project | | | 없음(사유는 reason 열) |
| `scenario.created` | scenario | | 1번 개정 ID | `source` |
| `scenario.renamed` | scenario | | | 없음 |
| `scenario.forked` | scenario | 원본 개정 ID | 새 1번 개정 ID | `sourceScenarioId`, `purpose` |
| `scenario.archived`, `scenario.restored` | scenario | 최신 개정 ID | | 없음 |
| `scenarios.imported` | project | | | `created`, `duplicates`, `invalid` |
| `budget_baseline.approved` | budget_baseline | 이전 승인 예산의 개정 ID | 새 승인 예산의 개정 ID | `runId`, `calculationKey`, `resultHash`, `previousBaselineId` |
| `budget_baseline.superseded` | budget_baseline | 대체된 승인 예산의 개정 ID | 새 승인 예산의 개정 ID | `supersededBy` |
| `budget_baseline.withdrawn` | budget_baseline | 철회한 승인 예산의 개정 ID | | 없음(사유는 reason 열) |
| `public_link.issued` | public_link | | 대상 개정 ID | 없음 |
| `public_link.revoked` | public_link | 대상 개정 ID | | `byAdmin` |

### 사용량 한도

사용량 한도는 도메인 상수로 정의하고, 초과하면, `QUOTA_EXCEEDED`(429, 응답에 한도 이름과 값 포함)를 반환한다(결정 D6). 반면 요청 하나의 크기 규칙(개정본 입력 256KB, 가져오기 1회 50개)은 요청 검증이므로, 위반하면, 422 `VALIDATION_FAILED`를 반환한다. 누구나 가입할 수 있으므로, 한 조직이 Neon Free 요금제의 저장 용량(0.5GB)을 모두 사용하지 못하게 조직 단위 용량 한도를 함께 적용한다. 한도는 단계 5의 저장 용량 측정 뒤 조정하며, 조정 결과를 Notes에 기록한다.

| 항목 | 한도 | 확인 방법 |
|------|------|-----------|
| 조직당 프로젝트(활성과 보관 합계) | 50개 | 프로젝트 생성 시 개수 조회 |
| 프로젝트당 시나리오(활성과 보관 합계) | 100개 | 시나리오 생성, 복제, 가져오기 시 개수 조회 |
| 시나리오당 개정본 | 500개 | 최신 개정 번호 |
| 조직당 개정본 합계 | 2,000개 | 조직 사용량 행 |
| 조직당 저장 용량(개정본 입력과 계산 결과 문서의 JSON 바이트 합계) | 50MB | 조직 사용량 행. 저장 1회가 약 22~47KB이므로, 약 1,100~2,300회 저장에 도달한다 |
| 사용자당 하루(최근 24시간) 저장(개정본 생성, 복제, 가져오기 항목) | 200회 | `(created_by, created_at)` 인덱스 조회 |
| 개정본당 활성 공개 링크 | 20개 | 발급 시 개수 조회 |
| 조직당 대기 중인 초대 | 50개 | 초대 생성 시 개수 조회 |

## 데이터 모델(DB)

### 공통 규칙

| 항목 | 규칙 |
|------|------|
| 식별자 | 업무 테이블의 기본키는 `uuid`(기본값 `gen_random_uuid()`)다. 감사 기록은 발생 순서를 보존하기 위해 `bigint generated always as identity`를 사용한다. 기준정보 릴리스는 기존 릴리스 ID(예를 들어 `2026-06-workbook`)를 `text` 기본키로 사용한다 |
| 조직 범위 | 조직 데이터 테이블은 모두 `organization_id` 열을 가진다. 부모 테이블에 `(organization_id, id)` 고유 제약을 추가하고, 자식 테이블은 `(organization_id, 부모 ID)` 복합 외래키로 참조한다. 따라서 다른 조직의 행을 참조하는 행은 DB가 거부한다(모듈 설계서 공통 계약) |
| 소속 일치 | 승인 예산의 실행, 개정본, 시나리오, 프로젝트가 서로 같은 계열인지 복합 외래키로 확인한다. 예를 들어 `(revision_id, run_id)`는 `calculation_runs (revision_id, id)`를 참조한다 |
| 열거 값 | Postgres enum 대신 `text`와 `CHECK` 제약을 사용한다. 값을 추가하는 마이그레이션이 단순하다 |
| 문자열 길이 | `CHECK (char_length(열) BETWEEN 최소 AND 최대)`로 DB에서도 확인한다. 도메인 규칙과 같은 값을 사용한다 |
| 금액 | 금액은 JSON 문서 안의 10진 문자열로 보관하고, 부동소수점 형식의 열을 사용하지 않는다. 금액 열이 필요하면, `numeric`을 사용한다 |
| 해시 | `text`이며 `CHECK (열 ~ '^[0-9a-f]{64}$')`를 적용한다 |
| 시각 | `timestamptz`이며 기본값은 `now()`다. 화면 표시는 Asia/Seoul로 변환한다 |
| 요청 ID | 업무 변경을 만든 요청의 ID를 `request_id text` 열로 기록한다. 감사 기록, 개정본, 계산 실행, 서버 로그를 같은 값으로 연결한다 |
| 삭제 | 외래키는 `ON DELETE RESTRICT`다. 업무 데이터를 삭제하는 API는 제공하지 않고, 보관 상태로 관리한다 |
| 불변 테이블 | 개정본, 계산 실행, 감사 기록은 수정과 삭제를, 승인 예산과 공개 링크는 허용한 상태 전이 외의 수정과 삭제를 트리거로 차단한다 |
| 이름 규칙 | 테이블과 열은 snake_case 복수형이다. 인덱스는 `ix_<테이블>_<열>`, 고유 인덱스는 `ux_<테이블>_<열>`이다 |
| 세션 상태 | 연결 풀(PgBouncer 트랜잭션 방식)에서 동작하도록, 세션 단위 `SET`, SQL `PREPARE`, `LISTEN`, 세션 advisory lock을 사용하지 않는다 |

### 테이블 정의

#### users

| 열 | 형식 | 제약과 설명 |
|----|------|-------------|
| id | uuid | 기본키 |
| clerk_user_id | text | not null, 고유. Clerk 사용자 ID(형식을 확인하지 않는다) |
| email | text | null. Clerk의 확인된 기본 이메일(소문자). 계정 삭제 시 null |
| display_name | text | null, 1~100자. 계정 삭제 시 null |
| profile_synced_at | timestamptz | null. Clerk Backend API로 이메일과 이름을 갱신한 시각 |
| created_at, updated_at | timestamptz | not null |
| deleted_at | timestamptz | null. 계정 삭제 처리 시각 |

- `CHECK (deleted_at IS NULL OR (email IS NULL AND display_name IS NULL))`
- `ix_users_email` (`email`) `WHERE deleted_at IS NULL`: 초대 목록 조회에 사용한다

#### organizations

| 열 | 형식 | 제약과 설명 |
|----|------|-------------|
| id | uuid | 기본키 |
| name | text | not null, 1~80자 |
| kind | text | `personal` 또는 `team` |
| created_by | uuid | not null, users 참조 |
| created_at, updated_at | timestamptz | not null |

#### memberships

| 열 | 형식 | 제약과 설명 |
|----|------|-------------|
| organization_id | uuid | organizations 참조 |
| user_id | uuid | users 참조 |
| roles | text[] | not null. `cardinality(roles) BETWEEN 1 AND 4 AND roles <@ ARRAY['viewer','editor','budget_approver','admin']` |
| status | text | `active` 또는 `removed` |
| joined_at | timestamptz | not null. 마지막으로 활성화된 시각 |
| created_at, updated_at | timestamptz | not null |
| removed_at | timestamptz | null. `status = 'removed'`일 때 필수 |

- 기본키 `(organization_id, user_id)`
- `ix_memberships_user_active` (`user_id`) `WHERE status = 'active'`

#### platform_roles

| 열 | 형식 | 제약과 설명 |
|----|------|-------------|
| user_id | uuid | users 참조 |
| role | text | `price_publisher` 또는 `platform_admin` |
| source | text | `environment`(환경 변수로 지정) 또는 `admin`(플랫폼 관리자가 부여, 2C) |
| granted_by | uuid | null. `source = 'admin'`일 때 필수 |
| granted_at | timestamptz | not null |

- 기본키 `(user_id, role)`. 회수하면, 행을 삭제하고, 이력은 감사 기록으로 확인한다

#### invitations

| 열 | 형식 | 제약과 설명 |
|----|------|-------------|
| id | uuid | 기본키 |
| organization_id | uuid | organizations 참조 |
| email | text | null. 소문자. `status = 'pending'`이면 필수이고, 계정 삭제 요청을 처리하면, 삭제한 사용자의 이메일로 보낸 초대의 값을 null로 바꾼다 |
| roles | text[] | memberships.roles와 같은 제약 |
| status | text | `pending`, `accepted`, `declined`, `revoked` |
| invited_by | uuid | not null, users 참조 |
| created_at | timestamptz | not null |
| expires_at | timestamptz | not null. 생성 시각 + 7일 |
| responded_by | uuid | null. 수락, 거절, 취소한 사용자 |
| responded_at | timestamptz | null |

- `ux_invitations_pending` (`organization_id`, `email`) `WHERE status = 'pending'`
- `ix_invitations_email_pending` (`email`) `WHERE status = 'pending'`

#### audit_events

| 열 | 형식 | 제약과 설명 |
|----|------|-------------|
| id | bigint | 기본키, `generated always as identity` |
| organization_id | uuid | null(플랫폼 이벤트), organizations 참조 |
| actor_kind | text | `user` 또는 `system` |
| actor_user_id | uuid | null. `actor_kind = 'user'`이면 필수 |
| actor_source | text | null. `actor_kind = 'system'`이면 필수(`clerk_webhook`, `reference_seed`) |
| action | text | not null. 도메인 모델의 감사 동작 목록 |
| target_type | text | not null |
| target_id | text | not null |
| request_id | text | not null |
| before_revision_id | uuid | null |
| after_revision_id | uuid | null |
| reason | text | null, 1~500자 |
| details | jsonb | not null, 기본값 `{}` |
| occurred_at | timestamptz | not null |

- `ix_audit_events_org_time` (`organization_id`, `occurred_at DESC`, `id DESC`)
- `ix_audit_events_org_action` (`organization_id`, `action`, `occurred_at DESC`)
- 트리거 `audit_events_append_only`(행 단위 UPDATE, DELETE 거부)와 `audit_events_no_truncate`(문장 단위 TRUNCATE 거부)

#### idempotency_keys

| 열 | 형식 | 제약과 설명 |
|----|------|-------------|
| actor_user_id | uuid | users 참조 |
| key | text | 8~200자, `^[A-Za-z0-9_-]+$`. 요청 머리글 `Idempotency-Key`의 값 |
| route | text | 메서드와 경로 형식(예를 들어 `POST /api/scenarios/:id/revisions`) |
| request_hash | text | 경로 인자와 정규화한 본문의 SHA-256 |
| status | text | `in_progress` 또는 `completed` |
| response_status | integer | null |
| response_body | jsonb | null |
| created_at | timestamptz | not null |
| expires_at | timestamptz | not null. 생성 시각 + 24시간 |

- 기본키 `(actor_user_id, key)`
- 만료한 행은 새 키를 기록할 때 최대 100행씩 삭제한다. 멱등 키는 업무 이력이 아니므로, 삭제를 허용한다
- `in_progress` 행이 6분(함수 최대 실행 시간 300초와 여유 시간) 넘게 남아 있으면, 함수가 중단된 기록으로 보고, 같은 키의 재시도가 조건부 UPDATE(`WHERE status = 'in_progress' AND created_at < now() - interval '6 minutes'`)로 기록을 이어받는다

#### webhook_events

| 열 | 형식 | 설명 |
|----|------|------|
| svix_id | text | 기본키. Clerk 웹훅의 `svix-id` 머리글 값 |
| event_type | text | 예를 들어 `user.deleted` |
| received_at | timestamptz | 수신 시각 |

같은 `svix-id`를 다시 받으면, 처리하지 않고, 200을 반환한다. 또한 30일이 지난 행은 새 이벤트를 기록할 때 삭제한다.

#### projects

| 열 | 형식 | 제약과 설명 |
|----|------|-------------|
| id | uuid | 기본키 |
| organization_id | uuid | organizations 참조 |
| name | text | not null, 1~100자 |
| purpose | text | not null, 0~500자, 기본값 '' |
| client | text | not null, 0~100자, 기본값 '' |
| default_currency | text | `USD` 또는 `KRW` |
| status | text | `active` 또는 `archived` |
| created_by | uuid | not null, users 참조 |
| created_at, updated_at | timestamptz | not null |
| archived_by, archived_at | uuid, timestamptz | null. `status = 'archived'`일 때 필수 |

- `ux_projects_org_id` (`organization_id`, `id`)
- `ix_projects_org_status` (`organization_id`, `status`, `updated_at DESC`)

#### scenarios

| 열 | 형식 | 제약과 설명 |
|----|------|-------------|
| id | uuid | 기본키 |
| organization_id | uuid | 복합 외래키의 조직 열 |
| project_id | uuid | `(organization_id, project_id)` → `projects (organization_id, id)` |
| name | text | not null, 1~100자 |
| status | text | `active` 또는 `archived` |
| latest_revision_id | uuid | null(첫 개정본을 같은 트랜잭션에서 만든다). `(id, latest_revision_id)` → `scenario_revisions (scenario_id, id)`, `DEFERRABLE INITIALLY DEFERRED` |
| latest_revision_number | integer | not null, 기본값 0 |
| forked_from_revision_id | uuid | null. `(organization_id, forked_from_revision_id)` → `scenario_revisions (organization_id, id)` |
| fork_purpose | text | null. `copy`, `experiment`, `price_refresh` |
| created_by | uuid | not null |
| created_at, updated_at | timestamptz | not null |
| archived_by, archived_at | uuid, timestamptz | null. `status = 'archived'`일 때 필수 |

- `ux_scenarios_org_id` (`organization_id`, `id`), `ux_scenarios_project_id` (`project_id`, `id`)
- `ux_scenarios_active_name` (`project_id`, `name`) `WHERE status = 'active'`
- `CHECK ((forked_from_revision_id IS NULL) = (fork_purpose IS NULL))`

#### scenario_revisions

| 열 | 형식 | 제약과 설명 |
|----|------|-------------|
| id | uuid | 기본키 |
| organization_id | uuid | `(organization_id, scenario_id)` → `scenarios (organization_id, id)` |
| scenario_id | uuid | scenarios 참조 |
| number | integer | not null, 1 이상 |
| parent_revision_id | uuid | null. 같은 시나리오의 직전 개정본 |
| input | jsonb | not null. 정규화한 2A 시나리오 입력 |
| input_schema_version | integer | not null |
| input_hash | text | not null, 해시 제약. 개정본 입력 해시 |
| input_size_bytes | integer | not null. 정규화한 JSON의 바이트 수, 262,144 이하 |
| reference_release_id | text | not null, reference_releases 참조 |
| note | text | not null, 0~500자 |
| assumptions | jsonb | not null. `{ owner, memo, openItems }` |
| source | text | `editor`, `fork`, `import`, `share_link`, `public_link_copy`, `experiment` |
| created_by | uuid | not null, users 참조 |
| created_at | timestamptz | not null |
| request_id | text | not null |

- `ux_scenario_revisions_number` (`scenario_id`, `number`), `ux_scenario_revisions_org_id` (`organization_id`, `id`), `ux_scenario_revisions_scenario_id` (`scenario_id`, `id`)
- `ix_scenario_revisions_org_hash` (`organization_id`, `input_hash`): 가져오기의 중복 확인에 사용한다
- `ix_scenario_revisions_created_by` (`created_by`, `created_at`): 하루 저장 한도 확인에 사용한다
- 트리거 `scenario_revisions_immutable`: UPDATE와 DELETE를 거부한다

#### calculation_runs

| 열 | 형식 | 제약과 설명 |
|----|------|-------------|
| id | uuid | 기본키 |
| organization_id | uuid | `(organization_id, revision_id)` → `scenario_revisions (organization_id, id)` |
| revision_id | uuid | scenario_revisions 참조 |
| calculation_key | text | null(계산 입력 준비 중에 실패한 실행만), `^run-[0-9a-f]{16}$` |
| calculation_kind | text | `report` |
| status | text | `queued`, `running`, `completed`, `failed` |
| completeness | text | null. `complete` 또는 `incomplete` |
| manifest | jsonb | not null |
| engine_version | text | not null(manifest와 같은 값, 조회용) |
| engine_artifact_hash | text | not null(manifest와 같은 값, 조회용) |
| catalog_release_id | text | not null, reference_releases 참조 |
| input_hash | text | null(계산 입력 준비 중에 실패한 실행만), 해시 제약. 계산 입력 해시 |
| result_document | jsonb | null |
| result_schema_version | integer | null |
| result_hash | text | null, 해시 제약 |
| result_summary | jsonb | null. 계산 통화와 표시 통화의 기간별 합계, 누적 합계, 상태 |
| comparison_basis | jsonb | null. 전망 비교의 비교 기준 |
| result_size_bytes | integer | null |
| failure_code | text | null |
| duration_ms | integer | not null, 0 이상 |
| requested_by | uuid | not null, users 참조 |
| created_at | timestamptz | not null |
| request_id | text | not null |

- `CHECK (status <> 'completed' OR (completeness IS NOT NULL AND result_document IS NOT NULL AND result_hash IS NOT NULL AND result_summary IS NOT NULL AND comparison_basis IS NOT NULL AND failure_code IS NULL))`
- `CHECK (status <> 'failed' OR (failure_code IS NOT NULL AND result_document IS NULL AND completeness IS NULL))`
- `CHECK (status = 'failed' OR (calculation_key IS NOT NULL AND input_hash IS NOT NULL))`
- `ux_calculation_runs_key` (`revision_id`, `calculation_key`) `WHERE status <> 'failed'`: 실패 실행은 같은 계산 키로 다시 계산할 수 있다. `ux_calculation_runs_org_id` (`organization_id`, `id`), `ux_calculation_runs_revision_id` (`revision_id`, `id`)
- `ix_calculation_runs_org_failed` (`organization_id`, `created_at DESC`) `WHERE status = 'failed'`: 계산 실패 목록에 사용한다
- 트리거 `calculation_runs_immutable`: DELETE를 거부하고, UPDATE는 `queued → running → completed | failed` 전이의 상태와 결과 열만 허용한다(2B는 완료 상태로 바로 저장하므로, UPDATE가 발생하지 않는다)

#### organization_usage

| 열 | 형식 | 제약과 설명 |
|----|------|-------------|
| organization_id | uuid | 기본키, organizations 참조 |
| revision_count | integer | not null, 0 이상 |
| stored_bytes | bigint | not null, 0 이상. 개정본 입력과 계산 결과 문서의 바이트 합계 |
| updated_at | timestamptz | not null |

조직 사용량 행은 조직을 만드는 트랜잭션(U2의 개인 조직 생성)에서 함께 만들고, 마이그레이션 0002에 포함한다. 개정본과 계산 실행을 추가하는 트랜잭션이 사용량 행을 잠그고, 증가시킨다. 따라서 같은 조직의 동시 저장은 사용량 행에서 순서가 정해지고, 한도 확인과 증가가 같은 트랜잭션에서 일관된다. 또한 단계 7의 운영 점검은 사용량 행과 실제 합계(`SUM`)를 비교하는 쿼리로 불일치를 확인한다.

#### budget_baselines

| 열 | 형식 | 제약과 설명 |
|----|------|-------------|
| id | uuid | 기본키 |
| organization_id | uuid | 복합 외래키의 조직 열 |
| project_id | uuid | `(organization_id, project_id)` → projects |
| scenario_id | uuid | `(project_id, scenario_id)` → `scenarios (project_id, id)` |
| revision_id | uuid | `(scenario_id, revision_id)` → `scenario_revisions (scenario_id, id)` |
| run_id | uuid | `(revision_id, run_id)` → `calculation_runs (revision_id, id)` |
| status | text | `approved`, `superseded`, `withdrawn` |
| snapshot | jsonb | not null. 도메인 모델의 `BaselineSnapshot` |
| previous_baseline_id | uuid | null. budget_baselines 참조 |
| approved_by | uuid | not null |
| approved_at | timestamptz | not null |
| approval_reason | text | not null, 1~500자 |
| superseded_by | uuid | null. budget_baselines 참조. 지연 확인 외래키(`DEFERRABLE INITIALLY DEFERRED`)로, 직접 작성한 SQL에서만 선언한다 |
| superseded_at | timestamptz | null |
| withdrawn_by | uuid | null |
| withdrawn_at | timestamptz | null |
| withdrawal_reason | text | null, 1~500자 |
| request_id | text | not null. 승인 요청의 ID |

- `ux_budget_baselines_approved` (`project_id`) `WHERE status = 'approved'`: 프로젝트마다 승인 상태의 승인 예산은 1개다
- `ix_budget_baselines_project` (`project_id`, `approved_at DESC`)
- `CHECK ((status = 'superseded') = (superseded_by IS NOT NULL AND superseded_at IS NOT NULL))`
- `CHECK ((status = 'withdrawn') = (withdrawn_by IS NOT NULL AND withdrawn_at IS NOT NULL AND withdrawal_reason IS NOT NULL))`
- 트리거 `budget_baselines_transition`: DELETE를 거부하고, UPDATE는 `approved → superseded`(superseded 열만 변경)와 `approved → withdrawn`(withdrawn 열만 변경)만 허용한다

승인 예산의 대체는 한 트랜잭션에서 다음 순서로 실행한다. 먼저 프로젝트 행을 잠그고, 새 승인 예산의 ID를 미리 만든다. 다음으로 이전 승인 예산의 상태를 `superseded`로 바꾸면서, `superseded_by`에 새 ID를, `superseded_at`에 현재 시각을 기록한다. 마지막으로 새 승인 예산(`previous_baseline_id` = 이전 ID)과 감사 기록 2개를 추가한다.

`superseded_by`의 외래키는 커밋 시점에 확인하므로, 이전 행의 UPDATE가 새 행의 INSERT보다 먼저 실행되어도 실패하지 않는다. 반면 부분 고유 인덱스(`ux_budget_baselines_approved`)와 CHECK 제약은 문장마다 즉시 확인한다. 따라서 이전 행을 먼저 바꾼 뒤 새 행을 추가해야 하고, 순서를 바꾸면, 23505(고유 인덱스 위반)가 발생한다.

#### public_links

| 열 | 형식 | 제약과 설명 |
|----|------|-------------|
| id | uuid | 기본키 |
| organization_id | uuid | `(organization_id, revision_id)` → scenario_revisions |
| revision_id | uuid | scenario_revisions 참조 |
| token_hash | text | not null, 고유, 해시 제약 |
| created_by | uuid | not null |
| created_at | timestamptz | not null |
| revoked_by | uuid | null |
| revoked_at | timestamptz | null |

- `CHECK ((revoked_by IS NULL) = (revoked_at IS NULL))`
- `ix_public_links_revision` (`revision_id`) `WHERE revoked_at IS NULL`, `ix_public_links_org` (`organization_id`, `created_at DESC`)
- 트리거 `public_links_revoke_only`: DELETE를 거부하고, UPDATE는 `revoked_by`, `revoked_at`을 null에서 값으로 바꾸는 경우만 허용한다

#### reference_releases, model_catalogs

| 테이블 | 열 | 설명 |
|--------|----|------|
| reference_releases | id(text, 기본키), scope(`public` 또는 `organization`), organization_id(uuid, null), title, currency, price_as_of(text), verification, status(2B는 `published`), is_default(boolean), content(jsonb), content_hash(해시), loaded_at, loaded_by_source | 번들 JSON 릴리스의 검증한 원문과 내용 해시다. `CHECK ((scope = 'organization') = (organization_id IS NOT NULL))`, `ux_reference_releases_default` (`is_default`) `WHERE is_default` |
| model_catalogs | release_id(text, 기본키, reference_releases 참조), content(jsonb), content_hash(해시), loaded_at | 모델 목록 JSON이다 |

같은 릴리스 ID에 다른 내용 해시를 적재하면, 적재 스크립트가 `REFERENCE_DATA_CONFLICT`로 중단한다. 따라서 이미 적재한 릴리스의 내용은 바뀌지 않고, 과거 계산 실행이 참조하는 릴리스가 유지된다(M01 완료 조건). 또한 범위 열(`scope`, `organization_id`)은 2C의 조직 계약 단가를 위해 미리 추가하며, 2B의 릴리스는 모두 `public`이다.

### 무결성 트리거

트리거 함수는 직접 작성한 SQL 마이그레이션으로 추가한다(Drizzle 스키마는 트리거를 표현하지 않는다). 모든 트리거는 거부할 때 `SQLSTATE 'P0001'`과 `IMMUTABLE_ROW:<테이블>` 메시지를 사용하고, 인프라 계층의 오류 변환이 트리거의 거부 메시지를 `INTEGRITY_VIOLATION`(500, 서버 로그 기록)으로 바꾼다. 정상 코드는 트리거에 걸리지 않으므로, 트리거 오류는 코드 결함이나 수동 조작을 뜻한다.

| 트리거 함수 | 대상 | 허용하는 변경 |
|-------------|------|---------------|
| `reject_modification()` | scenario_revisions, audit_events | 없음(INSERT만 허용) |
| `reject_truncate()` | scenario_revisions, calculation_runs, audit_events, budget_baselines, public_links | 없음 |
| `calculation_run_transition()` | calculation_runs | `queued → running`, `running → completed | failed`의 상태와 결과 열 |
| `budget_baseline_transition()` | budget_baselines | `approved → superseded`, `approved → withdrawn` 전이와 전이별로 지정한 열의 변경 |
| `public_link_revoke_only()` | public_links | 폐기 열(null에서 값으로) |

테이블 소유자 역할은 트리거를 끌 수 있으므로, 트리거는 코드 결함과 실수를 차단하는 장치다. 따라서 앱 전용 DB 역할(트리거 변경 권한 없음)로 분리할지는 단계 7에서 Neon 역할 구성을 확인한 뒤 판단한다.

### 마이그레이션 계획

마이그레이션은 앞으로만 적용하고, 단계마다 테이블과 열을 추가하는 변경만 포함한다. 따라서 코드를 이전 단계로 되돌려도 추가한 테이블은 사용되지 않은 채 남고, 기존 기능은 동작한다.

| 파일 | 단계 | 내용 |
|------|------|------|
| `drizzle/0000_foundation.sql` | 1 | 트리거 함수 `reject_modification()`, `reject_truncate()` |
| `drizzle/0001_reference_data.sql` | 2 | reference_releases, model_catalogs |
| `drizzle/0002_identity_and_audit.sql` | 3 | users, organizations, memberships, platform_roles, invitations, audit_events와 트리거, idempotency_keys, organization_usage |
| `drizzle/0003_clerk_webhooks.sql` | 4 | webhook_events |
| `drizzle/0004_projects_and_revisions.sql` | 5 | projects, scenarios, scenario_revisions, calculation_runs와 트리거, 지연 확인 외래키 |
| `drizzle/0005_budget_baselines.sql` | 6 | budget_baselines와 트리거, 지연 확인 외래키(`superseded_by`) |
| `drizzle/0006_public_links.sql` | 7 | public_links와 트리거 |

부분 인덱스와 CHECK 제약은 Drizzle 스키마에 선언해 `drizzle-kit generate`가 만들고, 트리거와 지연 확인 외래키만 생성한 SQL에 직접 추가한다. 파일마다 생성한 부분과 직접 작성한 부분을 주석으로 구분하고, 직접 작성한 문장 사이에는 `--> statement-breakpoint`를 추가한다. PGlite의 적용 함수는 구분한 문장을 1개씩 실행하므로, 구분하지 않은 여러 문장은 PGlite에서 실패한다. 또한 Drizzle 0.45.x의 적용 함수는 적용할 마이그레이션을 journal의 시각(`when`)으로 선택하므로, 파일 번호와 journal 시각이 함께 증가하는지 확인하는 테스트를 추가한다. 예를 들어 다른 브랜치에서 만든 마이그레이션이 더 이른 시각으로 병합되면, 적용 함수는 오류 없이 더 이른 시각의 파일을 건너뛰므로, 테스트가 병합 전에 순서 오류를 알린다.

### 저장 용량 추정

행 크기는 단계 5의 측정으로 확정하고, 다음 표는 2A 코드의 측정값(조사 보고서, Node 22.20.0)으로 계산한 추정이다. jsonb 열은 약 2KB를 넘으면, Postgres가 압축해 별도 영역(TOAST)에 저장하므로, 디스크 크기는 JSON 문자열보다 작다.

| 대상 | 측정한 JSON 크기 | 추정 디스크 크기(압축, 인덱스 포함) |
|------|------------------|--------------------------------------|
| 개정본 1개(입력 1.1~1.8KB, 메모와 가정 포함) | 약 2KB | 약 2~3KB |
| 계산 실행 1개(결과 문서 20~45KB, 요약과 비교 기준 약 2KB, manifest 약 1KB) | 약 23~48KB | 약 6~14KB |
| 승인 예산 1개(스냅숏) | 약 1KB | 약 1~2KB |
| 감사 기록 1개 | 약 0.3KB | 약 0.5KB |
| 기준정보 릴리스 1개(릴리스 54KB, 모델 목록 78KB) | 약 132KB | 약 30~40KB |

따라서 저장 1회(개정본과 계산 실행)는 약 8~17KB를 사용한다. 예를 들어 조직 10개가 조직마다 개정본 1,000개를 저장하면, 약 80~170MB이고, Neon Free 요금제의 저장 용량(0.5GB)의 16~34%다. 반면 조직당 저장 용량 한도(50MB)는 조직 1개가 전체 용량의 10%를 넘지 못하게 한다. 단계 5의 측정에서 저장 1회의 디스크 크기가 20KB를 넘으면, 결과 문서를 압축한 `bytea`로 저장하는 방식을 검토하고, 결정을 Notes에 기록한다. 또한 운영 점검(주 1회)은 Neon 콘솔의 저장 용량이 0.35GB(70%)를 넘으면, 사용자에게 알리고, 요금제 전환이나 한도 조정을 결정한다.

## API 명세

### 공통 규칙

| 항목 | 규칙 |
|------|------|
| 기본 경로와 형식 | 모든 API는 `/api/` 아래에 있고, 요청과 응답 본문은 UTF-8 JSON이다. 본문이 있는 요청은 `Content-Type: application/json`이어야 하며, 다른 형식은 415 `UNSUPPORTED_MEDIA_TYPE`이다. 2B는 경로에 API 버전을 포함하지 않고, 응답 DTO에는 필드 추가만 허용한다 |
| 인증 | 조회 요청은 Clerk 세션 쿠키(`__session`) 또는 `Authorization: Bearer <세션 토큰>`을 인정한다. 반면 변경 요청은 `Authorization: Bearer` 머리글만 인정하고, 세션 쿠키만 있으면, 401 `UNAUTHENTICATED`다(보안 S3). 브라우저 클라이언트는 요청마다 `getToken()`으로 받은 토큰을 머리글에 설정하고, 401을 받으면, 토큰을 새로 받아 1회 재시도한다 |
| 요청 ID | 서버가 요청마다 UUID를 만들고, 응답 머리글 `X-Request-Id`, 오류 본문의 `requestId`, 감사 기록, 서버 로그에 같은 값을 기록한다. 서버 로그에는 Vercel의 `x-vercel-id` 값도 함께 기록한다 |
| 오류 본문 | `{ code, message, fieldErrors?, retryable, requestId, details? }`이다. `fieldErrors`는 `{ path, code, message }` 배열이고, `details`는 충돌 응답의 최신 상태처럼 화면이 다음 동작을 제안하는 데 필요한 값이다. 오류 메시지는 한국어 평서문이며, 비밀 값, SQL, 스택 추적을 포함하지 않는다 |
| 상태 코드 | 200 조회와 변경 성공, 201 생성, 400 형식 오류, 401 로그인 필요, 403 같은 조직의 권한 부족과 출처 불일치, 404 없음 또는 다른 조직의 대상, 409 상태 충돌, 413 본문 크기 초과, 415 형식 불일치, 422 입력 규칙 위반, 429 사용량 한도 초과, 500 서버 결함, 503 설정 누락과 DB 연결 실패다 |
| 멱등 키 | POST, PATCH, DELETE 요청은 `Idempotency-Key` 머리글(8~200자, `^[A-Za-z0-9_-]+$`)이 필수다. 예외는 `POST /api/me`와 웹훅이다. 같은 행위자가 같은 키와 같은 요청(경로와 정규화한 본문)을 다시 보내면, 저장한 응답(상태와 본문)을 그대로 반환하고, 같은 키에 다른 요청을 보내면, 409 `IDEMPOTENCY_KEY_REUSED`다. 같은 키의 이전 요청이 처리 중이면, 409 `IDEMPOTENCY_KEY_IN_PROGRESS`(재시도 가능)다. 다만 처리 중 기록이 6분 넘게 남아 있으면(함수 중단), 재시도가 기록을 이어받아 처리한다. 4xx 응답도 저장하고, 5xx 응답은 저장하지 않으므로, 같은 키로 재시도할 수 있다 |
| 예상 버전 | 새 개정본은 `expectedRevisionId`, 승인 예산은 `expectedCurrentBaselineId`가 필수다. 값이 현재 상태와 다르면, 409와 현재 상태(`details`)를 반환한다 |
| 본문 크기 | 기본 512KB, 가져오기 요청 2MB다. 초과하면, 413 `PAYLOAD_TOO_LARGE`다. 개정본 입력은 정규화한 JSON 기준 256KB를 넘으면, 422 `VALIDATION_FAILED`(path `input`)다 |
| 알 수 없는 속성 | 요청 본문의 스키마는 `strictObject`이며, 정의하지 않은 속성이 있으면, 400 `MALFORMED_REQUEST`다. 또한 `__proto__` 키가 있는 JSON은 2A의 `parseJsonStrict`처럼 거부한다 |
| 목록과 페이지 | `limit`(1~100, 기본 50)과 `cursor`(불투명한 base64url 문자열)를 받고, `{ items, nextCursor }`를 반환한다. 정렬은 목록마다 고정하며, 커서는 정렬 키와 ID를 포함한다. 예외로 B1, B9, G1은 항목 수가 한도로 제한되므로, `{ items }`만 반환하고, F1은 `{ current, history }`(최대 200개)를 반환한다 |
| 금액과 시각 | 금액, 수량, 비율은 10진 문자열이다. 시각은 ISO 8601 UTC 문자열(예를 들어 `2026-09-27T09:00:00.000Z`)이고, 화면이 Asia/Seoul로 변환한다 |
| 캐시 | 로그인이 필요한 API와 공개 링크 조회는 `Cache-Control: no-store`다. 공개 링크 조회는 `X-Robots-Tag: noindex, nofollow`와 `Referrer-Policy: no-referrer`를 추가한다. 기준정보 API는 공개 캐시를 허용하고, 브라우저 클라이언트는 기준정보 API를 토큰 없이 요청한다(`Authorization` 머리글이 있는 요청은 CDN이 캐시하지 않는다) |
| 출처 확인 | 변경 요청의 `Origin` 머리글이 요청을 받은 서비스 주소와 다르면, 403 `ORIGIN_MISMATCH`다. `Origin`이 없는 변경 요청도 거부한다 |
| 조직 결정 | 서버가 행위자와 대상 리소스에서 조직을 결정한다. 요청 본문이나 조회 조건의 `organizationId`는 목록과 생성에만 사용하고, 행위자의 구성원 자격을 확인한 뒤 적용한다 |
| 사용자 표시 | 응답의 사용자는 `{ id, displayName }`이다. 삭제된 사용자는 `displayName: null`이고, 화면은 '삭제된 사용자'로 표시한다. 이메일은 구성원 관리 권한이 있는 응답에만 포함한다 |

### 엔드포인트 목록

| 번호 | 메서드와 경로 | 설명 | 인증과 권한 | 멱등 키 | 성공 | 단계 |
|------|---------------|------|-------------|:---:|------|:---:|
| A1 | `GET /api/health` | 상태 확인 | 없음 | | 200 | 1 |
| A2 | `GET /api/catalog/current` | 기본 기준정보 릴리스 | 없음 | | 200 | 2 |
| A3 | `GET /api/catalog/releases/{releaseId}` | 릴리스 요약과 내용 해시 | 없음 | | 200 | 2 |
| A4 | `GET /api/catalog/models?releaseId=` | 릴리스의 모델 목록 | 없음 | | 200 | 2 |
| B1 | `GET /api/organizations` | 내 조직 목록 | 로그인 | | 200 | 3 |
| B2 | `PATCH /api/organizations/{organizationId}` | 조직 이름 변경 | membership.manage | O | 200 | 3 |
| B3 | `GET /api/organizations/{organizationId}/members` | 구성원 목록 | membership.manage | | 200 | 3 |
| B4 | `PATCH /api/organizations/{organizationId}/members/{userId}` | 역할 변경 | membership.manage | O | 200 | 3 |
| B5 | `DELETE /api/organizations/{organizationId}/members/{userId}` | 구성원 제거, 본인 탈퇴 | membership.manage, 본인은 구성원 자격 | O | 200 | 3 |
| B6 | `GET /api/organizations/{organizationId}/invitations` | 조직의 초대 목록 | membership.manage | | 200 | 3 |
| B7 | `POST /api/organizations/{organizationId}/invitations` | 초대 생성 | membership.manage | O | 201 | 3 |
| B8 | `POST /api/invitations/{invitationId}/revoke` | 초대 취소 | membership.manage | O | 200 | 3 |
| B9 | `GET /api/me/invitations` | 내 이메일로 받은 대기 중인 초대 | 로그인 | | 200 | 3 |
| B10 | `POST /api/invitations/{invitationId}/accept` | 초대 수락 | 초대 이메일과 같은 확인된 이메일 | O | 200 | 3 |
| B11 | `POST /api/invitations/{invitationId}/decline` | 초대 거절 | 초대 이메일과 같은 확인된 이메일 | O | 200 | 3 |
| B12 | `GET /api/organizations/{organizationId}/audit-events` | 감사 기록 | membership.manage | | 200 | 3 |
| C1 | `GET /api/me` | 내 계정, 조직, 역할 | 로그인 | | 200 | 3 |
| C2 | `POST /api/me` | 사용자 등록(첫 로그인), 프로필 갱신 | 로그인 | | 200 | 3 |
| C3 | `POST /api/webhooks/clerk` | Clerk 사용자 삭제와 갱신 | Svix 서명 | | 200 | 4 |
| D1 | `GET /api/projects?organizationId=&status=` | 프로젝트 목록 | project.read | | 200 | 5 |
| D2 | `POST /api/projects` | 프로젝트 생성 | scenario.write | O | 201 | 5 |
| D3 | `GET /api/projects/{projectId}` | 프로젝트 상세 | project.read | | 200 | 5 |
| D4 | `PATCH /api/projects/{projectId}` | 프로젝트 정보 변경 | scenario.write | O | 200 | 5 |
| D5 | `POST /api/projects/{projectId}/archive` | 프로젝트 보관 | scenario.write | O | 200 | 5 |
| D6 | `POST /api/projects/{projectId}/restore` | 프로젝트 보관 해제 | scenario.write | O | 200 | 5 |
| D7 | `GET /api/projects/{projectId}/scenarios?status=&purpose=` | 시나리오 목록 | project.read | | 200 | 5 |
| D8 | `POST /api/projects/{projectId}/scenarios` | 시나리오와 1번 개정본 생성 | scenario.write | O | 201 | 5 |
| D9 | `GET /api/scenarios/{scenarioId}` | 시나리오 상세 | project.read | | 200 | 5 |
| D10 | `PATCH /api/scenarios/{scenarioId}` | 시나리오 이름 변경 | scenario.write | O | 200 | 5 |
| D11 | `POST /api/scenarios/{scenarioId}/revisions` | 새 개정본 저장 | scenario.write | O | 201, 변경 없음은 200 | 5 |
| D12 | `GET /api/scenarios/{scenarioId}/revisions` | 개정 이력 | project.read | | 200 | 5 |
| D13 | `GET /api/scenarios/{scenarioId}/revisions/{revisionId}` | 개정본 상세(M04) | project.read | | 200 | 5 |
| D14 | `GET /api/scenario-revisions/{revisionId}` | 개정본 상세(개정 ID만으로 조회) | project.read | | 200 | 5 |
| D15 | `POST /api/scenarios/{scenarioId}/fork` | 복제 | scenario.write, 원본 project.read | O | 201 | 5 |
| D16 | `POST /api/scenarios/{scenarioId}/archive` | 시나리오 보관 | scenario.write | O | 200 | 5 |
| D17 | `POST /api/scenarios/{scenarioId}/restore` | 시나리오 보관 해제 | scenario.write | O | 200 | 5 |
| E1 | `POST /api/calculations` | 계산 실행(다시 계산) | scenario.write | O | 201, 기존 실행은 200 | 5 |
| E2 | `GET /api/calculations/{runId}` | 실행 상태와 결과 | project.read | | 200 | 5 |
| E3 | `GET /api/calculations/{runId}/report` | 저장한 실행의 보고서 읽기 모델 | project.read | | 200 | 5 |
| E4 | `GET /api/calculations/{runId}/export?format=json\|csv` | 저장한 실행의 파일 | project.read | | 200 | 5 |
| E5 | `GET /api/organizations/{organizationId}/calculation-failures` | 계산 실패 목록 | membership.manage | | 200 | 5 |
| F1 | `GET /api/projects/{projectId}/budget-baselines` | 현재 승인 예산과 이력 | project.read | | 200 | 6 |
| F2 | `POST /api/projects/{projectId}/budget-baselines` | 승인(대체 포함) | budget.approve | O | 201 | 6 |
| F3 | `POST /api/budget-baselines/{baselineId}/withdraw` | 철회 | budget.approve | O | 200 | 6 |
| F4 | `GET /api/budget-baselines/{baselineId}/comparison?runId=` | 승인 예산과 전망 비교 | project.read | | 200 | 6 |
| F5 | `POST /api/optimization-experiments` | 실험 시나리오 생성(M06) | scenario.write | O | 201 | 6 |
| G1 | `GET /api/scenario-revisions/{revisionId}/public-links` | 개정본의 공개 링크 목록 | project.read | | 200 | 7 |
| G2 | `POST /api/scenario-revisions/{revisionId}/public-links` | 공개 링크 발급 | scenario.write | O | 201 | 7 |
| G3 | `POST /api/public-links/{linkId}/revoke` | 공개 링크 폐기 | scenario.write 또는 membership.manage | O | 200 | 7 |
| G4 | `GET /api/organizations/{organizationId}/public-links?status=` | 조직의 공개 링크 목록 | membership.manage | | 200 | 7 |
| G5 | `GET /api/shared-revision` | 공개 링크로 개정본 조회(`X-Share-Token`) | 유효한 토큰 | | 200 | 7 |
| G6 | `GET /api/shared-revision/export?format=json\|csv` | 공개 링크 개정본의 파일(`X-Share-Token`) | 유효한 토큰 | | 200 | 7 |
| H1 | `POST /api/projects/{projectId}/imports` | 브라우저 저장 시나리오 가져오기 | scenario.write | O | 200 | 7 |

API 번호의 영문자는 구현 단계의 묶음이며, 테스트 이름과 추적 표에 같은 번호를 사용한다. 예를 들어 단계 7의 다른 조직 차단 E2E는 대상 엔드포인트(B2~B8, B12, D1~D17, E1~E5, F1~F5, G1~G4, H1)에 다른 조직의 ID를 보내 404를 확인하고, 다른 사용자의 초대를 수락하거나 거절하는 B10, B11은 403 `INVITATION_EMAIL_MISMATCH`를 확인한다.

### 공통 DTO

```typescript
type ErrorResponse = {
  code: PlatformErrorCode
  message: string
  fieldErrors?: { path: string; code: string; message: string }[]
  retryable: boolean
  requestId: string
  details?: Record<string, unknown>
}

type Page<T> = { items: T[]; nextCursor: string | null }
type UserRef = { id: string; displayName: string | null; isDeleted?: boolean } // 빈 이름과 계정 삭제를 구분한다
type ChangedField = { path: string; before: string | null; after: string | null } // 값은 JSON 문자열

type ResultCost = ResultCostDto // 2A 결과 문서의 금액 형식(status, amount, currency, original, reasonCode, missingFields, knownPartial)

type ResultSummary = {
  calculationCurrency: string
  displayCurrency: string
  cumulative: ResultCost
  periods: { periodId: string; label: string; total: ResultCost }[]
}

type RunSummary = {
  id: string
  calculationKey: string | null // 입력 준비 실패 실행에는 계산 키가 없다
  status: 'completed' | 'failed'
  completeness: 'complete' | 'incomplete' | null
  engineVersion: string
  catalogReleaseId: string
  failureCode: string | null
  summary: ResultSummary | null
  createdAt: string
}
```

### 엔드포인트별 요청과 응답

#### 상태 확인과 기준정보(A1~A4)

| 번호 | 요청 | 응답 | 오류 |
|------|------|------|------|
| A1 | 없음 | `{ status: 'ok' \| 'degraded', database: 'ok' \| 'not_configured' \| 'unavailable', auth: 'configured' \| 'not_configured', region: string \| null, commit: string \| null }`. DB 연결을 확인하지 못하면, `degraded`다 | 없음(항상 200) |
| A2 | 없음 | `{ releaseId, title, priceAsOf, verification, contentHash, loadedAt }`, `Cache-Control: public, max-age=60, s-maxage=300` | 503 `PLATFORM_NOT_CONFIGURED`, 503 `STORAGE_UNAVAILABLE` |
| A3 | 경로의 릴리스 ID | `{ releaseId, scope, title, currency, priceAsOf, verification, status, contentHash, workloadSets: { id, name }[], deploymentOptionCount, exchangeRates: { currency, rate, asOf }[], knownIssues: { id, title }[], loadedAt }`, `Cache-Control: public, max-age=3600, s-maxage=86400` | 404 `RELEASE_NOT_FOUND` |
| A4 | `releaseId`(생략하면, 기본 릴리스) | 2A 모델 목록 유스케이스(`ListModelCatalog`)의 DTO와 같다 | 404 `RELEASE_NOT_FOUND` |

#### 조직, 구성원, 초대, 감사 기록(B1~B12)

```typescript
type OrganizationSummary = {
  id: string
  name: string
  kind: 'personal' | 'team'
  roles: OrganizationRole[]
  permissions: Permission[]
  memberCount: number
  joinedAt: string // 행위자의 가입 시각
  createdAt: string // 조직을 만든 시각
}

type Member = {
  user: { id: string; displayName: string | null; email: string | null }
  roles: OrganizationRole[]
  joinedAt: string
  isSelf: boolean
}

type Invitation = {
  id: string
  organization: { id: string; name: string }
  email: string | null // 계정 삭제로 폐기한 초대에서는 null이다
  roles: OrganizationRole[]
  status: 'pending' | 'expired' | 'accepted' | 'declined' | 'revoked' // expired는 만료 시각이 지난 pending을 응답에서 표시하는 값이다
  invitedBy: UserRef
  createdAt: string
  expiresAt: string
}

type AuditEventView = {
  id: string // bigint를 문자열로 전달한다
  action: AuditAction
  actor: { kind: 'user'; user: UserRef } | { kind: 'system'; source: string }
  target: { type: string; id: string; label: string | null }
  beforeRevisionId: string | null
  afterRevisionId: string | null
  reason: string | null
  details: Record<string, unknown>
  requestId: string
  occurredAt: string
  origin: 'audit' | 'revision' | 'calculation' // 개정본과 계산 실행 기록을 함께 표시한다
}
```

| 번호 | 요청 | 응답 | 오류 |
|------|------|------|------|
| B1 | 없음 | `{ items: OrganizationSummary[] }`(가입 시각 순) | 401 |
| B2 | `{ name }` | `OrganizationSummary` | 404, 403, 422 `VALIDATION_FAILED` |
| B3 | `limit`, `cursor` | `Page<Member>`(가입 시각 순) | 404, 403 |
| B4 | `{ roles: OrganizationRole[] }` | `Member` | 404, 403, 409 `LAST_ADMIN_REQUIRED`, 422 |
| B5 | 본문 없음 | `{ removed: true, selfRemoval: boolean }` | 404, 403, 409 `LAST_ADMIN_REQUIRED` |
| B6 | `status`(`pending` 기본, `expired`, `all`), `limit`, `cursor` | `Page<Invitation>` | 404, 403 |
| B7 | `{ email, roles }` | `Invitation` | 404, 403, 409 `INVITATION_EXISTS`, 409 `ALREADY_MEMBER`, 422, 429 `QUOTA_EXCEEDED` |
| B8 | `{}` | `Invitation` | 404, 403, 409 `INVITATION_NOT_PENDING` |
| B9 | 없음 | `{ items: Invitation[] }`(대기 중이고 만료 전인 초대) | 401 |
| B10 | `{}` | `{ organization: OrganizationSummary }` | 404, 403 `INVITATION_EMAIL_MISMATCH`, 409 `INVITATION_EXPIRED`, 409 `INVITATION_NOT_PENDING`, 409 `ALREADY_MEMBER` |
| B11 | `{}` | `Invitation` | 404, 403 `INVITATION_EMAIL_MISMATCH`, 409 `INVITATION_NOT_PENDING` |
| B12 | `action`(동작 묶음: `organization`, `membership`, `project`, `scenario`, `calculation`, `budget`, `sharing`, `system`. 개정본 저장 기록은 `scenario`, 계산 실행 기록은 `calculation` 묶음이다), `actorUserId`, `from`, `to`(ISO 날짜), `limit`, `cursor` | `Page<AuditEventView>`(최신 순) | 404, 403, 422 |

초대 대상 사용자에게는 B10, B11의 초대 ID가 다른 조직의 리소스이므로, 서버는 조직 구성원 자격 대신 초대 이메일로 접근을 판단한다. 따라서 이메일이 다른 사용자가 초대 ID를 알아도 초대 내용은 404로 숨기고, 수락과 거절은 403 `INVITATION_EMAIL_MISMATCH`로 거부한다.

#### 내 계정과 웹훅(C1~C3)

```typescript
type Me = {
  provisioned: boolean
  user: { id: string; email: string | null; displayName: string | null } | null
  organizations: OrganizationSummary[]
  platformRoles: PlatformRole[]
  pendingInvitationCount: number
}
```

| 번호 | 요청 | 응답 | 오류 |
|------|------|------|------|
| C1 | 없음 | `Me`. 사용자 행이 없으면, `provisioned: false`이고, 다른 값은 비어 있다 | 401 |
| C2 | 본문 없음 | `Me`와 `created: boolean`. 사용자 행이 없으면, Clerk Backend API로 확인된 이메일과 이름을 조회해 사용자, 개인 조직, 역할을 만든다. 행이 있으면, 24시간이 지난 경우에만 프로필을 갱신하고, `PLATFORM_ADMIN_EMAILS`에 따라 플랫폼 관리자 역할을 부여하거나 회수한다 | 401, 503 `STORAGE_UNAVAILABLE`, 503 `IDENTITY_PROVIDER_UNAVAILABLE` |
| C3 | Svix 머리글 3개와 Clerk 이벤트 본문 | `{ received: true }`. 처리한 `svix-id`는 다시 처리하지 않는다. `user.deleted`와 `user.updated` 외의 이벤트는 처리하지 않고, 200을 반환한다 | 400 `WEBHOOK_SIGNATURE_INVALID`, 503 |

#### 프로젝트와 시나리오(D1~D17)

```typescript
type Project = {
  id: string
  organizationId: string
  name: string
  purpose: string
  client: string
  defaultCurrency: 'USD' | 'KRW'
  status: 'active' | 'archived'
  createdBy: UserRef
  createdAt: string
  updatedAt: string
  archivedAt: string | null
  scenarioCount: { active: number; archived: number }
  currentBaseline: { id: string; scenarioId: string; cumulative: string; currency: string; approvedAt: string } | null
}

type RevisionSummary = {
  id: string
  number: number
  note: string
  source: RevisionSource
  createdBy: UserRef
  createdAt: string
  inputHash: string
  referenceReleaseId: string
  run: RunSummary | null
}

type Scenario = {
  id: string
  projectId: string
  name: string
  status: 'active' | 'archived'
  forkedFrom: { scenarioId: string; revisionId: string; purpose: ForkPurpose } | null
  latestRevision: RevisionSummary
  isBaselineScenario: boolean // 현재 승인 예산의 시나리오
  createdAt: string
  archivedAt: string | null
}

type RevisionDetail = RevisionSummary & {
  scenarioId: string
  projectId: string
  parentRevisionId: string | null
  input: ScenarioInput
  inputSchemaVersion: number
  assumptions: { owner: string; memo: string; openItems: string[] }
  runs: RunSummary[]
  changes: ChangedField[] // 직전 개정본과 비교한 변경 항목
  scenario: { id: string; name: string; status: 'active' | 'archived' }
  project: { id: string; name: string; status: 'active' | 'archived' }
}

type SaveResult = {
  scenario: Scenario
  revision: RevisionDetail
  run: RunSummary
  unchanged: boolean
  matchesClient: boolean | null // 요청에 브라우저 계산 정보가 없으면 null
}
```

| 번호 | 요청 | 응답 | 오류 |
|------|------|------|------|
| D1 | `organizationId`(생략하면, 내 모든 조직), `status`(`active` 기본, `archived`, `all`), `limit`, `cursor` | `Page<Project>`(수정 시각의 최신 순) | 401, 404(구성원이 아닌 조직) |
| D2 | `{ organizationId, name, purpose?, client?, defaultCurrency }` | `Project` | 404, 403, 422, 429 |
| D3 | 없음 | `Project` | 404 |
| D4 | `{ name?, purpose?, client?, defaultCurrency? }`(1개 이상) | `Project` | 404, 403, 409 `PROJECT_ARCHIVED`, 422 |
| D5 | `{ reason? }`(0~500자, 빈 사유는 감사 기록에 null로 저장한다) | `Project` | 404, 403 |
| D6 | `{}` | `Project` | 404, 403 |
| D7 | `status`(`active` 기본, `archived`, `all`), `purpose`(`copy`, `experiment`, `price_refresh`, 생략하면, 전체), `limit`, `cursor` | `Page<Scenario>`(최신 개정 시각의 최신 순) | 404 |
| D8 | `{ name, input, note?, assumptions?, source?: 'editor' \| 'share_link' \| 'public_link_copy', client?: { engineVersion, calculationKey } }` | `SaveResult`(`unchanged: false`) | 404, 403, 409 `PROJECT_ARCHIVED`, 409 `SCENARIO_NAME_TAKEN`, 422 `INVALID_SCENARIO`, 422 `UNSUPPORTED_SCHEMA_VERSION`, 429 |
| D9 | 없음 | `Scenario` | 404 |
| D10 | `{ name }` | `Scenario` | 404, 403, 409 `SCENARIO_NAME_TAKEN`, 409 `SCENARIO_ARCHIVED` |
| D11 | `{ expectedRevisionId, input, note?, assumptions?, client? }` | `SaveResult`. 개정본 입력 해시가 최신 개정본과 같으면, 200과 `unchanged: true` | 404, 403, 409 `REVISION_CONFLICT`(`details`: `latestRevisionId`, `latestRevisionNumber`, `savedBy`, `savedAt`), 409 `SCENARIO_ARCHIVED`, 409 `PROJECT_ARCHIVED`, 422, 429 |
| D12 | `limit`, `cursor` | `Page<RevisionSummary>`(개정 번호의 역순) | 404 |
| D13, D14 | 없음 | `RevisionDetail` | 404 |
| D15 | `{ sourceRevisionId, purpose, name, targetProjectId?, referenceReleaseId? }` | `SaveResult` | 404, 403, 409 `PROJECT_ARCHIVED`, 409 `SCENARIO_NAME_TAKEN`, 422, 429 |
| D16 | `{ reason? }`(D5와 같다) | `Scenario` | 404, 403 |
| D17 | `{}` | `Scenario` | 404, 403, 409 `SCENARIO_NAME_TAKEN`(같은 이름의 활성 시나리오가 있는 경우) |

`targetProjectId`는 원본과 같은 조직의 프로젝트여야 하며, 생략하면, 원본과 같은 프로젝트에 복제한다. 다른 조직의 프로젝트를 지정하면, 404다. 또한 보관한 시나리오와 보관한 프로젝트의 복제는 허용하지만, 복제 대상 프로젝트는 활성 상태여야 한다.

#### 계산 실행과 보고서(E1~E5)

```typescript
type CalculationRun = RunSummary & {
  revisionId: string
  manifest: CalculationManifest
  resultHash: string | null
  durationMs: number
  requestedBy: UserRef
}

type StoredReport = {
  run: CalculationRun
  project: { id: string; name: string }
  scenario: { id: string; name: string }
  revision: { id: string; number: number; createdAt: string }
  resultDocument: ResultDocumentDto // 2A 결과 문서(format 'ai-cost-dashboard/result', version 1)
}
```

| 번호 | 요청 | 응답 | 오류 |
|------|------|------|------|
| E1 | `{ scenarioRevisionId, releaseId?, engineVersion? }` | `CalculationRun`. 같은 개정본과 계산 키의 완료 실행이 있으면, 200과 기존 실행이다. 실패 실행만 있으면, 새 실행을 만든다 | 404, 403, 422 `ENGINE_VERSION_UNAVAILABLE`(현재 엔진과 다른 버전), 422 `VALIDATION_FAILED`(개정본과 다른 릴리스, 릴리스 변경은 목적 `price_refresh` 복제로 수행), 429 `QUOTA_EXCEEDED` |
| E2 | 없음 | `CalculationRun & { resultDocument: ResultDocumentDto \| null }` | 404 |
| E3 | 없음 | `StoredReport`. 실패한 실행은 409 | 404, 409 `RUN_FAILED` |
| E4 | `format`(`json` 또는 `csv`) | JSON은 저장한 결과 문서(2A 내보내기와 같은 형식, 들여쓰기 공백 2개), CSV는 결과 문서로 만든 2A와 같은 열의 표. 파일 이름은 `ai-cost-<계산 키>.json` 또는 `.csv`이고, `Content-Disposition: attachment`다 | 404, 409 `RUN_FAILED`, 422 |
| E5 | `limit`, `cursor` | `Page<{ run: RunSummary, project: { id, name }, scenario: { id, name }, revision: { id, number } }>`(최신 순) | 404, 403 |

#### 승인 예산, 전망 비교, 실험 시나리오(F1~F5)

```typescript
type Baseline = {
  id: string
  status: 'approved' | 'superseded' | 'withdrawn'
  scenario: { id: string; name: string }
  revision: { id: string; number: number }
  run: { id: string; calculationKey: string }
  snapshot: BaselineSnapshot
  previousBaselineId: string | null
  approvedBy: UserRef
  approvedAt: string
  approvalReason: string
  supersededBy: string | null
  supersededAt: string | null
  withdrawnBy: UserRef | null
  withdrawnAt: string | null
  withdrawalReason: string | null
}

type ForecastComparison = {
  baseline: Baseline
  forecast: RunSummary & { revision: { id: string; number: number; createdAt: string } }
  comparable: boolean
  kind: 'no_change' | 'assumption_change' | 'price_refresh' | 'engine_change' | 'mixed_change'
  issues: { code: string; details: Record<string, unknown> }[] // 차단 항목
  notes: { code: string; details: Record<string, unknown> }[] // 안내 항목
  changedFields: ChangedField[]
  currency: string // 계산 통화
  periods: {
    periodId: string
    label: string
    baseline: string
    forecast: ResultCost
    difference: ResultCost
    changeRate: { status: 'calculated' | 'unknown' | 'not_applicable'; value?: string; reasonCode?: string }
  }[]
  cumulative: { baseline: string; forecast: ResultCost; difference: ResultCost; changeRate: ForecastComparison['periods'][number]['changeRate'] }
}
```

| 번호 | 요청 | 응답 | 오류 |
|------|------|------|------|
| F1 | 없음 | `{ current: Baseline \| null, history: Baseline[] }`(승인 시각의 최신 순, 최대 200개) | 404 |
| F2 | `{ runId, reason, expectedCurrentBaselineId: string \| null }` | `Baseline`(새 승인 예산)과 `superseded: Baseline \| null` | 404, 403, 409 `BASELINE_CONFLICT`(`details.currentBaselineId`), 422 `RUN_INCOMPLETE`, 422 `RUN_FAILED`, 422 `VALIDATION_FAILED` |
| F3 | `{ reason }` | `Baseline` | 404, 403, 409 `INVALID_BASELINE_TRANSITION`, 422 |
| F4 | `runId`(생략하면, 승인 예산 시나리오의 최신 개정본의 최신 실행) | `ForecastComparison`. 비교할 수 없으면, `comparable: false`와 `issues`만 포함하고, 금액 필드는 비어 있다 | 404 |
| F5 | `{ baseRevisionId, name, experiments }`(`experiments`는 2A 시나리오 입력의 실험 설정 형식) | `SaveResult & { experimentId: string, status: 'calculated' \| 'needs_input', pendingInputs: { experiment: string, reasonCode: string }[] }`. `experimentId`는 복제 시나리오 ID다 | 404, 403, 409 `PROJECT_ARCHIVED`, 409 `SCENARIO_NAME_TAKEN`, 422 `INVALID_SCENARIO`, 429 |

#### 공개 링크(G1~G6)

```typescript
type PublicLink = {
  id: string
  revisionId: string
  createdBy: UserRef
  createdAt: string
  revokedBy: UserRef | null
  revokedAt: string | null
}

type SharedRevision = {
  scenarioName: string
  revisionNumber: number
  savedAt: string
  input: ScenarioInput
  release: { releaseId: string; title: string; priceAsOf: string; verification: string }
  run: {
    calculationKey: string
    status: 'completed' | 'failed'
    completeness: 'complete' | 'incomplete' | null
    engineVersion: string
    manifest: Omit<CalculationManifest, 'scenarioRevisionId'>
    resultDocument: ResultDocumentDto | null
    resultHash: string | null
    createdAt: string
  } | null
}
```

| 번호 | 요청 | 응답 | 오류 |
|------|------|------|------|
| G1 | 없음 | `{ items: PublicLink[] }`(발급 시각의 최신 순) | 404 |
| G2 | `{ acknowledged: true }`(발급 전 안내를 확인했다는 값, 없으면, 422) | `{ link: PublicLink, token: string, url: string }`. 토큰과 주소는 최초 발급 응답에서만 반환한다. 같은 멱등 키의 재전송은 link를 유지하고, token과 url은 null이다 | 404, 403, 422, 429 |
| G3 | `{}` | `PublicLink`. 이미 폐기한 링크는 같은 결과를 반환한다 | 404, 403 |
| G4 | `status`(`active` 기본, `revoked`, `all`), `limit`, `cursor` | `Page<PublicLink & { project: { id, name }, scenario: { id, name }, revisionNumber: number }>` | 404, 403 |
| G5 | 머리글 `X-Share-Token` | `SharedRevision` | 404 `PUBLIC_LINK_NOT_FOUND`(없는 토큰, 폐기한 링크, 형식이 잘못된 토큰 모두 같은 본문) |
| G6 | 머리글 `X-Share-Token`, `format` | E4와 같은 파일 | 404 `PUBLIC_LINK_NOT_FOUND`, 409 `RUN_FAILED` |

#### 가져오기(H1)

```typescript
type ImportRequest = {
  items: { clientId: string; name: string; savedAt?: string; scenario: unknown }[] // 1~50개
}

type ImportResult = {
  results: {
    clientId: string
    status: 'created' | 'duplicate' | 'invalid'
    scenarioId?: string
    revisionId?: string
    finalName?: string // 이름이 겹치면 ' (2)'처럼 번호를 추가한 이름
    existingScenarioId?: string // duplicate일 때 같은 입력을 가진 시나리오
    errorCode?: string
    fieldErrors?: { path: string; code: string; message: string }[]
  }[]
  created: number
  duplicates: number
  invalid: number
}
```

H1은 먼저 모든 항목을 트랜잭션 밖에서 검증하고, 다음으로 중복이 아닌 유효한 항목을 한 트랜잭션에서 저장한다. 따라서 유효한 항목은 모두 저장되거나 모두 저장되지 않으며, 사용량 한도를 넘으면, 429로 전체를 거부한다. 또한 항목이 0개이거나 51개 이상이면, 422 `VALIDATION_FAILED`(path `items`)로 전체를 거부한다. 중복은 대상 프로젝트에 같은 개정본 입력 해시를 가진 개정본이 있는 경우이고, 잘못된 항목은 2A 스키마 검증이나 의미 검증에 실패한 경우다.

### 오류 코드

| 코드 | HTTP | retryable | 발생 조건 | 화면 문구 예시 |
|------|:---:|:---:|-----------|----------------|
| `MALFORMED_REQUEST` | 400 | false | JSON 해석 실패, 알 수 없는 속성, 형식이 잘못된 경로 인자 | 요청 형식이 올바르지 않다. 페이지를 새로 고친 뒤 다시 시도한다. |
| `IDEMPOTENCY_KEY_REQUIRED` | 400 | false | 변경 요청에 멱등 키가 없거나 형식이 잘못됨 | 요청을 처리하지 못했다. 페이지를 새로 고친 뒤 다시 시도한다. |
| `WEBHOOK_SIGNATURE_INVALID` | 400 | false | 웹훅 서명 확인 실패 | 화면에 표시하지 않는다 |
| `UNAUTHENTICATED` | 401 | false | 로그인하지 않은 보호 요청 | 로그인한 뒤 다시 시도한다. |
| `FORBIDDEN` | 403 | false | 같은 조직에서 권한 부족 | 요청한 작업에 필요한 권한이 없다. 조직 관리자에게 역할을 요청한다. |
| `ORIGIN_MISMATCH` | 403 | false | 변경 요청의 출처가 서비스 주소와 다름 | 다른 사이트에서 보낸 요청이라 처리하지 않았다. |
| `INVITATION_EMAIL_MISMATCH` | 403 | false | 로그인한 계정의 이메일이 초대 이메일과 다름 | 초대받은 이메일 주소로 로그인한 뒤 수락한다. |
| `NOT_FOUND` | 404 | false | 없는 대상, 다른 조직의 대상 | 대상을 찾을 수 없다. 삭제되었거나 접근 권한이 없는 대상일 수 있다. |
| `RELEASE_NOT_FOUND` | 404 | false | 없는 기준정보 릴리스 | 기준정보 릴리스를 찾을 수 없다. |
| `PUBLIC_LINK_NOT_FOUND` | 404 | false | 없는 토큰, 폐기한 링크 | 링크를 열 수 없다. 링크가 폐기되었거나 주소가 잘못되었다. |
| `ACCOUNT_NOT_READY` | 409 | true | Clerk 세션은 있지만, 사용자 행이 없음 | 계정을 준비하는 중이다. 잠시 뒤 다시 시도한다. |
| `REVISION_CONFLICT` | 409 | false | 예상 개정 ID가 최신 개정 ID와 다름 | 다른 사용자가 먼저 개정 5를 저장했다. |
| `BASELINE_CONFLICT` | 409 | false | 예상 승인 예산 ID가 현재 승인 예산과 다름 | 다른 사용자가 승인 예산을 먼저 바꿨다. 현재 승인 예산을 확인한 뒤 다시 승인한다. |
| `INVALID_BASELINE_TRANSITION` | 409 | false | 승인 상태가 아닌 승인 예산의 철회 | 이미 대체되었거나 철회한 승인 예산이다. |
| `PROJECT_ARCHIVED` | 409 | false | 보관한 프로젝트의 변경 | 보관한 프로젝트다. 보관을 해제한 뒤 저장한다. |
| `SCENARIO_ARCHIVED` | 409 | false | 보관한 시나리오의 새 개정본, 이름 변경 | 보관한 시나리오다. 보관을 해제하거나 새 시나리오로 저장한다. |
| `SCENARIO_NAME_TAKEN` | 409 | false | 같은 프로젝트에 같은 이름의 활성 시나리오가 있음(2A 코드) | 같은 이름의 시나리오가 프로젝트에 있다. |
| `LAST_ADMIN_REQUIRED` | 409 | false | 마지막 관리자의 역할 제거, 제거, 탈퇴 | 조직에는 관리자가 1명 이상 있어야 한다. 다른 구성원에게 관리자 역할을 먼저 부여한다. |
| `ALREADY_MEMBER` | 409 | false | 이미 구성원인 사용자의 초대, 수락 | 이미 조직의 구성원이다. |
| `INVITATION_EXISTS` | 409 | false | 같은 이메일의 대기 중인 초대가 있음 | 같은 이메일로 보낸 대기 중인 초대가 있다. |
| `INVITATION_EXPIRED` | 409 | false | 만료한 초대의 수락 | 만료된 초대다. 조직 관리자에게 다시 초대를 요청한다. |
| `INVITATION_NOT_PENDING` | 409 | false | 이미 처리한 초대의 수락, 거절, 취소 | 이미 처리한 초대다. |
| `IDEMPOTENCY_KEY_REUSED` | 409 | false | 같은 멱등 키로 다른 요청 | 요청을 처리하지 못했다. 페이지를 새로 고친 뒤 다시 시도한다. |
| `IDEMPOTENCY_KEY_IN_PROGRESS` | 409 | true | 같은 키의 요청이 처리 중 | 이전 요청을 처리하는 중이다. |
| `PAYLOAD_TOO_LARGE` | 413 | false | 본문 크기 초과 | 요청이 너무 크다. |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | false | JSON이 아닌 본문 | 요청 형식이 올바르지 않다. |
| `VALIDATION_FAILED` | 422 | false | 이름, 사유, 역할 같은 요청 필드의 규칙 위반 | 입력 항목을 확인한다(항목별 문구 표시). |
| `INVALID_SCENARIO` | 422 | false | 시나리오 입력의 의미 검증 실패(2A 코드) | 계산할 수 없는 입력이 있다. 입력 오류를 고친 뒤 저장한다. |
| `UNSUPPORTED_SCHEMA_VERSION` | 422 | false | 알 수 없는 시나리오 스키마 버전 | 지원하지 않는 시나리오 형식이다. |
| `RUN_INCOMPLETE` | 422 | false | 미산정 결과의 승인 | 미산정 비용이 있는 결과는 승인할 수 없다. |
| `RUN_FAILED` | 422, 409 | false | 실패한 실행의 승인(422), 보고서와 파일 요청(409) | 계산에 실패한 기록이다. |
| `ENGINE_VERSION_UNAVAILABLE` | 422 | false | 현재 엔진과 다른 버전의 실행 요청 | 요청한 계산 엔진 버전으로 계산할 수 없다. 저장된 결과는 계속 확인할 수 있다. |
| `QUOTA_EXCEEDED` | 429 | false | 사용량 한도 초과(`details.quota`, `details.limit`) | 저장 한도(예를 들어 조직당 개정본 2,000개)를 넘었다. |
| `INTEGRITY_VIOLATION` | 500 | false | 무결성 트리거 거부, 외래키 위반(`23503`), CHECK 위반(`23514`) | 변경 내용을 저장하지 못했다. 문제가 계속되면, 관리자에게 요청 ID를 전달한다. |
| `INTERNAL_ERROR` | 500 | false | 예상하지 못한 예외 | 작업을 완료하지 못했다. 문제가 계속되면, 관리자에게 요청 ID를 전달한다. |
| `PLATFORM_NOT_CONFIGURED` | 503 | false | DB나 인증 설정 누락 | 저장 기능을 사용할 수 없는 환경이다. 조회 화면은 계속 사용할 수 있다. |
| `STORAGE_UNAVAILABLE` | 503 | true | DB 연결 실패, 교착 상태 재시도 실패(2A 코드) | 저장소에 연결하지 못했다. 잠시 뒤 다시 시도한다. |
| `IDENTITY_PROVIDER_UNAVAILABLE` | 503 | true | Clerk Backend API 호출 실패 | 로그인 서비스에 연결하지 못했다. 잠시 뒤 다시 시도한다. |

API 응답에 사용하지 않는 코드는 다음과 같다. 먼저 적재 스크립트(U6)만 사용하는 `REFERENCE_DATA_CONFLICT`(같은 릴리스 ID의 다른 내용 해시)와 `REFERENCE_DATA_INVALID`(2A 스키마 검증 실패)는 배포 로그에만 출력하고, 배포를 중단한다. 다음으로 계산 실행의 실패 코드 `PREPARE_ERROR`, `CALCULATION_ERROR`는 실행 기록의 `failureCode`로 반환하고, HTTP 상태로 사용하지 않는다(도메인 모델의 계산 실행 규칙).

화면 문구는 `src/presentation/copy.ts`에 코드별로 정의하고, 알 수 없는 코드는 2A처럼 일반 문구와 코드를 함께 표시한다. 또한 500과 503 문구는 요청 ID를 함께 표시해, 사용자가 문의할 때 서버 로그를 찾을 수 있게 한다.

## 유스케이스 명세

### 공통 구조

유스케이스는 Application 계층의 클래스이고, 생성자로 포트를 받으며, `execute(context, input)`로 실행한다. `context`는 행위자, 요청 ID, 요청 시각을 포함한 `RequestContext`이고, 결과는 2A와 같은 `Result<T>` 형식이다. 따라서 유스케이스는 HTTP, Clerk, Drizzle을 알지 못하고, Route Handler 공통 처리가 결과를 HTTP 응답으로 바꾼다. 또한 모든 변경 유스케이스는 `UnitOfWork.run()` 안에서 대상 조회, 권한 확인, 규칙 확인, 업무 변경, 감사 기록 추가를 한 트랜잭션으로 실행한다.

```typescript
type RequestContext = {
  readonly actor: Actor
  readonly requestId: string
  readonly now: Date // Clock 포트가 요청 시작 시 한 번 제공한다
}

interface UnitOfWork {
  run<T>(work: (tx: TransactionalPorts) => Promise<T>): Promise<T>
}

// 트랜잭션 안에서 사용하는 저장소와 감사 기록 포트의 묶음이다.
type TransactionalPorts = {
  users: UserRepository
  organizations: OrganizationRepository
  memberships: MembershipRepository
  invitations: InvitationRepository
  platformRoles: PlatformRoleRepository
  projects: ProjectRepository
  scenarios: ProjectScenarioRepository
  revisions: ScenarioRevisionRepository
  runs: CalculationRunRepository
  usage: OrganizationUsageRepository
  baselines: BudgetBaselineRepository
  publicLinks: PublicLinkRepository
  referenceReleases: ReferenceReleaseStore
  webhookEvents: WebhookEventRepository
  audit: AuditLog
  idempotency: IdempotencyStore
}
```

저장소 포트 14개(`users`부터 `webhookEvents`까지)는 조직 범위의 조회 함수만 제공한다. 예를 들어 `projects.findInOrganizations(projectId, organizationIds)`는 행위자가 속한 조직의 프로젝트만 반환하므로, 다른 조직의 ID로 조회하면, `null`이고, 유스케이스는 `NOT_FOUND`를 반환한다. 또한 잠금이 필요한 조회는 `lockForUpdate` 접두사가 있는 함수로 구분해, 트랜잭션 밖에서 호출하면, 오류가 나게 구현한다.

### 공통 서비스

| 서비스 | 위치 | 역할 |
|--------|------|------|
| `AccessGuard` | `application/platform/access-guard.ts` | 대상 리소스를 조직 범위로 조회하고, `requiredPermission(action)`과 `authorize`로 판단해, 결과를 `NOT_FOUND`, `FORBIDDEN`, `UNAUTHENTICATED`로 바꾼다. 판단 사유는 서버 로그용 값으로 함께 반환한다 |
| `RevisionWriter` | `application/platform/revision-writer.ts` | 시나리오 생성, 새 개정본, 복제, 가져오기, 실험 시나리오가 공유하는 저장 절차다. `ScenarioInputParser` 포트(인프라의 2A 스키마 어댑터)로 입력 구조 검증과 스키마 변환을 실행하고, 의미 검증, 정규화, 개정본 입력 해시, 크기와 한도 확인, 개정본 추가, 시나리오의 최신 개정 갱신, 사용량 증가, 계산 실행 기록 추가를 순서대로 실행한다 |
| `CalculateRevision` | `application/platform/calculation/calculate-revision.ts` | 기준정보 릴리스를 DB에서 한 번 조회하고, 2A의 `prepareScenario`와 `reportOf`로 계산한 뒤, 결과 문서, 결과 해시, 결과 요약, 비교 기준, 완전성, manifest를 만든다. 계산 중 예외는 실패 실행으로 기록한다 |
| `IdempotentCommand` | `application/platform/idempotency.ts` | 멱등 키를 먼저 기록하고(별도 트랜잭션), 유스케이스의 업무 트랜잭션 안에서 완료 응답을 기록한다. 4xx 결과는 별도 트랜잭션으로 완료 기록을 남기고, 5xx와 예외는 처리 중 기록을 삭제한다. 함수가 중단되어 6분 넘게 남은 처리 중 기록은 같은 키의 재시도가 이어받는다 |
| `AuditRecorder` | `application/platform/audit-recorder.ts` | 행위자, 요청 ID, 시각을 채운 감사 기록을 만든다. 도메인의 감사 동작 목록에 없는 동작은 타입 오류로 거부한다 |

### 계정과 상태 확인

| 번호 | 유스케이스 | API | 권한 | 처리 | 감사 동작 | 트랜잭션과 잠금 | 주요 오류 |
|------|-----------|-----|------|------|-----------|-----------------|-----------|
| U1 | `GetPlatformHealth` | A1 | 없음 | 설정 상태를 확인하고, DB에 2초 제한으로 `SELECT 1`을 실행한다 | 없음 | 없음 | 없음 |
| U2 | `EnsureCurrentUser` | C2 | 로그인(사용자 행 없음 허용) | 사용자 행이 없으면, `IdentityProvider`로 확인된 이메일과 이름을 조회해 사용자, 개인 조직, 관리자 구성원 자격, 조직 사용량 행을 만든다. 행이 있으면, 24시간이 지난 경우에만 프로필을 갱신한다. `PLATFORM_ADMIN_EMAILS`에 확인된 이메일이 있으면, 플랫폼 관리자 역할을 부여하고, 목록에서 제외되면, `environment` 출처의 역할을 회수한다. 동시 요청 2개 중 1개만 생성하도록 `INSERT ... ON CONFLICT (clerk_user_id) DO NOTHING RETURNING`으로 사용자를 추가하고, 추가하지 못한 요청은 같은 트랜잭션에서 기존 행을 다시 조회한다(고유 제약 오류로 트랜잭션이 중단되지 않는다) | `organization.created`, `platform_role.granted`, `platform_role.revoked` | 1개. 고유 제약 충돌이면, 기존 행을 다시 조회한다 | `IDENTITY_PROVIDER_UNAVAILABLE`, `STORAGE_UNAVAILABLE` |
| U3 | `GetCurrentUser` | C1 | 로그인 | 사용자, 조직별 역할과 권한, 플랫폼 역할, 대기 중인 초대 수를 조회한다 | 없음 | 없음 | `UNAUTHENTICATED` |
| U4 | `HandleClerkUserDeleted` | C3 | 시스템(`clerk_webhook`) | `svix-id`를 기록하고, 사용자의 이메일과 이름을 삭제하며, 구성원 자격을 모두 `removed`로 바꾼다. 조직에 활성 관리자가 남지 않으면, 가입 시각이 가장 이른 활성 구성원에게 관리자 역할을 추가한다. 삭제한 사용자의 이메일로 보낸 대기 중인 초대는 이메일을 삭제하고, `revoked`로 바꾼다 | `user.deleted`, `membership.removed`, `membership.roles_changed`(cause `last_admin_deleted`), `invitation.revoked` | 1개. 영향받는 조직 행을 ID 순서로 잠근다 | 없음(사용자 행이 없으면, 기록 없이 200) |
| U5 | `HandleClerkUserUpdated` | C3 | 시스템(`clerk_webhook`) | 확인된 기본 이메일과 이름을 갱신하고, `profile_synced_at`을 기록한다 | 없음 | 1개 | 없음 |

### 기준정보

| 번호 | 유스케이스 | API | 권한 | 처리 | 감사 동작 | 트랜잭션과 잠금 | 주요 오류 |
|------|-----------|-----|------|------|-----------|-----------------|-----------|
| U6 | `LoadReferenceRelease` | `scripts/db-deploy.ts` | 시스템(`reference_seed`) | 번들 릴리스와 모델 목록을 `ReferenceReleaseParser` 포트(인프라의 2A 스키마 어댑터)로 검증하고, 원문의 `canonicalJson`에 대한 내용 해시를 계산한다. 릴리스가 없으면, 추가하고, 같은 해시면, 변경하지 않으며, 다른 해시면, 중단한다. 기본 릴리스 표시를 갱신한다 | `reference_release.loaded`(추가한 경우만) | 1개 | `REFERENCE_DATA_CONFLICT`, `REFERENCE_DATA_INVALID` |
| U7 | `GetCurrentCatalog` | A2 | 없음 | 기본 릴리스의 요약과 내용 해시를 반환한다 | 없음 | 없음 | `STORAGE_UNAVAILABLE` |
| U8 | `GetCatalogRelease` | A3 | 없음 | 릴리스 요약, 견적 방식, 배포 방식 수, 환율, 알려진 문제를 반환한다 | 없음 | 없음 | `RELEASE_NOT_FOUND` |
| U9 | `ListModelCatalog`(2A) | A4 | 없음 | 2A 유스케이스를 DB 모델 목록 저장소로 실행한다 | 없음 | 없음 | `RELEASE_NOT_FOUND` |

DB 기준정보 저장소(`DbReferenceDataRepository`, `DbModelCatalogRepository`)는 2A 포트(`ReferenceDataRepository`, `ModelCatalogRepository`)를 구현한다. 또한 릴리스 원문을 2A의 `parseReferenceRelease`로 변환한 결과를 내용 해시별로 프로세스 메모리에 보관하므로, 같은 함수 인스턴스의 두 번째 요청부터는 변환 시간(약 20ms)이 들지 않는다.

### 조직, 구성원, 초대, 감사 기록

| 번호 | 유스케이스 | API | 권한 | 처리 | 감사 동작 | 트랜잭션과 잠금 | 주요 오류 |
|------|-----------|-----|------|------|-----------|-----------------|-----------|
| U10 | `ListMyOrganizations` | B1 | 로그인 | 활성 구성원 자격의 조직, 역할, 권한, 구성원 수를 반환한다 | 없음 | 없음 | `UNAUTHENTICATED` |
| U11 | `RenameOrganization` | B2 | membership.manage | 이름을 검증하고, 변경한다 | `organization.renamed` | 1개, 조직 행 | `VALIDATION_FAILED` |
| U12 | `ListMembers` | B3 | membership.manage | 활성 구성원과 이메일, 역할을 반환한다 | 없음 | 없음 | `NOT_FOUND`, `FORBIDDEN` |
| U13 | `ChangeMemberRoles` | B4 | membership.manage | 역할을 정규화하고, 마지막 관리자 규칙을 확인한 뒤 변경한다 | `membership.roles_changed` | 1개, 조직 행 | `LAST_ADMIN_REQUIRED`, `VALIDATION_FAILED` |
| U14 | `RemoveMember` | B5 | membership.manage, 본인은 활성 구성원 자격 | 마지막 관리자 규칙을 확인하고, 구성원 자격을 `removed`로 바꾼다 | `membership.removed` | 1개, 조직 행 | `LAST_ADMIN_REQUIRED` |
| U15 | `ListOrganizationInvitations` | B6 | membership.manage | 상태별 초대 목록을 반환한다. 만료 시각이 지난 대기 중인 초대는 `expired`로 표시한다(저장 상태는 바꾸지 않는다) | 없음 | 없음 | `FORBIDDEN` |
| U16 | `CreateInvitation` | B7 | membership.manage | 이메일을 정규화하고, 이미 구성원인 이메일과 중복 초대, 대기 초대 한도를 확인한 뒤 7일 유효한 초대를 만든다. 개인 조직이면, 종류를 `team`으로 바꾼다 | `invitation.created` | 1개, 조직 행 | `INVITATION_EXISTS`, `ALREADY_MEMBER`, `QUOTA_EXCEEDED` |
| U17 | `RevokeInvitation` | B8 | membership.manage | 대기 중인 초대를 `revoked`로 바꾼다 | `invitation.revoked` | 1개, 초대 행 | `INVITATION_NOT_PENDING` |
| U18 | `ListMyInvitations` | B9 | 로그인 | 사용자의 확인된 이메일로 대기 중이고 만료 전인 초대를 반환한다 | 없음 | 없음 | `UNAUTHENTICATED` |
| U19 | `AcceptInvitation` | B10 | 초대 이메일과 같은 확인된 이메일 | `IdentityProvider`로 현재 확인된 이메일을 다시 조회해 비교하고, 구성원 자격을 만들거나 다시 활성화한다 | `invitation.accepted` | 1개, 조직 행과 초대 행 | `INVITATION_EMAIL_MISMATCH`, `INVITATION_EXPIRED`, `INVITATION_NOT_PENDING`, `ALREADY_MEMBER` |
| U20 | `DeclineInvitation` | B11 | 초대 이메일과 같은 확인된 이메일 | 초대를 `declined`로 바꾼다 | `invitation.declined` | 1개, 초대 행 | `INVITATION_EMAIL_MISMATCH`, `INVITATION_NOT_PENDING` |
| U21 | `ListAuditEvents` | B12 | membership.manage | 감사 기록, 개정본 기록, 계산 실행 기록을 시간순으로 합쳐 반환하고, 대상 이름과 사용자 이름을 조회해 표시 이름을 채운다 | 없음 | 없음 | `FORBIDDEN`, `VALIDATION_FAILED` |

### 프로젝트와 시나리오

| 번호 | 유스케이스 | API | 권한 | 처리 | 감사 동작 | 트랜잭션과 잠금 | 주요 오류 |
|------|-----------|-----|------|------|-----------|-----------------|-----------|
| U22 | `ListProjects` | D1 | project.read | 행위자가 속한 조직(또는 지정한 조직)의 프로젝트, 시나리오 수, 현재 승인 예산 요약을 반환한다 | 없음 | 없음 | `NOT_FOUND` |
| U23 | `CreateProject` | D2 | scenario.write | 요청의 조직에서 권한과 프로젝트 한도를 확인하고, 생성한다 | `project.created` | 1개, 조직 사용량 행 | `QUOTA_EXCEEDED`, `VALIDATION_FAILED` |
| U24 | `GetProject` | D3 | project.read | 프로젝트와 요약을 반환한다 | 없음 | 없음 | `NOT_FOUND` |
| U25 | `UpdateProject` | D4 | scenario.write | 바뀐 필드만 변경한다. 보관한 프로젝트는 변경하지 않는다 | `project.updated` | 1개, 프로젝트 행 | `PROJECT_ARCHIVED`, `VALIDATION_FAILED` |
| U26 | `ArchiveProject` | D5 | scenario.write | 프로젝트를 보관한다. 이미 보관한 프로젝트는 같은 결과를 반환한다. 시나리오, 승인 예산, 공개 링크는 바꾸지 않는다 | `project.archived` | 1개, 프로젝트 행 | 없음 |
| U27 | `RestoreProject` | D6 | scenario.write | 보관을 해제한다 | `project.restored` | 1개, 프로젝트 행 | 없음 |
| U28 | `ListScenarios` | D7 | project.read | 상태와 복제 목적으로 거른 시나리오, 최신 개정본 요약, 승인 예산 시나리오 여부를 반환한다 | 없음 | 없음 | `NOT_FOUND` |
| U29 | `CreateScenario` | D8 | scenario.write | 프로젝트 상태, 이름, 한도를 확인하고, `RevisionWriter`로 시나리오와 1번 개정본, 계산 실행을 만든다 | `scenario.created` | 1개, 프로젝트 행, 조직 사용량 행 | `PROJECT_ARCHIVED`, `SCENARIO_NAME_TAKEN`, `INVALID_SCENARIO`, `QUOTA_EXCEEDED` |
| U30 | `GetScenario` | D9 | project.read | 시나리오와 최신 개정본 요약을 반환한다 | 없음 | 없음 | `NOT_FOUND` |
| U31 | `RenameScenario` | D10 | scenario.write | 활성 시나리오의 이름을 변경한다 | `scenario.renamed` | 1개, 프로젝트 행 | `SCENARIO_NAME_TAKEN`, `SCENARIO_ARCHIVED` |
| U32 | `SaveRevision` | D11 | scenario.write | 시나리오 행을 잠그고, 예상 개정 ID, 시나리오와 프로젝트 상태를 확인한다. 개정본 입력 해시가 최신 개정본과 같으면, 변경 없이 반환하고, 다르면, `RevisionWriter`로 새 개정본과 계산 실행을 만든다 | 없음(개정본이 이력) | 1개, 시나리오 행, 조직 사용량 행 | `REVISION_CONFLICT`, `SCENARIO_ARCHIVED`, `PROJECT_ARCHIVED`, `INVALID_SCENARIO`, `QUOTA_EXCEEDED` |
| U33 | `ListRevisions` | D12 | project.read | 개정본 요약과 최신 실행 요약을 반환한다 | 없음 | 없음 | `NOT_FOUND` |
| U34 | `GetRevision` | D13, D14 | project.read | 개정본 입력, 가정, 실행 목록, 직전 개정본과의 변경 항목을 반환한다 | 없음 | 없음 | `NOT_FOUND` |
| U35 | `ForkScenario` | D15 | scenario.write, 원본 project.read | 원본 개정본을 읽고, 대상 프로젝트(같은 조직, 활성)에 목적과 이름을 지정한 새 시나리오를 `RevisionWriter`로 만든다. 목적이 `price_refresh`이면 다른 릴리스가 필요하다 | `scenario.forked` | 1개, 대상 프로젝트 행, 조직 사용량 행 | `PROJECT_ARCHIVED`, `SCENARIO_NAME_TAKEN`, `VALIDATION_FAILED`, `QUOTA_EXCEEDED` |
| U36 | `ArchiveScenario` | D16 | scenario.write | 시나리오를 보관한다. 개정본, 실행, 승인 예산, 공개 링크는 유지한다 | `scenario.archived` | 1개, 시나리오 행 | 없음 |
| U37 | `RestoreScenario` | D17 | scenario.write | 보관을 해제한다. 같은 이름의 활성 시나리오가 있으면, 거부한다 | `scenario.restored` | 1개, 프로젝트 행 | `SCENARIO_NAME_TAKEN` |

### 계산 실행과 보고서

| 번호 | 유스케이스 | API | 권한 | 처리 | 감사 동작 | 트랜잭션과 잠금 | 주요 오류 |
|------|-----------|-----|------|------|-----------|-----------------|-----------|
| U38 | `RunCalculation` | E1 | scenario.write | 요청의 엔진 버전과 릴리스가 현재 엔진, 개정본의 릴리스와 같은지 확인하고, 같은 계산 키의 완료 실행이 있으면, 반환한다. 완료 실행이 없으면, `CalculateRevision`으로 실행 기록을 만든다(이전 실행이 실패했거나 엔진이 바뀐 경우) | 없음(실행 기록이 이력) | 1개, 조직 사용량 행 | `ENGINE_VERSION_UNAVAILABLE`, `VALIDATION_FAILED`, `QUOTA_EXCEEDED` |
| U39 | `GetCalculationRun` | E2 | project.read | 실행 기록과 결과 문서를 반환한다 | 없음 | 없음 | `NOT_FOUND` |
| U40 | `GetStoredReport` | E3 | project.read | 실행 기록, 결과 문서, 프로젝트, 시나리오, 개정본 요약을 반환한다 | 없음 | 없음 | `NOT_FOUND`, `RUN_FAILED` |
| U41 | `ExportStoredRun` | E4 | project.read | 결과 문서를 JSON 파일로, 또는 결과 문서를 2A CSV 열 구성의 표로 바꾼다. 표 변환은 결과 문서만 사용하고, 기준정보를 조회하지 않는다 | 없음 | 없음 | `NOT_FOUND`, `RUN_FAILED` |
| U42 | `ListCalculationFailures` | E5 | membership.manage | 조직의 실패 실행과 대상 이름을 최신 순으로 반환한다 | 없음 | 없음 | `FORBIDDEN` |

### 승인 예산, 전망 비교, 실험 시나리오

| 번호 | 유스케이스 | API | 권한 | 처리 | 감사 동작 | 트랜잭션과 잠금 | 주요 오류 |
|------|-----------|-----|------|------|-----------|-----------------|-----------|
| U43 | `ListBudgetBaselines` | F1 | project.read | 현재 승인 예산과 이력을 반환한다 | 없음 | 없음 | `NOT_FOUND` |
| U44 | `ApproveBudgetBaseline` | F2 | budget.approve | 프로젝트 행을 잠그고, 실행이 같은 프로젝트의 완전한 실행인지, 예상 이전 승인 예산이 현재 값과 같은지 확인한다. 현재 승인 예산이 있으면, 새 ID를 미리 만들고, 이전 승인 예산을 `superseded`(`superseded_by` = 새 ID)로 바꾼 뒤, 스냅숏을 만든 새 승인 예산을 추가한다(지연 확인 외래키, 데이터 모델의 대체 순서) | `budget_baseline.approved`, `budget_baseline.superseded` | 1개, 프로젝트 행 | `BASELINE_CONFLICT`, `RUN_INCOMPLETE`, `RUN_FAILED`, `VALIDATION_FAILED` |
| U45 | `WithdrawBudgetBaseline` | F3 | budget.approve | 프로젝트 행을 잠그고, 승인 상태인 승인 예산을 사유와 함께 `withdrawn`으로 바꾼다 | `budget_baseline.withdrawn` | 1개, 프로젝트 행 | `INVALID_BASELINE_TRANSITION`, `VALIDATION_FAILED` |
| U46 | `CompareForecast` | F4 | project.read | 승인 예산 스냅숏과 전망 실행의 결과 요약, 비교 기준으로 비교 가능성, 비교 종류, 기간별 차이와 증감률, 두 개정본의 변경 항목을 계산한다 | 없음 | 없음 | `NOT_FOUND` |
| U47 | `CreateOptimizationExperiment` | F5 | scenario.write | 기준 개정본을 읽고, 입력의 실험 설정을 요청 값으로 바꾼 입력으로 목적 `experiment`의 복제 시나리오를 만든다. 2A의 실험 평가(`assessExperiments`)로 준비되지 않은 실험을 `pendingInputs`로 반환한다 | `scenario.forked`(purpose `experiment`) | 1개, 프로젝트 행, 조직 사용량 행 | `INVALID_SCENARIO`, `PROJECT_ARCHIVED`, `SCENARIO_NAME_TAKEN`, `QUOTA_EXCEEDED` |

### 공개 링크와 가져오기

| 번호 | 유스케이스 | API | 권한 | 처리 | 감사 동작 | 트랜잭션과 잠금 | 주요 오류 |
|------|-----------|-----|------|------|-----------|-----------------|-----------|
| U48 | `ListRevisionPublicLinks` | G1 | project.read | 개정본의 링크 목록을 반환한다(토큰 없음) | 없음 | 없음 | `NOT_FOUND` |
| U49 | `IssuePublicLink` | G2 | scenario.write | 안내 확인 값과 개정본당 링크 한도를 확인하고, `TokenGenerator`의 토큰을 해시해 저장한다. 토큰과 주소는 응답에만 포함한다 | `public_link.issued` | 1개, 시나리오 행 | `VALIDATION_FAILED`, `QUOTA_EXCEEDED` |
| U50 | `RevokePublicLink` | G3 | scenario.write 또는 membership.manage | 폐기하지 않은 링크를 폐기한다. 이미 폐기한 링크는 같은 결과를 반환하고, 감사 기록을 다시 추가하지 않는다 | `public_link.revoked` | 1개, 링크 행 | 없음 |
| U51 | `ListOrganizationPublicLinks` | G4 | membership.manage | 조직의 링크와 대상 이름을 반환한다 | 없음 | 없음 | `FORBIDDEN` |
| U52 | `ViewSharedRevision` | G5 | 유효한 토큰 | 토큰 형식을 확인하고, 해시로 폐기하지 않은 링크를 찾아, 개정본과 최신 완료 실행(없으면, 최신 실행)을 공개 범위의 DTO로 반환한다. 조회 기록을 DB에 쓰지 않는다 | 없음 | 없음 | `PUBLIC_LINK_NOT_FOUND` |
| U53 | `ExportSharedRevision` | G6 | 유효한 토큰 | U52의 실행으로 U41과 같은 파일을 만든다 | 없음 | 없음 | `PUBLIC_LINK_NOT_FOUND`, `RUN_FAILED` |
| U54 | `ImportBrowserScenarios` | H1 | scenario.write | 항목마다 `ScenarioInputParser`로 검증하고(1, 2 버전은 변환), 대상 프로젝트의 개정본 입력 해시로 중복을 확인한다. 중복이 아닌 유효한 항목은 이름이 겹치면, 번호를 추가하고, `RevisionWriter`로 시나리오를 만든다 | `scenarios.imported` | 1개, 프로젝트 행, 조직 사용량 행 | `PROJECT_ARCHIVED`, `QUOTA_EXCEEDED`, `VALIDATION_FAILED` |

유스케이스는 54개이고, 그중 U9는 2A 유스케이스를 재사용한다. 각 유스케이스의 단위 테스트는 가짜 포트로 권한별 결과(허용, `NOT_FOUND`, `FORBIDDEN`, `UNAUTHENTICATED`), 규칙 위반, 감사 기록의 동작과 요청 ID를 확인하고, 통합 테스트는 PGlite에서 트랜잭션이 실패하면, 업무 변경과 감사 기록이 함께 취소되는지 확인한다.

## 화면 명세

화면은 1920×1080을 기준으로 설계한다. 2A의 공통 틀(이동 막대 폭 208px, 본문 좌우 여백 32px, 문맥 막대 최소 높이 56px)을 유지하므로, 1920×1080의 본문 폭은 약 1,648px이다(스크롤 막대가 본문 폭을 차지하는 환경에서는 약 1,631px). 또한 새 화면은 2A 화면과 같은 디자인 토큰(`src/presentation/styles/tokens.css`), 표 구성 요소, 옆 창(`SideDrawer`), 스크롤 영역(`ScrollRegion`)을 재사용한다. 모든 플랫폼 화면은 검색 엔진 색인을 허용하지 않는다(`robots: noindex`).

### 경로

| 경로 | 화면 제목 | 렌더링 | 로그인 | 필요 권한 | 단계 |
|------|-----------|--------|:---:|-----------|:---:|
| `/`, `/mix`, `/crossover`, `/experiments`, `/catalog`, `/report` | 2A 조회 화면 6개 | 정적(변경 없음) | | 없음 | 2A |
| `/sign-in` | 로그인 | 정적 | | 없음 | 4 |
| `/account` | 내 계정 | 정적 틀 | O | 없음 | 4 |
| `/settings/organization` | 조직 설정 | 정적 틀 | O | membership.manage(다른 구성원은 안내 표시) | 4 |
| `/settings/audit` | 감사 기록 | 정적 틀 | O | membership.manage | 4 |
| `/privacy` | 개인정보 처리 안내 | 정적 | | 없음 | 4(7에서 보완) |
| `/projects` | 프로젝트 | 정적 틀 | O | project.read | 5 |
| `/projects/[projectId]` | 프로젝트 상세 | 요청 시 렌더링(틀) | O | project.read | 5 |
| `/projects/[projectId]/scenarios/[scenarioId]` | 시나리오와 개정 이력 | 요청 시 렌더링(틀) | O | project.read | 5 |
| `/calculations/[runId]/report` | 저장한 계산 보고서 | 요청 시 렌더링(틀) | O | project.read | 5 |
| `/projects/[projectId]/budget` | 승인 예산 | 요청 시 렌더링(틀) | O | project.read | 6 |
| `/shared` | 공개 링크 보기 | 정적 | | 유효한 토큰 | 7 |

'정적 틀'과 '요청 시 렌더링(틀)'은 서버가 데이터 없이 화면 틀만 렌더링하고, 브라우저가 API로 데이터를 요청한다는 뜻이다. 따라서 로그인하지 않은 방문자가 보호된 화면을 열면, 화면 틀이 로그인 안내를 표시하고, API 요청을 보내지 않는다. 또한 로그인 뒤 돌아올 주소는 같은 서비스의 상대 경로(`/`로 시작하고, `//`로 시작하지 않는 경로)만 허용해, 외부 주소로 이동시키는 공격을 차단한다.

### 공통 틀 변경

#### 이동 막대

이동 막대는 링크 묶음 3개로 구성한다. 먼저 '분석' 묶음은 2A 화면 6개를 유지한다. 다음으로 '저장과 승인' 묶음은 '프로젝트'(`/projects`)를 표시하고, 로그인하지 않은 방문자에게도 표시해 저장 기능의 위치를 안내한다. 마지막으로 막대 아래쪽의 '관리' 묶음은 구분선으로 분리하고, '조직 설정'과 '감사 기록'(구성원 관리 권한이 있을 때), '내 계정'(로그인했을 때), '개인정보 처리 안내'(항상)를 표시한다. 따라서 관리 화면은 일반 사용자의 주 화면과 분리된다(DESIGN.md의 데이터 담당자 원칙).

로그인한 사용자가 조직 2개 이상에 속하면, 이동 막대의 제품 이름 아래에 '현재 조직' 선택 상자를 표시한다. 조직이 1개이면, 조직 이름만 표시한다. 현재 조직은 `localStorage`(`ai-cost-dashboard:current-organization`)에 보관하고, 값이 없거나 더 이상 속하지 않은 조직이면, 가입 시각이 가장 이른 조직을 선택한다. 또한 현재 조직을 바꾸면, 프로젝트 목록과 조직 설정 화면이 새 조직의 데이터를 다시 요청한다.

#### 문맥 막대

2A 문맥 막대의 사실 항목(기준정보, 견적 방식, 가격 기준, 단가 조건, 표시 통화, 계산 실행)과 동작 버튼을 유지하고, 다음 요소를 추가한다.

| 요소 | 표시 조건 | 내용 |
|------|-----------|------|
| 계정 영역 | 항상(플랫폼 설정이 없으면, 표시하지 않음) | 로그인하지 않았으면, '로그인' 버튼을 표시하고, 로그인했으면, 사용자 이름 버튼(메뉴: '내 계정', '로그아웃')을 표시한다. clerk-js를 불러오기 전에는 같은 크기(너비 120px, 높이 32px)의 빈 영역을 표시해 배치 이동을 방지한다 |
| '프로젝트에 저장' 버튼 | 현재 시나리오가 저장한 개정본에서 시작하지 않았을 때 | 로그인하지 않았으면, 로그인 창을 열고, 로그인 뒤 저장 창을 연다. 편집 권한이 있는 조직이 없으면, 버튼 옆에 '편집 권한이 있는 조직이 없다'를 표시한다 |
| 작업 문맥 행 | 저장한 개정본을 열었을 때(`?rev=`) | '프로젝트 이름 › 시나리오 이름 · 개정 3'(프로젝트와 시나리오 화면 링크), 저장 상태 표시('저장됨', '저장하지 않은 변경 있음', '저장 중', '저장 실패'), '새 개정본 저장' 버튼(편집 권한이 있고, 변경이 있을 때 사용 가능) |
| 저장 기록과의 차이 | 저장한 개정본을 열었고, 브라우저 계산 키가 저장한 실행의 계산 키와 다를 때 | '계산 실행' 항목 옆에 '저장 기록과 다름'을 표시하고, 설명('저장한 결과는 계산 엔진 1.1.0으로 계산했다. 현재 화면은 계산 엔진 1.2.0으로 계산한다. 저장한 결과는 개정 이력 화면에서 확인한다.')을 문맥 막대의 작업 상태 영역에 표시한다 |
| '브라우저 저장·불러오기' 버튼 | 항상 | 2A의 '저장·불러오기' 버튼의 이름을 바꾼다. 서버 저장(프로젝트)과 브라우저 저장을 구분하기 위해서다 |

로그인하지 않은 방문자와 저장하지 않은 시나리오는 2A와 같은 1행 문맥 막대를 사용하고, 버튼 2개(계정 영역, '프로젝트에 저장')만 추가한다. 반면 저장한 개정본을 열면, 작업 문맥 행이 추가되어 문맥 막대가 2행이 된다. 따라서 `--bar-offset` 값이 바뀌므로, 2A의 배치 E2E(문맥 막대 높이에 의존하는 고정 위치 검사)는 1행과 2행 상태를 모두 확인하도록 갱신한다. 또한 1440×900에서 버튼이 줄바꿈되면, 줄바꿈 뒤에도 가로 넘침이 없어야 한다.

#### 저장한 개정본의 작업 흐름

저장한 개정본을 조회 화면에서 열면 주소는 `/?rev=<개정 ID>`이고, 이동 막대의 링크는 `?s=` 대신 `?rev=`를 유지한다. 화면은 `GET /api/scenario-revisions/{revisionId}`로 개정본 입력을 받아 계산하고, 사용자가 입력을 바꾸면, 변경한 입력을 탭의 `sessionStorage`(`ai-cost-dashboard:draft:<개정 ID>`)에 보관한다. 새로 고치면, 보관한 입력을 복원하고, 작업 상태 영역에 '저장하지 않은 변경을 복원했다'를 표시한다. 또한 '공유 링크 만들기'는 `rev` 인자를 포함하지 않는 `?s=` 링크를 만들고, 링크 옆에 '공유 링크에는 시나리오 입력 전체가 포함되며, 로그인 없이 열린다. 조직 밖 공유 기록이 필요하면, 공개 링크를 발급한다'를 표시한다.

저장 상태는 브라우저가 계산한 개정본 입력 해시와 기준 개정본의 해시를 비교해 정한다. 따라서 입력을 바꿨다가 원래 값으로 되돌리면, '저장됨'으로 돌아간다. 또한 2A의 `ScenarioStore.revision`(화면 초기화 횟수)은 개정본과 혼동되므로, 단계 5에서 `resetKey`로 이름을 바꾼다.

#### 대화상자

입력이 여러 개인 작업(저장, 초대, 역할 변경, 승인, 철회, 공개 링크 발급, 가져오기)은 2A의 옆 창(`SideDrawer`, 오른쪽, 너비 560px)을 사용한다. 반면 입력이 없는 단일 확인(구성원 제거, 공개 링크 폐기, 보관)은 화면 가운데의 확인 창(`ConfirmDialog`, 새 구성 요소, 너비 480px)을 사용한다. 구성원 제거와 공개 링크 폐기의 확인 창은 되돌릴 수 없다는 문구를 표시하고, 보관의 확인 창은 보관 해제로 되돌릴 수 있다는 문구를 표시한다. 두 구성 요소는 초점 가두기, Escape로 닫기, 닫은 뒤 원래 버튼으로 초점 복귀를 지원하고, 처리 중에는 확인 버튼을 비활성화해 두 번 실행을 방지한다. 또한 요청이 실패하면, 창을 닫지 않고, 창 안의 오류 영역(`role="alert"`)에 문구를 표시한다.

### 화면별 명세

#### 로그인(`/sign-in`)

| 항목 | 내용 |
|------|------|
| 목적 | 이메일 인증 코드로 로그인하거나 가입한다 |
| 배치(1920×1080) | 본문 가운데에 2열(각 400px, 간격 48px)을 배치한다. 왼쪽 열은 로그인으로 사용할 수 있는 기능(프로젝트 저장, 개정 이력, 승인 예산, 구성원 관리)과 '조회 화면은 로그인 없이 사용할 수 있다'를 안내하고, 오른쪽 열은 Clerk 로그인 구성 요소(`routing="hash"`, 한국어 문구)를 표시한다 |
| 상태 | clerk-js를 불러오는 중에는 오른쪽 열에 같은 크기의 빈 영역을 표시한다. 플랫폼 설정이 없으면, '로그인을 사용할 수 없는 환경이다. 조회 화면은 계속 사용할 수 있다'를 표시한다 |
| 이동 | 로그인하면, `redirect` 인자의 상대 경로로 이동하고, 인자가 없으면, `/projects`로 이동한다. 첫 로그인이면, 이동 전에 `POST /api/me`로 개인 조직을 만든다 |
| 좁은 화면 | 1열로 바꾸고, 로그인 구성 요소를 위에 배치한다 |

#### 내 계정(`/account`)

| 항목 | 내용 |
|------|------|
| 목적 | 계정 정보, 소속 조직과 역할, 받은 초대를 확인하고, 현재 조직을 선택한다 |
| 배치(1920×1080) | 2열(8:4). 왼쪽은 '소속 조직' 표(조직, 종류, 내 역할, 가입 시각, 현재 조직 선택, '탈퇴')와 '받은 초대' 표(조직, 역할, 초대한 사람, 만료 시각, '수락', '거절'), 오른쪽은 '계정 정보'(이름, 이메일, 'Clerk 계정 관리 열기', '로그아웃')와 '계정 삭제 안내' |
| 계정 삭제 안내 | '계정을 삭제하면, 이름과 이메일을 삭제한다. 조직에 저장한 프로젝트, 개정본, 계산 기록, 감사 기록은 조직의 기록으로 보존한다. 계정 삭제는 Clerk 계정 관리 창에서 수행한다' |
| 상태 | 받은 초대가 없으면, '받은 초대가 없다'. 초대 이메일이 계정 이메일과 다르면, 초대가 목록에 나타나지 않으므로, '초대받은 이메일로 로그인해야 초대가 표시된다'를 표 아래에 안내한다 |
| 동작 | '수락'은 확인 없이 실행하고, 성공하면, 조직 목록에 조직을 추가하며, 현재 조직으로 선택할지 묻는다. '탈퇴'는 확인 창을 연다. 마지막 관리자는 탈퇴 버튼 옆에 '다른 구성원에게 관리자 역할을 먼저 부여한다'를 표시하고, 버튼을 비활성화한다 |

#### 조직 설정(`/settings/organization`)

| 항목 | 내용 |
|------|------|
| 목적 | 현재 조직의 구성원, 역할, 초대, 공개 링크, 계산 실패, 조직 정보를 관리한다 |
| 배치(1920×1080) | 화면 머리글(조직 이름, 종류, 구성원 수) 아래에 탭 5개('구성원', '초대', '공개 링크', '계산 실패', '조직 정보')를 배치하고, 탭 내용은 본문 폭의 표로 표시한다 |
| 구성원 탭 | 표(이름, 이메일, 역할, 가입 시각, 동작). 본인 행에는 '나'를 표시한다. '역할 변경'은 옆 창에서 역할 4개의 선택 상자와 역할별 권한 설명 표를 표시하고, 마지막 관리자 규칙을 위반하면, 저장 전에 경고한다. '제거'는 확인 창을 연다 |
| 초대 탭 | 초대 양식(이메일, 역할)과 대기 중인 초대 표(이메일, 역할, 초대한 사람, 만료 시각, 상태, '취소'). 양식 아래에 '앱은 초대 메일을 보내지 않는다. 초대받은 사람에게 서비스 주소를 알리고, 초대받은 이메일로 로그인한 뒤 내 계정 화면에서 수락하도록 안내한다'와 '서비스 주소 복사' 버튼을 표시한다 |
| 공개 링크 탭(단계 7) | 표(프로젝트, 시나리오, 개정, 발급자, 발급 시각, 상태, '폐기'). 발급한 구성원이 조직을 떠나도 링크가 표시된다 |
| 계산 실패 탭(단계 5) | 표(프로젝트, 시나리오, 개정, 실패 코드와 설명, 시각, '시나리오 열기') |
| 조직 정보 탭 | 조직 이름 변경 양식, 조직 종류, 만든 시각 |
| 권한이 없는 구성원 | 탭 대신 '조직 설정은 관리자 역할이 있는 구성원만 사용할 수 있다. 현재 역할: 편집자'를 표시한다 |

#### 감사 기록(`/settings/audit`)

| 항목 | 내용 |
|------|------|
| 목적 | 조직의 권한 변경, 승인, 공유, 저장 기록을 시간순으로 확인한다(M08) |
| 배치(1920×1080) | 조건 행(기간 시작일, 종료일, 동작 묶음, 행위자, '조건 적용')과 표(시각, 행위자, 동작, 대상, 변경 전 개정, 변경 후 개정, 사유, 요청 ID). 표는 본문 폭을 사용하고, 사유 열은 3줄을 넘으면, 말줄임 뒤 '전체 보기' 버튼으로 표시한다 |
| 동작 문구 | 도메인의 감사 동작마다 한국어 문구를 정의한다. 예를 들어 `budget_baseline.approved`는 '승인 예산 승인', `membership.roles_changed`는 '역할 변경', 개정본 기록은 '개정본 저장', 계산 실행 기록은 '계산 실행'이다 |
| 페이지 | 50개씩 표시하고, '다음 50개 보기' 버튼으로 이어서 불러온다 |
| 상태 | 조건에 맞는 기록이 없으면, '조건에 맞는 기록이 없다'. 요청 ID는 고정폭 글꼴과 '복사' 버튼으로 표시한다 |

#### 프로젝트(`/projects`)

| 항목 | 내용 |
|------|------|
| 목적 | 현재 조직의 프로젝트를 찾고, 새 프로젝트를 만든다 |
| 배치(1920×1080) | 머리글 행(제목, 현재 조직 이름, '새 프로젝트', '브라우저 저장 시나리오 가져오기'(단계 7))과 상태 탭('진행 중', '보관'), 프로젝트 표(프로젝트와 고객·부서, 목적, 시나리오 수, 승인 예산, 최근 변경, 만든 사람) |
| 승인 예산 열 | 현재 승인 예산의 누적 금액과 통화(예를 들어 '$1,744,732')를 표시하고, 없으면, '없음'을 표시한다. 금액이 없는 셀에 0을 표시하지 않는다 |
| 빈 상태 | 로그인하지 않았으면, '프로젝트를 보려면, 로그인한다. 조회 화면은 로그인 없이 사용할 수 있다'와 '로그인'. 프로젝트가 없으면, '첫 프로젝트를 만든다. 조회 화면에서 만든 시나리오를 프로젝트에 저장하거나, 브라우저에 저장한 시나리오를 가져올 수 있다'와 '새 프로젝트', '의사결정 요약으로 이동'. 임의의 예시 숫자를 표시하지 않는다(DESIGN.md 첫 방문 원칙) |
| 로딩과 오류 | 로딩 중에는 행 높이가 같은 빈 행 5개를 표시한다. `STORAGE_UNAVAILABLE`이면 '저장소에 연결하지 못했다'와 '다시 시도'를 표시한다 |
| 새 프로젝트 | 옆 창(이름, 고객·부서, 목적, 기본 통화). 생성 뒤 프로젝트 상세로 이동한다 |

#### 프로젝트 상세(`/projects/[projectId]`)

| 항목 | 내용 |
|------|------|
| 목적 | 프로젝트의 시나리오와 승인 예산을 확인하고, 시나리오를 열거나 복제한다 |
| 배치(1920×1080) | 머리글(프로젝트 이름, 고객·부서, 목적, 기본 통화, 상태, '새 시나리오', '정보 변경', '보관'), 요약 카드 3개(승인 예산, 시나리오, 최근 저장), 시나리오 표(시나리오, 목적 표시, 최신 개정, 저장자와 시각, 계산 실행 키, 결과 상태, 누적 금액, 동작) |
| 시나리오 표의 표시 | 현재 승인 예산의 시나리오에는 '승인 예산' 표시를, 복제 시나리오에는 '복제' 또는 '실험' 표시를 추가한다. 결과 상태는 '완전', '미산정 포함', '계산 실패' 문구와 기호를 함께 표시한다(색만으로 구분하지 않는다) |
| 동작 | '대시보드에서 열기'(최신 개정본을 `/?rev=`로 연다), '개정 이력', '복제'(옆 창: 이름, 대상 프로젝트, 목적), '보관' |
| 새 시나리오 | '새 시나리오' 옆 창(이름, 견적 방식)은 선택한 견적 방식의 기본 시나리오로 1번 개정본을 만들고, 대시보드에서 연다 |
| 보관한 프로젝트 | 머리글에 '보관한 프로젝트다. 조회는 할 수 있지만, 저장할 수 없다'와 '보관 해제'를 표시하고, 저장 동작을 비활성화한다 |

#### 시나리오와 개정 이력(`/projects/[projectId]/scenarios/[scenarioId]`)

| 항목 | 내용 |
|------|------|
| 목적 | 시나리오의 개정본과 계산 기록을 비교하고, 승인과 공유의 시작점으로 사용한다 |
| 배치(1920×1080) | 머리글(시나리오 이름, 상태, 복제 원본 링크, '대시보드에서 열기', '이름 변경', '복제', '보관') 아래를 2열(7:5)로 나눈다. 왼쪽은 개정 이력 표(개정, 저장자, 저장 시각, 메모, 출처, 계산 실행 키, 결과 상태, 누적 금액), 오른쪽은 선택한 개정본의 상세 영역이다 |
| 상세 영역의 탭 | '입력 변경'(직전 개정본과 달라진 항목의 이름, 이전 값, 새 값), '가정'(담당자, 메모, 미확정 항목), '계산 기록'(manifest 항목, 결과 상태, 소요 시간, 파일 내려받기, '저장한 보고서 보기', '다시 계산'), '공개 링크'(단계 7) |
| 공개 링크 탭(단계 7) | 선택한 개정본의 링크 표(발급자, 발급 시각, 상태, '폐기')와 '공개 링크 발급' 버튼을 표시한다. 발급 창은 문구 원칙 표의 공개 링크 안내와 확인 선택 상자를 표시하고, 발급 뒤 주소를 한 번만 표시하며, '주소 복사' 버튼을 제공한다. 편집 권한이 없는 구성원에게는 링크 표만 표시한다 |
| manifest 표시 | 기준정보 릴리스와 내용 해시 앞 12자, 계산 엔진 버전, 엔진 산출물(커밋 앞 7자), 환율 기록, 평가 기준(가격 기준 시점), 계산 입력 해시와 결과 해시의 앞 12자(전체 값 복사 버튼), 계산 시각 |
| 승인 동작 | 예산 승인 권한이 있으면, '계산 기록' 탭에 '승인 예산으로 승인'을 표시한다. 결과가 미산정을 포함하면, 버튼을 비활성화하고, '미산정 비용이 있어 승인할 수 없다: 연구·분석(단가 없음)'처럼 이유를 버튼 옆에 표시한다 |
| 행 선택 | 표의 행은 버튼 역할을 하며, 위아래 화살표와 Enter로 선택한다. 선택한 개정본은 주소의 `?revision=` 인자에 기록해, 새로 고침 뒤에도 유지한다 |
| 좁은 화면 | 1열로 바꾸고, 상세 영역을 표 아래에 표시한다 |

#### 저장한 계산 보고서(`/calculations/[runId]/report`)

| 항목 | 내용 |
|------|------|
| 목적 | 저장한 결과 문서로 만든 보고서를 인쇄하고, 파일로 내려받는다(M07) |
| 배치 | 2A 검토 보고서와 같은 절 구성(계산 기준, 결론, 핵심 지표, 기간별 비용, 업무별 선택, 결론이 달라지는 조건, 확인이 필요한 가정, 비교 조건 점검, 확인 사항)을 사용하고, 머리글에 프로젝트, 시나리오, 개정, 계산 실행 키, 가격 기준, 계산 엔진 버전, 계산 시각, 결과 해시 앞 12자를 표시한다 |
| 안내 | '저장한 결과로 만든 보고서다. 계산 근거는 대시보드에서 같은 개정본을 다시 계산해 확인한다'를 머리글 아래에 표시한다 |
| 동작 | '인쇄', 'JSON 내려받기', 'CSV 내려받기', '대시보드에서 열기' |
| 구현 | 결과 문서를 보고서 보기 모델로 바꾸는 매퍼(`storedReportView`)를 추가하고, 2A 보고서의 표시 구성 요소를 재사용한다. 결과 문서에 없는 근거 버튼은 표시하지 않는다 |

#### 승인 예산(`/projects/[projectId]/budget`)

| 항목 | 내용 |
|------|------|
| 목적 | 승인한 예산과 최근 개정본의 전망을 나란히 비교하고, 승인, 대체, 철회 이력을 관리한다(웹 기획서의 내부 예산 흐름) |
| 배치(1920×1080) | 위쪽 2열(1:1)에 '승인 예산' 카드(상태, 누적 금액, 기간별 금액, 승인자, 승인 시각, 사유, 계산 실행 키, 기준정보와 엔진 버전)와 '최근 개정본 전망' 카드(시나리오, 개정 번호와 저장 시각, 누적 금액, 기간별 금액, '전망 실행 선택')를 배치한다. 가운데에 비교 표(기간, 승인 예산, 최근 개정본 전망, 차이, 증감률)와 비교 종류 표시, 안내 항목, '바뀐 입력 항목' 펼침 목록을 배치하고, 아래쪽에 승인 이력 표(상태, 시나리오와 개정, 누적 금액, 승인자, 승인 시각, 사유, 대체와 철회 정보)를 배치한다 |
| 비교 종류 문구 | `assumption_change` '사용량 가정 변경', `price_refresh` '가격 변경', `engine_change` '계산식 수정', `mixed_change` '여러 조건 변경', `no_change` '변경 없음'. 조건이 다른 비교에는 '가격 변경 효과가 아니다'를 함께 표시한다 |
| 비교할 수 없는 경우 | 비교 표 대신 이유 목록(예를 들어 '전망에 미산정 비용이 있다', '기간 구성이 다르다: 승인 예산 1년차~3년차, 전망 연간')을 표시하고, 차이와 증감률을 표시하지 않는다 |
| 증감률 | 승인 예산 금액이 0이면 '적용 불가'로 표시하고, 절대 차이만 표시한다 |
| 동작 | 예산 승인 권한이 있으면, '전망을 승인 예산으로 승인'(옆 창: 실행 요약, 대체될 승인 예산, 사유 필수)과 '승인 예산 철회'(옆 창: 사유 필수, '철회하면, 프로젝트에 승인 예산이 없다')를 표시한다. 권한이 없으면, 버튼 대신 '예산 승인자 역할이 필요하다'를 표시한다 |
| 빈 상태 | 승인 예산이 없으면, '승인 예산이 없다. 시나리오 개정 이력에서 완전한 계산 결과를 승인한다'와 시나리오 목록 링크를 표시하고, 비교 영역을 표시하지 않는다 |
| 충돌 | `BASELINE_CONFLICT`이면 옆 창에 '다른 사용자가 승인 예산을 먼저 바꿨다'와 '현재 승인 예산 다시 보기'를 표시한다 |

#### 공개 링크 보기(`/shared`)

| 항목 | 내용 |
|------|------|
| 목적 | 링크를 받은 사람이 로그인 없이 개정본과 저장한 결과를 확인한다 |
| 처리 | 주소의 fragment에서 토큰을 읽어 `X-Share-Token` 머리글로 요청한다. 화면의 `Referrer-Policy`는 `no-referrer`다 |
| 배치 | 머리글(시나리오 이름, 개정 번호, 저장 시각, 기준정보)과 안내 띠('공개 링크로 공유한 시나리오다. 링크를 아는 사람은 로그인 없이 볼 수 있다'), 저장한 계산 보고서와 같은 절 구성 |
| 동작 | '대시보드에서 열기(내 브라우저의 사본)'는 입력을 조회 화면에 불러오고, 저장하지 않은 시나리오로 표시한다. 로그인한 편집자는 '내 프로젝트로 복사'로 현재 조직의 프로젝트에 시나리오를 만든다(출처 `public_link_copy`). 'JSON 내려받기', 'CSV 내려받기' |
| 오류 | 토큰이 없거나, 폐기되었거나, 형식이 잘못되면, '링크를 열 수 없다. 링크가 폐기되었거나 주소가 잘못되었다'를 표시한다. 세 경우를 구분하지 않는다 |

#### 개인정보 처리 안내(`/privacy`)

'보안과 개인정보' 절의 고지 항목을 정적 화면으로 표시한다. 단계 4에서 로그인과 Clerk 관련 항목을, 단계 7에서 공개 링크, 가져오기, 백업 항목을 추가한다.

#### 비용 절감 실험 화면의 저장 버튼(단계 6)

| 항목 | 내용 |
|------|------|
| 위치 | 실험 설정 영역의 제목 행 오른쪽에 '실험 시나리오로 저장' 버튼을 추가한다 |
| 사용 조건 | 저장한 개정본을 열었고(`?rev=`), 편집 권한이 있으며, 실험을 1개 이상 켰을 때 활성화한다. 조건을 충족하지 않으면, 비활성화하고, 이유('저장한 개정본을 연 뒤 사용할 수 있다')를 버튼 옆에 표시한다 |
| 저장 창 | 옆 창에 이름(기본값 '<시나리오 이름> 실험 2026-09-27')과 켠 실험 목록을 표시하고, '원래 시나리오와 승인 예산은 바뀌지 않는다'를 안내한다 |
| 결과 | 저장하면, 실험 시나리오의 개정 이력 화면 링크를 표시한다. 준비되지 않은 실험(`needs_input`)은 실험 이름과 필요한 입력을 목록으로 표시한다 |

#### 저장 창과 충돌 창

| 창 | 내용 |
|----|------|
| 프로젝트에 저장 | 프로젝트 선택(현재 조직의 진행 중인 프로젝트, '새 프로젝트 만들기' 포함), 시나리오 이름(기본값은 브라우저 저장 이름이고, 저장 이름이 없으면, '시나리오 2026-09-27'), 메모, 가정(담당자, 메모, 미확정 항목 추가와 삭제), '저장'. 저장하면, 주소를 `?rev=<새 개정 ID>`로 바꾸고, '프로젝트 A에 시나리오 B를 저장했다(개정 1)'를 표시한다 |
| 새 개정본 저장 | 기준 개정 번호, 바뀐 입력 항목 목록(브라우저가 계산), 메모, 가정(기준 개정본의 값으로 채움), '저장'. 변경 없음 응답이면, '바뀐 입력이 없어 새 개정본을 만들지 않았다'를 표시한다 |
| 충돌 | `REVISION_CONFLICT`이면 '다른 사용자(이름)가 개정 5를 저장했다(2026-09-27 14:03)'와 선택 3개('최신 개정본 열기', '내 변경을 새 시나리오로 저장', '취소')를 표시한다. '최신 개정본 열기'를 선택하면, 내 변경을 `sessionStorage`의 별도 키에 보관하고, 작업 상태 영역에 '내 변경은 현재 탭에 보관했다'와 '보관한 변경 다시 열기'를 표시한다 |
| 엔진 차이 | 저장 응답의 `matchesClient`가 `false`이면 '화면의 계산 엔진과 서버의 계산 엔진이 다르다. 저장한 결과는 서버 계산 기록을 따른다. 페이지를 새로 고친다'를 표시한다 |
| 가져오기(단계 7) | 브라우저 저장 항목 표(이름, 저장 시각, 상태: 가져올 수 있음, 읽을 수 없음), 선택 상자(기본값: 가져올 수 있는 항목 모두), 대상 프로젝트, '가져오기'. 결과 표(항목, 결과: 만듦, 이미 있음, 가져올 수 없음과 이유)와 '가져온 항목을 브라우저 목록에서 삭제'(기본값: 선택하지 않음) |

### 문구 원칙

| 구분 | 원칙 |
|------|------|
| 금지 표현 | 근거 없는 '최적', '정확', '실시간', '검증 완료'를 사용하지 않는다. 승인은 검증이 아니므로, 승인 화면과 감사 기록에 '검증 완료'를 사용하지 않는다. 출처 없이 '최신'을 사용하지 않고, 필요하면, 기준정보 릴리스와 가격 기준을 함께 표시한다 |
| 용어 | '승인 예산'(예산 기준안), '최근 개정본 전망', '기준안'(비교 기준 조합, 2A와 같음), '예산'(2A 예산 입력), '개정'(저장본), '계산 실행'(계산 키), '보관'(삭제가 아님), '공유 링크'(입력을 포함한 주소, 2A), '공개 링크'(서버가 발급한 링크, 2B) |
| 금액 | 금액에는 통화와 기간을 함께 표시한다. 미산정과 적용 불가를 0으로 표시하지 않고, 확인된 부분 금액은 '확인된 부분'으로 표시한다 |
| 역할 설명 | 조회자 '프로젝트와 결과를 조회한다', 편집자 '시나리오를 저장, 복제, 보관하고, 공개 링크를 발급한다', 예산 승인자 '승인 예산을 승인, 대체, 철회한다', 관리자 '구성원, 역할, 초대, 조직 정보를 관리하고, 감사 기록을 조회한다' |
| 공개 링크 안내 | '링크를 아는 사람은 로그인 없이 선택한 개정본의 입력과 계산 결과를 볼 수 있다. 조직 이름, 프로젝트 이름, 구성원 정보는 표시하지 않는다. 링크는 폐기할 때까지 유효하다' |
| 문체 | 화면 문구는 2A와 같이 평서문 '~다'로 작성하고, 사용자 전역 문체 규칙을 적용한다 |

### 접근성과 키보드

모든 표는 `<caption>`과 `scope`가 있는 머리글 셀을 사용하고, 상태는 문구와 기호로 함께 표시한다. 탭은 WAI-ARIA 탭 규칙(화살표로 이동, Home과 End)을 따르고, 대화상자는 2A 옆 창과 같은 초점 규칙을 따른다. 또한 작업 결과는 `aria-live="polite"` 영역에, 오류는 `role="alert"`로 알린다. 키보드 E2E는 승인, 철회, 역할 변경, 초대, 공개 링크 발급과 폐기, 가져오기, 저장과 충돌 처리를 마우스 없이 수행한다(M07 완료 조건).

### 좁은 화면

390×844에서는 가로 넘침이 없는 수준만 유지한다(로드맵 결정). 따라서 넓은 표는 2A의 `ScrollRegion`(키보드로 스크롤할 수 있는 영역)에 배치하고, 2열 배치는 1열로 바꾸며, 옆 창은 화면 폭을 사용한다. 캡처 검토는 새 화면마다 390×844의 가로 넘침이 0px인지 확인한다.

## 주요 흐름

다음 흐름은 단계별 E2E 시나리오의 기준이다. 흐름의 번호(FL1~FL15)는 테스트 이름과 추적 표에 같은 번호로 사용한다. FL1~FL12는 플랫폼 E2E로, FL13은 웹훅 통합 테스트(Test 4.23)로, FL14와 FL15는 배포 확인 절차와 운영 점검으로 확인한다.

### FL1. 로그인하지 않은 방문자의 조회

1. 방문자가 `/`를 연다. CDN이 정적 HTML과 번들을 제공하고, 함수와 DB는 실행되지 않는다.
2. 브라우저가 번들 기준정보로 기본 시나리오를 계산하고, 문맥 막대에 계산 키(`run-963ec1fc0fe0b51f`)를 표시한다.
3. clerk-js를 불러온 뒤 계정 영역에 '로그인' 버튼을 표시한다. 버튼 영역의 크기가 고정되어 있으므로, 배치가 이동하지 않는다.
4. 방문자가 입력을 바꾸고, '공유 링크 만들기'를 누르면, 2A와 같은 `?s=` 링크를 만든다.

확인 항목: 빌드 결과에서 조회 화면 6개가 정적(○)이고, E2E가 방문자의 요청 목록에 `/api/` 요청이 없는지 확인한다. 또한 단계 4에서 방문자에게 설정되는 쿠키와 외부 요청을 기록하고, 개인정보 처리 안내와 대조한다.

### FL2. 첫 로그인과 개인 조직 생성

1. 방문자가 '로그인'을 누르고, 이메일 인증 코드로 가입한다(Clerk).
2. 로그인이 끝나면, 브라우저가 `POST /api/me`를 보낸다. 서버는 Clerk Backend API로 확인된 이메일과 이름을 조회하고, 한 트랜잭션에서 사용자, 개인 조직('내 조직', 종류 `personal`), 관리자 역할(결정 D1, 조직의 모든 권한), 조직 사용량 행, 감사 기록(`organization.created`)을 만든다.
3. 이메일이 `PLATFORM_ADMIN_EMAILS`에 있으면, 플랫폼 관리자 역할과 감사 기록(`platform_role.granted`)을 추가한다.
4. 응답의 조직을 현재 조직으로 선택하고, 이동 막대에 '관리' 묶음을 표시한다.

같은 사용자가 두 탭에서 동시에 로그인하면, 두 요청 중 1개만 사용자를 만들고, 다른 요청은 `ON CONFLICT DO NOTHING`으로 추가하지 않고, 기존 행을 조회해 같은 응답을 반환한다.

### FL3. 현재 시나리오를 프로젝트에 저장

1. 사용자가 조회 화면에서 입력을 바꾸고, '프로젝트에 저장'을 누른다. 로그인하지 않았으면, 로그인 창을 열고, 현재 입력을 `sessionStorage`에 보관한 뒤, 로그인 후 같은 화면에서 저장 창을 연다.
2. 저장 창에서 프로젝트를 선택하거나 새 프로젝트를 만들고(`POST /api/projects`), 시나리오 이름과 메모를 입력한다.
3. 브라우저가 멱등 키를 만들고, `POST /api/projects/{projectId}/scenarios`를 보낸다. 요청에는 입력, 출처(`editor` 또는 공유 링크에서 시작한 경우 `share_link`), 브라우저의 엔진 버전과 계산 키가 포함된다.
4. 서버는 입력을 검증하고, 정규화한 뒤, 시나리오와 1번 개정본을 만들고, DB 기준정보로 계산해 실행 기록을 만든다. 또한 조직 사용량을 증가시키고, 감사 기록(`scenario.created`)을 추가한다.
5. 응답을 받으면, 주소를 `?rev=<개정 ID>`로 바꾸고, 문맥 막대에 작업 문맥 행과 '저장됨'을 표시한다. 서버 계산 키가 브라우저 계산 키와 다르면, 엔진 차이 안내를 표시한다.

네트워크 오류로 응답을 받지 못하면, 브라우저는 같은 멱등 키로 1회 재시도한다. 첫 요청이 이미 처리되었으면, 서버는 저장한 응답을 반환하므로, 시나리오가 두 번 생성되지 않는다.

### FL4. 저장한 개정본 열기, 수정, 새 개정본 저장

1. 사용자가 프로젝트 상세에서 '대시보드에서 열기'를 누르면, `/?rev=<개정 ID>`로 이동한다.
2. 화면은 `GET /api/scenario-revisions/{revisionId}`로 입력을 받아 계산하고, 저장한 실행의 계산 키와 브라우저 계산 키를 비교한다.
3. 사용자가 입력을 바꾸면, 변경한 입력을 `sessionStorage`에 보관하고, '저장하지 않은 변경 있음'을 표시한다. 이동 막대로 다른 화면에 이동해도 같은 입력을 유지한다.
4. '새 개정본 저장'을 누르면, 저장 창이 바뀐 입력 항목을 표시하고, 사용자는 메모를 입력한다.
5. 브라우저가 `POST /api/scenarios/{scenarioId}/revisions`에 `expectedRevisionId`(열었던 개정 ID)와 입력을 보낸다. 서버는 시나리오 행을 잠그고, 최신 개정 ID를 확인한 뒤, 새 개정본(번호 + 1)과 실행 기록을 만든다.
6. 응답을 받으면, 주소를 새 개정 ID로 바꾸고, 보관한 편집 중 입력을 삭제하며, '저장됨'을 표시한다.

### FL5. 동시 수정 충돌

1. 사용자 A와 B가 같은 개정 4를 연다.
2. A가 먼저 저장해 개정 5를 만든다.
3. B가 저장하면, 서버는 `expectedRevisionId`(개정 4)와 최신 개정 ID(개정 5)가 달라 409 `REVISION_CONFLICT`와 최신 개정 정보를 반환한다. B의 변경은 저장되지 않고, 조용히 덮어쓰지 않는다(M04 완료 조건).
4. B의 화면은 충돌 창을 열고, B는 '최신 개정본 열기'(내 변경은 탭에 보관) 또는 '내 변경을 새 시나리오로 저장'을 선택한다.

확인 항목: PGlite는 동시 트랜잭션을 재현하지 못하므로, 단위 테스트는 예상 개정 ID 규칙을, 통합 테스트는 순차 요청 2개의 충돌을, 프로덕션 배포 뒤 확인 절차는 동시 요청 2개(병렬 `fetch`)의 결과를 확인한다.

### FL6. 복제와 실험 시나리오

1. 사용자가 개정 이력 화면에서 '복제'를 누르고, 이름, 대상 프로젝트(같은 조직), 목적(`copy`)을 입력한다.
2. 서버는 원본 개정본의 입력으로 새 시나리오의 1번 개정본과 실행 기록을 만들고, 감사 기록(`scenario.forked`)에 원본 개정 ID를 기록한다. 원본 시나리오와 개정본, 실행 기록은 바뀌지 않는다(M04 완료 조건).
3. 비용 절감 실험 화면에서 저장한 개정본을 열고 실험을 켠 사용자가 '실험 시나리오로 저장'을 누르면, 브라우저는 `POST /api/optimization-experiments`에 기준 개정 ID와 실험 설정을 보낸다.
4. 서버는 목적 `experiment`의 복제 시나리오를 만들고, 입력이 부족한 실험을 `pendingInputs`로 반환한다. 원래 시나리오와 승인 예산은 바뀌지 않는다(M06 완료 조건).

### FL7. 승인 예산 승인, 대체, 철회

1. 예산 승인자가 개정 이력 화면의 '계산 기록' 탭에서 완전한 실행을 확인하고, '승인 예산으로 승인'을 누른다.
2. 승인 창은 실행 요약, 현재 승인 예산(대체 대상), 사유 입력을 표시한다. 사용자가 사유를 입력하고, 승인한다.
3. 브라우저가 `POST /api/projects/{projectId}/budget-baselines`에 실행 ID, 사유, `expectedCurrentBaselineId`를 보낸다. 서버는 프로젝트 행을 잠그고, 실행의 완전성과 예상 이전 승인 예산을 확인한 뒤, 새 승인 예산의 ID를 미리 만들어 이전 승인 예산을 `superseded`로 바꾸고, 새 승인 예산과 스냅숏을 추가한다. 감사 기록 2개(`budget_baseline.superseded`, `budget_baseline.approved`)를 같은 트랜잭션에 추가한다.
4. 미산정을 포함한 실행을 승인하려 하면, 422 `RUN_INCOMPLETE`이고, 화면은 버튼을 미리 비활성화하고, 이유를 표시한다(M06 완료 조건).
5. 철회는 승인 예산 화면의 '승인 예산 철회'에서 사유를 입력해 실행한다. 철회하면, 프로젝트의 현재 승인 예산은 없고, 이력에 철회자, 시각, 사유가 표시된다.

같은 승인 요청이 두 번 전달되어도 멱등 키가 같으면, 서버는 같은 응답을 반환하고, 다른 사용자가 먼저 승인했으면, `BASELINE_CONFLICT`로 거부한다. 따라서 중복 승인이 생기지 않는다(M08 완료 조건).

### FL8. 승인 예산과 최근 개정본 전망 비교

1. 사용자가 승인 예산 화면을 연다. 화면은 `GET /api/projects/{projectId}/budget-baselines`와 `GET /api/budget-baselines/{baselineId}/comparison`을 요청한다.
2. 서버는 승인 예산의 시나리오에서 최신 개정본의 최신 실행을 전망으로 선택하고, 두 실행의 비교 기준으로 비교 가능성을 확인한다.
3. 비교할 수 있으면, 기간별과 누적 금액의 차이, 증감률, 비교 종류, 바뀐 입력 항목을 반환한다. 비교할 수 없으면, 이유만 반환하고, 화면은 차이를 표시하지 않는다.
4. 사용자는 '전망 실행 선택'에서 같은 프로젝트의 다른 완전한 실행을 선택해 다시 비교할 수 있다.
5. 전망을 새 승인 예산으로 정하려면, '전망을 승인 예산으로 승인'을 누르고, FL7의 절차를 따른다. 승인 기록의 `previousBaselineId`와 감사 기록이 승격을 별도로 기록한다(웹 기획서).

### FL9. 구성원 초대와 수락

1. 관리자가 조직 설정의 '초대' 탭에서 이메일과 역할을 입력해 초대를 만든다. 개인 조직이면, 종류가 `team`으로 바뀐다.
2. 관리자는 초대받은 사람에게 서비스 주소를 따로 알린다(앱은 메일을 보내지 않는다, 결정 D2).
3. 초대받은 사람이 같은 이메일로 로그인하면, 첫 로그인이면, FL2에 따라 개인 조직이 생긴다. 내 계정 화면의 '받은 초대'에 초대가 표시된다.
4. 초대받은 사람이 '수락'을 누르면, 서버는 Clerk에서 현재 확인된 이메일을 다시 조회해 초대 이메일과 비교하고, 구성원 자격을 만든다. 감사 기록(`invitation.accepted`)을 추가한다.
5. 초대가 만료되었으면, 409 `INVITATION_EXPIRED`이고, 관리자가 새 초대를 만들어야 한다.

### FL10. 역할 변경과 마지막 관리자 보호

1. 관리자가 구성원의 역할을 바꾼다. 서버는 조직 행을 잠그고, 변경 뒤 활성 관리자가 1명 이상인지 확인한다.
2. 유일한 관리자가 자기 관리자 역할을 제거하거나 탈퇴하려 하면, 409 `LAST_ADMIN_REQUIRED`다. 화면은 미리 버튼을 비활성화하고, 이유를 표시한다.
3. 역할이 바뀐 구성원의 권한은 다음 요청부터 적용된다. 권한을 확인하는 모든 요청이 DB의 구성원 자격을 조회하기 때문이다.

### FL11. 공개 링크 발급, 조회, 폐기

1. 편집자가 개정 이력 화면의 '공개 링크' 탭에서 '공개 링크 발급'을 누른다. 발급 창은 공개 링크 안내 문구와 확인 선택 상자를 표시한다.
2. 서버는 256비트 토큰을 만들어 해시만 저장하고, 감사 기록(`public_link.issued`)을 추가한다. 응답의 주소(`/shared#link=<토큰>`)는 발급 창에서 한 번만 표시하고, '주소 복사' 버튼을 제공한다. 창을 닫으면, 주소를 다시 표시할 수 없다.
3. 링크를 받은 사람이 주소를 열면, `/shared` 화면이 fragment의 토큰을 머리글로 보내 개정본과 저장한 결과를 받는다. 서버 접근 로그에는 토큰이 기록되지 않는다.
4. 편집자나 관리자가 링크를 폐기하면, 다음 요청부터 같은 주소는 '링크를 열 수 없다'를 표시한다. 폐기한 링크와 없는 링크는 같은 응답을 받는다.

### FL12. 브라우저 저장 시나리오 가져오기

1. 로그인한 편집자가 프로젝트 화면에서 '브라우저 저장 시나리오 가져오기'를 누른다. 창은 2A 브라우저 저장소(`ai-cost-dashboard:scenario:*`)의 항목을 읽어 표시하고, 읽을 수 없는 항목은 개수만 표시한다.
2. 사용자가 항목과 대상 프로젝트를 선택하고, '가져오기'를 누르면, 브라우저가 항목(최대 50개)을 `POST /api/projects/{projectId}/imports`로 보낸다.
3. 서버는 항목마다 2A 스키마로 검증하고(1, 2 버전은 변환), 대상 프로젝트에 같은 입력의 개정본이 있으면, '이미 있음'으로 건너뛴다. 유효한 항목은 한 트랜잭션에서 시나리오로 만들고, 감사 기록(`scenarios.imported`)에 개수를 기록한다.
4. 결과 표를 표시하고, 사용자가 선택하면, 가져온 항목만 브라우저 저장소에서 삭제한다. 기본값은 삭제하지 않음이다.

### FL13. 계정 삭제

1. 사용자가 Clerk 계정 관리 창에서 계정을 삭제한다. Clerk는 세션을 무효화하고, `user.deleted` 웹훅을 보낸다.
2. 서버는 Svix 서명과 `svix-id` 중복을 확인하고, 사용자의 이름과 이메일을 삭제하며, 구성원 자격을 `removed`로 바꾼다. 삭제한 사용자의 이메일로 보낸 대기 중인 초대는 이메일을 삭제하고, 취소한다.
3. 조직에 활성 관리자가 남지 않으면, 가입 시각이 가장 이른 활성 구성원에게 관리자 역할을 추가하고, 시스템 행위자의 감사 기록을 추가한다.
4. 삭제한 사용자가 만든 개정본, 실행 기록, 감사 기록은 사용자 ID로 남고, 화면은 '삭제된 사용자'로 표시한다(결정 D7).

웹훅이 도착하지 않으면, 사용자 행이 남지만, 삭제된 계정의 Clerk 세션은 무효이므로, 쓰기 요청을 보낼 수 없다. 또한 운영 점검(주 1회)은 Clerk 대시보드의 웹훅 전송 실패 목록을 확인하고, 실패한 전송을 다시 보낸다.

### FL14. 배포와 마이그레이션

1. 단계를 마치면, 사용자 확인을 받은 뒤 main에 반영하고, `phase2b-N` 태그를 추가한다. Vercel은 main 반영으로 프로덕션 빌드를 시작한다.
2. 빌드 명령의 `pnpm db:deploy`가 `VERCEL_ENV`와 대상 DB 호스트 이름(비밀번호 제외)을 출력하고, `DATABASE_URL_UNPOOLED`로 새 마이그레이션을 적용한 뒤, 번들 기준정보를 적재한다. DB 설정이 없고, `PLATFORM_REQUIRED`에 `database`가 없으면, 건너뛴다.
3. 마이그레이션이나 적재가 실패하면, 빌드가 실패하고, 이전 배포가 계속 동작한다. 마이그레이션은 추가 변경만 포함하므로, 이전 코드는 새 스키마에서도 동작한다.
4. `next build`가 끝나면, Vercel이 새 배포로 전환하고, 배포 확인 절차가 `/api/health`, 조회 화면, 로그인, 저장을 확인한다.

### FL15. 장애 상황

| 상황 | 동작 |
|------|------|
| DB 연결 실패(Neon 일시 중단, 네트워크 오류) | 플랫폼 API는 503 `STORAGE_UNAVAILABLE`(재시도 가능)이고, 화면은 '저장소에 연결하지 못했다'와 '다시 시도'를 표시한다. 조회 화면 6개는 DB를 사용하지 않으므로, 계속 동작한다 |
| Neon 자동 중지 뒤 첫 요청 | 연결 시간 제한을 10초로 설정하므로, 수백 ms의 재시작 지연은 오류 없이 처리한다 |
| Clerk 장애 | 로그인과 세션 확인이 실패하므로, 플랫폼 API는 401 또는 503이다. 조회 화면은 계속 동작하고, 계정 영역에 '로그인 서비스에 연결하지 못했다'를 표시한다 |
| 환경 변수 누락 | `PLATFORM_REQUIRED`에 지정한 구성 요소의 변수가 없으면, 빌드가 실패한다. 지정하지 않았으면, 플랫폼 API는 503 `PLATFORM_NOT_CONFIGURED`이고, 계정 영역과 저장 버튼을 표시하지 않는다 |
| Neon 저장 용량 초과 | 저장 용량을 늘리는 쓰기가 실패하므로, 503 `STORAGE_UNAVAILABLE`이다. 조직별 한도와 주 1회 점검으로 사전에 방지하고, 초과하면, 사용자가 요금제 전환이나 데이터 정리를 결정한다 |
| 잘못된 마이그레이션 | 빌드가 실패하면, 이전 배포가 유지된다. 적용 뒤 결함이 발견되면, 즉시 복원(6시간 이내)이나 백업 복원을 운영 문서의 절차로 수행한다 |

## 보안과 개인정보

### 위협과 대응

| 번호 | 위협 | 대응 | 확인 방법 |
|------|------|------|-----------|
| S1 | 다른 조직의 ID로 데이터를 조회하거나 변경한다(IDOR) | 저장소 포트는 행위자가 속한 조직 범위로만 조회하고, 조직 데이터는 복합 외래키로 조직 범위를 DB에서도 확인한다. 다른 조직의 대상은 404로 존재 여부를 숨긴다 | 단계 7의 E2E가 ID를 받는 모든 엔드포인트에 다른 조직의 ID를 보내 404를 확인하고, 통합 테스트가 다른 조직을 참조하는 행의 삽입을 DB가 거부하는지 확인한다 |
| S2 | 조직 관리자가 공개 단가 권한이나 다른 조직의 권한을 스스로 부여한다 | 조직 역할에 catalog 권한이 없고, 플랫폼 역할은 환경 변수와 플랫폼 관리자(2C)만 부여한다 | 도메인 속성 테스트: 임의의 조직 역할 조합은 catalog 권한을 포함하지 않는다 |
| S3 | 다른 사이트가 로그인한 사용자의 브라우저로 변경 요청을 보낸다(CSRF) | Clerk 세션 쿠키는 `SameSite=Lax`이고, 변경 요청은 `Origin` 확인과 `Authorization: Bearer` 머리글의 세션 토큰을 요구하며, 세션 쿠키만 있는 변경 요청은 401이다 | Route Handler 테스트: `Origin`이 없거나 다른 요청은 403 `ORIGIN_MISMATCH` |
| S4 | 스크립트 삽입(XSS)으로 세션 토큰을 탈취한다 | React의 문자열 이스케이프를 유지하고, `dangerouslySetInnerHTML`을 ESLint 규칙으로 금지한다. 사용자가 입력한 이름과 메모는 텍스트로만 표시한다. strict CSP는 정적 화면과 함께 사용할 수 없으므로, 적용하지 않는다(K32) | 린트 규칙, 이름과 메모에 `<script>` 문자열을 저장한 E2E가 문자열 그대로 표시되는지 확인 |
| S5 | 공개 링크 토큰을 추측한다 | 256비트 난수 토큰을 사용하고, DB에는 해시만 저장한다 | 단위 테스트: 토큰 길이 43자, 해시만 저장, 없는 토큰과 폐기한 토큰의 응답 본문이 같음 |
| S6 | 공개 링크 토큰이 로그, Referer, 방문 기록으로 유출된다 | 토큰은 fragment와 요청 머리글로만 전달하고, `/shared`와 G5, G6 응답은 `Referrer-Policy: no-referrer`다. 서버 로그는 요청 머리글을 기록하지 않는다 | E2E: `/shared` 요청 목록의 URL에 토큰이 없음. 로그 형식 단위 테스트 |
| S7 | 웹훅을 위조하거나 다시 보낸다 | Svix 서명 확인(5분을 넘은 시각 거부), `svix-id` 중복 거부 | 통합 테스트: 서명 불일치 400, 5분을 넘은 시각 400, 같은 `svix-id`의 두 번째 요청은 처리하지 않음 |
| S8 | 큰 요청이나 많은 저장으로 DB 용량과 compute를 모두 사용한다 | 본문 크기 제한, 개정본 입력 256KB, 조직과 사용자별 사용량 한도, 가져오기 50개 제한. 익명 요청은 DB에 쓰지 않는다. 익명 조회 API(공개 링크, 기준정보, 상태 확인 A1)의 요청 수 제한은 단계 7에서 결정한다(Vercel Firewall 사용 가능 여부 확인, 사용할 수 없으면, 앱의 요청 수 제한 추가). 또한 상태 확인 A1은 인증 없이 요청마다 DB 질의를 실행하므로, 운영 문서의 주 1회 점검에서 Neon compute 사용 시간이 월 한도의 70%를 초과하면, 단계 7 전이라도 상태 확인의 DB 질의를 제한한다 | 한도별 단위 테스트, 413과 429의 Route Handler 테스트 |
| S9 | 감사 기록을 수정하거나 삭제한다 | 트리거가 UPDATE, DELETE, TRUNCATE를 거부한다. 단계 7에서 앱 전용 DB 역할(감사 테이블 INSERT, SELECT만 허용)의 적용을 판단한다 | 통합 테스트: 3가지 변경이 `P0001`로 실패 |
| S10 | 비밀 값(DB 연결 문자열, Clerk 비밀 키, 웹훅 비밀 값)이 유출된다 | 비밀 값은 `NEXT_PUBLIC_` 접두사를 사용하지 않고, 로그와 오류 응답에 포함하지 않는다. `.env*` 파일은 커밋하지 않으며, Vercel의 Production과 Preview 변수는 Sensitive로 설정한다. Claude는 비밀 값을 출력하지 않는다 | 빌드 결과물의 클라이언트 번들에서 비밀 값 변수 이름의 참조가 없는지 확인하는 스크립트, 환경 설정 해석 단위 테스트(오류 메시지에 값이 없음) |
| S11 | 의존성 공급망 공격 | 모든 패키지를 특정 버전으로 고정하고, 잠금 파일을 커밋한다. 새 패키지는 추가 사유를 Notes에 기록한다 | `pnpm install --frozen-lockfile`로 빌드 |
| S12 | 미리보기 배포의 DB 브랜치(프로덕션 데이터 복사본)가 노출된다 | 사용자는 2026-09-27에 미리보기 공개 유지를 선택했다. 따라서 작업 브랜치의 원격 반영은 별도 승인을 받아야 하고, 실제 사용자 데이터를 저장하기 전에 공개 미리보기의 데이터 접근 경로를 검토한다 | 미리보기 배포를 만들 때 로그인하지 않은 브라우저에서 공개 경로와 데이터 접근을 확인 |
| S13 | 로그인 뒤 외부 주소로 이동시킨다(open redirect) | 로그인 뒤 이동 주소는 `/`로 시작하고, `//`로 시작하지 않는 상대 경로만 허용한다 | 단위 테스트: `https://`, `//`, `javascript:` 주소 거부 |
| S14 | 제거된 구성원이나 삭제된 계정이 계속 접근한다 | 모든 권한 확인이 요청마다 DB의 활성 구성원 자격을 조회한다. 삭제된 계정의 세션 토큰은 유효 시간(60초)이 지나면 사용할 수 없고, 웹훅 처리 뒤에는 구성원 자격이 없다 | E2E: 역할을 제거한 뒤 다음 요청이 403 또는 404 |
| S15 | 조직 내부 개정본의 입력이 주소에 기록되어 공유되거나 로그에 남는다 | 저장한 개정본의 작업 주소는 개정 ID만 포함하고, 편집 중 입력은 `sessionStorage`에 보관한다(K22) | E2E: `?rev=` 화면에서 이동 막대의 링크와 주소에 `s=`가 없음 |
| S16 | 세션 쿠키가 하위 도메인으로 유출된다 | `clerkMiddleware`의 `authorizedParties`에 전체 출처(`https://` 포함)로 프로덕션 주소(`https://` + `VERCEL_PROJECT_PRODUCTION_URL`), 미리보기 주소(`https://` + `VERCEL_URL`, `https://` + `VERCEL_BRANCH_URL`), 로컬 주소(`http://localhost:3000`, `http://localhost:3100`, `http://localhost:3200`, Vercel 밖에서 실행할 때만)만 지정한다 | 단계 4의 배포 확인 |
| S17 | 개발 인스턴스 운영(결정 D10)의 완화된 보안 수준 | Clerk 개발 인스턴스는 인증 정보(`__clerk_db_jwt`)를 HttpOnly 쿠키가 아닌 방식으로 전달하므로, XSS가 발생하면, 세션 토큰보다 긴 인증 정보가 노출될 수 있다. 따라서 CSP(단계 7)와 출력 처리 규칙을 유지하고, 사용자 수(100명 한도)를 운영 문서의 월간 확인 항목으로 기록한다. 또한 시험 모드의 `+clerk_test` 주소는 고정 인증 코드로 가입할 수 있으므로, 이메일 비교(초대 수락, `PLATFORM_ADMIN_EMAILS`)는 하위 주소를 제거하지 않고 전체 주소로 비교한다 | 이메일 비교 단위 테스트(Test 3.8의 하위 주소 항목), 단계 4-9의 프로덕션 확인, 운영 문서의 월간 확인 |

### 로그 정책

서버 로그는 JSON 한 줄 형식이고, 요청마다 `requestId`, `vercelId`, 메서드, 경로 형식(예를 들어 `/api/scenarios/:id/revisions`), 상태, 처리 시간, 오류 코드, 행위자 사용자 UUID, 조직 UUID를 기록한다. 반면 요청과 응답 본문, 조회 조건 문자열, 요청 머리글(인증 토큰, `X-Share-Token`), 이메일, 이름, 시나리오 입력은 기록하지 않는다(M08: 인증 정보와 불필요한 고객 입력을 로그에 복제하지 않는다). 또한 404를 반환한 권한 판단은 사유(`not_member` 또는 `not_found`)를 로그에만 기록해, 운영자가 원인을 확인할 수 있게 한다.

DB 오류는 오류 코드, 제약 이름, 테이블 이름만 기록하고, DB 오류 메시지와 `detail`은 입력 값을 포함할 수 있으므로, 기록하지 않는다. 또한 처리하지 않은 예외(500 `INTERNAL_ERROR`)는 오류 메시지 대신 오류 클래스 이름(`errorName`, 예를 들어 `TypeError`)을 기록한다. 반면 연결 풀의 유휴 연결 오류는 요청 처리와 별도로 발생하므로, 요청 항목 없이 `event`(`db_pool_error`)와 DB 오류 코드만 한 줄로 기록한다. Vercel Hobby 요금제의 런타임 로그 보존 기간은 짧으므로, 장기 기록이 필요한 사실은 감사 기록과 개정본, 실행 기록에 저장한다.

### 보안 머리글

`next.config.ts`의 `headers()`로 모든 경로에 다음 머리글을 설정한다. 설정 뒤 조회 화면 6개가 정적 렌더링을 유지하는지 빌드 결과로 확인한다.

| 머리글 | 값 | 대상 |
|--------|----|------|
| `X-Content-Type-Options` | `nosniff` | 모든 경로 |
| `Referrer-Policy` | `strict-origin-when-cross-origin`(`/shared`는 `no-referrer`) | 모든 경로 |
| `Content-Security-Policy` | `frame-ancestors 'none'`(다른 사이트의 프레임 삽입 차단만 적용) | 모든 경로 |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` | 모든 경로 |
| `X-Robots-Tag` | `noindex, nofollow` | `/api/*`, 플랫폼 화면 |

### 개인정보 항목

| 항목 | 수집 방법 | 목적 | 처리자와 위치 | 보관과 삭제 |
|------|-----------|------|----------------|-------------|
| 이메일 주소, 이름 | 로그인 시 Clerk에서 조회 | 로그인, 초대 확인, 화면의 작성자 표시 | Clerk(미국), Neon(싱가포르) | 계정 삭제 시 이름과 이메일 삭제(결정 D7). Clerk는 계약 종료 뒤 90일 안에 삭제한다(Clerk DPA) |
| Clerk 사용자 ID, 앱 사용자 UUID | 로그인 | 사용자 식별, 작성자와 감사 기록 연결 | Neon | 보존(작성자 기록을 유지하기 위해) |
| 로그인 세션 쿠키(`__session`, `__client_uat` 등) | Clerk 스크립트 | 로그인 상태 유지 | 브라우저, Clerk | 쿠키 만료 또는 로그아웃 |
| 접속 IP 주소, 브라우저 정보 | 요청 | 보안, 부정 사용 방지, 운영 | Vercel(로그), Clerk(Frontend API) | 공급업체 정책에 따른 보존 기간 |
| 프로젝트, 시나리오 입력, 메모, 가정, 계산 결과, 승인 예산 | 사용자 입력 | 서비스 제공 | Neon(싱가포르) | 조직 데이터로 보존(결정 D7) |
| 감사 기록 | 서버 | 권한 변경, 승인, 공유 추적 | Neon | 보존. 이름과 이메일을 포함하지 않는다 |
| 브라우저 저장 시나리오, 편집 중 입력 | 사용자 동작 | 로그인 전 저장, 새로 고침 복원 | 사용자 브라우저(`localStorage`, `sessionStorage`) | 사용자가 삭제하거나 브라우저 데이터를 삭제할 때까지 |
| 백업 파일 | 정기 백업(결정 D8) | 복구 | 결정한 백업 위치(암호화) | 90일(권장안) |

로그인하지 않은 방문자도 조회 화면을 열면 clerk-js를 불러오므로, 방문자의 IP 주소가 Clerk에 전달될 수 있다. 따라서 개인정보 처리 안내는 로그인하지 않은 방문자에게도 Clerk의 처리를 알린다. 단계 4에서 방문자에게 설정되는 쿠키와 외부 요청을 측정해 안내 문구와 대조한다. 측정은 로컬 주소와 프로덕션 주소에서 각각 실행한다. 또한 Clerk가 방문자에게 쿠키를 설정하면, clerk-js를 로그인 버튼을 누를 때 불러오는 방식을 검토한다.

### 개인정보 처리 안내의 구성

| 절 | 내용 | 단계 |
|----|------|:---:|
| 처리하는 정보 | 개인정보 항목 표의 요약 | 4 |
| 처리 목적 | 로그인, 저장, 승인, 공유, 보안 | 4 |
| 처리 위탁과 국외 이전 | Clerk(미국, 인증), Neon(싱가포르, 데이터 저장), Vercel(호스팅, 전 세계 CDN과 싱가포르 함수) | 4 |
| 보관 기간과 삭제 | 결정 D7의 내용, 계정 삭제 방법 | 4 |
| 쿠키 | 단계 4의 측정 결과로 작성한 쿠키 목록 | 4 |
| 공개 링크와 공유 링크 | 링크를 아는 사람이 조회할 수 있는 정보, 폐기 방법 | 7 |
| 백업 | 백업 주기, 보관 기간, 암호화 | 7 |
| 문의 | 운영자 연락 방법(사용자가 정한다) | 4 |

2026-09-28에 [개인정보 보호법 제28조의8](https://law.go.kr/lsLinkCommonInfo.do?lsJoLnkSeq=1033215841)과 [개인정보보호위원회 설명](https://pipc.go.kr/np/cop/bbs/selectBoardArticle.do?bbsId=BS292&mCode=I040010000&nttId=10972)을 확인했다. 국외 이전의 근거와 정보 항목, 국가·시기·방법, 이전받는 자의 명칭·연락처, 목적·보유 기간, 거부 방법·효과를 운영 사실에 맞게 정해야 한다. 단계 4의 안내 화면은 확인된 처리자·위치·목적과 미확정 사항만 적은 초안이며, 외부 이용을 안내하기 전에 운영자 문의처를 추가하고 법률 검토를 받아야 한다.

### 데이터 보존과 삭제

프로젝트, 시나리오, 개정본, 계산 실행, 승인 예산, 감사 기록은 삭제하지 않고, 보존한다(결정 D7). 보관은 삭제가 아니므로, 보관한 데이터도 조회와 백업 대상이다. 계정 삭제 요청은 Clerk의 계정 삭제와 웹훅으로 처리하고, 사용자 행의 이름과 이메일, 삭제한 사용자의 이메일로 보낸 대기 중인 초대의 이메일을 삭제한다. 반면 조직이나 프로젝트 전체의 삭제 요청은 2B의 기능 범위가 아니므로, 운영 문서에 수동 절차(사용자 확인, 백업 뒤 SQL 실행, 감사 기록의 시스템 행위자 기록)를 기록하고, 요청이 생기면, 사용자 승인 뒤 수행한다.

## 환경과 설정, 운영

### 실행 환경

| 환경 | DB | 인증 | 환경 변수 출처 | 용도 |
|------|----|------|----------------|------|
| 단위 테스트 | 없음(가짜 포트) | 없음(가짜 행위자) | 없음 | 도메인, 유스케이스 |
| DB 통합 테스트 | PGlite 메모리 DB(테스트 파일마다 생성, 테스트마다 복제) | 가짜 행위자 | 없음 | 저장소 어댑터, 트리거, 트랜잭션, Route Handler 조립 |
| 로컬 개발(`pnpm dev:platform`) | PGlite 소켓 서버(`pnpm db:local`, 포트 5433, 파일 저장 `.pglite/dev`) | Clerk 개발 인스턴스 | `.env.platform.local`(`vercel env pull .env.platform.local`의 Development 값과 로컬 DB 주소). `pnpm dev:platform`만 `.env.platform.local`을 불러온다 | 화면 개발 |
| 공개 E2E(`pnpm test:e2e`) | 없음 | 없음 | 없음. 공개 설정의 webServer는 플랫폼 변수를 빈 값으로 지정하고, 설정 해석은 빈 값을 없음으로 처리한다 | 2A E2E와 미설정 모드 |
| 플랫폼 E2E(`pnpm test:e2e:platform`) | PGlite 소켓 서버(메모리, 포트 5434, 실행마다 새로 생성) | Clerk 개발 인스턴스, 고정 사용자 5명 | `.env.platform.local`(플랫폼 Playwright 설정이 불러온다) | 로그인, 권한, 저장, 승인, 공유 흐름 |
| 로컬 품질 검사(결정 D12) | PGlite | 공개 검사는 없음, 플랫폼 E2E는 Clerk 개발 인스턴스 | 플랫폼 E2E만 `.env.platform.local` | 정적 검사, 단위·통합 테스트, 빌드, 공개·플랫폼 E2E |
| 미리보기 배포 | Neon 미리보기 브랜치(`preview/<Git 브랜치>`) | Clerk 개발 인스턴스 | Vercel Preview | 사용자가 작업 브랜치의 원격 반영을 승인한 경우만 |
| 프로덕션 | Neon 기본 브랜치(`sin1`) | Clerk 개발 인스턴스(결정 D10, 미리보기 배포와 같은 사용자 목록) | Vercel Production | 서비스 |

로컬 개발 환경은 Neon에 연결하지 않는다. Neon 통합의 Development 환경 변수가 프로덕션 데이터 브랜치를 가리킬 수 있기 때문이다(조사 결과, 확인 전 가정). 따라서 Neon 설치 때 Development 환경을 연결하지 않고, 설치 뒤 `vercel env pull .env.platform.local`로 받은 파일에 `DATABASE_URL`이 없는지 확인한다.

### 환경 변수

| 이름 | 설정 주체 | 환경 | 비밀 | 용도 |
|------|-----------|------|:---:|------|
| `DATABASE_URL` | Neon 통합(자동) | Production, Preview | O | 연결 풀 주소(PgBouncer). 앱의 `pg` 연결 풀이 사용한다. 설정 해석이 `sslmode=require`를 `sslmode=verify-full`로 바꿔 `pg` 8.23의 보안 경고를 방지하고, 주소는 기록하지 않는다 |
| `DATABASE_URL_UNPOOLED` | Neon 통합(자동) | Production, Preview | O | 직접 연결 주소. 빌드 단계의 마이그레이션과 백업이 사용한다 |
| `PGHOST`, `PGUSER`, `PGDATABASE`, `PGPASSWORD` 등 | Neon 통합(자동) | Production, Preview | O | 앱은 사용하지 않는다. 단계 7의 앱 전용 DB 역할을 적용하면, 연결 주소 구성에 사용한다 |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk 통합(Development, Preview)과 사용자(Production, 결정 D10) | 3개 환경(모두 개발 인스턴스 값) | | 브라우저와 서버의 Clerk 인스턴스 식별(공개 값) |
| `CLERK_SECRET_KEY` | Clerk 통합(Development, Preview)과 사용자(Production, 결정 D10) | 3개 환경(모두 개발 인스턴스 값) | O | 세션 확인, Backend API |
| `CLERK_WEBHOOK_SIGNING_SECRET` | 사용자(수동) | Production(개발 인스턴스에 추가한 프로덕션 주소 엔드포인트의 값), Preview(확인이 필요할 때만) | O | 웹훅 서명 확인 |
| `PLATFORM_ADMIN_EMAILS` | 사용자(수동) | Production, Preview | | 플랫폼 관리자의 확인된 이메일(쉼표 목록) |
| `PLATFORM_REQUIRED` | 사용자(수동) | Production, Preview | | 설정이 필수인 구성 요소(`database`, `auth`). 단계 1의 Neon 설치 뒤 `database`, 단계 4의 Clerk 설치 뒤 `database,auth` |
| `DATABASE_POOL_MAX` | 선택 | 로컬 E2E | | 연결 풀 최대 연결 수(기본 5). PGlite 소켓 서버에서는 1 |
| `NEXT_PUBLIC_CLERK_TELEMETRY_DISABLED` | 저장소(`.env.example`)와 사용자 | 3개 환경 | | Clerk SDK 원격 측정 비활성화(`1`) |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL`, `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | 저장소(`.env.example`)와 사용자 | 3개 환경 | | 로그인 화면 주소(`/sign-in`)와 로그인·가입 뒤 기본 이동 주소(`/projects`). 설정하지 않으면, Clerk가 계정 포털로 이동시킨다 |
| `PLATFORM_TEST_*_EMAIL` | 사용자(`.env.platform.local`) | 로컬 | | 플랫폼 E2E 고정 사용자 5명의 이메일(비밀 아님) |
| `VERCEL_ENV`, `VERCEL_URL`, `VERCEL_BRANCH_URL`, `VERCEL_PROJECT_PRODUCTION_URL`, `VERCEL_GIT_COMMIT_SHA`, `VERCEL_REGION` | Vercel(시스템) | 배포 | | 환경 구분, 허용 출처 목록, 엔진 산출물 식별, 상태 확인. `VERCEL_PROJECT_PRODUCTION_URL`은 프로덕션 주소(`*.vercel.app`)를 반환하고, 사용자 도메인을 연결하면, 가장 짧은 사용자 도메인을 반환한다 |

저장소에는 이름과 설명만 적은 `.env.example`을 추가하고, 실제 값은 커밋하지 않는다. 또한 `src/infrastructure/config/platform-config.ts`가 직접 작성한 해석 함수로 환경 변수를 해석하고, 오류 메시지에는 변수 이름만 포함한다(단계 1 기록 참고).

### 빌드와 배포

| 항목 | 설정 |
|------|------|
| `vercel.json` | `{ "buildCommand": "pnpm db:deploy && pnpm build", "regions": ["sin1"] }`. 설정 뒤 응답 머리글 `x-vercel-id`의 함수 지역 부분이 `sin1`인지 확인한다 |
| `pnpm db:deploy` | `tsx scripts/db-deploy.ts`. 1) 플랫폼 설정 해석과 `PLATFORM_REQUIRED` 확인 2) `VERCEL_ENV`와 대상 호스트 이름 출력 3) `drizzle-orm/node-postgres/migrator`로 마이그레이션 적용(직접 연결) 4) 번들 기준정보 적재(U6) 5) 적용한 마이그레이션 파일과 적재 결과 출력. `VERCEL_ENV`가 없으면(로컬) `--local` 인자 없이 실행하지 않는다 |
| 작업 브랜치 | `feat/phase2b-platform`에서 단계별로 작업하고, 원격 반영은 단계를 마친 뒤 사용자 확인을 받아 main에만 한다. 작업 브랜치의 원격 반영(미리보기 배포)은 사용자가 요청하거나 승인한 경우만 한다 |
| 단계 반영 | 품질 기준을 모두 통과하면, 사용자 확인을 받아 main에 병합하고, `phase2b-N` 태그를 추가한다. main 반영은 Vercel 프로덕션 배포를 시작한다(로드맵의 단계별 반영 규칙) |
| 배포 확인 | 단계마다 프로덕션에서 `/api/health`, 조회 화면 6개의 정적 응답, 단계의 새 기능 1회 실행, 5개 해상도 캡처를 확인하고, 결과를 Notes에 기록한다 |

### 마이그레이션 운영 규칙

먼저 마이그레이션은 추가 변경(테이블, 열, 인덱스, 제약, 트리거 추가)만 자동으로 적용한다. 다음으로 열 삭제, 형식 변경, 데이터 변환처럼 복구하기 어려운 변경은 별도 배포로 분리하고, 사용자 승인 뒤 Neon 수동 스냅숏(Free 요금제 1개)을 만든 다음 적용한다. 또한 NOT NULL 열 추가는 기본값을 함께 지정해, 기존 행이 있는 프로덕션 DB에서도 실패하지 않게 한다. 마지막으로 마이그레이션을 추가한 단계는 PGlite 통합 테스트, 기존 데이터가 있는 PGlite DB(이전 단계 마이그레이션과 예시 데이터 적용 뒤)에 새 마이그레이션을 적용하는 시험, 프로덕션 적용 결과를 모두 기록한다.

### 백업과 복원(결정 D8)

Neon Free 요금제의 즉시 복원은 최근 6시간만 가능하므로, 하루 뒤에 발견한 오류를 되돌리려면, 외부 백업이 필요하다. 권장안은 GitHub Actions 작업 흐름(주 1회, 월요일 03:00 KST)이 `pg_dump`(Postgres 18 클라이언트, 직접 연결, `--format=plain --inserts --no-owner --no-privileges`)를 실행하고, 결과를 암호화(`gpg --symmetric`, 비밀 값 `BACKUP_PASSPHRASE`)해 비공개 저장소의 작업 산출물로 90일 보관하는 방식이다. 권장안은 저장소 비밀 값 2개(`BACKUP_DATABASE_URL`, `BACKUP_PASSPHRASE`)를 사용자가 등록해야 하므로, 사용자가 7-8 시작 전에 방식을 확정한다.

복원 시험은 단계 7에서 1회 수행한다. 먼저 최신 백업 파일을 내려받아 복호화하고, `scripts/db-restore-check.ts`가 PGlite에 복원한다. Postgres 17.6 이후의 `pg_dump` 출력은 psql 전용 명령(`\restrict`, `\unrestrict`)을 포함하므로, 복원 스크립트는 psql 전용 명령 줄을 제외한 SQL만 실행한다. 다음으로 과거 실행 기록이 참조하는 기준정보 릴리스, 승인 예산이 참조하는 실행과 개정본, 조직별 구성원 자격과 역할의 연결을 조회로 확인하고, 행 수와 결과 해시를 원본 DB의 값과 비교한다(M08 완료 조건). 마지막으로 시험 결과(파일 크기, 복원 시간, 확인 쿼리 결과)를 운영 문서와 Notes에 기록한다.

### 모니터링과 운영 점검

| 주기 | 점검 항목 | 방법 |
|------|-----------|------|
| 배포마다 | 상태 확인, 조회 화면, 새 기능, 빌드 로그의 마이그레이션 결과 | 배포 확인 절차 |
| 주 1회 | Neon 저장 용량(0.35GB 알림 기준), compute 사용 시간(월 100 CU-hour), 브랜치 수(10개 한도), Vercel 함수 호출 수와 Active CPU(Hobby 한도), Clerk 웹훅 전송 실패, 전체 조직의 계산 실패 수, 백업 작업 성공 | Neon 콘솔, Vercel Observability, Clerk 대시보드, 운영 문서의 점검 SQL(플랫폼 관리자에게는 조직 데이터 권한이 없으므로, DB에서 직접 조회한다), GitHub Actions |
| 월 1회 | 조직 사용량 행과 실제 합계 비교, 사용하지 않는 미리보기 브랜치 삭제, 의존성 보안 공지 | 운영 문서의 SQL, Neon 콘솔 |

Neon Free 요금제의 모니터링 기록은 1일만 보존되므로, 주 1회 점검 결과(저장 용량, compute 사용 시간, 브랜치 수)를 운영 문서의 점검 기록 표에 추가한다. 또한 한도의 70%를 넘으면, 사용자에게 알리고, 요금제 전환(Neon Launch, Vercel Pro)이나 한도 조정을 결정한다.

### 장애 대응 절차

| 상황 | 절차 |
|------|------|
| DB 장애 | `/api/health`로 확인하고, Neon 상태 페이지를 확인한다. 조회 화면은 영향이 없으므로, 플랫폼 기능의 중단을 사용자에게 알리고, 복구를 기다린다 |
| 잘못된 데이터 변경(6시간 이내 발견) | Neon 즉시 복원으로 복원 지점을 선택해 새 브랜치로 확인한 뒤, 사용자 승인을 받아 기본 브랜치를 복원한다 |
| 잘못된 데이터 변경(6시간 이후 발견) | 최신 백업을 PGlite 또는 새 Neon 브랜치에 복원해 필요한 행을 확인하고, 사용자 승인 뒤 SQL로 복구한다. 감사 기록에 시스템 행위자의 복구 기록을 추가한다 |
| 비밀 값 유출 | Clerk 비밀 키는 Clerk 대시보드에서 교체하고, DB 비밀번호는 Neon 콘솔에서 교체한 뒤 Vercel 환경 변수를 갱신하고, 다시 배포한다. 교체 절차는 운영 문서에 기록한다 |
| 미리보기 배포 실패(브랜치 한도) | Neon 콘솔에서 병합한 브랜치의 `preview/*` 브랜치를 삭제하고, 다시 배포한다 |
| 잘못된 배포 | Vercel 대시보드에서 이전 배포로 되돌린다(Instant Rollback, Hobby 요금제는 직전 배포만 가능). 되돌리면, Vercel이 프로덕션 도메인의 자동 연결을 끄므로, 수정 커밋의 배포를 대시보드의 'Promote' 또는 `vercel promote`로 프로덕션에 연결해 자동 연결을 복구하고, `/api/health`의 `commit`이 수정 커밋과 같은지 확인한다. 스키마는 추가 변경만 포함하므로, 이전 코드와 호환된다 |

### 비용

| 서비스 | 요금제 | 전환 기준 |
|--------|--------|-----------|
| Vercel | Hobby(결정 D9) | 상업적 사용, 함수 호출이나 Active CPU가 한도의 70% 초과 |
| Neon | Free | 저장 용량 0.35GB 초과, compute 월 70 CU-hour 초과, 6시간보다 긴 즉시 복원 기간 필요(Launch 요금제는 사용량 기준 과금, 가벼운 사용 예시 월 약 2.31달러) |
| Clerk | Hobby | 월 유지 사용자 50,000명 초과, MFA나 긴 세션 설정 필요, 조직 SSO(결정 D11) |

## Test Strategy

**TDD Principle**: 테스트를 먼저 작성하고, 실패 결과(실패한 테스트 이름과 이유)를 확인한 뒤 구현한다. 각 하위 단계의 RED 작업은 실패한 테스트 수를 Notes에 기록하고, GREEN 작업은 같은 테스트가 통과하는 최소 구현만 추가한다.

### 테스트 유형

| Test Type | 도구 | Coverage Target | Purpose |
|-----------|------|-----------------|---------|
| Unit(Domain) | Vitest(node), fast-check | 90% 이상 | 권한 규칙(표 기반, 속성 테스트), 역할 정규화, 마지막 관리자, 초대 상태, 개정 규칙, 입력 변경 항목, 완전성, 승인 예산 상태 전이와 스냅숏, 전망 비교(비교 가능성, 비교 종류, 차이와 증감률, 기준 0), 공개 링크 규칙, 사용량 한도 |
| Unit(Application) | Vitest(node), 가짜 포트 | 90% 이상 | 유스케이스 54개의 권한별 결과, 규칙 위반, 감사 기록의 동작과 요청 ID, 멱등 처리, 공통 서비스, 개정본 입력 해시, 서버 계산 서비스 |
| Integration(DB) | Vitest 프로젝트 `db`, PGlite | 80% 이상 | 마이그레이션 적용, 제약과 트리거, 복합 외래키, 저장소 어댑터, `DrizzleUnitOfWork`의 롤백, 오류 변환, 기준정보의 JSON과 DB 결과 동일성 |
| Integration(HTTP) | Vitest 프로젝트 `db`, Route Handler 조립 함수 | 70% 이상 | 공통 처리(요청 ID, 출처, 형식, 크기, 멱등 키), 상태 코드와 오류 본문, 캐시 머리글, 가짜 행위자와 PGlite를 사용한 엔드포인트별 성공과 실패 |
| Integration(Auth) | Vitest 프로젝트 `db`, `vi.mock('@clerk/nextjs/server')`, `standardwebhooks` | 80% 이상 | Clerk 행위자 어댑터, 신원 공급자 어댑터, 웹훅 서명 확인과 중복 처리 |
| Unit(Presentation) | Vitest(jsdom), Testing Library | 70% 이상 | 새 화면과 대화상자의 상태, 문구, 키보드 동작, 비활성화 이유 |
| E2E(공개) | Playwright `playwright.config.ts` | 2A 전체 유지 | 2A E2E 전체(184개 이상)와 미설정 모드(플랫폼 API 503, 계정 영역 없음) |
| E2E(플랫폼) | Playwright `playwright.platform.config.ts`, `@clerk/testing` | 흐름 FL1~FL12(FL13은 통합 테스트, FL14와 FL15는 운영 확인) | 로그인, 역할별 허용과 거부, 다른 조직 차단, 저장과 충돌, 승인, 공유, 가져오기, 새 화면의 배치 |

### Vitest 구성

기존 프로젝트 `node`와 `dom`에 프로젝트 `db`를 추가한다. `db` 프로젝트는 `test/integration/db/**`, `test/integration/http/**`, `test/integration/auth/**`를 포함하고, 기존 `node` 프로젝트의 대상에서는 3개 폴더를 제외해 같은 테스트를 두 번 실행하지 않는다. 또한 `db` 프로젝트는 환경은 `node`, 준비 시간 제한은 60초, 테스트 시간 제한은 20초다. PGlite 인스턴스의 첫 생성이 1.8~4.9초 걸리므로(조사 결과), 테스트 파일마다 `beforeAll`에서 템플릿 DB를 한 번 만들고, 마이그레이션을 적용한 뒤, 테스트마다 `clone()`으로 같은 상태의 DB를 사용한다. 또한 `db` 프로젝트는 동시에 실행하는 파일 수를 CPU 코어 수의 절반으로 제한해, 부하로 인한 시간 초과를 방지한다.

| 도구 | 위치 | 내용 |
|------|------|------|
| `createTestDatabase()` | `test/support/db.ts` | PGlite 템플릿 생성, 마이그레이션 적용, `clone()`, `close()` |
| `seedOrganization()` | `test/support/db-seed.ts` | 조직, 사용자, 구성원 자격, 프로젝트, 시나리오, 개정본, 실행을 한 번에 만드는 도구. 테스트가 필요한 상태만 지정한다 |
| `testActor()` | `test/support/platform.ts` | 역할 조합별 가짜 행위자 |
| `FakeUnitOfWork`와 가짜 저장소 | `test/support/platform-fakes.ts` | 유스케이스 단위 테스트용 메모리 구현. 트랜잭션 실패 시 변경을 취소한다 |
| `callRoute()` | `test/support/http.ts` | Route Handler 조립 함수에 `Request`와 경로 인자(Next.js 16과 같이 `params`는 Promise)를 전달하고, 상태, 머리글, 본문을 반환한다 |

Vitest의 `node`와 `db` 프로젝트는 `server-only`를 빈 모듈로 대체하는 별칭(`resolve.alias`)을 사용한다. `server-only` 패키지는 Next.js 서버 번들에서만 빈 모듈로 해석되고, Vitest와 tsx에서는 예외를 발생시키기 때문이다. Route Handler는 조립 함수(`createProjectRoutes(container)`)가 핸들러를 만들고, `route.ts` 파일은 실제 서버 구성 루트로 조립한 핸들러를 내보낸다. 따라서 HTTP 통합 테스트는 PGlite와 가짜 행위자로 조립한 핸들러를 실행하고, 실제 `route.ts` 파일은 플랫폼 E2E로 확인한다.

### 고정값 테스트

| 테스트 | 내용 | 실패 시 조치 |
|--------|------|--------------|
| 기본 시나리오의 계산 키 | 전사 도입 계획 `run-963ec1fc0fe0b51f`, 업무 단위 견적 `run-6e7d3adef896d0c2`(엔진 1.1.0) | 계산 결과가 바뀌는 변경이면, `ENGINE_VERSION`을 올리고, 기대값을 갱신한다 |
| 합성 시나리오 5개의 결과 해시 | 원화 표시와 기간별 예산, 미산정 포함, 좌석형 선택, GPU 공유 비용 배분, 실험 설정 포함 | 같은 조치 |
| 번들 기준정보의 내용 해시 | `2026-06-workbook` 릴리스와 모델 목록의 내용 해시 | 기준정보를 바꾸면, 새 릴리스 ID를 부여한다(같은 ID의 내용 변경 금지) |
| 서버와 브라우저의 계산 동일성 | 같은 입력을 JSON 기준정보 저장소(브라우저 구성)와 DB 기준정보 저장소(서버 구성)로 계산해 계산 키, 결과 문서, 결과 해시가 같은지 확인 | 기준정보 적재나 변환의 결함을 수정한다 |
| 공유 링크의 이전 형식 | 스키마 버전 1, 2, 3의 공유 링크 문자열 고정값이 계속 열린다 | 형식 변환 결함을 수정한다 |

### 플랫폼 E2E

플랫폼 E2E는 별도 설정 파일(`playwright.platform.config.ts`, `testDir: 'test/e2e/platform'`, 포트 3200, 주소 `http://localhost:3200`)로 실행하고, 공개 설정(`playwright.config.ts`)에는 `testIgnore: ['platform/**']`를 추가한다. 플랫폼 설정은 `process.loadEnvFile('.env.platform.local')`로 변수를 불러온다. `webServer`는 2개이며, 먼저 PGlite 소켓 서버(`scripts/db-local.ts --memory --port 5434`, 로컬 개발 DB의 포트 5433과 분리, `maxConnections: 2`, 마이그레이션과 기준정보 적재, 준비 확인은 `port`)를 시작하고, 다음으로 `pnpm build && pnpm start`를 `DATABASE_URL`, `DATABASE_POOL_MAX=1`, Clerk 개발 인스턴스 키, `NEXT_DIST_DIR=.next-platform`(공개 E2E의 빌드 결과와 분리)과 함께 시작한다. 두 `webServer`는 `reuseExistingServer: false`로 실행해 개발 서버와 개발 DB를 재사용하지 않고, 공개 설정과 플랫폼 설정은 동시에 실행하지 않는다. Clerk 키나 고정 사용자 이메일이 없으면, 설정 파일이 실행을 중단하고, 누락된 변수 이름을 출력한다. 따라서 단계 4 이후의 품질 기준에서 플랫폼 E2E는 건너뛸 수 없다.

| 항목 | 내용 |
|------|------|
| 고정 사용자 | 사용자가 Clerk 개발 인스턴스에 만든 5명(`+clerk_test` 주소, 프로덕션과 같은 인스턴스이므로, 사용자 100명 한도에 포함): 조직 A의 관리자, 편집자, 예산 승인자, 조회자, 조직 B의 편집자. 인증 코드는 Clerk 시험 규칙에 따라 `424242`다 |
| 준비 프로젝트 | `clerk-setup` 프로젝트가 `clerkSetup()`으로 시험 토큰을 받는다. 다음으로 `setup` 프로젝트가 Clerk Backend API로 고정 사용자 5명의 ID를 조회한 뒤(읽기 전용), DB에 조직 A와 B, 구성원 자격을 만든다. 또한 사용자마다 `clerk.signIn()`으로 로그인해 저장 상태를 `playwright/.clerk/<역할>.json`(커밋 제외)에 저장한다 |
| 테스트마다 | `setupClerkTestingToken({ page })`를 호출해 Clerk의 자동화 차단을 통과하고, 역할별 저장 상태로 시작한다 |
| 첫 로그인 흐름 | Playwright 프로젝트는 `clerk-setup`, `first-login`, `setup`, 기능 테스트의 순서로 실행한다. 먼저 `first-login`은 새 메모리 DB에서 조직 A의 조회자로 로그인해 FL2의 개인 조직 생성을 확인한다. 다음으로 `setup`은 조회자의 기존 사용자 행을 그대로 사용해 조직과 구성원 자격을 만든다. 감사 기록 트리거가 DELETE와 TRUNCATE를 거부하므로, DB를 비우는 대신 실행마다 소켓 서버를 새로 시작한다 |
| 다른 조직 차단 | 조직 B의 편집자가 조직 A의 ID(조직, 프로젝트, 시나리오, 개정본, 실행, 승인 예산, 공개 링크, 초대)로 대상 엔드포인트(B2~B8, B12, D1~D17, E1~E5, F1~F5, G1~G4, H1)를 요청해 404를 확인하고, 초대 수락과 거절(B10, B11)은 403 `INVITATION_EMAIL_MISMATCH`를 확인한다. 또한 화면 경로(`/projects/<A의 ID>` 등)가 '대상을 찾을 수 없다'를 표시하는지 확인한다 |
| 역할별 허용과 거부 | 역할 4개와 동작 표의 조합을 표 기반 E2E로 확인한다. 예를 들어 조회자의 저장은 403, 편집자의 승인은 403, 예산 승인자의 저장은 403이고, 관리자의 저장과 승인은 허용한다 |
| 키보드 | 승인, 철회, 역할 변경, 초대, 공개 링크 발급과 폐기, 가져오기, 저장과 충돌 처리를 키보드만으로 수행한다 |
| 배치 | 새 화면마다 1920×1080, 2560×1440, 1440×900, 1536×864에서 가로 넘침 0px, 주요 영역의 배치(2열 비율, 표의 열 잘림 없음), 390×844의 가로 넘침 0px를 확인한다 |
| 동시성 | 편집자 2명의 브라우저 문맥이 같은 개정본을 열고 차례로 저장해 두 번째 저장의 충돌 창을 확인한다. 동시 요청의 확인은 프로덕션 배포 확인 절차에서 수행한다 |

### 변이 확인

단계마다 핵심 보호 장치를 제거한 변이를 작업 트리의 복사본에 하나씩 적용하고, 테스트가 변이를 검출하는지 확인한다. 검출하지 못한 변이는 테스트를 추가해 검출한 뒤 단계를 마친다. 결과(변이 이름, 검출한 테스트 수)는 Notes에 기록한다.

| 단계 | 변이 예시 |
|------|-----------|
| 1 | 설정 해석이 오류 메시지에 값을 포함한다, `PLATFORM_REQUIRED` 확인을 제거한다, 마이그레이션 순서 테스트의 비교를 제거한다, 계층 규칙에서 DB 패키지 제한을 제거한다 |
| 2 | 적재 스크립트가 기존 릴리스를 다른 내용 해시로 교체한다, DB 저장소가 캐시 키로 릴리스 ID만 사용한다, 기준정보 API의 캐시 머리글을 `no-store`로 바꾼다 |
| 3 | `authorize`가 조직 ID를 확인하지 않는다, 관리자 역할에 catalog 권한을 추가한다, 마지막 관리자 확인을 제거한다, 감사 기록을 트랜잭션 밖에서 추가한다, 감사 트리거를 제거한다, 멱등 키의 요청 해시 비교를 제거한다, 초대 수락의 이메일 비교를 제거한다 |
| 4 | 행위자 어댑터가 제거된 구성원 자격을 포함한다, 웹훅의 `svix-id` 중복 확인을 제거한다, 출처 확인을 제거한다, 로그인 뒤 이동 주소 확인을 제거한다 |
| 5 | 예상 개정 ID 확인을 제거한다, 저장소 조회에서 조직 조건을 제거한다, 복합 외래키를 단일 외래키로 바꾼다, 결과 해시에 시나리오 입력을 포함한다, 사용량 한도 확인을 제거한다, 이동 막대 링크에 `?s=`를 유지한다 |
| 6 | 미산정 실행의 승인을 허용한다, 예상 이전 승인 예산 확인을 제거한다, 기준 금액 0의 증감률을 계산한다, 조건이 다른 비교를 `price_refresh`로 표시한다, 스냅숏을 실행에서 다시 읽는다 |
| 7 | 공개 응답에 조직 이름을 포함한다, 폐기한 링크를 조회한다, 토큰 원문을 저장한다, 가져오기의 중복 확인을 제거한다, 로그에 `X-Share-Token`을 기록한다 |

### 성능 기준

| 항목 | 기준 | 측정 방법 |
|------|------|-----------|
| 조회 화면 6개 | 정적 렌더링(○) 유지, 방문자의 `/api/` 요청 0개 | 빌드 결과, E2E의 요청 목록 |
| 조회 화면의 첫 로딩 JavaScript | 2A 대비 증가량을 측정해 기록하고, 60KB(gzip)를 넘으면, 원인을 확인한다 | 빌드 결과의 First Load JS |
| 저장(개정본과 계산 실행) | 프로덕션(`sin1`)의 한국 접속 기준 95번째 백분위수 1.5초 이하(DB 재시작 지연 제외) | 배포 확인 절차에서 20회 요청의 서버 처리 시간(`Server-Timing` 머리글)과 전체 시간 |
| 서버 계산 | 95번째 백분위수 200ms 이하, 5초를 넘으면, 결정 D5에 따라 비동기로 전환 | 실행 기록의 `duration_ms` |
| 목록 조회 | 95번째 백분위수 800ms 이하 | 같은 방법 |
| DB 재시작 뒤 첫 요청 | 오류 없이 3초 이하 | 5분 이상 요청이 없던 뒤 1회 요청 |

### 캡처 검토

`pnpm screens`에 플랫폼 화면과 로그인 상태(저장 상태 파일 사용)를 추가한다. 새 화면(로그인, 내 계정, 조직 설정의 탭 5개, 감사 기록, 프로젝트, 프로젝트 상세, 시나리오와 개정 이력, 저장한 계산 보고서, 승인 예산, 공개 링크 보기, 개인정보 처리 안내)과 문맥 막대의 3가지 상태(방문자, 로그인한 사용자, 저장한 개정본)를 5개 해상도로 캡처하고, 화면마다 빈 상태, 오류 상태, 권한 없음 상태를 1920×1080으로 추가 캡처한다. 검토 결과(가로 넘침, 잘림, 배치 비율, 문구)는 단계의 Notes에 기록한다.

### Quality Gate Commands

```bash
pnpm typecheck                 # tsc --noEmit
pnpm lint                      # eslint(dangerouslySetInnerHTML 금지 규칙 포함)
pnpm format:check              # prettier --check
pnpm lint:arch                 # dependency-cruiser(DB와 Clerk 패키지의 가져오기 위치 포함)
pnpm test:coverage             # vitest 프로젝트 node, dom, db와 v8 커버리지
pnpm build                     # next build(조회 화면 6개의 정적 렌더링 확인)
pnpm test:e2e                  # 공개 E2E(플랫폼 미설정)
pnpm test:e2e:platform         # 플랫폼 E2E(단계 4부터 필수)
pnpm screens                   # 5개 해상도 캡처(화면 변경 단계)
pnpm db:check                  # drizzle-kit check(마이그레이션 기록의 충돌)와 스키마 변경 누락 확인(임시 폴더에서 drizzle-kit generate를 실행해 새 파일이 생기면 실패). 마이그레이션 순서 테스트는 test:coverage에 포함
pnpm check:static              # 조회 화면 6개의 정적 렌더링과 클라이언트 번들의 비밀 변수 이름 확인(단계 4부터)
```

## Implementation Phases

### 단계 구성과 공통 규칙

| 단계 | 제목 | 주요 산출물 | API | 화면 | 예상 시간 |
|:---:|------|-------------|-----|------|-----------|
| 1 | DB 기반과 배포 구성 | 설정 해석, DB 연결, 마이그레이션 도구, PGlite 테스트 도구, 상태 확인 API, 계층 규칙, `vercel.json`, 로컬 품질 검사 | A1 | 없음 | 10~14시간 |
| 2 | 기준정보 DB 저장소와 조회 API | 기준정보 테이블, 적재, DB 저장소, 계산 동일성 테스트 | A2~A4 | 없음 | 6~9시간 |
| 3 | 권한 모델, 조직과 초대, 감사 기록, API 공통 처리 | 권한 도메인, 조직 유스케이스, 감사 기록, 멱등 처리, 변경 요청 공통 처리 | B1~B12, C1, C2 | 없음 | 14~18시간 |
| 4 | Clerk 로그인, 계정과 조직 관리 화면 | Clerk 어댑터, `proxy.ts`, 로그인, 웹훅, 내 계정, 조직 설정, 감사 기록, 개인정보 처리 안내(1차) | C3 | 로그인, 내 계정, 조직 설정, 감사 기록, 개인정보 처리 안내, 문맥 막대 계정 영역 | 16~22시간 |
| 5 | 프로젝트, 시나리오, 개정본, 계산 실행 | 프로젝트와 개정본 테이블, 서버 계산, 저장 흐름, 2A 넘김 항목 9건 | D1~D17, E1~E5 | 프로젝트, 프로젝트 상세, 시나리오와 개정 이력, 저장한 계산 보고서, 문맥 막대 저장 흐름 | 24~32시간 |
| 6 | 승인 예산, 전망 비교, 실험 시나리오 | 승인 예산 테이블, 승인과 철회, 비교, 실험 시나리오, 2A 넘김 항목 2건 | F1~F5 | 승인 예산, 개정 이력의 승인 동작, 실험 화면의 저장 버튼 | 14~18시간 |
| 7 | 공개 링크, 가져오기, 보안과 운영 | 공개 링크, 가져오기, 공유 링크 저장, 보안 머리글, 백업과 복원 시험, 운영 문서, 최종 확인 | G1~G6, H1 | 공개 링크 보기, 링크 관리, 가져오기 창, 개인정보 처리 안내(보완) | 16~22시간 |

각 단계는 하위 단계(예를 들어 1-1)로 나누고, 하위 단계마다 RED, GREEN, REFACTOR를 순서대로 수행한다. 하위 단계는 1~4시간 분량이며, 하위 단계를 마칠 때마다 작업 브랜치에 커밋한다(커밋 메시지 형식은 2A와 같이 '(2B-N단계 N-k)'를 포함한다). 또한 단계를 마치면, 품질 기준을 모두 통과한 뒤 사용자 확인을 받아 main에 반영하고, `phase2b-N` 태그를 추가한다. 단계 반영 전 재검토는 2A와 같이 문서, 화면, 근거 관점의 검토를 수행하고, 결함을 수정한 뒤 반영한다.

#### 모든 단계의 공통 품질 기준

단계별 Quality Gate의 첫 항목은 다음 공통 기준의 충족이다. 따라서 단계별 Quality Gate에는 단계마다 추가로 필요한 항목만 기록한다.

- [ ] TDD: 하위 단계마다 RED의 실패 테스트 이름과 수를 기록한 뒤 구현했다
- [ ] 품질 명령(Test Strategy의 Quality Gate Commands)을 모두 통과했다. 단계 4부터 `test:e2e:platform`과 `check:static`을 포함하고, 건너뛴 테스트가 없다
- [ ] 커버리지: 도메인과 애플리케이션 90% 이상, DB 어댑터 80% 이상, HTTP 경로 70% 이상이다
- [ ] Clean Architecture: 도메인은 외부 패키지를 가져오지 않고, 유스케이스는 포트에만 의존하며, DB와 Clerk 패키지는 허용한 어댑터에서만 가져온다(`lint:arch`)
- [ ] Clean Architecture: Route Handler, 저장소 어댑터, 화면 구성 요소에 업무 규칙이 없고, 계층 경계를 넘는 데이터는 DTO다
- [ ] 보안: 비밀 값이 로그, 저장소, 대화, 캡처에 없다. 또한 `pnpm audit --prod`의 high 이상 취약점이 0개이고, 예외는 근거와 함께 Notes에 기록한다
- [ ] 조회 화면 6개가 정적 렌더링(○)이고, 2A E2E 전체(184개 이상)가 플랫폼 설정 없이 통과한다
- [ ] 변이 확인 결과(변이 이름, 검출한 테스트 수)를 Notes에 기록했다
- [ ] 화면을 바꾼 단계는 5개 해상도의 캡처를 검토하고, 가로 넘침 0px과 검토 결과를 기록했다
- [ ] 사용자 확인을 받아 main에 반영했고, 프로덕션 배포에서 `/api/health`의 `commit`이 병합 커밋과 같은지와 단계의 기능을 직접 확인했다

---

### Phase 1: DB 기반과 배포 구성

**Goal**: 환경 설정 해석, DB 연결 모듈, 마이그레이션 도구와 적용 절차, PGlite 통합 테스트 도구, 상태 확인 API, 계층 규칙, 빌드 구성(`sin1`, `db:deploy`)을 구성하고, 프로덕션 배포에서 DB 연결과 함수 지역을 확인한다.
**Status**: Complete (2026-09-27 main 반영과 운영 확인 완료, 2026-09-28 CI 적용 제외 결정과 로컬 품질 기록으로 Quality Gate 확인)
**예상 시간**: 10~14시간
**선행 조건**: 계획 승인, 결정 D12(CI) 확정. Neon 설치는 1-6 전에 사용자가 수행한다.

#### 1-0 계획 문서 갱신

- [x] Task 1.0: 로드맵(`PLAN_phase2-roadmap.md`)의 2B 절에 결정 K21, K25, K27, K29를, 2C 절에 저장형 비교 기록(K28)과 조직 계약 단가를 반영한다. 또한 2A 계획의 넘김 항목 표에 2B 단계 번호를 기록하고, 문서 변경만 포함한 커밋을 만든다

#### 1-1 환경 설정 해석과 미설정 모드

**RED**
- [x] Test 1.1: `test/unit/infrastructure/config/platform-config.test.ts`
  - '환경 변수가 없으면, DB 설정과 인증 설정을 모두 없음으로 해석한다'
  - 'DATABASE_URL만 있으면, DB 설정만 있음으로 해석하고, DATABASE_URL_UNPOOLED는 배포 절차에서만 필수로 확인한다'
  - 'PLATFORM_REQUIRED에 database가 있고, DB 변수가 없으면, 누락된 변수 이름만 포함한 오류를 반환한다'
  - 'PLATFORM_REQUIRED에 알 수 없는 구성 요소가 있으면, 오류를 반환한다'
  - 'DATABASE_URL이 Postgres 주소 형식이 아니면, 오류 메시지에 주소 값을 포함하지 않는다'
  - 'PLATFORM_ADMIN_EMAILS는 앞뒤 공백을 제거하고, 소문자로 바꾼 목록이다'
  - 'DATABASE_POOL_MAX는 1~20의 정수만 허용하고, 없으면, 5다'
  - '빈 문자열인 변수는 없음으로 해석한다'(공개 E2E가 플랫폼 변수를 빈 값으로 지정한다)
  - 'DATABASE_URL의 sslmode=require는 sslmode=verify-full로 바꾸고, 바꾼 주소를 오류와 로그에 포함하지 않는다'
  - 'PLATFORM_REQUIRED에 database가 있고, DATABASE_URL은 있지만, 다른 DB 변수가 잘못되었으면, 잘못된 변수만 오류로 반환한다'(재검토에서 추가)
  - 'PLATFORM_REQUIRED에 auth가 있고, Clerk 변수 2개 중 1개만 있으면, 없는 변수만 오류로 반환한다'(재검토에서 추가)
  - 'DATABASE_URL을 정규화한 뒤 다른 DB 변수에 오류가 있어도, 오류에는 두 주소의 값, 사용자 이름, 비밀번호를 포함하지 않는다'(재검토에서 추가)
  - Expected: 모듈이 없으므로, 모두 실패한다

**GREEN**
- [x] Task 1.2: `src/infrastructure/config/platform-config.ts`에 `parsePlatformConfig(env)`를 구현한다. 인자로 받은 환경 변수 객체만 읽고, `process.env`는 서버 구성 루트에서 전달한다
- [x] Task 1.3: `.env.example`에 변수 이름과 설명을 추가한다(값 없음)

**REFACTOR**
- [x] Task 1.4: 오류 메시지와 주석을 문체 규칙으로 점검하고, 설정 타입을 `PlatformConfig`로 내보낸다

#### 1-2 DB 연결, 오류 변환, PGlite 테스트 도구

**RED**
- [x] Test 1.5: `test/unit/infrastructure/db/client.test.ts`
  - '연결 풀을 유휴 시간 5초, 연결 제한 시간 10초, 설정의 최대 연결 수로 만든다'(풀 생성 함수를 주입해 설정 값을 확인한다)
  - 'DB 설정이 없으면, 연결을 만들지 않고, PLATFORM_NOT_CONFIGURED 오류를 반환한다'
  - '연결 풀의 유휴 연결 오류는 프로세스를 종료하지 않고, DB 오류 코드만 로그 한 줄로 기록한다'(재검토에서 추가)
- [x] Test 1.6: `test/unit/infrastructure/db/errors.test.ts`
  - 'DrizzleQueryError의 cause에서 Postgres 오류 코드를 읽는다'
  - '23505는 제약 이름을 포함한 고유 제약 위반이다'
  - '40P01과 40001은 재시도할 수 있는 충돌이다'
  - 'P0001의 IMMUTABLE_ROW:<테이블> 메시지를 무결성 위반으로 분류하고, 메시지에서 테이블 이름을 추출한다'
  - 'ECONNREFUSED, 57P01, 08006, 53100(저장 용량 초과)은 저장소 사용 불가다'
  - '23503(외래키, 커밋 시점 포함)과 23514(CHECK)는 무결성 위반이다'
  - '로그용 값은 오류 코드, 제약 이름, 테이블 이름만 포함하고, 오류 메시지와 detail을 포함하지 않는다'
  - 'DB 어댑터가 DatabaseOperationError로 감싼 연결 제한 시간 초과와 연결 종료는 코드가 없어도 저장소 사용 불가다'(재검토에서 추가)
  - 'DB에서 발생하지 않은 오류(외부 API 호출의 연결 실패, 애플리케이션 오류 코드, DB 어댑터가 감싸지 않은 연결 종료 문구)는 알 수 없는 오류이고, 코드를 반환하지 않는다'(재검토에서 추가)
- [x] Test 1.7: `test/integration/db/harness.test.ts`
  - 'PGlite 템플릿에 마이그레이션을 적용하고, 복제한 두 DB의 변경은 서로에게 반영되지 않는다'

**GREEN**
- [x] Task 1.8: 의존성 추가(`drizzle-orm`, `pg`, `@vercel/functions`, `server-only`, `drizzle-kit`, `@electric-sql/pglite`, `@electric-sql/pglite-socket`, `@types/pg`, `tsx`)와 특정 버전 고정. 추가 사유와 버전을 Notes에 기록한다
- [x] Task 1.9: `src/infrastructure/db/pool.ts`(`server-only` 없는 연결 풀과 Drizzle 인스턴스 생성 함수, 스크립트와 테스트가 사용), `src/infrastructure/db/client.ts`(`import 'server-only'`, `attachDatabasePool`, 지연 생성 함수 `getDatabase()`)
- [x] Task 1.10: `src/infrastructure/db/errors.ts`(오류 분류 함수)
- [x] Task 1.11: `test/support/db.ts`(`createTestDatabase()`), `vitest.config.mts`에 프로젝트 `db` 추가(환경 `node`, 준비 시간 제한 60초, 동시 실행 파일 수 제한, 대상 `test/integration/db/**`, `test/integration/http/**`, `test/integration/auth/**`). 또한 기존 프로젝트 `node`의 대상에서 `db` 프로젝트의 폴더 3개를 제외해, 같은 테스트를 두 번 실행하지 않고, 두 프로젝트에 `server-only`를 빈 모듈로 대체하는 별칭을 추가한다

**REFACTOR**
- [x] Task 1.12: Proxy 객체로 DB 인스턴스를 감싸지 않고, 일반 함수(`getDatabase()`)로 지연 생성하는지 확인한다

#### 1-3 마이그레이션 도구와 순서 확인

**RED**
- [x] Test 1.13: `test/integration/db/migrations.test.ts`
  - '모든 마이그레이션을 빈 DB에 적용하고, 적용 기록 수가 파일 수와 같다'
  - '마이그레이션 적용을 다시 실행해도, 적용 기록 수와 스키마 객체가 변경되지 않는다'
  - '적용 기록의 해시와 시각은 마이그레이션 파일과 같고, 적용 기록이 파일과 다르면, 대조가 차이를 보고한다'(재검토에서 추가)
- [x] Test 1.14: `test/unit/infrastructure/db/migration-order.test.ts`
  - '파일 이름은 NNNN_snake_case.sql 형식이고, 번호가 0부터 1씩 증가한다'
  - 'journal의 항목 순서와 시각이 파일 번호 순으로 증가한다'
- [x] Test 1.15: `test/integration/db/foundation.test.ts`
  - 'reject_modification()을 연결한 테스트 테이블의 UPDATE와 DELETE는 P0001 IMMUTABLE_ROW:<테이블>로 실패한다'
  - 'reject_truncate()를 연결한 테스트 테이블의 TRUNCATE는 실패한다'

**GREEN**
- [x] Task 1.16: `drizzle.config.ts`(스키마 경로, 출력 폴더 `drizzle/`, 직접 연결 주소)
- [x] Task 1.17: `drizzle/0000_foundation.sql`(`drizzle-kit generate --custom`으로 만든 파일에 트리거 함수 2개 작성)
- [x] Task 1.18: `src/infrastructure/db/migrate.ts`(`drizzle-orm/node-postgres/migrator`와 `drizzle-orm/pglite/migrator`를 같은 폴더로 실행하는 함수)
- [x] Task 1.19: `package.json` 스크립트 `db:generate`, `db:check`(`drizzle-kit check`와 `scripts/db-drift-check.ts`: 임시 폴더에서 `drizzle-kit generate`를 실행해 새 마이그레이션이 생기면 실패), `db:deploy`, `db:local`, `dev:platform`(`node --env-file=.env.platform.local`로 Next.js 개발 서버 실행). 또한 `tsconfig.json`의 `include`에 `scripts/**/*.ts`를 추가해 `pnpm typecheck`가 스크립트를 확인한다

**REFACTOR**
- [x] Task 1.20: 직접 작성한 SQL과 생성한 SQL의 구분 주석 형식을 정하고, 운영 문서 초안(`docs/operations/platform-runbook.md`)에 마이그레이션 규칙(부분 인덱스와 CHECK는 스키마에 선언, 트리거와 지연 확인 외래키만 직접 작성, 직접 작성한 SQL 문 사이의 `--> statement-breakpoint`)을 기록한다

#### 1-4 Route Handler 공통 처리와 상태 확인 API

**RED**
- [x] Test 1.21: `test/unit/infrastructure/http/route.test.ts`
  - '응답에 X-Request-Id와 Cache-Control: no-store를 설정한다'
  - '처리하지 않은 예외는 500 INTERNAL_ERROR이고, 본문에 스택 추적과 SQL을 포함하지 않는다'
  - '플랫폼 설정이 필요한 경로는 설정이 없으면, 503 PLATFORM_NOT_CONFIGURED다'
  - 'DB에서 발생하지 않은 예외(외부 API 호출의 연결 실패, 애플리케이션 오류 코드를 가진 오류)는 코드가 있어도 500 INTERNAL_ERROR이고, 로그에 DB 오류 코드 대신 오류 클래스 이름만 기록한다'(재검토에서 추가)
  - '정적 경로처럼 Next.js가 params를 전달하지 않으면, 처리 함수는 빈 인자 객체를 받는다'(재검토에서 추가)
  - '로그 한 줄은 로그 정책의 허용 항목(메서드, 경로 형식, 상태, 처리 시간, 요청 ID, `x-vercel-id`, 오류 코드, 오류 클래스 이름, DB 오류 코드, 제약 이름, 테이블 이름, 행위자와 조직의 UUID, 판단 사유)만 포함하고, 금지 항목(본문, 머리글, 토큰, 이메일, 시나리오 입력)을 포함하지 않는다'
- [x] Test 1.22: `test/integration/http/health.test.ts`
  - 'DB가 응답하면, status ok와 database ok를 반환한다'
  - 'DB 설정이 없으면, database not_configured를 반환한다'
  - 'DB 연결이 실패하면, 200, status degraded, database unavailable을 반환한다'
  - 'commit은 VERCEL_GIT_COMMIT_SHA의 앞 7자이고, VERCEL_GIT_COMMIT_SHA가 없으면, null이다'

**GREEN**
- [x] Task 1.23: `src/infrastructure/http/route.ts`(`defineRoute` 공통 처리: 요청 ID, 설정 확인, 오류 본문, 머리글, 로그, Next.js 16의 Promise 형식 `params`), `responses.ts`
- [x] Task 1.24: `src/application/platform/ports/database-health.ts`, `src/application/platform/use-cases/health/get-platform-health.ts`(U1), DB 어댑터
- [x] Task 1.25: `src/infrastructure/config/server-container.ts`(첫 버전, `import 'server-only'`), `src/app/api/health/route.ts`

**REFACTOR**
- [x] Task 1.26: 오류 본문 생성과 상태 코드 대응을 표 하나(`platform-errors.ts`)로 통합할 준비를 한다(단계 3에서 확장)

#### 1-5 계층 규칙과 빌드 구성

**RED**
- [x] Test 1.27: `test/unit/infrastructure/db/deploy.test.ts`(배포 절차의 판단 함수 `planDeploy(config, env)`)
  - 'DB 설정이 없고, 필수가 아니면, 건너뛰기를 반환한다'
  - 'database가 필수이고, DB 설정이 없으면, 실패를 반환한다'
  - 'VERCEL_ENV가 없고, --local 인자가 없으면, 실행을 거부한다'
  - '출력 문구는 대상 호스트 이름만 포함하고, 사용자 이름과 비밀번호를 포함하지 않는다'
  - '마이그레이션 SQL 오류, 호스트 이름 조회 실패, 비밀번호 인증 실패는 오류 클래스 이름과 코드만 출력한다'(`describeDeployFailure`, 재검토에서 추가)
  - '적용 기록이 없는 파일, 적용 뒤 바뀐 파일, 파일이 없는 적용 기록을 모두 보고한다'(`checkAppliedMigrations`, 재검토에서 추가)
- [x] Test 1.28: 계층 규칙 변이 확인(작업 트리의 복사본): Application 파일이 `drizzle-orm`을 가져오거나, Presentation 파일이 `@/infrastructure/db/client`를 가져오면, `pnpm lint:arch`가 실패하는지 확인하고, 결과를 Notes에 기록한다

**GREEN**
- [x] Task 1.29: `.dependency-cruiser.cjs`에 규칙 `db-packages-in-db-adapter-only`, `server-container-not-in-client`(경로 기준: `src/presentation/`, `src/app/**/*-client.tsx`, `src/app/platform-services.ts`) 추가(Clerk 규칙은 단계 4, API 클라이언트 규칙은 단계 4). 또한 ESLint 설정에 `react/no-danger`(`dangerouslySetInnerHTML` 금지) 규칙을 오류 수준으로 추가하고, 기존 코드에서 위반이 0건인지 확인한다(보안 S4)
- [x] Task 1.30: `src/infrastructure/db/deploy.ts`(판단 함수), `scripts/db-deploy.ts`(실행 스크립트, 서버 주 버전 출력 포함)
- [x] Task 1.31: `vercel.json`(`buildCommand`, `regions: ["sin1"]`), `.gitignore`에 `.pglite/`, `playwright/.clerk/` 추가
- [x] Task 1.32: `scripts/db-local.ts`(PGlite 소켓 서버, 기본 포트 5433과 `--port` 옵션, `--memory` 또는 `.pglite/dev` 파일 저장, 시작 시 마이그레이션 적용). 기준정보 적재 단계는 단계 2의 Task 2.19에서 추가한다

**REFACTOR**
- [x] Task 1.33: 로컬 개발 절차(`pnpm db:local`, `pnpm dev:platform`)를 운영 문서에 기록하고, `pnpm db:deploy --local`이 `server-only` 없이 실행되는지 확인한다

#### 1-6 Neon 설치와 프로덕션 확인

- [x] Task 1.34(사용자): Neon 설치와 Vercel CLI 설치, 로그인('사용자가 직접 수행하는 작업' 표). 2026-09-27에 완료했다(첫 설치의 지역과 인증 기능 문제로 DB를 다시 생성, 단계 1 기록 참고)
- [x] Task 1.35: `vercel env ls`로 변수 이름만 확인한다. `DATABASE_URL`, `DATABASE_URL_UNPOOLED`가 Production과 Preview에만 있고, Development에 없어야 한다(조사 확인 항목 N2). 값은 출력하지 않는다. 또한 설치 화면의 요금제 문구(N1), 미리보기 브랜치의 복사 방식(N8), 미리보기 배포의 Vercel 배포 보호 상태(S12)를 Notes에 기록하고, 배포 보호가 꺼져 있으면, 사용자에게 적용 여부를 묻는다. 2026-09-27에 사용자의 설정 화면으로 Preview 브랜치 생성과 배포 전 리소스 확인을 확인했다. 사용자는 미리보기 공개 유지와 Production 브랜치 생성 설정 유지를 선택했다. 실제 미리보기 배포의 DB 호스트 분리는 작업 브랜치 push 승인을 받은 뒤 확인한다
- [x] Task 1.36(사용자): Vercel 환경 변수 `PLATFORM_REQUIRED=database`를 Production과 Preview에 추가한다. 2026-09-27에 사용자 허락을 받아 Claude가 CLI로 추가했다
- [x] Task 1.37: 사용자 확인을 받아 단계 1을 main에 반영하고, `phase2b-1` 태그를 추가한다. 빌드 로그에서 마이그레이션 적용, Postgres 주 버전(18 목표, 조사 확인 항목 N4), 연결 풀 호스트의 `-pooler` 포함(조사 확인 항목 N5)을 확인한다. 2026-09-27에 완료했다(c59c7c5, 태그 `phase2b-1`, N4는 18, N5는 `-pooler` 포함)
- [x] Task 1.38: 프로덕션에서 `/api/health`가 `database: ok`를 반환하고, 응답 머리글 `x-vercel-id`의 함수 지역이 `sin1`인지 확인한다. 조회 화면 6개가 이전과 같은 정적 응답인지 확인한다. 2026-09-27에 완료했다

#### 1-7 로컬 품질 검사와 2A 넘김 항목(화면 rev8 C3)

2026-09-28 사용자 결정에 따라 GitHub CI를 적용하지 않는다. 로컬 품질 명령을 유지하고, 화면 rev8 C3의 Ubuntu 24.04 확인 결과를 Notes에 기록한다. GitHub Actions 실행 환경의 확인은 적용 대상에서 제외한다.

- Task 1.39(적용 제외): GitHub CI의 첫 실행 통과는 2026-09-28 사용자 결정으로 적용 대상에서 제외한다. 원격 CI를 비활성화했고, `.github/workflows/ci.yml`을 작업 브랜치에서 제거해 다음 main 반영에 포함한다. 기존 실행 2건은 결제 문제로 시작되지 않았으며, 통과한 것으로 기록하지 않는다
- [x] Task 1.40: Linux 실행 환경에서 스크롤 막대 E2E를 실행하고, 조건 표 영역의 여유(Windows 글꼴 측정값 기준)를 확인한다(화면 rev8 C3). 실패하면, 원인(글꼴 폭 차이)을 측정해 기준을 조정하고, 조정 근거를 Notes에 기록한다. 2026-09-27에 Ubuntu 24.04에서 처음 실행한 테스트 2개가 실패했고, CSS 수정 뒤 2개와 공개 E2E 전체 184개가 통과했다. GitHub Actions에서의 재확인은 결정 D12에 따라 적용 대상에서 제외한다

#### Quality Gate

- [x] 공통 품질 기준을 모두 충족했다(단계 1은 `test:e2e:platform`과 캡처 검토를 제외한다). 2026-09-28의 5-3 품질 기록과 단계 1 운영 확인 기록을 근거로 확인했고, CI 적용 제외 변경의 형식 검사도 통과했다
- [x] 품질 명령에 `db:check`를 추가했고, 로컬에서 통과했다. GitHub CI는 결정 D12에 따라 적용 대상에서 제외한다
- [x] Clean Architecture: DB 패키지는 `src/infrastructure/db/`에서만 가져온다
- [x] 마이그레이션 0000을 PGlite와 프로덕션 DB에 적용하고, 결과를 기록했다
- [x] 프로덕션 상태 확인과 함수 지역(`sin1`)을 확인했다

**완료 조건**: 프로덕션의 `/api/health`가 `database: ok`이고, 공개 화면이 2A와 같으며, `pnpm test:coverage`가 PGlite 통합 테스트를 포함해 통과한다.

---

### Phase 2: 기준정보 DB 저장소와 조회 API

**Goal**: 번들 기준정보를 DB에 적재하고, 2A 포트를 구현한 DB 기준정보 저장소가 JSON 저장소와 같은 결과를 반환함을 테스트로 확인한다. 또한 모듈 설계서 M01의 기준정보 조회 API 3개를 제공한다.
**Status**: In Progress (2026-09-28, 로컬 작업 완료, 운영 반영 대기)
**예상 시간**: 6~9시간
**선행 조건**: 단계 1 완료

#### 2-1 기준정보 스키마(마이그레이션 0001)

**RED**
- [x] Test 2.1: `test/integration/db/reference-schema.test.ts`
  - '기본 릴리스 표시는 1개 행에만 허용한다'
  - 'scope가 organization이면 organization_id가 필요하고, public이면 organization_id가 없어야 한다'
  - '내용 해시는 16진수 64자 형식만 허용한다'
  - '모델 목록은 존재하는 릴리스만 참조한다'

**GREEN**
- [x] Task 2.2: `src/infrastructure/db/schema/reference.ts`, `drizzle/0001_reference_data.sql`(생성, 부분 인덱스는 스키마에 선언)

**REFACTOR**
- [x] Task 2.3: 스키마 파일의 열 주석을 데이터 모델 절과 대조한다

#### 2-2 내용 해시와 적재 유스케이스

**RED**
- [x] Test 2.4: `test/unit/application/platform/catalog/load-reference-release.test.ts`(U6, 가짜 저장소)
  - '없는 릴리스를 추가하고, added를 반환한다'
  - '같은 내용 해시이면, unchanged를 반환하고, 쓰지 않는다'
  - '다른 내용 해시이면, REFERENCE_DATA_CONFLICT로 중단하고, 아무것도 바꾸지 않는다'
  - '2A 스키마 검증에 실패하면, REFERENCE_DATA_INVALID를 반환한다'
  - '기본 릴리스 표시를 지정한 릴리스 1개로 옮긴다'
- [x] Test 2.5: `test/unit/infrastructure/reference-data/release-content-hash.test.ts`
  - '번들 릴리스 2026-06-workbook과 모델 목록의 내용 해시는 고정값과 같다'(고정값은 첫 실행 결과를 기록하고, 이후 변경을 차단한다)

**GREEN**
- [x] Task 2.6: `src/application/platform/catalog/content-hash.ts`(`canonicalJson`과 `Hasher` 사용), `ReferenceReleaseStore` 포트, `ReferenceReleaseParser` 포트와 인프라 어댑터(`src/infrastructure/parsers/reference-release-parser.ts`, 2A 기준정보 스키마 사용), U6
- [x] Task 2.7: `src/infrastructure/db/repositories/reference-release-store.ts`

**REFACTOR**
- [x] Task 2.8: 번들 JSON 수정 시 새 릴리스 ID를 부여하는 규칙을 운영 문서와 고정값 테스트의 주석에 기록한다

#### 2-3 DB 기준정보 저장소와 계산 동일성

**RED**
- [x] Test 2.9: `test/integration/db/db-reference-data-repository.test.ts`
  - 'DB 저장소의 getRelease 결과는 JSON 저장소의 결과와 깊은 비교로 같다'
  - 'listReleases와 getDefaultReleaseId가 JSON 저장소와 같다'
  - '없는 릴리스는 RELEASE_NOT_FOUND 오류다'
  - '같은 내용 해시의 두 번째 조회는 원문을 다시 변환하지 않는다'
- [x] Test 2.10: `test/integration/db/calculation-parity.test.ts`
  - '기본 시나리오 2개와 합성 시나리오 5개를 JSON 저장소와 DB 저장소로 계산하면, 계산 키, JSON 내보내기 문서, 결과 해시가 같다'
- [x] Test 2.11: `test/integration/db/db-model-catalog-repository.test.ts`
  - 'DB 모델 목록은 JSON 모델 목록과 깊은 비교로 같다'

**GREEN**
- [x] Task 2.12: `src/infrastructure/db/repositories/db-reference-data-repository.ts`, `db-model-catalog-repository.ts`(내용 해시별 메모리 보관)
- [x] Task 2.13: `test/support/scenarios.ts`에 합성 시나리오 5개(원화 표시와 기간별 예산, 미산정 포함, 좌석형 선택, GPU 공유 비용 배분, 실험 설정 포함)를 추가한다

**REFACTOR**
- [x] Task 2.14: 서버 구성 루트에서 기준정보 저장소를 선택하는 부분을 함수 하나로 정리한다

#### 2-4 기준정보 조회 API

**RED**
- [x] Test 2.15: `test/integration/http/catalog.test.ts`
  - 'A2는 기본 릴리스의 요약과 내용 해시를 반환하고, 공개 캐시 머리글을 설정한다'
  - 'A3은 릴리스 요약을 반환하고, 없는 릴리스는 404 RELEASE_NOT_FOUND다'
  - 'A4는 2A 모델 목록 DTO와 같은 구조를 반환한다'
  - '플랫폼 설정이 없으면, 503 PLATFORM_NOT_CONFIGURED다'

**GREEN**
- [x] Task 2.16: U7, U8, U9의 서버 구성과 경로 `src/app/api/catalog/current/route.ts`, `src/app/api/catalog/releases/[releaseId]/route.ts`, `src/app/api/catalog/models/route.ts`

**REFACTOR**
- [x] Task 2.17: 기준정보 DTO 매퍼를 `src/application/platform/dtos/catalog.ts`로 정리한다

#### 2-5 배포 적재와 확인

**RED**
- [x] Test 2.18: `test/integration/db/deploy-run.test.ts`
  - '빈 DB에 배포 절차를 실행하면, 마이그레이션과 기준정보 적재를 완료한다'
  - '배포 절차를 두 번 실행하면, 두 번째는 변경이 없다'
  - '같은 릴리스 ID에 다른 내용이 있으면, 배포 절차가 실패 종료 코드를 반환한다'

**GREEN**
- [x] Task 2.19: `scripts/db-deploy.ts`와 `scripts/db-local.ts`에 적재 단계를 추가한다
- [ ] Task 2.20: 사용자 확인을 받아 단계 2를 main에 반영하고, `phase2b-2` 태그를 추가한다. 프로덕션의 A2 응답의 내용 해시가 고정값과 같은지 확인한다

#### Quality Gate

- [ ] 공통 품질 기준을 모두 충족했다(`test:e2e:platform`과 캡처 검토 제외)
- [x] JSON 저장소와 DB 저장소의 계산 동일성 테스트가 통과했다
- [x] 마이그레이션 0001을 기존 데이터가 있는 PGlite DB와 프로덕션 DB에 적용하고, 결과를 기록했다
- [x] 변이 확인(적재 덮어쓰기, 캐시 키, 캐시 머리글)을 기록했다
- [x] 조회 화면 6개가 번들 JSON을 계속 사용한다(빌드 결과와 E2E)

**완료 조건**: 프로덕션 DB에 `2026-06-workbook`이 고정한 내용 해시로 적재되고, A2~A4가 동작한다.

---

### Phase 3: 권한 모델, 조직과 초대, 감사 기록, API 공통 처리

**Goal**: 역할과 권한의 도메인 규칙, 조직·구성원·초대 유스케이스, 추가만 가능한 감사 기록, 멱등 처리, 변경 요청의 공통 처리를 구현하고, 가짜 행위자로 조직 API를 통합 시험한다. Clerk 연결은 단계 4에서 수행하므로, 프로덕션의 인증 API는 단계 3 동안 503을 반환한다.
**Status**: In Progress (2026-09-28, 로컬 작업 완료, 단계 2와 3 운영 반영 대기)
**예상 시간**: 14~18시간
**선행 조건**: 단계 2 완료

#### 3-1 권한 도메인

**RED**
- [x] Test 3.1: `test/unit/domain/platform/access/authorize.test.ts`
  - 역할 6개 × 권한 6개 × 범위 2종의 표 기반 테스트(도메인 모델의 역할과 권한 표와 같은 기대값)
  - '익명 행위자는 unauthenticated다'
  - '다른 조직의 구성원 자격은 not_member다'
  - '제거된 구성원 자격은 권한을 주지 않는다'(행위자에 활성 자격만 포함되는지 확인)
- [x] Test 3.2: `test/unit/domain/platform/access/authorize.property.test.ts`(fast-check)
  - '조직 역할의 어떤 조합도 catalog.edit와 catalog.publish를 주지 않는다'
  - '플랫폼 역할의 어떤 조합도 조직 권한을 주지 않는다'
  - '권한 판단은 구성원 자격의 순서와 무관하다'
- [x] Test 3.3: `test/unit/domain/platform/access/required-permission.test.ts`
  - '동작별 필요 권한 표의 모든 동작에 권한이 정의되어 있고, 표와 같다'

**GREEN**
- [x] Task 3.4: `src/domain/platform/access/roles.ts`, `permissions.ts`, `authorize.ts`, `required-permission.ts`

**REFACTOR**
- [x] Task 3.5: 역할과 권한 표를 상수 하나에서 만들고, 표 기반 테스트가 같은 상수를 사용하지 않도록(기대값을 테스트에 직접 기록) 분리한다

#### 3-2 조직, 구성원, 초대 도메인

**RED**
- [x] Test 3.6: `test/unit/domain/platform/organizations/membership.test.ts`
  - '조회자와 다른 역할을 함께 지정하면, 조회자를 제외한다'
  - '관리자와 다른 역할을 함께 지정하면, 관리자만 남긴다'
  - '역할을 표의 순서로 정렬하고, 중복을 제거한다'
  - '빈 역할 목록은 거부한다'
- [x] Test 3.7: `test/unit/domain/platform/organizations/last-admin.test.ts`
  - '유일한 관리자의 관리자 역할 제거, 제거, 탈퇴를 거부한다'
  - '관리자가 2명이면, 1명의 변경을 허용한다'
  - 속성 테스트: '허용된 변경을 어떤 순서로 적용해도 활성 관리자가 1명 이상 남는다'
  - '삭제된 계정으로 관리자가 없어지면, 가입 시각이 가장 이른 활성 구성원을 선택한다'
- [x] Test 3.8: `test/unit/domain/platform/organizations/invitation.test.ts`
  - '생성 시각 + 7일이 지나면, 만료다'
  - '이메일은 앞뒤 공백 제거와 소문자로 비교한다'
  - '+ 뒤의 하위 주소는 제거하지 않는다(a+clerk_test@example.com과 a@example.com은 다른 이메일이다)'
  - '대기 중인 초대만 수락, 거절, 취소할 수 있다'
- [x] Test 3.9: `test/unit/domain/platform/organizations/organization.test.ts`, `test/unit/domain/platform/audit/audit-action.test.ts`
  - '이름은 앞뒤 공백을 제거한 1~80자다'
  - '개인 조직에 초대를 만들면, 팀 조직으로 바뀐다'
  - '감사 동작 목록은 도메인 모델의 감사 동작 표와 같고, 동작마다 대상 종류와 details 항목이 정의되어 있다'

**GREEN**
- [x] Task 3.10: `src/domain/platform/organizations/*.ts`, `src/domain/platform/audit/audit-action.ts`, `audit-event.ts`

**REFACTOR**
- [x] Task 3.11: 도메인 오류 이름을 `platform-error.ts`의 코드 목록과 맞춘다

#### 3-3 애플리케이션 공통(오류, 접근 확인, 멱등 처리, 감사 기록)

**RED**
- [x] Test 3.12: `test/unit/application/platform/platform-errors.test.ts`
  - '오류 코드 표의 모든 코드가 HTTP 상태와 재시도 가능 여부를 가진다'(API 명세의 표와 같은 기대값)
  - '2A의 FieldIssue 목록을 fieldErrors로 변환한다'
- [x] Test 3.13: `test/unit/application/platform/access-guard.test.ts`
  - '대상이 없거나 다른 조직이면, NOT_FOUND, 같은 조직에서 권한이 없으면, FORBIDDEN, 익명이면, UNAUTHENTICATED'
  - '판단 사유를 로그용 값으로 반환한다'
- [x] Test 3.14: `test/unit/application/platform/idempotency.test.ts`
  - '같은 키와 같은 요청은 저장한 응답을 반환하고, 유스케이스를 다시 실행하지 않는다'
  - '같은 키와 다른 요청은 IDEMPOTENCY_KEY_REUSED다'
  - '처리 중인 키는 IDEMPOTENCY_KEY_IN_PROGRESS다'
  - '4xx 결과는 저장하고, 5xx와 예외는 처리 중 기록을 삭제한다'
  - '24시간이 지난 키는 새 요청으로 처리한다'
  - '6분 넘게 남은 처리 중 기록은 같은 키의 재시도가 이어받고, 6분 이내의 처리 중 기록은 IDEMPOTENCY_KEY_IN_PROGRESS다'
  - '요청 해시는 본문의 키 순서와 무관하다'
- [x] Test 3.15: `test/unit/application/platform/audit-recorder.test.ts`
  - '감사 기록에 행위자, 요청 ID, 시각을 채운다'
  - 'details에 이메일 형식의 값이 있으면, 오류다'(개인정보 복사 방지)

**GREEN**
- [x] Task 3.16: `src/application/platform/ports/*.ts`(포트 정의), `platform-errors.ts`, `access-guard.ts`, `idempotency.ts`, `audit-recorder.ts`, `request-context.ts`
- [x] Task 3.17: `test/support/platform-fakes.ts`(가짜 `UnitOfWork`와 저장소)

**REFACTOR**
- [x] Task 3.18: 2A `ApplicationErrorCode`와 플랫폼 오류 코드의 관계(재사용하는 코드 `INVALID_SCENARIO`, `SCENARIO_NAME_TAKEN`, `STORAGE_UNAVAILABLE`, `RELEASE_NOT_FOUND`)를 주석으로 기록한다

#### 3-4 스키마(마이그레이션 0002)와 저장소 어댑터

**RED**
- [x] Test 3.19: `test/integration/db/identity-schema.test.ts`
  - '역할 배열은 4개 역할의 부분 집합이고, 1개 이상이다'
  - '같은 조직과 이메일의 대기 중인 초대는 1개만 허용한다'
  - '삭제된 사용자는 이메일과 이름이 없어야 한다'
  - '감사 기록의 UPDATE, DELETE, TRUNCATE는 P0001로 실패한다'
  - '감사 기록의 행위자 종류와 행위자 열의 조합을 확인한다'
  - '조직 사용량 행의 개정본 수와 저장 용량은 0 이상이다'
- [x] Test 3.20: `test/integration/db/repositories/*.test.ts`(사용자, 조직, 구성원 자격, 초대, 플랫폼 역할, 감사 기록, 멱등 키, 조직 사용량)
  - 조직 범위 조회는 다른 조직의 행을 반환하지 않는다
  - 감사 기록 목록은 기간, 동작 묶음, 행위자 조건과 커서를 적용한다
  - 멱등 키 기록은 기본키 충돌을 처리 중 상태로 반환한다
- [x] Test 3.21: `test/integration/db/unit-of-work.test.ts`
  - '트랜잭션 안의 예외는 업무 변경과 감사 기록을 함께 취소한다'
  - '잠금 조회 함수를 트랜잭션 밖에서 호출하면, 오류다'

**GREEN**
- [x] Task 3.22: `src/infrastructure/db/schema/identity.ts`, `audit.ts`, `idempotency.ts`, `usage.ts`, `drizzle/0002_identity_and_audit.sql`(트리거 연결 추가, `organization_usage` 포함)
- [x] Task 3.23: `src/infrastructure/db/repositories/*.ts`, `unit-of-work.ts`

**REFACTOR**
- [x] Task 3.24: 저장소의 행과 도메인 객체의 변환(매퍼)을 저장소마다 한 함수로 정리한다

#### 3-5 계정과 조직 유스케이스

**RED**
- [x] Test 3.25: `test/unit/application/platform/use-cases/identity/*.test.ts`(U2, U3, 가짜 신원 공급자)
  - '첫 요청은 사용자, 개인 조직, 관리자 역할, 조직 사용량 행, organization.created 감사 기록을 만든다'
  - '동시에 생성하다 고유 제약이 충돌하면, 기존 사용자를 반환한다'
  - '프로필은 24시간이 지난 경우에만 갱신한다'
  - 'PLATFORM_ADMIN_EMAILS의 이메일이면, 플랫폼 관리자 역할을 부여하고, 목록에서 제외되면, environment 출처의 역할을 회수한다'
  - '확인된 이메일이 없으면, 플랫폼 관리자 역할을 부여하지 않는다'
- [x] Test 3.26: `test/unit/application/platform/use-cases/organizations/*.test.ts`(U10~U21)
  - 유스케이스마다 권한별 결과(허용, NOT_FOUND, FORBIDDEN, UNAUTHENTICATED), 규칙 위반 코드, 감사 동작과 details
  - '초대 수락은 신원 공급자에서 다시 조회한 이메일로 비교한다'
  - '제거된 구성원 자격이 있는 사용자의 초대 수락은 자격을 다시 활성화한다'
  - 'U21은 감사 기록(`origin: 'audit'`)만 반환한다'. 개정본 기록과 계산 실행 기록의 병합은 단계 5에서 추가한다(Test 5.17)
- [x] Test 3.27: `test/integration/db/organizations-flow.test.ts`(PGlite)
  - '역할 변경과 감사 기록이 같은 트랜잭션에 저장되고, 마지막 관리자 위반은 둘 다 저장하지 않는다'

**GREEN**
- [x] Task 3.28: `src/application/platform/use-cases/identity/*.ts`, `organizations/*.ts`, DTO

**REFACTOR**
- [x] Task 3.29: 조직 유스케이스의 공통 흐름(대상 조회, 권한 확인, 잠금)을 `AccessGuard`와 저장소 함수로 정리한다

#### 3-6 변경 요청의 공통 처리

**RED**
- [x] Test 3.30: `test/unit/infrastructure/http/route-mutation.test.ts`
  - 'Origin이 없거나 서비스 주소와 다르면, 403 ORIGIN_MISMATCH'
  - 'Content-Type이 JSON이 아니면, 415'
  - '본문이 512KB를 넘으면, 413'
  - 'JSON 해석 실패, 알 수 없는 속성, __proto__ 키는 400 MALFORMED_REQUEST'
  - '멱등 키가 없거나 형식이 틀리면, 400 IDEMPOTENCY_KEY_REQUIRED'
  - '행위자가 없으면, 401, 사용자 행이 없으면, 409 ACCOUNT_NOT_READY'
  - 'Authorization: Bearer 머리글 없이 세션 쿠키만 있는 변경 요청은 401 UNAUTHENTICATED'
  - '멱등 키 재전송은 저장한 상태와 본문을 반환하고, X-Request-Id는 새 요청의 값이다'

**GREEN**
- [x] Task 3.31: `src/infrastructure/http/origin.ts`, `request-body.ts`, `route.ts` 확장(인증 방식 `user`, 변경 요청 처리), `CurrentActorPort`의 미설정 구현(단계 4 전까지 인증 설정 없음으로 503)

**REFACTOR**
- [x] Task 3.32: 공통 처리의 단계 순서를 요청 처리 흐름 표와 대조하고, 단계별 함수로 분리한다

#### 3-7 조직 API

**RED**
- [x] Test 3.33: `test/integration/http/organizations.test.ts`(PGlite, 가짜 행위자, 조립 함수)
  - B1~B12, C1, C2의 성공 상태와 응답 구조
  - 다른 조직의 ID는 404, 같은 조직의 권한 부족은 403
  - 오류 본문이 `{ code, message, retryable, requestId }`를 포함하고, `requestId`가 응답 머리글과 같다
  - 감사 기록의 `request_id`가 응답 머리글의 요청 ID와 같다

**GREEN**
- [x] Task 3.34: `src/app/api/organizations/**/route.ts`, `src/app/api/invitations/**/route.ts`, `src/app/api/me/route.ts`, `src/app/api/me/invitations/route.ts`와 조립 함수

**REFACTOR**
- [x] Task 3.35: 경로 파일마다 반복되는 조립 코드를 조립 함수 하나로 정리한다
- [ ] Task 3.36: 사용자 확인을 받아 단계 3을 main에 반영하고, `phase2b-3` 태그를 추가한다. 프로덕션에서 `POST /api/me`가 503 `PLATFORM_NOT_CONFIGURED`(인증 미설정)를 반환하고, 마이그레이션 0002가 적용되었는지 확인한다

#### Quality Gate

- [x] 공통 품질 기준을 모두 충족했다(`test:e2e:platform`과 캡처 검토 제외)
- [x] 변이 확인(조직 확인 제거, 관리자에게 catalog 권한 추가, 마지막 관리자 확인 제거, 트랜잭션 밖 감사 기록, 감사 트리거 제거, 요청 해시 비교 제거, 초대 이메일 비교 제거)을 모두 검출했다
- [x] 마이그레이션 0002의 적용 결과를 기록했다
- [x] Clean Architecture: 유스케이스는 포트에만 의존하고, Route Handler에는 업무 규칙이 없다

**완료 조건**: 가짜 행위자로 조직 API 14개(B1~B12, C1, C2)의 통합 테스트가 통과하고, 권한 규칙이 모듈 설계서의 권한 표와 동작별 필요 권한 표를 따른다.

---

### Phase 4: Clerk 로그인, 계정과 조직 관리 화면

**Goal**: Clerk를 설치하고, 세션으로 행위자를 만드는 어댑터, `proxy.ts`, 로그인 화면, 첫 로그인의 사용자 등록, 웹훅, 내 계정, 조직 설정, 감사 기록, 개인정보 처리 안내(1차)를 구현한다. 조회 화면 6개는 정적 렌더링을 유지한다.
**Status**: In Progress (2026-09-28, 4-0 사용자 작업 대기 중 4-1 로컬 작업 선행)
**예상 시간**: 16~22시간
**선행 조건**: 단계 3 완료, 4-0의 사용자 작업 완료

#### 4-0 사용자 작업과 설치 확인

- [ ] Task 4.1(사용자): Clerk 설치, 로그인 방식 설정, 고정 E2E 사용자 5명 생성, `vercel env pull`('사용자가 직접 수행하는 작업' 표). 또한 Clerk 요금제 화면에서 세션 유지 기간과 다단계 인증 제공 여부를 확인해 Notes에 기록한다(조사 확인 항목 C4)
- [ ] Task 4.2: `vercel env ls`로 Clerk 변수 이름이 3개 환경에 있는지 확인하고, `.env.platform.local`에 개발 인스턴스 키(`pk_test_`, `sk_test_` 접두사만 확인)가 있고, `DATABASE_URL`이 없는지 확인한다. 또한 `.env.local`에 플랫폼 변수가 없는지 확인한다. 값은 출력하지 않는다
- [ ] Task 4.3: 결정 D10에 따라 Vercel Production 환경의 Clerk 키가 개발 인스턴스 키인지 확인한다. 공개 키는 접두사(`pk_test_`)만 확인하고, 비밀 키는 이름과 환경만 확인한다(조사 확인 항목 C1, C15)

#### 4-1 Clerk 어댑터

**RED**
- [x] Test 4.4: `test/integration/auth/clerk-current-actor.test.ts`(`vi.mock('@clerk/nextjs/server')`, PGlite)
  - '세션이 없으면, 익명 행위자다'
  - '세션이 있고, 사용자 행이 있으면, 활성 구성원 자격과 플랫폼 역할을 포함한 행위자다'
  - '제거된 구성원 자격은 행위자에 포함하지 않는다'
  - '삭제 처리한 사용자는 익명 행위자다'
  - '세션이 있고, 사용자 행이 없으면, 등록 전 행위자다(ACCOUNT_NOT_READY 판단용)'
- [x] Test 4.5: `test/integration/auth/clerk-identity-provider.test.ts`
  - '확인된 기본 이메일을 소문자로 반환한다'
  - '기본 이메일이 확인되지 않았으면, null이다'
  - 'Backend API 오류는 IDENTITY_PROVIDER_UNAVAILABLE이다'

**GREEN**
- [x] Task 4.6: 의존성 추가(`@clerk/nextjs`, `@clerk/localizations`, `@clerk/testing`, `standardwebhooks`), `src/infrastructure/auth/clerk-current-actor.ts`, `clerk-identity-provider.ts`
- [x] Task 4.7: `.dependency-cruiser.cjs`에 규칙 `clerk-server-in-auth-adapter-only`, `clerk-ui-in-app-only`, `api-client-in-app-only` 추가

**REFACTOR**
- [x] Task 4.8: 서버 구성 루트가 설정 상태에 따라 Clerk 어댑터나 미설정 어댑터를 선택하는 부분을 정리한다

#### 4-2 `proxy.ts`, `ClerkProvider`, 정적 렌더링 유지

**RED**
- [x] Test 4.9: `test/unit/infrastructure/auth/authorized-parties.test.ts`
  - '허용 출처는 https://가 붙은 VERCEL_PROJECT_PRODUCTION_URL, VERCEL_URL, VERCEL_BRANCH_URL이며, 중복을 제거한다'
  - '로컬 주소(3000, 3100, 3200 포트)는 VERCEL_ENV가 없을 때만 포함한다'
- [ ] Test 4.9의 추가 파일: `test/unit/app/proxy-matcher.test.ts`(`src/proxy.ts`의 `config.matcher`를 가져와 정규식으로 변환한다. `@clerk/nextjs/server`는 테스트 대역으로 대체한다)
  - '인증이 필요한 경로(B, C1, C2, D, E, F, G1~G4, H 묶음)는 matcher에 포함되고, 익명 경로(A1~A4, G5, G6)와 웹훅(C3)은 제외된다'
- [x] Test 4.10: `scripts/check-static-routes.mjs`(빌드 결과에서 조회 화면 6개가 정적인지 확인)와 품질 명령 연결. 첫 실행에서 Clerk 추가 전 빌드로 통과를 확인하고, 동적 렌더링을 만드는 변이(`auth()` 호출을 레이아웃에 추가)로 실패를 확인한다. 또한 `scripts/check-client-bundle.mjs`(빌드 결과의 클라이언트 번들 `.next/static/**`에 서버 비밀 변수 이름 `CLERK_SECRET_KEY`, `CLERK_WEBHOOK_SIGNING_SECRET`, `DATABASE_URL`, `BACKUP_`이 없는지 확인)를 추가하고, 변이(Client Component에서 `process.env.CLERK_SECRET_KEY` 참조)로 실패를 확인한다(보안 S10). Clerk SDK 자체의 변수 이름 1건은 값이 아니므로, 정확한 SDK 참조만 예외로 두고, 앱 소스의 참조와 실제 비밀 값 포함은 거부한다(Notes의 4-2 기록)
- [x] Test 4.11: 공개 E2E `test/e2e/platform-off.spec.ts`
  - '플랫폼 설정이 없으면, 계정 영역을 표시하지 않고, 플랫폼 API는 503이다'. 프로젝트에 저장 버튼의 확인은 단계 5의 Test 5.37에서 추가한다
- [x] Test 4.12: 플랫폼 E2E 실행 환경과 `test/e2e/platform/public-pages.spec.ts`. 실행 환경은 `playwright.platform.config.ts`(Test Strategy의 플랫폼 E2E 절), `clerk-setup` 프로젝트(`test/e2e/platform/clerk.setup.ts`), `package.json`의 `test:e2e:platform`, 공개 설정의 `testIgnore: ['platform/**']`와 webServer의 빈 플랫폼 변수(`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `DATABASE_URL`), `next.config.ts`의 `distDir`(`NEXT_DIST_DIR`)를 포함한다
  - '로그인하지 않은 방문자의 조회 화면 요청에 /api/ 요청이 없다'
  - '계정 영역은 clerk-js를 불러오기 전과 후에 같은 크기다(배치 이동 없음)'

**GREEN**
- [x] Task 4.13: `src/proxy.ts`(설정이 있으면, `clerkMiddleware({ authorizedParties })`, 없으면, 통과 함수, matcher `/api/((?!health|catalog|shared-revision|webhooks).*)`는 Next.js가 빌드 시점에 정적으로 분석하므로, `config`에 문자열 상수로 직접 작성)
- [x] Task 4.14: `src/app/layout.tsx`에 설정이 있을 때만 `ClerkProvider`(`dynamic` 없음, `<body>` 안, `koKR` 문구)를 추가한다
- [x] Task 4.15: `src/app/auth-area.tsx`(Client Component: 로그인 버튼, 사용자 메뉴), Presentation `ContextBar`에 계정 영역 속성(slot) 추가

**REFACTOR**
- [ ] Task 4.16: 공개 E2E를 플랫폼 키 없이 실행해 2A E2E 184개가 통과하는지 확인한다(조사 확인 항목 C10). 또한 방문자에게 설정되는 쿠키와 외부 요청을 측정해 Notes에 기록한다(조사 확인 항목 C6)
- [x] Task 4.17: 제한한 matcher로 개발 인스턴스의 로그인과 API 요청이 동작하는지 확인한다(조사 확인 항목 C8). 동작하지 않으면, 공식 기본 matcher로 바꾸고, 함수 호출 증가를 위험 표에 기록한다. 실제 Clerk 세션으로 계정, 초대와 역할 변경 API를 확인했다

#### 4-3 로그인 화면과 첫 로그인

**RED**
- [x] Test 4.18: `test/unit/presentation/platform/redirect.test.ts`
  - '/로 시작하고 //로 시작하지 않는 경로만 허용한다'
  - 'https://, //, javascript: 주소는 /projects로 바꾼다'
- [ ] Test 4.19: 플랫폼 E2E `test/e2e/platform/sign-in.spec.ts`(FL2). 첫 번째 항목은 `first-login` 프로젝트(`first-login.spec.ts`)로 분리해 새 DB에서 실행하고, 준비 프로젝트 `setup`(`test/e2e/platform/auth.setup.ts`: 조직과 구성원 자격 생성, 역할별 저장 상태)을 함께 추가한다
  - '첫 로그인하면, 개인 조직이 생기고, 현재 조직으로 선택된다'
  - '로그아웃하면, 계정 영역이 로그인 버튼으로 바뀌고, 보호된 화면은 로그인 안내를 표시한다'
  - '보호된 화면에서 로그인하면, 원래 화면으로 돌아온다'

**GREEN**
- [x] Task 4.20: Clerk 문서에서 로그인 구성 요소, 로그인 주소 환경 변수, 사용자 삭제 API의 동작을 확인하고, Notes에 기록한 뒤(조사 확인 항목 C14), `src/app/sign-in/page.tsx`(Clerk 로그인 구성 요소, `routing="hash"`), `src/app/platform-services.ts`(API 클라이언트 연결), `src/infrastructure/api-client/platform-api-client.ts`(토큰 설정, 401 재시도, `ACCOUNT_NOT_READY` 처리, 멱등 키 생성, 기준정보 API는 토큰 없이 요청), 로그인 주소 환경 변수(`NEXT_PUBLIC_CLERK_SIGN_IN_URL` 등)
- [x] Task 4.21: 로그인 직후 `POST /api/me` 호출(탭당 1회), 현재 조직 보관(`localStorage`)

**REFACTOR**
- [x] Task 4.22: API 클라이언트의 오류 변환을 2A 오류 문구 연결 방식과 같게 정리한다

#### 4-4 Clerk 웹훅(마이그레이션 0003)

**RED**
- [x] Test 4.23: `test/integration/http/clerk-webhook.test.ts`(`standardwebhooks`로 서명한 요청)
  - 'user.deleted는 이름과 이메일을 삭제하고, 구성원 자격을 제거하며, 감사 기록을 추가한다'
  - '마지막 관리자가 삭제되면, 가입 시각이 가장 이른 활성 구성원에게 관리자 역할을 추가한다'
  - '삭제된 사용자의 이메일로 보낸 대기 중인 초대는 이메일을 삭제하고, 취소한다'
  - '같은 svix-id의 두 번째 요청은 처리하지 않고, 200을 반환한다'
  - '서명이 틀리거나 시각이 5분을 넘으면, 400 WEBHOOK_SIGNATURE_INVALID다'
  - 'user.updated는 이메일과 이름을 갱신한다'
  - '처리하지 않는 이벤트는 200을 반환하고, 기록하지 않는다'

**GREEN**
- [x] Task 4.24: `src/infrastructure/db/schema/webhooks.ts`, `drizzle/0003_clerk_webhooks.sql`, `src/infrastructure/auth/clerk-webhook.ts`, U4, U5, `src/app/api/webhooks/clerk/route.ts`. 또한 Clerk 웹훅의 재시도 일정을 Clerk 문서에서 확인해 운영 문서 초안에 기록한다(조사 확인 항목 C13)

**REFACTOR**
- [x] Task 4.25: 웹훅 처리의 로그에 이벤트 종류와 `svix-id`만 기록하는지 확인한다

#### 4-5 내 계정 화면

**RED**
- [x] Test 4.26: `test/unit/presentation/platform/account-screen.test.tsx`
  - '소속 조직 표에 조직, 종류, 역할, 가입 시각, 현재 조직 선택을 표시한다'
  - '받은 초대가 없으면, 안내 문구를 표시한다'
  - '마지막 관리자의 탈퇴 버튼은 비활성화하고, 이유를 표시한다'
  - '수락이 실패하면, 오류 문구를 표 안에 표시하고, 목록을 유지한다'
- [x] Test 4.27: 플랫폼 E2E `test/e2e/platform/invitations.spec.ts`(FL9)
  - '관리자가 초대를 만들고, 초대받은 사용자가 내 계정 화면에서 수락하면, 조직 목록에 조직이 추가된다'
  - '다른 이메일로 로그인한 사용자에게는 초대가 표시되지 않고, 초대 ID로 수락하면, 403이다'

**GREEN**
- [x] Task 4.28: `src/app/account/page.tsx`, `src/presentation/components/platform/account-screen.tsx`, 이동 막대의 '관리' 묶음과 현재 조직 선택 상자

**REFACTOR**
- [x] Task 4.29: 표 구성 요소를 조직 설정, 감사 기록과 공유할 수 있게 정리한다

#### 4-6 조직 설정 화면

**RED**
- [x] Test 4.30: `test/unit/presentation/platform/organization-settings.test.tsx`
  - '탭('구성원', '초대', '조직 정보')을 화살표 키로 이동한다'. 단계 4는 탭 3개를 표시하고, '계산 실패' 탭은 단계 5에서, '공개 링크' 탭은 단계 7에서 추가한다. 또한 구현하지 않은 탭은 '준비 중' 문구로 표시하지 않고, 탭 목록에서 제외한다
  - '역할 변경 창은 역할별 권한 설명을 표시하고, 마지막 관리자 위반을 저장 전에 경고한다'
  - '초대 양식은 이메일 형식과 역할 선택을 확인한다'
  - '관리자가 아닌 구성원에게는 탭 대신 안내 문구를 표시한다'
- [x] Test 4.31: 플랫폼 E2E `test/e2e/platform/organization-settings.spec.ts`(FL10)
  - '키보드만으로 구성원의 역할을 바꾸고, 감사 기록 화면에 역할 변경이 표시된다'
  - '유일한 관리자는 자기 관리자 역할을 제거할 수 없다'
  - '관리자가 다른 관리자의 관리자 역할을 제거하면, 역할을 잃은 사용자의 다음 구성원 목록 요청은 403이다'(보안 S14)

**GREEN**
- [x] Task 4.32: `src/app/settings/organization/page.tsx`, `src/presentation/components/platform/organization-settings.tsx`, `ConfirmDialog` 구성 요소

**REFACTOR**
- [x] Task 4.33: 역할 이름과 설명 문구를 `copy.ts`의 한 곳에서 정의한다

#### 4-7 감사 기록 화면

**RED**
- [x] Test 4.34: `test/unit/presentation/platform/audit-log.test.tsx`
  - '감사 동작 목록의 모든 동작에 한국어 문구가 있다'
  - '조건을 적용하면, 첫 페이지부터 다시 불러온다'
  - '다음 50개 보기는 커서로 이어서 불러온다'
  - '삭제된 사용자는 삭제된 사용자로 표시한다'

**GREEN**
- [x] Task 4.35: `src/app/settings/audit/page.tsx`, `src/presentation/components/platform/audit-log.tsx`

**REFACTOR**
- [x] Task 4.36: 시각 표시를 2A의 `formatLocalDateTime`과 같은 함수로 통일한다

#### 4-8 개인정보 처리 안내(1차)

**RED**
- [x] Test 4.37: `test/unit/presentation/platform/privacy-notice.test.tsx`
  - '처리하는 정보, 처리 목적, 처리 위탁과 국외 이전, 보관 기간과 삭제, 쿠키, 문의 절을 표시한다'
  - '쿠키 목록은 4-2의 측정 결과와 같다'

**GREEN**
- [x] Task 4.38: `src/app/privacy/page.tsx`, `src/presentation/components/platform/privacy-notice.tsx`. 처리 위탁과 국외 이전 절은 처리자, 위치, 목적의 사실만 기록하고, 법률 검토 권고를 Notes에 기록한다(조사 확인 항목 C12)

#### 4-9 배포 확인

- [ ] Task 4.39(사용자): Clerk 웹훅 엔드포인트와 비밀 값, `PLATFORM_ADMIN_EMAILS`, `PLATFORM_REQUIRED=database,auth`를 설정한다. `authorizedParties`가 프로덕션 주소를 포함하는지 확인한다
- [ ] Task 4.40: 사용자 확인을 받아 단계 4를 main에 반영하고, `phase2b-4` 태그를 추가한다
- [ ] Task 4.41: 프로덕션 주소에서 사용자 계정으로 가입(인증 메일 수신과 메일 제목의 환경 접두사 확인 포함), 로그인, 개인 조직 생성, 로그아웃을 확인하고, Clerk 대시보드의 시험 웹훅 전송이 2xx인지 확인한다. 또한 방문자의 쿠키와 외부 요청을 프로덕션 도메인에서 다시 측정해 개인정보 처리 안내와 대조한다
- [ ] Task 4.42: Vercel Observability에서 함수 호출 수와 Active CPU를 확인해 Notes에 기록한다(조사 확인 항목 C7)
- [ ] Task 4.43: 새 화면 5개와 문맥 막대(방문자, 로그인한 사용자)를 5개 해상도로 캡처해 검토한다

#### Quality Gate

- [ ] 공통 품질 기준을 모두 충족했다
- [x] 정적 렌더링과 클라이언트 번들 확인 명령(`pnpm check:static`)을 로컬 품질 명령에 추가했다
- [x] Clean Architecture: Clerk 서버 패키지는 `src/infrastructure/auth/`에서만, Clerk 화면 패키지는 `src/app/`에서만 가져온다
- [ ] 변이 확인(제거된 자격 포함, 웹훅 중복 확인 제거, 출처 확인 제거, 이동 주소 확인 제거)을 검출했다
- [ ] 캡처 검토에서 계정 영역의 배치 이동이 없다
- [ ] 방문자 쿠키와 요청의 측정 결과가 개인정보 처리 안내와 일치한다

**완료 조건**: 프로덕션에서 로그인과 첫 로그인의 개인 조직 생성이 동작하고, 관리자가 초대, 역할 변경, 감사 기록 조회를 화면에서 수행한다.

---

### Phase 5: 프로젝트, 시나리오, 개정본, 계산 실행

**Goal**: 프로젝트와 시나리오를 서버에 저장하고, 저장할 때마다 불변 개정본과 서버 계산 실행 기록을 만든다. 또한 조회 화면에서 저장한 개정본을 열고 수정해 새 개정본으로 저장하며, 동시 수정 충돌을 처리한다. 2A에서 넘긴 항목 9건을 함께 처리한다.
**Status**: Pending
**예상 시간**: 24~32시간
**선행 조건**: 단계 4 완료

#### 5-1 도메인과 개정본 입력 해시

**RED**
- [x] Test 5.1: `test/unit/domain/platform/projects/*.test.ts`
  - 프로젝트 이름, 목적, 고객 길이와 보관 규칙
  - 시나리오 이름 규칙, 보관 상태의 저장 거부, 복제 목적 규칙(`price_refresh`는 다른 릴리스 필요)
  - 예상 개정 ID 규칙과 충돌 정보
- [x] Test 5.2: `test/unit/domain/platform/projects/scenario-input-diff.test.ts`
  - '같은 입력은 변경 항목이 없다'
  - '기간 직원 수, 업무 참여율, 선택 조합, 예산, 표시 통화, 실험 설정의 변경을 경로와 이전 값, 새 값으로 반환한다'
  - '배열 순서가 의미를 가지는 항목의 순서 변경을 변경으로 반환한다'
- [x] Test 5.3: `test/unit/domain/platform/calculations/completeness.test.ts`
  - '선택 조합의 기간별 합계나 누적 합계 중 하나라도 미산정이면, incomplete다'
  - '적용 불가는 미산정으로 보지 않는다'
- [x] Test 5.4: `test/unit/domain/platform/quotas.test.ts`(한도 표의 모든 항목)
- [x] Test 5.5: `test/unit/application/platform/revision-input-hash.test.ts`
  - '키 순서와 10진 표기(0.50과 0.5)만 다른 입력은 같은 해시다'
  - '실험 설정이나 기준정보 릴리스 ID가 다르면, 다른 해시다'
  - '스키마 버전 1, 2의 입력은 변환한 버전 3 입력과 같은 해시다'
  - '브라우저 구성과 서버 구성에서 같은 해시를 만든다'

**GREEN**
- [x] Task 5.6: `src/domain/platform/projects/*.ts`, `calculations/*.ts`, `quotas.ts`, `src/application/platform/revision-input-hash.ts`

**REFACTOR**
- [x] Task 5.7: 2A의 `normalizeScenario`와 개정본 입력 정규화의 공통 부분을 함수로 추출하되, 2A 계산 키가 바뀌지 않는지 고정값 테스트로 확인한다

#### 5-2 스키마(마이그레이션 0004)와 저장소 어댑터

**RED**
- [x] Test 5.8: `test/integration/db/projects-schema.test.ts`
  - '다른 조직의 프로젝트를 참조하는 시나리오, 다른 조직의 시나리오를 참조하는 개정본, 다른 조직의 개정본을 참조하는 실행은 DB가 거부한다'
  - '시나리오의 최신 개정 외래키는 트랜잭션 끝에서 확인한다(첫 개정본과 같은 트랜잭션에서 생성 가능)'
  - '개정본의 UPDATE와 DELETE는 P0001로 실패한다'
  - '실행의 상태별 CHECK 제약과 전이 트리거를 확인한다'
  - '같은 프로젝트의 활성 시나리오 이름은 고유하고, 보관한 시나리오와는 같은 이름을 허용한다'
  - '같은 개정본과 계산 키의 실행은 실패 실행을 제외하고, 1개만 허용하고, 실패 실행은 계산 키가 없을 수 있다'
- [x] Test 5.9: `test/integration/db/repositories/{projects,scenarios,revisions,runs,usage}.test.ts`
  - 조직 범위 조회, 커서 목록, 잠금 조회, 사용량 증가(단계 3의 조직 사용량 저장소 확장), 하루 저장 수 조회

**GREEN**
- [x] Task 5.10: `src/infrastructure/db/schema/projects.ts`, `drizzle/0004_projects_and_revisions.sql`(트리거와 지연 확인 외래키는 직접 작성, 부분 인덱스와 CHECK는 스키마에 선언), 저장소 어댑터

**REFACTOR**
- [x] Task 5.11: 저장소의 커서 인코딩을 공통 함수로 정리한다

#### 5-3 서버 계산 서비스

**RED**
- [x] Test 5.12: `test/unit/application/platform/calculation/calculate-revision.test.ts`
  - '결과 문서, 결과 해시, 결과 요약, 비교 기준, manifest를 만든다'
  - '결과 해시는 결과 문서에서 scenario 속성을 제외한 부분으로 계산한다'
  - '미산정 합계가 있으면, completeness는 incomplete다'
  - '계산 중 예외는 failed와 CALCULATION_ERROR이고, 결과 문서가 없다'
  - '계산 입력 준비 중 예외는 failed와 PREPARE_ERROR이고, 계산 키와 계산 입력 해시가 없다'
  - '비교 기준은 가정 해시(엔진 버전과 기준정보 릴리스 ID를 제외한 계산 입력의 해시)를 포함하고, 엔진 버전만 다른 두 계산의 가정 해시는 같다'
  - 'manifest의 엔진 산출물은 설정의 커밋 SHA이고, 없으면, development다'
  - 'manifest의 참조 목록은 release:<릴리스 ID>@<내용 해시>다'
- [x] Test 5.13: `test/integration/db/calculation-golden.test.ts`
  - '기본 시나리오 2개의 계산 키는 run-963ec1fc0fe0b51f와 run-6e7d3adef896d0c2다'
  - '합성 시나리오 5개의 결과 해시는 고정값과 같다'
  - '서버 계산의 결과 문서는 같은 입력의 브라우저 JSON 내보내기 문서와 같다'

**GREEN**
- [x] Task 5.14: `src/application/platform/calculation/calculate-revision.ts`, `result-hash.ts`, `result-summary.ts`, `comparison-basis.ts`

**REFACTOR**
- [x] Task 5.15: 계산 시간을 `duration_ms`와 `Server-Timing` 머리글(`calc;dur=`)로 기록한다

#### 5-4 저장 절차와 프로젝트·시나리오 유스케이스

**RED**
- [x] Test 5.16: `test/unit/application/platform/revision-writer.test.ts`
  - '입력 구조 오류는 INVALID_SCENARIO와 fieldErrors다'
  - '정규화한 입력이 256KB를 넘으면, VALIDATION_FAILED다'
  - '조직 개정본 수, 저장 용량, 하루 저장 수 한도를 넘으면, QUOTA_EXCEEDED다'
  - '개정본, 최신 개정 갱신, 사용량 증가, 실행 기록을 같은 트랜잭션에 저장한다'
  - '계산이 실패해도 개정본은 저장하고, 실패 실행을 기록한다'
- [x] Test 5.17: `test/unit/application/platform/use-cases/projects/*.test.ts`, `scenarios/*.test.ts`(U22~U37)
  - 권한별 결과, 보관 상태, 이름 충돌, 감사 동작
  - 'U32는 예상 개정 ID가 다르면, REVISION_CONFLICT와 최신 개정 정보를 반환한다'
  - 'U32는 개정본 입력 해시가 같으면, unchanged를 반환하고, 개정본을 만들지 않는다'
  - 'U35는 원본과 다른 조직의 대상 프로젝트를 NOT_FOUND로 거부한다'
  - 'U22, U24, U28은 단계 6 전까지 currentBaseline을 null, isBaselineScenario를 false로 반환한다'
  - 'U21 확장: 감사 기록, 개정본 저장 기록, 계산 실행 기록을 시간순으로 병합하고, 동작 묶음 조건에서 개정본 기록은 `scenario`, 계산 실행 기록은 `calculation` 묶음으로 분류한다'
- [x] Test 5.18: `test/integration/db/revision-flow.test.ts`(PGlite)
  - '같은 개정본을 기준으로 한 두 번째 저장은 409이고, 개정본 수는 1개 증가한다'
  - '복제한 시나리오를 수정해도 원본 개정본과 실행 기록이 바뀌지 않는다'
  - '보관한 시나리오의 개정본과 실행 기록을 조회할 수 있다'

**GREEN**
- [x] Task 5.19: `src/application/platform/revision-writer.ts`, `ScenarioInputParser` 포트와 인프라 어댑터(`src/infrastructure/parsers/scenario-input-parser.ts`, 2A의 `scenario-schema.ts` 사용), U22~U37, U21 확장(개정본·계산 실행 기록 병합), DTO와 매퍼

**REFACTOR**
- [x] Task 5.20: 유스케이스의 반복 흐름을 `RevisionWriter`와 `AccessGuard`로 정리하고, 유스케이스 파일마다 한 가지 책임만 가지는지 확인한다

#### 5-5 계산 실행, 저장한 보고서, 파일 내보내기

**RED**
- [x] Test 5.21: `test/unit/application/platform/use-cases/calculations/*.test.ts`(U38~U42)
  - '같은 계산 키의 완료 실행이 있으면, 새로 만들지 않고, 기존 실행을 반환한다'
  - '같은 계산 키의 실패 실행만 있으면, 새 실행을 만든다'(다시 계산)
  - '조직의 저장 용량 한도를 넘으면, 429 QUOTA_EXCEEDED다'
  - '현재 엔진과 다른 버전을 요청하면, ENGINE_VERSION_UNAVAILABLE이다'
  - '개정본과 다른 릴리스를 요청하면, VALIDATION_FAILED이고, 가격 갱신 복제를 안내한다'
  - '실패한 실행의 보고서와 파일은 RUN_FAILED다'
- [x] Test 5.22: `test/unit/application/platform/calculation/result-table.test.ts`
  - '저장한 결과 문서의 CSV 표는 2A CSV와 열 구성이 같고, 같은 입력의 2A CSV와 셀 값이 같다'

**GREEN**
- [x] Task 5.23: U38~U42, `result-table.ts`(결과 문서로 CSV 표를 만드는 함수), 2A CSV 파일 형식 어댑터 재사용

**REFACTOR**
- [x] Task 5.24: 2A `resultTable`과 저장 결과의 표 함수가 같은 열 정의(`EXPORT_COLUMNS`)를 사용하도록 정리한다

#### 5-6 프로젝트, 시나리오, 계산 API

**RED**
- [x] Test 5.25: `test/integration/http/projects.test.ts`, `scenarios.test.ts`, `calculations.test.ts`
  - D1~D17, E1~E5의 성공 상태와 응답 구조
  - 멱등 키 재전송은 시나리오를 한 번만 만든다
  - 다른 조직의 ID는 404, 같은 조직의 조회자 저장은 403
  - 409 `REVISION_CONFLICT`의 `details`가 최신 개정 ID, 번호, 저장자, 시각을 포함한다
  - B12 응답에 개정본 저장 기록과 계산 실행 기록이 시간순으로 포함된다(U21 확장)
  - 429 `QUOTA_EXCEEDED`의 `details`가 한도 이름과 값을 포함한다
  - E4의 파일 이름과 `Content-Disposition`

**GREEN**
- [x] Task 5.26: `src/app/api/projects/**`, `src/app/api/scenarios/**`, `src/app/api/scenario-revisions/**`, `src/app/api/calculations/**`, `src/app/api/organizations/[organizationId]/calculation-failures/route.ts`

**REFACTOR**
- [x] Task 5.27: 요청 본문 스키마를 `src/infrastructure/http/schemas/`에 모은다. 시나리오 입력(`input`, `scenario`)은 `unknown`으로 받고, 2A 스키마 검증과 버전 1, 2의 변환은 `RevisionWriter`가 `ScenarioInputParser` 포트로 수행한다. 따라서 Application 계층은 zod를 가져오지 않는다

#### 5-7 플랫폼 화면(프로젝트, 프로젝트 상세, 시나리오와 개정 이력, 저장한 보고서)

**RED**
- [x] Test 5.28: `test/unit/presentation/platform/project-list.test.tsx`, `project-detail.test.tsx`, `scenario-page.test.tsx`, `stored-report.test.tsx`
  - 로딩, 빈 상태, 오류, 보관, 권한 없음 상태의 문구
  - 승인 예산이 없는 셀에 0을 표시하지 않는다
  - 결과 상태를 문구와 기호로 함께 표시한다
  - 개정 이력의 행 선택을 위아래 화살표와 Enter로 수행하고, 선택을 주소에 기록한다
  - 미산정 결과의 승인 버튼은 비활성화하고, 이유를 표시한다(단계 6에서 버튼 연결)
  - 저장한 보고서는 결과 문서의 금액을 표시하고, 근거 버튼을 표시하지 않는다
  - 조직 설정의 '계산 실패' 탭은 실패 코드마다 한국어 설명을 표시하고, '시나리오 열기'로 시나리오와 개정 이력 화면으로 이동한다
  - 감사 기록 화면은 개정본 저장 기록을 '개정본 저장', 계산 실행 기록을 '계산 실행'으로 표시한다
- [x] Test 5.29: 플랫폼 E2E `test/e2e/platform/projects.spec.ts`
  - '편집자가 새 프로젝트를 만들고, 새 시나리오를 기본 시나리오로 만든 뒤, 개정 이력과 저장한 보고서를 연다'
  - '조회자는 새 프로젝트 버튼 대신 권한 안내를 본다'
  - '편집자가 시나리오를 복제하면, 원본의 개정 이력은 바뀌지 않고, 복제 시나리오의 1번 개정본이 생긴다'(FL6 1~2단계)
  - '프로젝트 이름, 시나리오 이름, 메모에 `<script>` 문자열을 저장해도 화면에 문자열로 표시되고, 실행되지 않는다'(보안 S4)

**GREEN**
- [x] Task 5.30: `src/app/projects/page.tsx`, `src/app/projects/[projectId]/page.tsx`, `src/app/projects/[projectId]/scenarios/[scenarioId]/page.tsx`, `src/app/calculations/[runId]/report/page.tsx`, Presentation 구성 요소와 보기 모델(`storedReportView`)
- [x] Task 5.31: 이동 막대의 '저장과 승인' 묶음, 조직 설정의 '계산 실패' 탭(E5)

**REFACTOR**
- [x] Task 5.32: 2A 보고서 구성 요소와 저장한 보고서가 공유하는 부분을 구성 요소로 분리한다

#### 5-8 문맥 막대와 저장 흐름

**RED**
- [x] Test 5.33: `test/unit/presentation/state/scenario-store.test.tsx`(추가)
  - '`?rev=` 주소로 시작하면, 개정본을 불러와 계산하고, 주소에 s 인자를 쓰지 않는다'
  - '입력을 바꾸면, sessionStorage에 보관하고, 새로 고치면, 복원 안내와 함께 복원한다'
  - '이동 막대 링크는 rev 인자를 유지하고, 공유 링크는 rev 인자를 포함하지 않는다'
  - '입력을 원래 값으로 되돌리면, 저장됨 상태로 돌아간다'
  - '`resetKey`는 개정본을 불러올 때 증가한다'
- [x] Test 5.34: `test/unit/presentation/components/context-bar.test.tsx`(추가)
  - '방문자, 로그인한 사용자, 저장한 개정본의 세 상태에서 표시 요소가 명세와 같다'
  - '저장한 실행의 계산 키와 화면 계산 키가 다르면, 저장 기록과 다름을 표시한다'
  - '브라우저 저장·불러오기 버튼의 이름'
- [x] Test 5.35: `test/unit/presentation/platform/save-dialogs.test.tsx`
  - 프로젝트에 저장 창, 새 개정본 저장 창(바뀐 입력 항목 표시), 충돌 창(선택 3개), 엔진 차이 안내, 변경 없음 안내
- [x] Test 5.36: 플랫폼 E2E `test/e2e/platform/save-flow.spec.ts`(FL3, FL4, FL5)
  - '방문자가 입력을 바꾸고, 프로젝트에 저장을 누르면, 로그인 뒤 같은 입력으로 저장 창이 열린다'
  - '저장한 개정본을 열어 수정하고, 새 개정본으로 저장하면, 개정 이력에 개정 2가 추가된다'
  - '편집자 2명이 같은 개정본을 저장하면, 두 번째 편집자에게 충돌 창이 열리고, 내 변경을 새 시나리오로 저장할 수 있다'
  - '네트워크 응답을 가로채 첫 저장 응답을 버리고, 재시도해도, 시나리오가 1개만 생긴다'
- [x] Test 5.37: 공개 E2E와 배치 E2E의 갱신
  - 2A E2E의 '저장·불러오기' 버튼 이름을 '브라우저 저장·불러오기'로 바꾸고, 방문자 상태(문맥 막대 1행)의 고정 위치 검사를 공개 E2E에 추가한다
  - '플랫폼 설정이 없으면, 프로젝트에 저장 버튼을 표시하지 않는다'(공개 E2E)
  - 저장한 개정본 상태(문맥 막대 2행)의 고정 위치 검사를 플랫폼 E2E에 추가한다

**GREEN**
- [x] Task 5.38: `src/presentation/state/scenario-store.tsx`(개정본 문맥, 초안 보관, `resetKey`), `src/app/scenario-store-client.tsx`, `src/app/shell-client.tsx`, `ContextBar` 변경, 저장 창과 충돌 창

**REFACTOR**
- [x] Task 5.39: 문맥 막대의 요소 추가로 늘어난 속성을 묶음 객체로 정리하고, 2A 속성 이름을 유지한다

#### 5-9 2A에서 넘긴 항목 9건

| 항목 | RED | GREEN 또는 결정 |
|------|-----|-----------------|
| 보강 C4 | 다시 계산이 계속 실패하는 조합, 전환 지점, 실험 화면에서 같은 알림이 반복 추가되지 않는지 확인하는 단위 테스트 | 알림을 실패 코드별로 1개만 유지한다 |
| 보강 C6 | 요약 화면의 다시 계산 실패 표시(흐림 표시 여부) 캡처 비교와 사용자 확인 | 결정한 표시를 구현하고, 단위 테스트로 고정한다 |
| 근거 C2 | 실제 화면 낭독기(Windows 내레이터)로 행 머리글의 접근성 이름을 확인한 기록 | 버튼 이름이 행 머리글 이름에 중복되면, `aria-labelledby`를 조정한다 |
| 보고서 C8 | JSON 내보내기 버튼을 두 번 누른 E2E(15ms 이후) | 파일 생성 중과 직후 1초 동안 버튼을 비활성화하거나, 같은 계산 키의 연속 내려받기를 1회로 제한한다 |
| R-C2 | 다른 탭이 저장 항목을 바꾸거나 삭제한 뒤 저장 알림이 남는지 확인하는 단위 테스트 | `storage` 이벤트에서 바뀌거나 삭제된 항목의 저장 알림을 삭제한다 |
| R-C3 | 창 밖 초점에서 Shift+Tab을 눌렀을 때의 초점 순환 E2E | 옆 창의 초점 가두기가 역방향 이동도 처리하게 수정한다 |
| N-C9 | 비동기 저장소(서버 API)의 불러오기 중 창을 닫는 E2E | 서버 불러오기에도 2A의 취소 보호를 적용한다 |
| 화면 rev6 관찰 | 조합 셀의 '배분값' 설명을 키보드, 터치, 화면 낭독기로 확인하는 단위 테스트 | 설명을 `title` 대신 셀 단추의 설명 텍스트(`aria-describedby`)와 화면 표시 문구로 제공한다 |
| 화면 rev9 C2 | 스크롤 막대 환경의 2560×1440에서 조건 표에 많은 오류를 표시했을 때 입력 칸 이동을 측정하는 E2E | 새 화면을 포함한 화면 전체의 캡처로 `scrollbar-gutter: stable` 적용 여부를 결정하고, 결정과 측정값을 Notes에 기록한다 |

#### 5-10 측정과 배포 확인

- [ ] Task 5.40: 사용자 확인을 받아 단계 5를 main에 반영하고, `phase2b-5` 태그를 추가한다
- [ ] Task 5.41: 프로덕션에서 시험 프로젝트로 저장 20회를 실행해 저장 시간의 95번째 백분위수와 서버 계산 시간을 측정하고, 결정 D5의 기준(5초)과 성능 기준을 확인한다
- [ ] Task 5.42: `pg_column_size`로 개정본, 실행, 결과 문서의 행 크기를 측정해 '저장 용량 추정'을 갱신하고, 결정 D6의 한도를 조정한다
- [ ] Task 5.43: 같은 개정본을 기준으로 한 병렬 저장 요청 2개가 201 1개와 409 1개를 반환하는지 확인한다(PGlite가 재현하지 못하는 동시성 확인)
- [x] Task 5.44: 새 화면 4개와 문맥 막대 3가지 상태를 5개 해상도로 캡처해 검토한다

#### Quality Gate

- [ ] 공통 품질 기준을 모두 충족했다
- [x] 기본 시나리오 계산 키와 합성 시나리오 결과 해시의 고정값 테스트가 통과했다(2A 계산 키 변경 없음)
- [x] 변이 확인(예상 개정 ID 확인 제거, 조직 조건 제거, 단일 외래키, 결과 해시에 입력 포함, 한도 확인 제거, 이동 막대 링크의 `?s=` 유지)을 검출했다
- [x] 마이그레이션 0004를 기존 데이터가 있는 PGlite DB와 프로덕션 DB에 적용했다
- [ ] 2A 넘김 항목 9건의 처리 결과를 Notes에 기록했다
- [ ] 저장 성능, 행 크기, 동시 저장 확인 결과를 기록했다
- [x] Clean Architecture: 서버 계산 서비스는 2A 계산 엔진과 포트에만 의존하고, 저장 흐름의 업무 규칙이 Route Handler와 화면 구성 요소에 없다

**완료 조건**: 편집자가 조회 화면의 시나리오를 프로젝트에 저장하고, 다시 열어 수정한 뒤 새 개정본으로 저장하며, 다른 편집자와의 충돌이 409와 충돌 창으로 처리된다. 저장한 실행의 보고서와 파일은 저장한 결과와 같은 금액이다.

---

### Phase 6: 승인 예산, 전망 비교, 실험 시나리오

**Goal**: 완전한 계산 실행을 승인 예산으로 승인하고, 대체와 철회 이력을 관리한다. 또한 승인 예산과 최근 개정본 전망을 비교 가능성 확인과 함께 비교하고, 비용 절감 실험을 복제 시나리오로 저장한다.
**Status**: In Progress
**예상 시간**: 14~18시간
**선행 조건**: 단계 5 완료

#### 6-1 도메인(승인 예산, 스냅숏, 전망 비교)

**RED**
- [x] Test 6.1: `test/unit/domain/platform/budgets/budget-baseline.test.ts`
  - '승인 상태에서만 대체와 철회로 바뀐다'
  - '철회에는 1~500자 사유가 필요하다'
  - '완전하지 않거나 실패한 실행은 승인할 수 없다'
- [x] Test 6.2: `test/unit/domain/platform/budgets/baseline-snapshot.test.ts`
  - '스냅숏은 계산 통화의 기간별 금액과 누적 금액, 승인 당시 표시 통화의 금액과 환율을 포함한다'
  - '미산정 금액이 있는 결과로는 스냅숏을 만들지 않는다'
- [x] Test 6.3: `test/unit/domain/platform/budgets/forecast-comparison.test.ts`
  - '차단 항목 4가지(완전성, 통화, 기간 구성, 업무 범위)는 비교할 수 없는 이유를 반환하고, 금액을 반환하지 않는다'
  - '비용 포함 범위나 단가 조건이 다르면, 안내 항목과 바뀐 배포 방식, 비용 항목을 반환한다'
  - '비교 종류는 가정 해시, 기준정보 릴리스, 엔진 버전의 차이로 정하고, 엔진 버전만 다르면, engine_change다'
  - '승인 예산 금액이 0인 기간의 증감률은 not_applicable이다'
  - 속성 테스트: '차이는 전망 - 승인 예산이고, 증감률은 차이 ÷ 승인 예산이다(10진 연산)'

**GREEN**
- [x] Task 6.4: `src/domain/platform/budgets/*.ts`

**REFACTOR**
- [x] Task 6.5: 증감률 계산이 2A `compareWithBudget`과 같은 반올림 규칙을 사용하는지 확인하고, 공통 함수로 정리한다

#### 6-2 스키마(마이그레이션 0005)와 저장소 어댑터

**RED**
- [x] Test 6.6: `test/integration/db/budget-schema.test.ts`
  - '다른 프로젝트의 시나리오, 다른 시나리오의 개정본, 다른 개정본의 실행을 참조하는 승인 예산은 DB가 거부한다'
  - '프로젝트마다 승인 상태의 승인 예산은 1개다'
  - '승인에서 대체, 승인에서 철회 외의 UPDATE와 모든 DELETE, TRUNCATE는 실패한다'
  - '대체와 철회의 필수 열 조합을 확인한다'
  - '대체 승인(이전 행 UPDATE 뒤 새 행 INSERT)이 한 트랜잭션에서 성공하고, superseded_by 외래키는 커밋 시점에 확인한다'
  - '새 행을 추가하지 않고 커밋하면, 23503으로 실패한다'
- [x] Test 6.7: `test/integration/db/repositories/budget-baselines.test.ts`

**GREEN**
- [x] Task 6.8: `src/infrastructure/db/schema/budgets.ts`(`superseded_by`의 외래키는 선언하지 않음), `drizzle/0005_budget_baselines.sql`(트리거와 `DEFERRABLE INITIALLY DEFERRED` 외래키를 직접 작성), 저장소 어댑터

#### 6-3 유스케이스와 API

**RED**
- [x] Test 6.9: `test/unit/application/platform/use-cases/budgets/*.test.ts`(U43~U47)
  - 'U44는 현재 승인 예산을 대체하고, 감사 기록 2개를 같은 트랜잭션에 추가한다'
  - 'U44는 새 승인 예산 ID를 먼저 만들고, 이전 승인 예산의 대체를 새 승인 예산의 추가보다 먼저 저장소에 요청한다'
  - 'U44는 예상 이전 승인 예산이 다르면, BASELINE_CONFLICT와 현재 승인 예산 ID를 반환한다'
  - 'U45 뒤에는 현재 승인 예산이 없다'
  - 'U46은 runId가 없으면, 승인 예산 시나리오의 최신 개정본의 최신 실행을 사용한다'
  - 'U47은 원래 시나리오와 승인 예산을 바꾸지 않고, 준비되지 않은 실험을 pendingInputs로 반환한다'
  - 'U47은 같은 프로젝트에 같은 이름의 활성 시나리오가 있으면, SCENARIO_NAME_TAKEN이다'
  - 'U22, U24, U28 확장: 현재 승인 예산 요약과 승인 예산 시나리오 여부를 반환한다'
- [x] Test 6.10: `test/integration/http/budgets.test.ts`
  - F1~F5의 성공 상태와 응답 구조, 권한별 결과, 같은 멱등 키의 승인 재전송은 승인 예산 1개
  - D1, D3, D7 응답의 `currentBaseline`, `isBaselineScenario`가 승인과 철회를 반영한다

**GREEN**
- [x] Task 6.11: U43~U47, U22·U24·U28 확장, `src/app/api/projects/[projectId]/budget-baselines/route.ts`, `src/app/api/budget-baselines/[baselineId]/**`, `src/app/api/optimization-experiments/route.ts`

#### 6-4 승인 예산 화면과 연결

**RED**
- [x] Test 6.12: `test/unit/presentation/platform/budget-screen.test.tsx`
  - 승인 예산이 없는 빈 상태, 비교할 수 없는 상태, 비교 종류 문구 5가지, 기준 0의 '적용 불가', 권한이 없을 때 버튼 대신 안내
  - 승인 창과 철회 창의 사유 필수 확인, 충돌 안내
- [x] Test 6.13: 플랫폼 E2E `test/e2e/platform/budget.spec.ts`(FL7, FL8)
  - '예산 승인자가 키보드만으로 완전한 실행을 승인하고, 편집자가 새 개정본을 저장한 뒤, 예산 승인자가 승인 예산 화면에서 차이와 사용량 가정 변경 표시를 확인한다'
  - '미산정 실행의 승인 버튼은 비활성화되고, 이유가 표시된다'
  - '전망을 승인 예산으로 승인하면, 이전 승인 예산이 대체로 표시된다'
  - '철회하면, 현재 승인 예산이 없다'
  - '편집자에게는 승인 버튼 대신 권한 안내가 표시되고, API 요청은 403이다'
- [x] Test 6.14: 플랫폼 E2E `test/e2e/platform/experiments.spec.ts`(FL6)
  - '저장한 개정본에서 실험을 켜고 실험 시나리오로 저장하면, 원래 시나리오는 바뀌지 않고, 실험 시나리오가 목록에 추가된다'

**GREEN**
- [x] Task 6.15: `src/app/projects/[projectId]/budget/page.tsx`, `budget-screen.tsx`, 개정 이력 화면의 승인 동작, 프로젝트 상세의 승인 예산 카드, 실험 화면의 '실험 시나리오로 저장'

**REFACTOR**
- [x] Task 6.16: 금액 표시(통화, 미산정, 적용 불가)를 2A 구성 요소(`CostValueCell`)로 통일한다

#### 6-5 2A에서 넘긴 항목 2건

| 항목 | RED | GREEN 또는 결정 |
|------|-----|-----------------|
| 근거 C10 | 근거 창의 입력 이름에 기간 ID('기간 비용 (Y1)')와 업무 ID('토큰 (research)')가 나타나지 않는지 확인하는 단위 테스트 | 기준정보의 기간 이름과 업무 이름으로 표시한다(2026-09-28 완료) |
| 근거 rev6 C2 | 고정비가 있는 API 대안의 셀 금액에 고정비 배분액이 포함될 때의 표시를 확인하는 단위 테스트 | API 고정비 배분액도 '배분값'으로 표시하고, 토큰 직접 비용과 고정비 배분액을 구분하는 설명을 추가했다(2026-09-28 완료) |

#### 6-6 배포 확인

- [ ] Task 6.17: 사용자 확인을 받아 단계 6을 main에 반영하고, `phase2b-6` 태그를 추가한다
- [ ] Task 6.18: 프로덕션의 시험 프로젝트에서 승인, 대체, 철회를 실행하고, 같은 예상 이전 승인 예산으로 병렬 승인 요청 2개가 201 1개와 409 1개를 반환하는지 확인한다
- [x] Task 6.19: 승인 예산 화면과 변경한 화면을 5개 해상도로 캡처해 검토한다

#### Quality Gate

- [ ] 공통 품질 기준을 모두 충족했다
- [x] 변이 확인(미산정 승인 허용, 예상 이전 승인 예산 확인 제거, 기준 0의 증감률 계산, 조건이 다른 비교의 가격 변경 표시, 스냅숏을 실행에서 다시 읽기)을 검출했다
- [x] 마이그레이션 0005를 적용했다
- [x] 모듈 설계서 M06 완료 조건 6개를 테스트로 확인했다(Notes에 테스트 이름 기록)
- [x] Clean Architecture: 비교 가능성과 차이 계산은 도메인 함수이고, 화면은 비교 결과 DTO만 표시한다

**완료 조건**: 예산 승인자가 완전한 실행만 승인하고, 대체와 철회 이력을 화면과 감사 기록에서 확인하며, 승인 예산과 최근 개정본 전망의 차이를 변경 원인과 함께 확인한다.

---

### Phase 7: 공개 링크, 가져오기, 보안과 운영

**Goal**: 개정본 공개 링크의 발급, 조회, 폐기, 브라우저 저장 시나리오 가져오기, 공유 링크 시나리오의 프로젝트 저장을 구현한다. 또한 보안 머리글, 익명 요청 제한, 개인정보 처리 안내 보완, 백업과 복원 시험, 운영 문서를 완성하고, 2B 전체 성공 기준을 확인한다.
**Status**: In Progress
**예상 시간**: 16~22시간
**선행 조건**: 단계 6 완료. 결정 D8(백업 방식)은 7-8 시작 전에 확정한다

#### 7-1 도메인, 스키마(마이그레이션 0006), 어댑터

**RED**
- [x] Test 7.1: `test/unit/domain/platform/sharing/public-link.test.ts`
  - '폐기는 한 번만 기록하고, 이미 폐기한 링크의 폐기는 같은 결과다'
  - '개정본당 활성 링크 한도를 확인한다'
- [x] Test 7.2: `test/unit/infrastructure/system/crypto-token-generator.test.ts`
  - '토큰은 32바이트 난수의 base64url 43자이고, 1,000개가 서로 다르다'
- [x] Test 7.3: `test/integration/db/public-links-schema.test.ts`
  - '토큰 해시는 고유하다', '폐기 열 외의 UPDATE와 DELETE, TRUNCATE는 실패한다', '다른 조직의 개정본은 참조할 수 없다'

**GREEN**
- [x] Task 7.4: `src/domain/platform/sharing/public-link.ts`, `src/infrastructure/system/crypto-token-generator.ts`, `src/infrastructure/db/schema/sharing.ts`, `drizzle/0006_public_links.sql`, 저장소 어댑터

#### 7-2 공개 링크 유스케이스와 API

**RED**
- [x] Test 7.5: `test/unit/application/platform/use-cases/sharing/*.test.ts`(U48~U53)
  - '발급 응답에만 토큰과 주소가 있고, 저장소에는 해시만 저장한다'
  - '안내 확인 값이 없으면, VALIDATION_FAILED다'
  - '관리자가 링크를 폐기하면, 감사 기록의 byAdmin이 true이고, 편집자가 폐기하면, false다'
  - '공개 조회 응답의 키 목록은 명세와 같고, 조직, 프로젝트, 작성자 정보가 없다'
- [x] Test 7.6: `test/integration/http/public-links.test.ts`
  - G1~G6의 성공 상태와 응답 구조
  - '없는 토큰, 폐기한 링크, 형식이 잘못된 토큰의 응답 상태와 본문이 같다(requestId 제외)'
  - 'G5, G6 응답은 no-store, noindex, no-referrer 머리글을 포함한다'
  - '공개 조회는 DB에 쓰지 않는다'(쿼리 기록으로 확인)

**GREEN**
- [x] Task 7.7: U48~U53, `src/app/api/scenario-revisions/[revisionId]/public-links/route.ts`, `src/app/api/public-links/[linkId]/revoke/route.ts`, `src/app/api/organizations/[organizationId]/public-links/route.ts`, `src/app/api/shared-revision/**`

#### 7-3 공개 링크 화면과 관리

**RED**
- [x] Test 7.8: `test/unit/presentation/platform/shared-revision.test.tsx`, `public-links-panel.test.tsx`
  - 발급 창의 안내 문구와 확인 선택 상자, 한 번만 표시하는 주소와 복사 버튼, 창을 닫은 뒤 주소를 다시 표시하지 않음
  - 공개 링크 보기의 오류 문구(세 경우 같음)
- [x] Test 7.9: 플랫폼 E2E `test/e2e/platform/public-links.spec.ts`(FL11)
  - '편집자가 링크를 발급하고, 로그인하지 않은 브라우저 문맥에서 링크를 열어 개정본과 결과를 확인한다'
  - '링크 화면의 요청 목록에 토큰이 포함된 주소가 없다'
  - '관리자가 조직 설정의 공개 링크 탭에서 링크를 폐기하면, 같은 주소가 열리지 않는다'
  - '로그인한 편집자는 공개 링크 개정본을 내 프로젝트로 복사한다'

**GREEN**
- [x] Task 7.10: `src/app/shared/page.tsx`, `shared-revision.tsx`, 개정 이력 화면의 '공개 링크' 탭, 조직 설정의 '공개 링크' 탭

#### 7-4 브라우저 저장 시나리오 가져오기

**RED**
- [x] Test 7.11: `test/unit/application/platform/use-cases/imports/import-browser-scenarios.test.ts`(U54)
  - '스키마 버전 1, 2 항목을 변환해 가져온다'
  - '대상 프로젝트에 같은 입력의 개정본이 있으면, duplicate다'
  - '이름이 겹치면, 번호를 추가한 이름으로 만든다'
  - '잘못된 항목은 invalid와 fieldErrors이고, 다른 항목의 저장을 중단하지 않는다'
  - '사용량 한도를 넘으면, 429로 전체를 거부한다'
  - '항목이 51개 이상이면, 422 VALIDATION_FAILED로 전체를 거부한다'
- [x] Test 7.12: 플랫폼 E2E `test/e2e/platform/import.spec.ts`(FL12)
  - '브라우저 저장소에 버전 1, 버전 3, 읽을 수 없는 항목을 준비하고, 가져오면, 결과 표가 만듦 2개와 읽을 수 없는 항목 수를 표시한다'
  - '가져온 항목을 브라우저 목록에서 삭제를 선택하면, 가져온 항목만 삭제한다'

**GREEN**
- [x] Task 7.13: U54, `src/app/api/projects/[projectId]/imports/route.ts`(본문 2MB), `import-dialog.tsx`

#### 7-5 공유 링크 시나리오의 프로젝트 저장

**RED**
- [x] Test 7.14: 플랫폼 E2E `test/e2e/platform/share-link-save.spec.ts`
  - '2A 공유 링크(스키마 버전 1, 2, 3의 고정 문자열)로 연 시나리오를 로그인 뒤 프로젝트에 저장하면, 개정본의 출처가 share_link다'

**GREEN**
- [x] Task 7.15: 저장 창의 출처 지정, 로그인 전후의 입력 보관(FL3)과 연결

#### 7-6 보안 머리글, 익명 요청 제한, DB 역할, 문구 검사

**RED**
- [x] Test 7.16: 공개 E2E `test/e2e/security-headers.spec.ts`
  - '모든 화면과 API 응답이 보안 머리글 표의 값을 포함한다'
- [x] Test 7.17: `test/unit/presentation/copy-rules.test.ts`
  - 'copy.ts의 문구에 금지 표현(최적, 정확, 실시간, 검증 완료)이 없다'
  - '출처 없이 최신을 사용한 문구가 없다'
- [x] Test 7.18: 앱의 메모리 제한을 구현하는 경우의 테스트는 적용하지 않는다. Vercel WAF를 선택했고, 운영 문서에 61번째 요청의 429 확인 절차를 기록했다. 외부 규칙의 게시와 실제 제한 확인은 사용자 승인을 기다린다

**GREEN**
- [x] Task 7.19: `next.config.ts`의 `headers()`, 빌드 결과의 정적 렌더링 재확인. 같은 머리글은 마지막 규칙이 적용되므로, `/shared`의 `no-referrer` 규칙은 전체 규칙 뒤에 배치한다
- [x] Task 7.20: 익명 조회 API(G5, G6, A2~A4)의 요청 수 제한 방식을 결정한다. Vercel Firewall(Hobby 요금제의 규칙 수와 요청 수 제한 기능)을 조사하고, 사용할 수 없으면, 함수 인스턴스 메모리의 제한(IP 해시별 분당 60회)을 구현한다. 익명 요청은 DB에 쓰지 않으므로, DB 테이블 방식은 사용하지 않는다. 결정과 근거를 Notes에 기록한다
- [x] Task 7.21: 앱 전용 DB 역할(감사 테이블 INSERT, SELECT만 허용)의 적용을 판단한다. Neon 미리보기 브랜치의 역할 복사 여부(조사 확인 항목 N7)를 확인하고, 적용하면, 운영 문서에 절차를, 적용하지 않으면, 이유를 기록한다

#### 7-7 개인정보 처리 안내 보완과 운영 문서

- [x] Task 7.22: 개인정보 처리 안내에 공개 링크, 공유 링크, 백업 절을 추가하고, 단위 테스트를 갱신한다
- [x] Task 7.23: `docs/operations/platform-runbook.md`를 완성한다(환경 변수, 배포와 마이그레이션, 백업과 복원, 주간 점검 기록 표, 주간 점검용 SQL(전체 조직의 최근 7일 실패 실행 수, 사용량 행과 실제 합계 비교), 장애 대응, 비밀 값 교체, 계정 삭제와 데이터 삭제 요청, 미리보기 브랜치 정리, 과거 엔진으로 결과 재현). DB 역할 비밀번호 교체 절차는 Neon과 Vercel 문서를 확인해 기록한다(조사 확인 항목 N6)

#### 7-8 백업과 복원 시험(결정 D8)

- [ ] Task 7.24(사용자): 운영자 PC의 별도 `.env.backup.local`에 `BACKUP_DATABASE_URL`, `BACKUP_PASSPHRASE`를 등록하고, 주기·보관 위치를 확정한다. GitHub 비밀 값과 CI는 사용하지 않는다
- [x] Task 7.25: 직접 실행 스크립트 `scripts/db-backup.ts`를 추가하고, 실제 WASM `pg_dump --format=plain --inserts --no-owner --no-privileges`로 1회 로컬 시험의 암호화 백업 파일을 만들었다. 운영 백업은 비밀 값 등록 뒤 실행한다
- [x] Task 7.26: `scripts/db-restore-check.ts`로 백업을 PGlite에 복원하고(psql 전용 명령 `\restrict`, `\unrestrict` 줄 제외), 과거 실행과 기준정보 릴리스, 승인 예산과 실행, 조직과 구성원 자격의 연결, 행 수, 결과 해시를 원본과 비교한다(M08 완료 조건). 결과를 운영 문서와 Notes에 기록한다

#### 7-9 최종 확인

- [x] Task 7.27: 플랫폼 E2E `test/e2e/platform/cross-organization.spec.ts`: 조직 B의 편집자가 조직 A의 ID로 엔드포인트(B2~B8, B12, D1~D17, E1~E5, F1~F5, G1~G4, H1)와 화면 경로를 요청해 404와 '대상을 찾을 수 없다'를 확인한다. 또한 조직 A의 초대를 수락하거나 거절하는 요청(B10, B11)은 403 `INVITATION_EMAIL_MISMATCH`인지 확인한다
- [x] Task 7.28: 성공 기준 16개를 항목별로 확인하고, 확인한 테스트 이름이나 확인 절차를 Notes에 기록한다
- [x] Task 7.29: 1차 성공 기준 8개와 2A 성공 기준 10개를 다시 확인한다
- [x] Task 7.30: 새 화면 전체와 문맥 막대 3가지 상태, 조회 화면 6개를 5개 해상도로 캡처해 검토한다
- [ ] Task 7.31: 사용자 확인을 받아 단계 7을 main에 반영하고, `phase2b-7` 태그를 추가한다. 프로덕션에서 공개 링크의 발급, 조회, 폐기를 확인한다

#### Quality Gate

- [ ] 공통 품질 기준을 모두 충족했다
- [x] 변이 확인(공개 응답에 조직 이름 포함, 폐기한 링크 조회, 토큰 원문 저장, 가져오기 중복 확인 제거, 로그에 공개 링크 토큰 기록)을 검출했다
- [x] 마이그레이션 0006을 적용했다
- [x] 백업 복원 시험을 1회 수행했다
- [x] 성공 기준 16개, 1차 성공 기준 8개, 2A 성공 기준 10개를 확인했다
- [x] 보안 머리글 적용 뒤에도 조회 화면 6개가 정적 렌더링이다
- [x] 다른 조직 차단 E2E가 대상 엔드포인트(B2~B8, B12, D1~D17, E1~E5, F1~F5, G1~G4, H1, B10과 B11은 403)와 화면 경로에서 통과했다

**완료 조건**: 2B의 성공 기준을 모두 충족하고, 운영 문서와 백업 절차가 동작하며, 프로덕션에서 공개 링크와 가져오기가 동작한다.

## Risk Assessment

| 번호 | Risk | Probability | Impact | Mitigation |
|------|------|:---:|:---:|------------|
| R1 | Clerk 개발 인스턴스로 프로덕션을 운영하므로(결정 D10), 사용자 100명 한도와 완화된 보안 수준이 적용된다 | Med | Med | 내부 용도와 사용자 수를 운영 문서의 월간 확인 항목으로 기록한다(S17). 사용자가 80명을 넘거나 외부 고객에게 제공하기 전에 도메인 구매와 프로덕션 인스턴스 전환을 결정하고, 전환 절차(사용자 재가입과 기존 사용자 행의 재연결)는 전환을 결정할 때 별도 계획으로 작성한다 |
| R2 | 제한한 matcher(인증이 필요한 `/api/` 경로만 포함)에서 세션 확인이 동작하지 않거나, 인증 경로가 matcher에서 빠진다(조사 확인 항목 C8) | Low | Med | Clerk 문서는 matcher가 포함한 경로에서 `auth()`가 동작한다고 명시한다. 4-2에서 개발 인스턴스로 확인하고, matcher 포함 여부를 경로 표로 확인하는 테스트(Test 4.9)를 유지한다. 동작하지 않으면, 공식 기본 matcher를 사용하고, 함수 호출 증가(조사 확인 항목 C7)를 측정한다 |
| R3 | `ClerkProvider`와 계정 영역이 조회 화면을 동적 렌더링으로 바꾸거나, 방문자에게 쿠키와 외부 요청을 추가한다(조사 확인 항목 C6, C10) | Med | High | `check-static-routes` 스크립트로 빌드마다 확인하고, 방문자의 쿠키와 요청을 측정해 개인정보 처리 안내에 반영한다. 허용할 수 없는 쿠키가 있으면, 계정 영역은 로그인 버튼만 표시하고, Clerk는 로그인 화면과 플랫폼 화면에서만 불러오는 방식으로 전환한다 |
| R4 | 조회 화면의 JavaScript가 Clerk 번들만큼 증가한다 | Med | Low | 성능 기준(2A 대비 60KB gzip)으로 측정하고, 초과하면, R3의 전환 방식을 적용한다 |
| R5 | Neon Free 요금제의 저장 용량(0.5GB), compute(월 100 CU-hour), 브랜치 수(10개)를 초과한다 | Low | Med | 사용량 한도(결정 D6), 조직당 저장 용량 한도, 주 1회 점검, 70% 알림 기준, 미리보기 브랜치 삭제 절차를 적용한다 |
| R6 | DB 재시작(5분 미사용 뒤 중지) 뒤 첫 요청이 느리다 | High | Low | 연결 제한 시간과 재시도를 설정하고, 화면은 로딩 상태를 표시한다. 성능 기준은 재시작 지연을 별도 항목(3초 이하)으로 측정한다 |
| R7 | PGlite 테스트가 Neon의 동시성, 버전, 역할 동작을 재현하지 못한다 | Med | Med | 같은 마이그레이션 SQL을 PGlite와 Neon에 적용하고, 동시 저장과 동시 승인은 프로덕션 배포 확인 절차에서 확인한다(5-10, 6-6). 또한 Neon의 Postgres 주 버전을 18로 맞춘다(조사 확인 항목 N4) |
| R8 | Drizzle journal 시각 순서 때문에 마이그레이션이 오류 없이 건너뛰어진다 | Low | High | 파일 번호와 journal 시각의 순서 테스트(Test 1.14, `test:coverage`에 포함)를 실행하고, 배포 로그에서 적용한 파일 목록을 확인한다. 또한 `pnpm db:check`의 스키마 변경 누락 확인(임시 폴더의 `drizzle-kit generate`)으로 스키마와 SQL의 차이를 확인한다. `drizzle-kit check`는 마이그레이션 기록의 충돌만 확인하기 때문이다 |
| R9 | 서버 계산 결과가 브라우저 결과와 다르거나, 엔진과 기준정보 변경으로 결과 해시가 바뀐다 | Med | High | 기본 시나리오 계산 키, 합성 시나리오 결과 해시, 번들 기준정보 내용 해시의 고정값 테스트와 계산 동일성 테스트를 유지한다. 또한 화면은 저장한 실행과 현재 계산의 계산 키가 다르면, 차이를 표시한다 |
| R10 | 저장 흐름 변경(문맥 막대, `?rev=`, 버튼 이름)으로 2A 기능이 회귀한다 | Med | High | 2A E2E 184개를 플랫폼 설정 없이 실행하고, 공유 링크 스키마 버전 1, 2, 3의 고정값 테스트를 유지한다 |
| R11 | 문맥 막대 요소가 늘어 1440×900, 1536×864에서 줄바꿈이나 배치 이동이 생긴다 | Med | Med | 5-8에서 문맥 막대 3가지 상태를 5개 해상도로 캡처하고, 1행과 2행 상태의 고정 위치 E2E를 추가한다 |
| R12 | 멱등 처리와 동시 요청 처리의 결함으로 중복 저장이나 잘못된 409가 발생한다 | Med | High | 공통 서비스(`IdempotentCommand`)로 한 곳에서 구현하고, 재전송, 다른 본문, 처리 중 요청의 통합 테스트와 변이 확인을 수행한다. 또한 E2E에서 응답을 버린 뒤 재시도하는 경우를 확인한다 |
| R13 | 마이그레이션 실패로 배포가 중단된다 | Low | High | 빌드 명령이 마이그레이션을 먼저 실행하므로, 실패하면, 새 배포가 만들어지지 않고, 이전 배포가 계속 서비스된다. 마이그레이션은 추가 변경만 포함하고, 기존 데이터가 있는 PGlite DB에서 먼저 적용한다 |
| R14 | 비밀 값이 로그, 오류 메시지, 캡처, 커밋에 노출된다 | Low | High | 설정 해석 오류는 변수 이름만 포함하고, 로그 정책은 요청 본문과 토큰을 기록하지 않는다. 또한 `.env.local`, `.env.platform.local`, Playwright 저장 상태는 커밋에서 제외하고, 유출 시 운영 문서의 교체 절차를 수행한다 |
| R15 | 누구나 가입할 수 있는 구조를 대량 가입, 저장 용량 전체 사용, 공개 링크 남용에 사용한다 | Med | Med | 사용량 한도와 하루 저장 수, 조직당 저장 용량 한도, 익명 조회 API의 요청 수 제한(7-6), 관리자의 공개 링크 폐기를 적용한다 |
| R16 | 개인정보 보호법의 고지 요건(국외 이전 포함)을 충족하지 못한다(조사 확인 항목 C12) | Med | High | 개인정보 처리 안내에 처리 위탁과 국외 이전(Clerk 미국, Neon 싱가포르, Vercel 호스팅)을 기재한다. 법률 검토는 사용자가 판단할 사항이므로, 서비스를 외부에 안내하기 전 검토를 권고하고, Notes에 기록한다 |
| R17 | Vercel Hobby 요금제의 비상업적 사용 조건을 위반한다(조사 확인 항목 C2) | Low | Med | 결정 D9에서 사용 목적을 확인하고, 상업적 사용을 시작하기 전에 Pro 요금제로 전환한다 |
| R18 | 플랫폼 E2E가 외부 서비스(Clerk 개발 인스턴스)의 장애나 요청 한도로 실패한다 | Med | Med | 단위와 통합 테스트는 Clerk 없이 실행한다. 또한 E2E 실패 시 Clerk 응답 오류와 앱 오류를 구분해 기록하고, 로그인 저장 상태를 재사용해 로그인 요청 수를 줄인다 |
| R19 | Clerk 웹훅의 지연이나 전송 실패로 삭제한 사용자의 정보가 남는다(조사 확인 항목 C13) | Low | Med | 주 1회 점검에서 Clerk 대시보드의 실패 전송을 확인하고, 재전송 절차를 운영 문서에 기록한다. 또한 웹훅 처리는 중복 요청에 같은 결과를 반환한다 |
| R20 | 미리보기 배포의 DB 브랜치가 프로덕션 데이터를 복사한다(조사 확인 항목 N8) | Med | Med | 미리보기 배포는 사용자가 승인한 경우만 만들고, Vercel 배포 보호를 미리보기에 유지한다(S12). 스키마만 복사하는 설정이 있으면, 1-6에서 적용 여부를 사용자에게 묻는다 |
| R21 | 백업 방식(결정 D8) 확정 전에 6시간이 지난 데이터 오류를 발견하면, 복원할 수 없다 | Low | High | 단계 5 반영 전까지 서버 저장 기능을 외부에 안내하지 않는다. 또한 단계 7 전에 사용자 데이터가 생기면, 사용자 승인 뒤 Neon 수동 스냅숏(Free 요금제 1개)을 만든다 |
| R23 | Instant Rollback 뒤 Vercel이 프로덕션 도메인의 자동 연결을 꺼, 수정 커밋이 배포되어도 프로덕션에 반영되지 않는다 | Med | Med | 장애 대응 절차에 수정 배포의 승격(`vercel promote`) 단계를 포함하고, 단계 반영마다 `/api/health`의 `commit`을 확인한다 |
| R24 | 도구 환경의 차이(`server-only`의 테스트 환경 예외, `.env.local`의 플랫폼 변수, `pg_dump` 18의 psql 전용 명령)로 품질 명령이 계획대로 실행되지 않는다 | Med | Med | Vitest 별칭, `.env.platform.local` 분리, 복원 스크립트의 psql 명령 제외를 단계 1, 4, 7의 작업에 포함하고, 각 명령을 처음 추가한 단계에서 실행해 확인한다 |
| R22 | 조사 결과의 버전과 요금제 한도가 구현 시점과 다르다 | Med | Low | 패키지는 특정 버전으로 고정하고, 설치 화면과 요금제 화면의 문구를 설치 시점에 Notes에 기록한다 |

### 조사 확인 항목

계획 작성 전 조사(2026-09-27)에서 공식 문서로 확인하지 못했거나 문서끼리 다른 항목이다. 각 항목은 표의 시점에 확인하고, 결과를 Notes에 기록한다.

| 번호 | 확인할 내용 | 확인 시점 | 확인 방법과 결과에 따른 조치 |
|------|-------------|-----------|------------------------------|
| C1 | Clerk 프로덕션 인스턴스를 `*.vercel.app` 주소만으로 운영할 수 있는지(인증 메일 발송 포함) | 계획 승인(결정 D10) | 운영할 수 없다(Clerk 배포 문서, 2026-09-27 기술 검토). 따라서 사용자가 도메인을 구매하지 않고, 개발 인스턴스로 운영하기로 결정했다(2026-09-27) |
| C2 | Vercel Hobby 요금제의 비상업적 사용 조건이 서비스에 맞는지 | 계획 승인(결정 D9) | 사용자가 비상업적 내부 용도임을 확인했다(2026-09-27) |
| C3 | Hobby 팀에서 Clerk 유료 기능을 Vercel로 구매할 수 있는지 | 필요할 때 | 조직 역할을 Postgres에 저장하므로, 2B에는 필요하지 않다. 유료 기능이 필요해지면, 확인한다 |
| C4 | Clerk Hobby 요금제의 세션 유지 기간(7일 고정)과 다단계 인증 미지원 | 4-0 | 요금제 화면을 확인하고, Notes에 기록한다 |
| C5 | 초대 전용 가입 모드의 요금제 제한 | 필요할 때 | 결정에 따라 누구나 로그인하므로, 2B에는 필요하지 않다 |
| C6 | 로그인하지 않은 방문자가 조회 화면에서 받는 쿠키와 외부 요청 | 4-2(Task 4.16) | Playwright로 쿠키와 요청 목록을 기록하고, 개인정보 처리 안내와 비교한다. 허용할 수 없으면, R3의 전환 방식을 적용한다 |
| C7 | `proxy.ts`로 인한 함수 호출 수와 Active CPU 증가 | 4-9(Task 4.42) | Vercel Observability의 값을 Hobby 한도(호출 100만 회, Active CPU 4시간)와 비교한다 |
| C8 | 제한한 matcher에서 Route Handler의 `auth()`가 동작하는지 | 4-2(Task 4.17) | Clerk 문서는 matcher가 포함한 경로에서 동작한다고 명시한다(2026-09-27 기술 검토). 개발 인스턴스의 로그인과 API 요청만 확인한다 |
| C9 | 네트워크 없이 세션을 확인하는 설정의 환경 변수 이름 | 필요할 때 | 2B는 사용하지 않는다 |
| C10 | `proxy.ts` 추가 뒤 Clerk 키 없이 공개 E2E가 통과하는지 | 4-2(Task 4.16) | 키 없이 공개 E2E를 실행한다. 실패하면, 미설정 모드의 통과 함수를 수정한다 |
| C11 | Clerk ID의 길이와 문자 구성 | 확인하지 않는다 | `text`로 저장하고, 접두사를 검사하지 않는다 |
| C12 | 개인정보 보호법의 국외 이전 고지 요건 | 4-8, 7-7 | 법 제28조의8과 개인정보보호위원회 설명을 2026-09-28에 확인했다. 단계 4 안내는 처리 사실의 초안이며, 운영자 연락처·구체적 이전 항목과 시기·거부 절차를 채우고 외부 안내 전 법률 검토를 받는다(R16) |
| C13 | Clerk 웹훅의 재시도 일정 | 4-4 | Clerk 웹훅 문서를 확인하고, 운영 문서에 기록한다 |
| C14 | 로그인 구성 요소, 로그인 주소 환경 변수, 사용자 삭제 API의 세부 동작 | 4-3 | Clerk 문서를 확인한 뒤 구현하고, 결과를 Notes에 기록한다 |
| C15 | Clerk Marketplace 설치에서 연결 환경을 선택할 수 있는지와, 사용자가 추가한 Production 키가 통합의 동기화로 바뀌지 않는지 | 4-0(Task 4.3) | 설치 화면과 설치 뒤 `vercel env ls`로 확인한다. 동기화가 Production 값을 바꾸면, Clerk를 Marketplace 통합 없이 직접 연결하는 방식으로 바꾼다 |
| N1 | Vercel이 청구하는 Neon Free 한도가 Neon 요금제 문서와 같은지 | 1-6 | 설치 화면의 요금제 문구를 기록하고, 설치 뒤 Neon 콘솔의 사용량 화면과 비교한다 |
| N2 | Development와 Production 변수가 가리키는 Neon 브랜치 | 1-6 | 값을 출력하지 않는 스크립트로 변수의 엔드포인트와 Neon 콘솔의 브랜치 엔드포인트가 같은지만, 확인한다. Development가 프로덕션 데이터를 가리키면, Development 연결을 해제한다 |
| N3 | 미리보기 브랜치의 부모 브랜치 | 첫 미리보기 배포 뒤 | Neon 콘솔의 브랜치 구조를 확인한다 |
| N4 | Postgres 주 버전의 선택 가능 여부와 기본값 | 1-6 | 설치 화면을 확인하고, 설치 뒤 `SELECT version()`을 실행한다. 18을 선택할 수 있으면, 18을 사용한다 |
| N5 | `PGHOST`가 연결 풀 주소인지 | 1-6 | 호스트 이름에 `-pooler`가 포함되는지만, 출력해 확인한다 |
| N6 | Vercel 관리형 설치의 DB 역할 비밀번호 교체 방법 | 7-7 | 운영 문서를 작성할 때 Neon과 Vercel 문서를 확인한다 |
| N7 | SQL로 만든 DB 역할이 미리보기 브랜치에 복사되는지 | 7-6(Task 7.21) | 앱 전용 역할의 적용을 판단할 때 확인한다 |
| N8 | 스키마만 복사하거나 익명화한 미리보기 브랜치를 만들 수 있는지 | 1-6 | 통합 설정 화면과 Neon 문서를 확인한다(R20) |
| N9 | main에 나중에 추가한 마이그레이션이 기존 미리보기 브랜치에 없는지 | 첫 미리보기 배포 뒤 | 미리보기 빌드의 `db:deploy`가 마이그레이션을 적용하는지 확인한다 |
| N10 | 미리보기 브랜치 설정을 끄면 미리보기 배포가 프로덕션 브랜치를 사용하는지 | 필요할 때 | 2B는 미리보기 브랜치를 사용하므로, 설정을 바꿀 때 확인한다 |
| N11 | `vercel env run -e production`으로 민감 변수를 읽을 수 있는지 | 필요할 때 | 수동 프로덕션 마이그레이션이 필요할 때, 값 대신 설정 여부만 출력하는 명령으로 확인한다 |
| N12 | 즉시 복원이 만든 백업 브랜치가 브랜치 한도(10개)에 포함되는지 | 첫 복원 뒤 | Neon 콘솔의 브랜치 수를 확인한다 |
| N13 | 브랜치 한도 초과로 미리보기 배포가 실패하는 경우 | 운영 점검 | 주 1회 점검에서 브랜치 수를 확인하고, 병합한 브랜치의 미리보기 브랜치를 삭제한다 |
| N14 | Windows 긴 경로에서 모듈을 불러오지 못하는 원인 | 필요할 때 | 저장소와 작업 트리를 짧은 경로에 유지하고, 오류가 발생하면, 재현한다 |
| V1 | `sin1` 함수 지역의 설정 방법 | 1-5, 1-6 | `vercel.json`의 `regions`를 설정하고, 응답 머리글 `x-vercel-id`의 함수 지역을 확인한다 |
| V2 | Vercel 방화벽과 요청 수 제한 기능 | 7-6(Task 7.20) | Hobby 요금제에서 사용할 수 있는 기능을 조사하고, 방식을 결정한다 |

## Rollback Strategy

모든 단계에 공통으로 적용하는 규칙이다. 먼저 배포 직후 문제가 발견되면, Vercel의 Instant Rollback으로 직전 배포를 즉시 복원한다(Hobby 요금제는 직전 배포만 가능). 다음으로 main에서 단계의 병합 커밋을 되돌리는 커밋(`git revert -m 1 <병합 커밋>`)을 만들어, 다음 배포가 같은 문제를 다시 배포하지 않게 한다. 마지막으로 Instant Rollback 뒤에는 프로덕션 도메인의 자동 연결이 꺼지므로, 되돌리는 커밋의 배포를 대시보드의 'Promote' 또는 `vercel promote`로 프로덕션에 연결해 자동 연결을 복구하고, `/api/health`의 `commit`을 확인한다.

마이그레이션은 테이블, 열, 트리거 추가만 포함하므로, DB 스키마는 되돌리지 않는다. 따라서 이전 코드는 추가된 테이블을 사용하지 않은 채 동작하고, 같은 단계를 다시 반영하면, 기존 데이터를 그대로 사용한다. 반면 데이터 변경이 필요한 수정은 되돌리는 커밋이 아니라 새 마이그레이션으로 수행한다.

### If Phase 1 Fails

- 되돌릴 코드: `src/infrastructure/config/`, `src/infrastructure/db/`, `src/infrastructure/http/`, `src/app/api/health/`, `scripts/db-deploy.ts`, `scripts/db-local.ts`, `drizzle/`, `vercel.json`, `.dependency-cruiser.cjs`의 새 규칙, `vitest.config.mts`의 `db` 프로젝트
- 설정: `vercel.json`을 되돌리면, 빌드 명령과 함수 지역이 이전 값(`iad1`)으로 돌아간다. `PLATFORM_REQUIRED`를 삭제해야 이전 코드가 설정 확인 없이 빌드된다
- 외부 서비스: Neon 통합은 유지한다. 2B를 중단하면, 사용자가 Vercel의 Integrations 화면에서 Neon을 제거한다
- 사용자 영향: 조회 화면은 DB를 사용하지 않으므로, 영향이 없다

### If Phase 2 Fails

- 되돌릴 코드: 기준정보 스키마와 DB 저장소, 적재 유스케이스, `src/app/api/catalog/`, 계산 동일성 테스트
- DB: `reference_releases`, `model_catalogs`는 사용되지 않은 채 남는다
- 사용자 영향: 조회 화면은 번들 JSON을 계속 사용하므로, 영향이 없다

### If Phase 3 Fails

- 되돌릴 코드: `src/domain/platform/`의 권한, 조직, 감사 규칙, `src/application/platform/`의 조직 유스케이스와 공통 서비스, 저장소 어댑터, `src/app/api/organizations/`, `src/app/api/invitations/`, `src/app/api/me/`
- DB: 0002의 테이블은 남는다. 감사 기록 트리거는 수정과 삭제를 거부하므로, 시험 데이터 정리가 필요하면, 사용자 승인 뒤 트리거를 일시 해제하는 운영 절차를 따른다
- 사용자 영향: 화면이 없으므로, 영향이 없다

### If Phase 4 Fails

- 되돌릴 코드: Clerk 어댑터, `src/proxy.ts`, `layout.tsx`의 `ClerkProvider`, 계정 영역, 로그인, 내 계정, 조직 설정, 감사 기록, 개인정보 처리 안내 화면, 웹훅 경로, Clerk 패키지
- 설정: `PLATFORM_REQUIRED`를 `database`로 되돌린다. Clerk 대시보드의 웹훅 엔드포인트를 비활성화해 실패 전송이 쌓이지 않게 한다
- 외부 서비스: 2B를 중단하면, 사용자가 Clerk 통합을 제거한다. Clerk 사용자와 DB의 사용자 행은 남으므로, 개인정보 처리 안내의 보관 기준에 따라 삭제 여부를 결정한다
- 사용자 영향: 조회 화면은 2A와 같아지고, 로그인한 사용자는 계정 기능을 사용할 수 없다

### If Phase 5 Fails

- 되돌릴 코드: 프로젝트와 개정본의 도메인, 유스케이스, 어댑터, API, 플랫폼 화면 4개, 문맥 막대 저장 흐름, `scenario-store`의 개정본 문맥, 2A 넘김 항목의 변경
- DB: 0004의 테이블과 저장한 데이터는 남는다. 따라서 되돌린 기간에는 사용자가 저장한 프로젝트를 열 수 없으므로, 되돌리기보다 원인 수정 배포를 우선하고, 되돌리면, 서비스 공지 문구를 사용자와 정한다
- 사용자 영향: 브라우저 저장과 공유 링크는 2A와 같이 동작한다. 버튼 이름 '브라우저 저장·불러오기'는 '저장·불러오기'로 돌아간다

### If Phase 6 Fails

- 되돌릴 코드: 승인 예산의 도메인, 유스케이스, 어댑터, API, 승인 예산 화면, 개정 이력의 승인 동작, 실험 시나리오 저장 버튼
- DB: 0005의 승인 예산 행은 남는다. 다시 반영하면, 이력이 그대로 표시된다
- 사용자 영향: 프로젝트와 시나리오 저장은 계속 동작하고, 승인 예산 화면만 사라진다

### If Phase 7 Fails

- 되돌릴 코드: 공개 링크의 도메인, 유스케이스, 어댑터, API, 공개 링크 보기와 관리 화면, 가져오기, 보안 머리글, 요청 수 제한, 백업 작업 흐름
- DB: 0006의 공개 링크 행은 남는다. 되돌린 기간에는 발급한 링크가 열리지 않고, 다시 반영하면, 폐기하지 않은 링크가 다시 열린다
- 설정: 백업 작업 흐름을 비활성화하고, 저장소 비밀 값은 사용자가 유지 여부를 결정한다
- 사용자 영향: 보안 머리글을 되돌리면, 2A의 머리글 상태로 돌아간다. 따라서 보안 머리글만 문제이면, 머리글 설정만 수정해 다시 배포한다

## Progress Tracking

| 단계 | 상태 | 진행률 | 시작일 | 완료일 | 태그 |
|:---:|------|:---:|------|------|------|
| 1 | Complete | 100% | 2026-09-27 | 2026-09-28 | `phase2b-1`(main 반영) |
| 2 | In Progress | 92% | 2026-09-28 | | |
| 3 | In Progress | 98% | 2026-09-28 | | |
| 4 | In Progress | 70% | 2026-09-28 | | |
| 5 | In Progress | 86% | 2026-09-28 | | 로컬 저장 흐름·변이 확인 완료, 내레이터 확인과 운영 확인 대기 |
| 6 | In Progress | 88% | 2026-09-28 | | 로컬 구현·변이·품질 명령 완료, 운영 확인 대기 |
| 7 | In Progress | 92% | 2026-09-28 | | 로컬 구현·전체 품질·최종 확인 완료, 운영 설정·기능·태그 확인 대기 |

Overall: 89%(2026-09-29, 계획 체크박스 273개 중 242개 완료). 진행률은 완료한 체크박스의 비율이다. 운영 DB 적용 5개 항목을 완료했으며, 운영 인증·기능·사용자 확인과 태그를 포함한 항목은 미완료로 유지한다. GitHub CI는 적용 대상에서 제외한다.

## Notes & Learnings

### main 반영과 운영 DB 적용(2026-09-29)

- 사용자 승인으로 단계 2~7과 2C 단계 1의 코드를 main에 함께 반영했다(3f347a8). 기존 2B 브랜치와 작업 이력을 보존했고, GitHub CI는 사용하지 않았다.
- 품질 명령 11개·단위와 통합 테스트 3,155개·공개 E2E 194개·실제 Clerk 플랫폼 E2E 33개를 다시 통과했다. 운영 빌드가 Postgres 18에 0001~0007을 적용했고, 공개 상태·가격 조회의 커밋·DB·내용 해시를 확인했다.
- Production의 Clerk 공개 키·비밀 키·관리자 이메일 변수는 아직 없다. 운영 보호 API는 503 PLATFORM_NOT_CONFIGURED를 반환하며, Preview의 3개 변수를 Production에도 적용하는 별도 승인을 요청했다. 운영 인증·저장·승인·공개 링크·DB 유지·백업·사용자 검증과 태그는 미완료로 유지한다.


### 계획 작성 시 기록(2026-09-27)

- 조사 결과(패키지 버전, 요금제 한도, 설치 화면의 선택 항목)는 2026-09-27 기준이다. 따라서 설치와 의존성 추가 시점에 다시 확인하고, 다른 값은 Notes & Learnings 절에 기록한다.
- 조사 중 공급업체 문서에 포함된 AI 도구 대상의 안내 문장은 자료로만 취급했다. 계획의 설치 절차는 공식 설치 문서와 조사 결과로 정했고, 사용자가 수행할 작업은 '사용자가 직접 수행하는 작업' 표에 정리했다.
- 계획 승인 뒤 단계 1 시작 전에 다음 문서를 갱신한다(Task 1.0). 먼저 로드맵(`PLAN_phase2-roadmap.md`)의 2B 절에 2B 계획의 결정 K21(저장 포트), K25(화면 용어), K27(실험 시나리오), K29(내보내기 작업 테이블 없음)를 반영한다. 다음으로 로드맵의 2C 절에 저장형 비교 기록(K28)과 조직 계약 단가를 추가한다. 마지막으로 2A 계획의 넘김 항목 표에 2B 단계 번호를 기록한다.
- 모듈 설계서와 다르게 정한 항목은 Key Decisions 표의 '계약·로드맵과 다른 점' 열에 있다. 모듈 설계서 자체는 2C 완료 뒤 한 번에 갱신한다.
- 2026-09-27에 사용자가 계획을 승인하고, 단계 1 시작을 요청했다. 결정 D1은 관리자 전체 권한, 결정 D9는 Hobby 유지(비상업적 내부 용도), 결정 D10은 도메인 없이 Clerk 개발 인스턴스로 운영하는 방식을 선택했고, 나머지 결정은 권장안으로 확정했다.
- 계획 초안은 2026-09-27에 일관성 검토(30건)와 기술 검토(결함 25건: 높음 2건, 중간 7건, 낮음 16건)를 거쳐 수정했다. 기술 검토의 주요 수정 사항은 승인 예산 대체의 지연 확인 외래키, Clerk 프로덕션 도메인(결정 D10), 테스트 도구 환경(`server-only`, `.env.platform.local`, `pg_dump`의 psql 전용 명령), 롤백 뒤 프로덕션 자동 연결 복구다.

### 단계별 기록

단계를 진행하면서, RED 실패 수, 변이 확인 결과, 조사 확인 항목의 결과, 측정값(저장 시간, 행 크기, 번들 증가량, 함수 호출 수), 캡처 검토 결과, 계획과 다르게 구현한 사항을 단계별 절로 추가한다.

#### 단계 1 기록(진행 중)

- 진행 상황(2026-09-27): 먼저 하위 단계 1-0~1-5를 작업 브랜치 `feat/phase2b-platform`에 커밋했다(759a7ae, 7653640, 9bf740a, 917f2cd, 920599f, 4a02afb, e7f8d1b). 다음으로 1-7의 CI 작업 흐름(`.github/workflows/ci.yml`)을 작성했고(38470cd), main 반영 전에 실행한 재검토 3개의 결과를 반영했다. 또한 Task 1.34 중 Vercel CLI 설치(60.1.3)와 로그인을 완료했고, 로그인 시점에 CLI가 연결한 프로젝트 `ai-cost-dashboard`의 Marketplace 연동과 환경 변수는 0개였다. 반면 1-6은 사용자의 Neon 설치가 필요하고, CI의 첫 실행과 Linux 스크롤 막대 E2E(Task 1.40)는 main 반영 뒤에 수행한다.
- RED 기록: 먼저 1-1은 Test 1.1 파일 1개가 모듈 누락으로 실패했고, 구현 뒤 테스트 32개가 통과했다. 다음으로 1-2는 Test 1.5와 1.6 파일 2개가 실패했고, 구현 뒤 테스트 31개가 통과했다. 또한 1-3은 Test 1.7, 1.13, 1.15 파일 3개가 모듈 누락으로 실패하고, Test 1.14의 테스트 2개가 마이그레이션 폴더 누락으로 실패했으며, 구현 뒤 테스트 10개가 통과했다. 마지막으로 1-4는 Test 1.21, 1.22와 U1 단위 테스트(`get-platform-health.test.ts`, 계획에 없는 추가 파일)의 파일 3개가 실패한 뒤 테스트 24개가 통과했고, 1-5는 Test 1.27 파일 1개가 실패한 뒤 테스트 7개가 통과했다.
- 의존성(Task 1.8): 계획의 버전과 같은 버전으로 고정했고, 추가 사유는 External Dependencies 표의 용도와 같다. 운영 의존성은 `drizzle-orm` 0.45.3, `pg` 8.23.0, `@vercel/functions` 3.9.9, `server-only` 0.0.1이고, 개발 의존성은 `drizzle-kit` 0.31.11, `@electric-sql/pglite` 0.5.8(Postgres 18), `@electric-sql/pglite-socket` 0.2.11, `@types/pg` 8.23.1, `tsx` 4.23.15다. 또한 pnpm 10은 `esbuild`의 설치 스크립트를 실행하지 않지만, `tsx`와 `drizzle-kit`은 정상 동작한다.
- 계획과 다르게 구현한 사항: 먼저 Test 1.7(PGlite 테스트 도구)은 마이그레이션 폴더가 필요하므로, 1-2에서 1-3으로 이동했다. 다음으로 Vitest 5는 `maxWorkers`가 다른 프로젝트에 서로 다른 `sequence.groupOrder`를 요구하므로, `db` 프로젝트의 `groupOrder`를 1로 지정했다. 또한 `db` 프로젝트의 동시 실행 파일 수는 CPU 코어 수의 절반 대신 2개로 지정했고, 테스트 시간 제한은 PGlite 인스턴스 생성 시간(1.8~4.9초)이 부하 상황에서 늘어날 수 있으므로, 20초 대신 30초로 지정했다.
- 계획과 다르게 구현한 사항(배정과 위치): 먼저 Task 1.11의 `test/support/db.ts`와 Vitest `db` 프로젝트는 Test 1.7과 함께 1-3에서 추가했고, Task 1.19의 `db:deploy`, `db:local` 스크립트는 실행 스크립트와 함께 1-5에서 추가했다. 다음으로 설정 해석은 zod 스키마 대신 직접 작성한 해석 함수를 사용한다. 모든 문제를 모아 변수 이름만 포함한 메시지로 반환하고, `PLATFORM_REQUIRED`와 DB·인증 변수 사이의 조건을 함께 확인하기 위해서다. 또한 Task 1.26의 오류 코드 표(`ERROR_RESPONSES`)는 HTTP 상태가 어댑터의 책임이므로, `platform-errors.ts`가 아니라 `src/infrastructure/http/responses.ts`에 있다. 따라서 단계 3의 Task 3.16에서 표의 위치를 확정하고, Test 3.12의 대상 파일을 같은 위치로 맞춘다.
- 도구 제약: 먼저 drizzle-kit 0.31.11은 Windows에서 절대 경로의 `--out`을 작업 폴더 경로와 결합하므로, `scripts/db-drift-check.ts`는 저장소 안의 상대 경로(`node_modules/.cache/drizzle-drift`)를 사용한다. 다음으로 dependency-cruiser는 선택 그룹을 중첩한 정규식을 안전하지 않은 정규식으로 판단해 거부하므로, DB 패키지 규칙은 pnpm 실제 경로의 뒷부분(`node_modules/<패키지>/`)만 비교한다. 또한 ESLint는 `react/no-danger` 규칙에 Next.js 설정과 같은 파일 범위(`files`)를 지정한 경우에만 React 플러그인을 인식하므로, 규칙에 같은 파일 범위를 함께 지정했다. 마지막으로 `drizzle/meta/`는 drizzle-kit이 생성하는 파일이므로, `.prettierignore`에 추가했다.
- 변이 확인(설정): 작업 트리 복사본에 변이를 하나씩 적용했다. 먼저 설정 해석의 오류 메시지에 주소 값을 포함한 변이는 `platform-config` 테스트 3개가 검출했다. 다음으로 `PLATFORM_REQUIRED` 확인을 제거한 변이는 `platform-config` 테스트 2개와 `deploy` 테스트 1개가 검출했다.
- 변이 확인(마이그레이션): 먼저 마이그레이션 번호 누락(0002)과 journal 시각 역전(0001)은 순서 테스트가 1개씩 검출했다. 반면 빈 DB에 적용하는 적용 테스트(`migrations.test.ts`)는 시각 역전을 검출하지 못한다. 따라서 시각 역전을 검출할 수 있는 테스트는 순서 테스트뿐이다. 마지막으로 스키마에 테이블을 추가하고, 마이그레이션을 생성하지 않으면, `pnpm db:check`가 실패했다.
- 변이 확인(계층 규칙과 린트): 먼저 계층 규칙 위반 주입 확인(Test 1.28)은 Application 파일의 `drizzle-orm`, Presentation 파일의 `@/infrastructure/db/client`, HTTP 어댑터의 `pg` 가져오기에서 위반 5건을 검출했다. 다음으로 DB 패키지 규칙을 제거한 변이에서는 HTTP 어댑터의 `pg` 가져오기가 위반 없이 통과했다. 따라서 HTTP 어댑터 같은 Infrastructure 파일의 DB 패키지 가져오기를 검출하는 규칙은 DB 패키지 규칙뿐이고, 위반 주입 확인은 DB 패키지 규칙의 제거를 검출한다. 또한 재검토에서 발견한 `@vercel/functions` 누락을 규칙에 추가했고, HTTP 어댑터의 `@vercel/functions` 가져오기는 추가 전에 통과하고, 추가 뒤에 위반 1건으로 검출되었다. 마지막으로 `react/no-danger` 규칙의 기존 위반은 0건이고, ESLint는 `dangerouslySetInnerHTML` 변이를 오류로 검출했다.
- 품질 명령(2026-09-27, Windows, 재검토 반영 뒤): 먼저 `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`가 통과했다. 다음으로 `test:coverage`는 테스트 파일 147개, 테스트 2,146개가 통과했고, 전체 커버리지는 문장 98.68%, 분기 91.95%, 함수 99.27%, 줄 98.68%다. 또한 공개 E2E 184개가 플랫폼 설정 없이 통과했고(44.6초), `pnpm audit --prod`의 취약점은 0개다. 마지막으로 빌드에서 조회 화면 6개는 정적 렌더링(○)이고, `/api/health`만 동적 경로(ƒ)다.
- 커버리지(재검토 반영 뒤): 단계 1이 파일을 추가한 폴더의 문장 커버리지는 `application/platform` 100%, `infrastructure/http` 100%, `infrastructure/db` 96.00%, `infrastructure/config` 94.87%다. 또한 `infrastructure/config`에서 단계 1의 새 파일(`platform-config.ts`, `server-container.ts`)만 합하면, 94.50%다. 반면 구성 루트의 모듈 수준 싱글턴(`getServerContainer`, `getDatabase`)과 `migrateNodePostgres`는 실제 환경 변수와 연결을 사용하므로, 단위 테스트 대신 실행 확인으로 검증했다. 예를 들어 운영 빌드 서버의 `/api/health` 응답과 PGlite 소켓 서버에 대한 `pnpm db:deploy --local` 실행을 확인했다.
- 실행 확인: 먼저 운영 빌드 서버의 `/api/health`는 본문 값으로 `status: ok`, `database: not_configured`, `auth: not_configured`, `region: null`, `commit: null`을 반환했고, 머리글로 `Cache-Control: no-store`, `X-Request-Id`를 반환했으며, 로그 한 줄은 허용 항목만 포함했다. 다음으로 `pnpm db:local --memory`는 시작할 때 `0000_foundation`을 적용했고, 이어서 실행한 `pnpm db:deploy --local`은 Postgres 주 버전 18과 '새로 적용한 마이그레이션이 없다'를 출력했다. 또한 마이그레이션을 적용하지 않은 PGlite 소켓 서버에 `pnpm db:deploy --local`을 실행하면, '새로 적용한 마이그레이션: 0000_foundation'을 출력하고, 트리거 함수 2개를 생성했다(재검토 뒤 다시 확인). 마지막으로 배포 절차는 `--local` 인자가 없는 로컬 실행을 거부했고, DB 설정이 없는 미리보기 환경에서는 마이그레이션을 건너뛰었다.
- 조건 표 여유 폭(Task 1.40의 Windows 기준값): 스크롤 막대 E2E를 표 영역의 내용 폭과 조건 표의 최소 폭을 측정해 출력하도록 변경했다. Windows(본문 맑은 고딕, 월 토큰 수요 Consolas)의 여유 폭은 6.2px(표 영역 1,113.0px, 최소 폭 1,106.8px)이고, 기본 상태, 수요 가정 5개 변경, 참여율 오류 3개, 네 자리 T 수요의 4개 상태에서 같다. 따라서 Linux 실행 환경의 글꼴이 조건 표의 최소 폭을 6.2px보다 많이 늘리면, 스크롤 막대 E2E가 실패한다. 또한 CI 로그의 측정값은 `[조건 표 여유]`로 시작하고, CI는 `fc-match`가 글꼴 목록의 각 이름에 대해 선택하는 실제 글꼴을 기록한다.
- CI 작업 흐름(Task 1.39): CI 작업 흐름은 main 반영과 수동 실행 때만 실행되고, 권한은 `contents: read`이며, 비밀 값을 사용하지 않는다. 또한 외부 action은 커밋 SHA로 고정했다(`actions/checkout` v7.0.1, `actions/setup-node` v7.0.0, `pnpm/action-setup` v6.1.0, `actions/upload-artifact` v7.0.1). 다음으로 `pnpm/setup`은 pnpm 11 이상만 지원하므로, pnpm 10.29.2에는 `pnpm/action-setup`을 사용한다. 마지막으로 Node.js는 로컬 개발 환경과 같은 주 버전 22를 사용한다.
- 재검토(2026-09-27): main 반영 전에 증거, 코드, 문체의 3개 관점으로 단계 1을 다시 검토했다. 먼저 증거 검토는 완료 표시와 Notes 기록을 코드와 대조해, 결함 3건과 확인 항목 9건을 보고했다. 다음으로 코드 검토는 동작 오류와 보안 관점에서 결함 4건과 확인 항목 9건을 보고했고, 결함 1건(`@vercel/functions` 계층 규칙)은 증거 검토의 결함과 같다. 마지막으로 문체 검토는 전역 문체 규칙의 위반 88건과 판단이 필요한 항목 14건을 보고했고, 위반 88건을 코드 주석, 테스트 이름, 운영 문서, 계획 문서에 반영했다.
- 재검토 결함의 수정: 먼저 연결 풀에 'error' 수신기가 없어, 유휴 연결이 끊기면 프로세스가 종료될 수 있었으므로, `logPoolErrors`가 DB 오류 코드만 로그 한 줄(`db_pool_error`)로 기록하도록 수정했다. 다음으로 마이그레이션 실패 출력은 오류 클래스 이름, DB 오류 코드, 제약 이름, 테이블 이름을 출력하도록 수정했고(`describeDeployFailure`), 필수 구성 요소의 누락 보고는 실제로 없는 변수만 보고하도록 수정했다. 또한 증거 검토의 결함에 따라 `@vercel/functions` 계층 규칙, 환경 변수 절의 zod 문장, 실행 확인 기록을 수정했다.
- RED 기록(재검토): 먼저 설정 해석의 누락 보고 테스트 2개가 실패했고, 수정 뒤 `platform-config` 테스트 35개가 통과했다. 다음으로 오류 분류 4개, 공통 처리 함수 3개, 연결 풀 1개, 배포 절차 6개, 적용 기록 대조 1개의 테스트 15개가 파일 5개에서 실패했다. 마지막으로 구현 뒤 Infrastructure, Application 플랫폼, 통합 테스트의 파일 22개에서 테스트 323개가 통과했다.
- 코드 검토 확인 항목의 처리: 먼저 오류 분류는 DB에서 발생한 오류(`DrizzleQueryError`, 새 `DatabaseOperationError`, severity와 SQLSTATE 코드를 가진 드라이버 오류)만 DB 오류로 분류하고(확인 2), 처리하지 않은 예외는 로그에 오류 클래스 이름(`errorName`)을 기록한다(확인 8). 다음으로 공통 처리 함수는 정적 경로의 `params: undefined`를 빈 객체로 처리하고(확인 3), 배포 절차는 마이그레이션 전에 잠금 대기 제한 시간 5초를 설정하며(확인 6), 적용 뒤 적용 기록을 파일의 해시, 시각과 대조한다(확인 4). 또한 PGlite 소켓 서버에 연결 2개로 확장 질의를 번갈아 300회 실행하는 확인을 3회 반복했고, 결과 불일치와 오류는 0건이었다(확인 5). 반면 익명 상태 확인 요청의 compute 사용량(확인 1)은 운영 문서의 주 1회 점검과 위협 S8로 관리한다. Neon 오류 코드(확인 7)와 미리보기 DB 설정(확인 9)은 아래 기록으로 확인했지만, 실제 미리보기 배포의 DB 호스트 분리는 작업 브랜치 push 승인을 받은 뒤 확인한다.
- 증거 검토 확인 항목의 처리: 먼저 Task 1.11, 1.19의 구현 시점(확인 1), Task 1.26의 표 위치(확인 2), U1 테스트 파일(확인 6), 커버리지 폴더 범위(확인 7), 의존성 추가 사유(확인 8)는 단계 1 기록에 반영했다. 다음으로 Test 1.1의 '바꾼 주소를 오류에 포함하지 않는다'(확인 3)는 유효한 `DATABASE_URL`과 잘못된 다른 DB 변수를 함께 지정한 테스트를 추가해 확인했다. 또한 Dependencies 항목(확인 4)은 완료로 표시했고, Task 1.39(확인 5)는 첫 실행 확인 전까지 미완료 상태를 유지하는 사유를 항목에 기록했다. 마지막으로 운영 문서는 Postgres 주 버전을 적용 전에 출력하는 실제 순서로 고쳤다(확인 9).
- Neon 설치(Task 1.34): 먼저 사용자가 대시보드에서 설치한 첫 DB(`neon-erin-pillow`)는 설치 화면의 기본값인 지역 Washington, D.C.(`iad1`)와 Neon Auth 켬으로 생성되었다. 다음으로 Neon은 생성 뒤 지역을 변경할 수 없으므로, 사용자가 첫 DB를 삭제했고, CLI 명령(`vercel integration add neon -m region=sin1 -m auth=false --plan free_v3 -e production -e preview --no-env-pull`)을 직접 실행해 `neon-erin-house`를 만들었다. 또한 CLI는 Neon의 AI 에이전트용 스킬 2개를 저장소에 설치했고(`.agents/skills/`, `skills-lock.json`, `.claude/skills/`의 연결 폴더), 사용자 결정에 따라 삭제했다. 마지막으로 Vercel CLI 60.1.3의 설치와 로그인(사용자의 기기 코드 승인)을 완료했다.
- 설정 확인(Task 1.35): 먼저 `neon-erin-house`의 변수 16개(Config 형식)와 `PLATFORM_REQUIRED`는 Production과 Preview에만 있고, Development에는 없다(N2). 다음으로 `vercel env run -e production`으로 실행한 확인 명령이 값 대신 사실만 출력했다. `DATABASE_URL`은 연결 풀 호스트(`-pooler` 포함), `DATABASE_URL_UNPOOLED`는 같은 엔드포인트의 직접 연결 호스트이고, 두 주소의 지역은 `ap-southeast-1`, `sslmode`는 `require`다(N5). 따라서 `vercel env run -e production`으로 Config 형식 변수를 읽을 수 있다(N11). 또한 요금제 화면은 'Free: Neon's generous free tier, no credit card required'와 저장 용량 0.5GB, 최대 프로젝트 100개, 크기 최대 2 CU(8GB RAM), 계산 시간 월 100 CU-hour를 표시했고, 한도를 초과할 때의 처리 방식은 표시하지 않았다(N1).
- 설정 확인(Task 1.35의 잔여 항목): 먼저 대시보드와 CLI 모두 Postgres 주 버전의 선택 항목이 없었고, 운영 DB의 주 버전은 18이다(N4). 다음으로 프로젝트의 Vercel 배포 보호는 꺼져 있고(`ssoProtection: null`), Git fork 보호는 켜져 있다(S12, 코드 검토 확인 9의 일부). 반면 Deployments Configuration(미리보기 브랜치, 'Resource must be active before deployment')과 미리보기 브랜치의 복사 방식(N8)은 사용자의 화면 확인을 기다리고, 배포 보호의 적용 여부는 사용자에게 물어야 한다.
- main 반영과 운영 확인(Task 1.37, 1.38): 먼저 2026-09-27 23:07에 c59c7c5를 main에 fast-forward로 반영했고, 운영 배포와 상태 확인을 마친 뒤 태그 `phase2b-1`을 추가했다. 다음으로 빌드 로그는 `[db:deploy] 마이그레이션을 적용한다(environment=production, host=[REDACTED])`, Postgres 주 버전 18, '새로 적용한 마이그레이션: 0000_foundation'을 출력했다. Vercel은 환경 변수 값과 같은 문자열을 `[REDACTED]`로 표시하므로, 호스트 이름은 로그에서 확인할 수 없다. 또한 운영 주소의 `/api/health`는 `status: ok`, `database: ok`, `auth: not_configured`, `region: sin1`, `commit: c59c7c5`와 머리글 `x-vercel-id: icn1::sin1::...`, `Cache-Control: no-store`를 반환했다. 마지막으로 조회 화면 6개는 모두 200, `X-Nextjs-Prerender: 1`, `X-Vercel-Cache: PRERENDER`를 반환했고, 상태 확인의 응답 시간은 첫 요청 0.81초, 이후 요청 0.12초 안팎이다.
- CI 첫 실행(Task 1.39): main 반영으로 시작된 첫 실행(run 36324775879)은 2초 만에 실패했다. GitHub는 작업을 시작하지 않았고, 'recent account payments have failed or your spending limit needs to be increased' 메시지를 표시했다. 다음 실행(run 36325533895)도 작업 단계가 시작되지 않았다. 따라서 사용자가 GitHub의 Billing & plans에서 결제 상태나 지출 한도를 확인해야 한다. 결제 문제를 해결한 뒤 CI를 다시 실행하면, Task 1.39와 GitHub 실행 환경의 Linux E2E 결과를 확인할 수 있다.
- 미리보기 설정(Task 1.35, N8, 코드 검토 확인 9): 사용자가 제공한 Vercel Storage 설정 화면에서 `ai-cost-dashboard`는 Production과 Preview에 연결되어 있고, 'Require Active Resource Before Deploy'가 켜져 있다. 또한 'Create Database Branch For Deployment'의 Preview와 Production이 모두 선택되어 있다. [Neon의 Vercel 연동 안내](https://neon.com/blog/neon-vercel-native-integration)는 Preview 선택을 권장하지만, 사용자는 현재 Production 선택을 유지하기로 결정했다. 미리보기 배포의 실제 브랜치와 DB 호스트는 배포를 만들기 전까지 확인할 수 없으므로, 작업 브랜치는 push하지 않았다.
- 미리보기 데이터와 배포 보호(Task 1.35, N8, S12): [Neon의 미리보기 연동 설명](https://neon.com/blog/auth-that-just-works-in-vercel-previews)에 따르면, 자동 생성한 미리보기 브랜치는 운영 DB의 스키마와 데이터를 함께 복사한다. [Neon의 브랜치 안내](https://neon.com/docs/get-started-with-neon/workflow-primer)는 스키마만 복사하는 방식을 설명하고, [데이터 익명화 안내](https://neon.com/blog/branching-environments-anonymized-pii)는 익명화 기능을 설명하지만, 현재 Vercel 연결 설정 화면에는 복사 방식의 선택 항목이 없다. Vercel 배포 보호는 꺼져 있고, 사용자는 운영에 이어 미리보기도 공개 상태로 유지하기로 결정했다. 따라서 실제 사용자 데이터가 저장되기 전에 공개 미리보기의 데이터 접근 경로를 검토해야 한다.
- Neon 오류 코드(코드 검토 확인 7): [Neon compute 안내](https://neon.com/docs/manage/endpoints/)는 compute 재시작 시 기존 연결이 끊어지고, 저장 공간 부족에 `53100`이 발생할 수 있음을 설명한다. [Neon의 연결 제한 안내](https://neon.com/blog/postgres-support-case-recap)는 `53300`을 기록한다. [PostgreSQL 18 오류 코드 표](https://www.postgresql.org/docs/current/errcodes-appendix.html)의 연결 예외 `08` 계열, 자원 부족 `53` 계열, 종료와 재시작 관련 `57P01`~`57P03`은 모두 현재 `errors.ts`의 저장소 사용 불가 분류에 포함된다. 확인한 공식 자료에서 이 범위 밖의 Neon 연결 프록시 또는 compute 재시작 코드는 찾지 못해, 분류 코드는 변경하지 않았다.
- RED 기록(Task 1.40): Ubuntu 24.04의 Chromium에서 스크롤 막대 E2E 2개가 실패했다. 17px 세로 스크롤 막대가 있는 1440×900 화면에서 표 영역은 1,113.0px, 조건 표 최소 폭은 1,117.4px로, 여유가 -4.4px이었다. 셀의 좌우 여백을 4px에서 3px로 줄인 뒤 해당 2개는 통과했지만, 공개 E2E 전체 184개 중 다른 배치 테스트 5개가 실패했다. 이 5개는 원본 CSS로 되돌린 별도 Ubuntu 복사본에서도 같은 이유로 실패해, 기존 Linux 글꼴 차이로 확인했다.
- GREEN과 REFACTOR(Task 1.40): 조건 표의 좁은 숫자 입력 칸에 고정폭 글꼴을 사용하고, 오류와 설명 문구가 셀 안에서 줄을 바꾸도록 지정했다. 또한 인쇄 보고서의 8열 표는 가로 여백을 줄였다. 수정 뒤 Ubuntu 24.04의 공개 E2E 184개와 Windows의 공개 E2E 184개가 모두 통과했다. Ubuntu 조건 표의 여유는 기본 상태, 수요 가정 5개 변경, 참여율 오류 3개, 네 자리 T 수요에서 모두 27.6px(표 영역 1,113.0px, 최소 폭 1,085.4px)이고, Windows에서는 모두 38.2px(표 영역 1,113.0px, 최소 폭 1,074.8px)이다.
- Linux 글꼴(Task 1.40): Ubuntu 24.04에서 `fc-match`는 Pretendard, Malgun Gothic, Noto Sans KR에 DejaVu Sans를, `sans-serif:lang=ko`에 WenQuanYi Zen Hei를, Consolas와 monospace에 DejaVu Sans Mono를 선택했다. GitHub Actions의 `ubuntu-24.04` 실행 환경은 결제 문제로 아직 확인하지 못했다.
- 추가 품질 명령(2026-09-27): Windows에서 `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `audit --prod`가 모두 통과했다. 커버리지 테스트는 기존과 같은 테스트 2,146개가 통과했고, 문장 커버리지는 98.68%, 분기 커버리지는 91.95%다. 빌드의 공개 조회 화면 6개는 정적 경로로 유지된다. 반면 GitHub CI는 계정 결제 문제로 작업을 시작하지 못해, 단계 1 Quality Gate는 완료로 표시하지 않았다.
- 인수인계(2026-09-27): 사용자가 남은 작업을 다른 에이전트가 이어받는다고 알렸다. 따라서 `docs/HANDOVER.md`(현재 상태, 남은 작업, 작업 규칙, 환경 정보, 주의 사항), 저장소 루트의 `AGENTS.md`(작업 규칙 요약), `CLAUDE.md`(`AGENTS.md` 가져오기)를 추가했다. 또한 계획 문서는 지금부터 저장소의 파일을 직접 수정하고, 세션 임시 폴더의 조각 파일 방식은 사용하지 않는다.

- CI 결정 변경(2026-09-28): 사용자는 GitHub CI 없이 직접 진행하기로 결정했다. 따라서 결정 D12를 로컬 품질 검사 뒤 직접 배포하는 방식으로 변경하고, Task 1.39를 적용 대상에서 제외하며, 작업 브랜치의 `.github/workflows/ci.yml`을 제거한다. GitHub 결제 문제는 개발과 배포의 선행 조건에서 제외한다. 기존 CI 실패 기록과 Ubuntu 24.04 공개 E2E 184개 통과 기록은 유지하며, CI가 통과한 것으로 기록하지 않는다. 공통 품질 명령, 실제 Clerk 세션을 사용하는 플랫폼 E2E, 배포와 환경 변수 변경의 사용자 확인 규칙은 유지한다. 변경은 문서와 CI 작업 흐름 제거만 포함하므로, 새 기능 테스트를 작성하지 않고, 형식과 변경 내용을 확인한다. 원격 main의 CI 파일은 다음 main 반영에서 제거한다.

- 원격 CI와 품질 확인(2026-09-28): 사용자의 CI 생략 요청에 따라 `gh workflow disable`로 원격 CI를 비활성화했고, 조회 결과는 `disabled_manually`다. 로컬 코드의 마지막 품질 검증은 5-3 커밋 `817687c`의 9개 공통 명령과 `check:static` 통과 기록이며, 이번 변경은 앱 코드를 수정하지 않는다. 따라서 단계 1의 기존 운영 확인과 로컬 품질 기록을 근거로 남은 Quality Gate를 확인하고, 단계 1을 Complete로 변경했다. 이번 문서와 CI 파일 제거에 대해서는 `pnpm format:check`와 `git diff --check`가 통과했다. Clerk 키와 시험 사용자가 필요한 단계 4 이후의 플랫폼 E2E는 완료한 것으로 처리하지 않는다.

#### 단계 2 기록(진행 중)

- 시작(2026-09-28): 단계 1의 GitHub CI는 계정 결제 문제로 차단되어 있다. 사용자가 2B 계획 전체의 구현 완료를 요청했으므로, 인수인계 문서 3.2절에 따라 단계 2의 로컬 작업을 선행한다. 단계 1 Quality Gate가 통과하기 전에는 단계 2를 main에 반영하거나 작업 브랜치를 push하지 않는다.
- RED 기록(2-1): `test/integration/db/reference-schema.test.ts`에 기본 릴리스의 단일 표시, scope와 organization_id의 일치, 릴리스와 모델 목록의 해시 형식, 모델 목록의 릴리스 참조를 확인하는 테스트 4개를 먼저 작성했다. 마이그레이션 0001을 만들기 전에는 4개 모두 `reference_releases` 테이블이 없어서 실패했다.
- GREEN 기록(2-1): Drizzle 스키마에서 기준정보 릴리스 13열과 모델 목록 4열을 선언하고, `pnpm db:generate --name=reference_data`로 `0001_reference_data.sql`을 생성했다. 기본 릴리스의 부분 고유 인덱스, scope와 organization_id의 일치 제약, 양쪽 내용 해시의 형식 제약, 모델 목록의 외래키를 스키마에서 생성했다. 마이그레이션 적용 뒤 Test 2.1의 4개, 마이그레이션 순서와 적용 기록 테스트 5개, `pnpm db:check`가 통과했다.
- REFACTOR 기록(2-1): 열 주석을 데이터 모델 절의 17열과 대조했다. 데이터 모델의 공통 문자열 길이 규칙에 따라 title은 1~200자, price_as_of는 1~64자, loaded_by_source는 1~100자로 정했고, 릴리스 ID, 통화 코드, 검증 상태, 2B의 published 상태도 CHECK 제약으로 확인한다. `organization_id`는 조직 테이블을 만드는 단계 3 전이므로, scope와 값의 유무만 확인하고, 조직 외래키는 추가하지 않았다.
- 품질 명령(2-1, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `audit --prod`가 모두 통과했다. 공개 E2E 184개가 통과했고, 빌드의 공개 조회 화면 6개는 정적 경로다. 전체 문장 커버리지는 98.60%, 분기 커버리지는 91.95%다. 단계 2 Quality Gate의 운영 DB 적용과 GitHub CI 확인은 아직 수행하지 않았다.
- RED 기록(2-2): 먼저 U6와 고정 해시 테스트 파일 2개가 모듈 누락으로 실패했고, DB 적재 통합 테스트 파일 1개가 저장소 어댑터 누락으로 실패했다. 다음으로 해시 함수를 구현한 첫 실행에서는 고정값 기록 전의 기대값 때문에 테스트 1개가 실패했고, 실제 해시를 기록한 뒤 통과했다. 마지막으로 추가한 감사 동작 검사 2개가 실패한 뒤 U6의 결과에 동작을 포함해 통과했다.
- GREEN 기록(2-2): U6는 2A의 릴리스와 모델 목록 검증을 끝낸 뒤, 원문의 속성 순서를 정규화한 SHA-256 해시를 계산한다. 같은 릴리스 ID의 원문과 모델 목록 해시가 같으면, 원문을 다시 쓰지 않고, 어느 한쪽이라도 다르면, `REFERENCE_DATA_CONFLICT`로 거부한다. DB 어댑터는 릴리스와 모델 목록의 추가, 기본 릴리스 표시 변경을 1개 트랜잭션에 포함한다. 적재 통합 테스트 5개와 U6 단위 테스트 6개가 통과했다.
- 고정 해시(2-2): `2026-06-workbook` 릴리스의 내용 해시는 `160fe2268ada95add0d961b9fcf052e9c2567d617e1a8b9ccc684dc7fcea32cc`이고, 모델 목록의 내용 해시는 `1e89851ec44e7c4095982aa7f68718e4b2589590245f7d97c9575d5214ab750d`다. 같은 릴리스 ID의 원문을 수정하지 않는 규칙은 운영 문서와 고정 해시 테스트의 주석에 기록했다.
- REFACTOR 기록(2-2): 2A의 `canonicalJson`을 공통 Application 매퍼로 옮기고, 기존 공개 경로를 다시 내보내 2A 호출 코드를 유지했다. 비교 함수까지 함께 옮기지 않은 첫 수정은 기존 시나리오 테스트 10개를 실패시켰고, 비교 함수를 공통 모듈로 옮긴 뒤 기존 테스트와 새 테스트 29개가 통과했다. U6는 새 릴리스를 추가할 때만 `reference_release.loaded` 동작을 반환한다. 배포 로그 연결은 2-5에서, `audit_events` 테이블에 기록하는 어댑터는 단계 3에서 추가한다.
- 품질 명령(2-2, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `audit --prod`가 통과했다. PGlite 적재 통합 테스트 5개와 U6 단위 테스트 6개가 통과하고, 공개 E2E 184개가 통과했다. 전체 문장 커버리지는 98.55%, 분기 커버리지는 91.86%이며, DB 어댑터 폴더의 문장 커버리지는 92.40%다. 공개 조회 화면 6개는 정적 경로로 유지된다.
- RED 기록(2-3): DB 기준정보 저장소, DB 모델 목록 저장소, 계산 동일성의 테스트 파일 3개가 저장소 모듈 누락으로 실패했다. 다음으로 서버 구성 루트가 DB 저장소를 선택하는 테스트 1개가 `catalog` 누락으로 실패했다.
- GREEN 기록(2-3): 기준정보 릴리스와 모델 목록의 DB 저장소가 2A 조회 포트를 구현하고, 내용 해시별로 검증 및 변환한 객체를 보관한다. DB와 JSON 저장소의 릴리스 및 모델 목록은 깊은 비교로 같고, 기본 릴리스 ID와 릴리스 목록도 같다. 또한 기본 시나리오 2개와 변형 시나리오 5개(원화 표시와 기간별 예산, 미산정 단가, 좌석형 선택, GPU 공유 비용 배분, 실험 설정)의 계산 키, JSON 내보내기 문서, 결과 해시가 같았다.
- REFACTOR 기록(2-3): 서버 구성 루트는 `selectCatalogRepositories` 한 함수로 DB 저장소 2개를 선택한다. DB가 없거나 상태 확인 전용 모의 실행기만 있으면, 저장소를 만들지 않는다. 공개 화면의 브라우저 구성 루트는 계속 번들 JSON 저장소를 사용한다.
- 품질 명령(2-3, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `audit --prod`가 통과했다. 관련 통합 테스트 21개와 공개 E2E 184개가 통과했다. 전체 문장 커버리지는 98.48%, 분기 커버리지는 91.83%이며, DB 어댑터 폴더의 문장 커버리지는 91.63%다. 공개 조회 화면 6개는 정적 경로로 유지된다.
- RED 기록(2-4): `test/integration/http/catalog.test.ts`는 API 경로 팩터리가 없어 파일 1개가 실패했다. 경로와 유스케이스를 추가한 뒤 A2~A4의 기본 응답, 404, 공개 캐시, 설정 누락을 확인하는 테스트 4개가 통과했다.
- GREEN과 REFACTOR 기록(2-4): A2는 기본 릴리스의 내용 해시와 적재 시각을 반환하고, A3은 공개 릴리스의 견적 방식, 배포 방식 수, 환율, 알려진 문제를 DTO 매퍼로 요약한다. A4는 기존 2A `ListModelCatalog`를 DB 저장소에 연결하며, 결과 구조가 2A와 같다. 공개 응답은 A2에 60초/300초, A3에 3,600초/86,400초의 브라우저/CDN 캐시를 지정하고, Authorization 머리글이 있으면, 캐시를 사용하지 않는다. 또한 조직 범위 릴리스는 익명 A2~A4 응답에서 제외한다.
- 품질 명령(2-4, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `audit --prod`가 통과했다. HTTP 통합 테스트 7개와 공개 E2E 184개가 통과했다. 전체 문장 커버리지는 98.48%, 분기 커버리지는 91.84%이고, Application 플랫폼 폴더 96.55%, DB 어댑터 폴더 92.31%, HTTP 어댑터 폴더 97.14%다. 빌드에서 A2~A4는 동적 경로이고, 기존 공개 조회 화면 6개는 정적 경로다.
- RED 기록(2-5): `test/integration/db/deploy-run.test.ts`는 공통 배포 실행 모듈이 없어 파일 1개가 실패했다. 다음으로 빈 DB 적용, 재실행의 무변경, 같은 릴리스 ID의 해시 충돌에 따른 실제 CLI 실패를 검증했다.
- GREEN 기록(2-5): `runDatabaseSetup`이 마이그레이션과 적용 기록 확인 뒤 번들 릴리스와 모델 목록을 적재하도록 `db:deploy`, `db:local`에 연결했다. PGlite 소켓 DB를 대상으로 실제 `db:deploy --local` 명령이 빈 DB에서 종료 코드 0과 `added`를 반환하고, 해시 충돌에서는 종료 코드 1과 `REFERENCE_DATA_CONFLICT`를 반환한다. 또한 `db:local --memory --port 5434 --max-connections 2`가 시작할 때 `added`를 출력했고, 같은 DB의 `db:deploy --local`은 `unchanged`를 출력했다. 두 명령에서 연결 주소는 로컬 주소로만 지정했다.
- 기존 데이터 확인(2-5 Quality Gate의 로컬 부분): 마이그레이션 `0000`만 적용한 PGlite DB에 테스트 행 1개를 먼저 추가했다. 다음으로 전체 마이그레이션과 기준정보 적재를 실행했고, 적용 기록은 2개가 되었으며, 기존 행의 ID 7이 유지되었다. 운영 DB의 `0001` 적용은 main push에 대한 사용자 확인과 GitHub CI 통과 뒤 확인해야 한다.
- 변이 확인(단계 2): 같은 ID의 내용 충돌 거부를 제거한 변이는 U6 단위 테스트, DB 적재 통합 테스트, 실제 CLI 종료 코드 테스트의 3개가 검출했다. DB 릴리스 및 모델 목록 캐시의 키를 내용 해시에서 릴리스 ID로 바꾼 변이는 해시 변경 뒤 새 원문을 읽는 테스트 2개가 검출했다. A2와 기본 A4의 공개 캐시 머리글을 제거한 변이는 HTTP 통합 테스트 2개가 검출했다. 각 변이를 되돌린 뒤 관련 테스트 32개가 통과했다.
- 품질 명령(2-5 로컬 작업, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `audit --prod`가 통과했다. 배포 통합 테스트 5개와 공개 E2E 184개가 통과했다. 전체 문장 커버리지는 98.48%, 분기 커버리지는 91.82%다. 운영 DB 적용과 단계 2의 사용자 확인이 남았으므로, 단계 2 Quality Gate와 Status는 완료로 표시하지 않았다.

#### 단계 3 기록(진행 중)

- 시작(2026-09-28): 단계 1의 GitHub CI와 단계 2의 운영 DB 적용은 사용자 조치를 기다린다. 사용자가 2B 계획 전체의 구현 완료를 요청했으므로, 원격 상태를 변경하지 않는 단계 3의 로컬 작업을 선행한다. 단계 2를 main에 반영하기 전에는 단계 3을 main에 반영하지 않는다.
- RED 기록(3-1): 권한 판단, 속성 검사, 동작별 필요 권한의 테스트 파일 3개가 도메인 모듈 누락으로 실패했다.
- GREEN과 REFACTOR 기록(3-1): 조직 역할 4개와 플랫폼 역할 2개를 6개 권한에 연결한 표를 `ROLE_PERMISSIONS` 상수 하나에 정의했다. 조직 권한은 대상 조직의 활성 구성원 자격에서만, 공개 기준정보 권한은 플랫폼 역할에서만 판단한다. 동작별 요구 조건은 권한 1개, 권한 모두 또는 하나, 활성 자격, 확인된 이메일, 공개 조회, 유효한 토큰으로 구분해 표의 모든 동작에 정의했다. 테스트의 기대 역할과 권한은 구현 상수를 사용하지 않고, 계획의 표에서 따로 기록했다.
- 품질 명령(3-1, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `audit --prod`가 통과했다. 표 기반 테스트 72개를 포함한 권한 도메인 테스트 82개와 공개 E2E 184개가 통과했다. 전체 문장 커버리지는 98.45%, 분기 커버리지는 91.84%다. 권한 도메인 폴더의 문장 커버리지는 91.30%를 확인한 뒤, 역할 목록 검사 1개를 추가했다. 도메인에서 외부 패키지를 가져오지 않는다.
- RED 기록(3-2): 조직 역할, 마지막 관리자, 초대, 조직 이름, 감사 동작의 테스트 파일 5개가 도메인 모듈 누락으로 실패했다.
- GREEN과 REFACTOR 기록(3-2): 조직 역할은 중복을 제거하고, 관리자 포함 시 관리자만 남기며, 조회자와 다른 역할이 함께 있으면, 조회자를 제외한다. 역할 변경, 구성원 제거, 본인 탈퇴는 변경 후 같은 조직에 활성 관리자가 1명 이상 남는지 확인한다. 계정 삭제 뒤 관리자가 없으면, 가입 시각이 가장 이른 활성 구성원을 승격하고, 구성원이 없으면, 조직을 그대로 둔다. 초대는 생성 시각에서 7일 뒤 만료하고, 확인된 이메일을 공백 제거와 소문자 변환만 적용해 비교하므로, `+` 하위 주소는 보존한다. 감사 동작 27개는 대상 종류, details 항목, 변경 전후 개정 ID 사용 여부를 하나의 표에 정의했다. 도메인 오류 코드는 `platform-error.ts`에 계획의 API 코드와 같은 이름으로 정의했다.
- 품질 명령(3-2, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `audit --prod`가 통과했다. 새 도메인 테스트 19개, 전체 테스트 2,292개, 공개 E2E 184개가 통과했다. 전체 문장 커버리지는 98.45%, 분기 커버리지는 91.85%이고, 조직 도메인 폴더의 문장 커버리지는 95.65%다. 공개 조회 화면 6개는 정적 경로로 유지된다.
- RED 기록(3-3): 접근 확인, 멱등 처리, 감사 기록의 테스트 파일 3개가 모듈 누락으로 실패했다. 플랫폼 오류 코드 테스트 파일은 기존 표에 API 명세의 코드가 없어 테스트 3개가 실패했다.
- GREEN과 REFACTOR 기록(3-3): API 명세의 플랫폼 오류 코드 38개를 `platform-errors.ts`와 HTTP 어댑터의 `ERROR_RESPONSES`에 정의했다. 기존 2A 오류 코드 4개는 같은 이름으로 응답에 사용하고, 입력 오류 항목을 `fieldErrors`로 복사한다. 조직 대상 접근 확인은 활성 구성원의 조직 ID로 범위를 제한해 조회하고, 익명 401, 다른 조직 또는 없는 대상 404, 같은 조직의 권한 부족 403으로 구분한다. 멱등 명령은 요청의 경로 인자와 정규화한 본문을 해시하고, 성공 응답은 업무 트랜잭션 안에, 4xx 응답은 업무 롤백 뒤 별도로 기록하며, 5xx와 예외에서는 처리 중 기록을 삭제한다. 만료 24시간과 처리 중 인수 6분을 적용하고, 확보 시각을 조건으로 완료·삭제해 늦게 종료한 이전 요청이 새 기록을 변경하지 못하게 한다. 감사 기록은 동작별 허용 details 항목과 이메일 형식 값을 확인한 뒤 행위자, 요청 ID, 시각을 채운다. 가짜 작업 단위는 감사 기록과 멱등 완료를 함께 확정하거나, 업무 실패 시 둘 다 남기지 않는다.
- 포트 범위(3-3): `UnitOfWork`, `AuditLog`, `IdempotencyStore`, `CurrentActorPort`, `IdentityProvider`, `TokenGenerator`, 조직 범위 조회 계약을 정의했다. 14개 업무 저장소의 구체적인 조회·변경 메서드는 각 도메인과 유스케이스를 구현하는 3-4 이후에 추가한다. 2A와 겹치는 오류 코드 관계는 `platform-errors.ts`의 주석에 기록했다.
- 품질 명령(3-3, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `audit --prod`가 통과했다. 전체 테스트 2,318개와 공개 E2E 184개가 통과했다. 전체 문장 커버리지는 98.44%, 분기 커버리지는 91.92%이고, 애플리케이션 플랫폼 폴더의 문장 커버리지는 97.36%다. 공개 조회 화면 6개는 정적 경로로 유지된다. 이후 가짜 작업 단위의 롤백 테스트 1개와 조직 범위 조회 가짜 저장소를 추가해, 관련 테스트 53개, 타입 검사, 린트, 형식 검사, 계층 검사를 다시 통과했다.
- RED 기록(3-4): 신원 스키마 테스트 6개가 `users` 테이블 누락으로 실패했다. 다음으로 사용자, 조직, 구성원, 초대, 플랫폼 역할, 사용량, 감사, 멱등 키 저장소와 작업 단위의 테스트 파일 4개가 모듈 누락으로 실패했다.
- GREEN 기록(3-4): Drizzle 스키마에 사용자, 조직, 구성원, 플랫폼 역할, 초대, 감사 기록, 멱등 키, 조직 사용량의 8개 테이블을 정의하고, `0002_identity_and_audit.sql`을 생성했다. 감사 기록에는 0000의 공통 거부 함수를 연결해 수정, 삭제, 전체 삭제를 P0001로 거부한다. PGlite 스키마 테스트 6개가 역할 배열, 중복 대기 초대, 삭제 계정의 개인정보 삭제, 감사 행위자 조합, 사용량의 음수 차단을 확인했다. 저장소 8개와 작업 단위는 허용한 조직만 조회하고, 조직 변경과 감사 기록을 같은 트랜잭션에 포함한다.
- REFACTOR 기록(3-4): 저장소별 행 변환 함수 1개가 raw SQL의 `timestamptz` 문자열을 `Date`로 변환한다. 초대와 구성원 상태 변경은 변경한 행이 있는지 반환해 경합을 판별하고, 만료 멱등 키는 요청한 키를 우선해 최대 100행만 삭제한다. 기존 배포 테스트의 마이그레이션 수 2개 고정 기대값은 실제 마이그레이션 파일 수와 비교하도록 바꿨다. 작업 단위는 단계 3의 사용자, 조직, 구성원, 초대, 플랫폼 역할, 사용량 저장소를 트랜잭션 안에 제공한다. 저장소와 작업 단위의 PGlite 통합 테스트 18개가 통과했다.
- 품질 명령(3-4 로컬 작업, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `audit --prod`가 통과했다. 전체 테스트 2,337개와 공개 E2E 184개가 통과했다. 전체 문장 커버리지는 98.01%, 분기 커버리지는 91.76%이고, DB 저장소 폴더의 문장 커버리지는 94.96%다. 조회 화면 6개는 정적 경로로 유지된다. 마이그레이션 0002는 로컬 PGlite에서만 적용했고, 운영 DB에는 적용하지 않았다.
- 배정 수정(3-4): 처음 생성한 0002에 웹훅 이벤트 테이블을 포함했으나, 계획의 마이그레이션 표는 웹훅 이벤트 테이블을 단계 4의 0003에 배정한다. 0002는 운영에 적용되지 않았으므로, 0002를 다시 생성해 웹훅 이벤트 테이블을 제외했다. 단계 4에서 웹훅 이벤트 테이블을 추가한다. 수정 뒤 관련 통합 테스트 26개, 전체 테스트 2,337개, `db:check`, 타입 검사, 린트, 형식 검사, 계층 검사, 빌드, 의존성 감사가 통과했고, 전체 문장 커버리지는 98.02%다. 공개 E2E는 수정 전에 184개가 통과했으며, 공개 화면 코드는 변경하지 않았다.
- RED 기록(3-5): U2·U3 단위 테스트 파일 2개와 조직·초대 유스케이스 단위 테스트 파일 2개가 모듈 누락으로 실패했다. 같은 이메일의 여러 계정 중 활성 구성원을 찾지 못하는 테스트 1개, 삭제 계정의 재등록과 다른 Clerk ID로 초대를 처리하는 테스트 2개가 구현 뒤 실패했고, 해당 조회와 계정 확인을 수정한 뒤 통과했다. Test 3.27의 PGlite 통합 테스트는 계획의 RED 순서와 달리 GREEN 뒤에 추가했다. 따라서 다음 재검토에서 마지막 관리자 확인과 감사 기록 추가의 변이를 주입해, 해당 통합 테스트의 검출력을 확인한다.
- GREEN과 REFACTOR 기록(3-5): U2는 확인된 프로필을 첫 로그인과 24시간 경과 뒤에 조회하고, 사용자, 개인 조직, 관리자 자격, 사용량 행, 감사 기록을 한 트랜잭션에 추가한다. 같은 Clerk ID의 동시 요청 2개는 PGlite에서 사용자와 조직 1개만 만들었다. U3와 U10은 활성 구성원의 조직을 가입 순서와 권한으로 반환한다. U11~U14는 조직 범위 조회, 현재 역할 재조회, 조직 행 잠금, 마지막 관리자 규칙, 감사 기록을 공유한다. U15~U20은 초대 만료 표시, 중복·한도 확인, 개인 조직의 팀 전환, 현재 확인된 이메일 비교, 제거된 자격 재활성화와 상태 전이를 구현했다. U21은 감사 기록만 `origin: 'audit'`로 반환하고, 구성원·사용자·조직·초대의 현재 표시 이름을 조회한다. 개정본과 계산 실행 기록 병합은 계획대로 단계 5에 추가한다.
- 응답 형식(3-5): 계정 삭제로 폐기한 초대의 DB 이메일은 null이므로, B6의 전체 초대 목록이 개인정보를 다시 표시하지 않도록 Invitation 응답의 email을 `string | null`로 정했다. B3, B6, B12의 limit과 cursor 해석, Page 포장은 API 경로를 만드는 3-7에서 연결한다. U4와 U5는 계획의 Task 4.24에서 Clerk 웹훅과 함께 구현한다.
- 품질 명령(3-5 로컬 작업, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `audit --prod`가 통과했다. 전체 테스트 2,391개와 공개 E2E 184개가 통과했다. 전체 문장 커버리지는 97.68%, 분기 커버리지는 91.32%이고, 새 신원·조직 유스케이스 폴더의 문장 커버리지는 각각 92.75%, 90.17%다. 공개 조회 화면 6개는 정적 경로로 유지된다.
- RED 기록(3-6): 변경 요청 공통 처리의 테스트 파일 1개가 미설정 행위자 어댑터 모듈 누락으로 실패했다.
- GREEN과 REFACTOR 기록(3-6): `defineMutationRoute`는 DB·인증 설정 뒤 Origin, JSON 매체, 스트리밍 본문 크기, JSON 구문, 멱등 키, Bearer 인증과 행위자를 확인한다. `z.strictObject`의 알 수 없는 속성은 400, 입력 규칙 위반은 422로 구분한다. POST /api/me는 등록 전 행위자를 허용하고, 멱등 키 검사에서 제외한다. 일반 변경 요청은 4xx 응답을 멱등 기록에 저장하고, 5xx 뒤에는 처리 중 기록을 해제한다. 재전송한 오류 응답의 본문과 머리글에는 새 요청 ID를 넣는다. 본문 없는 DELETE 요청은 Content-Type 없이 빈 객체로 처리한다. 설정, 출처, 본문, 멱등 키, 인증, 스키마 확인을 순서별 함수로 나누고, 오류가 생기면 이후 단계를 실행하지 않는 테스트를 추가했다.
- 다음 연결(3-7): `MutationContext.transaction`에는 멱등 명령이 연 트랜잭션 포트가 있다. 조직 변경 유스케이스의 현재 `execute`는 자체 `UnitOfWork.run()`을 호출하므로, 3-7의 API 조립에서 전달받은 포트를 사용하도록 연결해야 업무 변경과 멱등 완료가 같은 트랜잭션에 속한다. 이 연결을 확인하는 HTTP 통합 테스트를 추가한다.
- 품질 명령(3-6, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `audit --prod`가 통과했다. 전체 테스트 2,413개와 공개 E2E 184개가 통과했다. 전체 문장 커버리지는 97.65%, 분기 커버리지는 91.31%이고, 새 HTTP 파일의 문장 커버리지는 `origin.ts` 100%, `request-body.ts` 96.55%, `route.ts` 96.93%다. 공개 조회 화면 6개는 정적 경로로 유지된다.
- 시각 수정(3-6): 공통 경로의 `RouteDependencies.now()`는 `performance.now()`로 처리 시간을 측정하므로, 업무 기록의 `Date`로 변환하면, 1970년 기준 값이 된다. 변경 요청은 별도 `requestNow()`를 한 번 호출하고, 없으면, `new Date()`를 사용한다. 해당 시각 전달 테스트와 타입 검사가 통과했다.
- RED 기록(3-7): B1~B12, C1, C2의 HTTP 통합 테스트 파일 1개가 경로 조립 모듈 누락으로 실패했다. 첫 GREEN 실행에서는 B8이 멱등 명령의 트랜잭션 안에서 별도 작업 단위를 열어 30초에 시간 초과됐고, 초대 조회에 전달받은 트랜잭션 포트를 사용한 뒤 통과했다.
- GREEN과 REFACTOR 기록(3-7): Next.js 경로 파일은 B1~B12와 C1~C2를 `createOrganizationApiRoutes` 한 함수로 조립한다. 변경 요청은 `MutationContext.transaction`을 조직·초대 유스케이스에 전달하므로, 업무 변경, 감사 기록, 멱등 완료가 같은 트랜잭션에 속한다. B3, B6, B12는 고정 정렬 키와 불투명 커서로 페이지를 반환하고, B12의 `calculation` 묶음은 감사 조회 권한을 확인한 뒤 단계 5 전까지 빈 목록을 반환한다. PGlite HTTP 테스트는 14개 API의 성공 상태, 다른 조직 404, 같은 조직의 권한 부족 403, 오류 본문과 머리글의 요청 ID 일치, 재전송의 무변경을 확인했다. 감사 기록 INSERT를 시험 트리거로 거부하면, 조직 이름과 멱등 키가 남지 않았고, 트리거 제거 뒤 같은 키의 재시도가 성공했다. Clerk가 아직 없으므로, 미설정 행위자 어댑터를 연결한 POST /api/me는 로컬에서 503을 반환한다.
- 품질 명령(3-7 로컬 작업, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `audit --prod`가 통과했다. 전체 테스트 2,426개와 공개 E2E 184개가 통과했다. 전체 문장 커버리지는 97.51%, 분기 커버리지는 91.25%다. 빌드에서 새 보호 API는 동적 경로이고, 공개 조회 화면 6개는 정적 경로다. GitHub CI 결제 문제와 push 동의가 남아 있어, Task 3.36과 운영 DB 적용 확인은 완료 표시하지 않았다.
- 변이 확인(단계 3, 2026-09-28): 보호 장치를 하나씩 제거하고 해당 테스트가 실패하는지 확인한 뒤 원상 복구했다. 조직 범위 확인 제거는 `access-guard` 테스트 1개, 관리자에게 `catalog.edit` 추가는 `authorize` 테스트 1개, 마지막 관리자 확인 제거는 `last-admin` 테스트 2개가 검출했다. 조직 이름 변경의 감사 기록을 트랜잭션 밖으로 옮긴 변이는 감사 기록 실패 시 변경을 되돌리는 `membership-actions` 테스트 1개가 검출했다. 감사 기록의 UPDATE·DELETE 거부 트리거를 무력화한 변이는 `identity-schema` 테스트 1개가 검출했다. 멱등 요청 해시 비교 제거는 `idempotency`와 `route-mutation` 테스트 각 1개가 검출했다. 초대 이메일 비교 제거는 `invitation`과 `invitation-actions` 테스트 합계 3개가 검출했다. 변이 7개를 모두 검출했고, 변이를 되돌린 뒤 관련 테스트를 다시 실행했다.
- 품질 명령(단계 3 변이 확인 뒤, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `audit --prod`가 모두 통과했다. 전체 테스트 2,427개와 공개 E2E 184개가 통과했고, 변이 관련 테스트 168개를 별도로 다시 실행해 모두 통과했다. 전체 문장 커버리지는 97.51%, 분기 커버리지는 91.25%다. 공개 화면 6개는 정적 경로다.
- 보완(3-5, 2026-09-28): 만료한 초대는 읽기에서만 `expired`로 표시하고 DB에는 `pending`으로 남으므로, 관리자가 같은 이메일로 새 초대를 만들 때 중복 검사와 부분 고유 인덱스가 재발급을 막았다. 실패하는 테스트 3개로 같은 이메일의 재발급, 만료 초대 50개의 한도 제외, 실제 DB의 부분 고유 인덱스를 재현했다. U16은 만료한 같은 이메일의 이전 초대를 한 트랜잭션에서 `revoked`로 변경하고, `expired_replaced` 사유의 감사 기록과 새 초대를 함께 저장한다. 한도는 만료 전 대기 초대만 계산한다. 새 초대 저장이 실패하면, 이전 초대의 취소와 감사 기록도 되돌아가는 PGlite 테스트를 추가했다. 관련 테스트 31개가 통과했다.
- 품질 명령(3-5 보완 뒤, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `audit --prod`가 모두 통과했다. 전체 테스트 2,431개와 공개 E2E 184개가 통과했고, 전체 문장 커버리지는 97.50%, 분기 커버리지는 91.24%다. 공개 조회 화면 6개는 정적 경로로 유지된다. GitHub CI는 Billing & plans 오류로 실행 작업이 시작되지 않았다.
- 보완(3-7, 2026-09-28): B12의 `action=calculation`은 단계 5 전까지 빈 목록을 반환하지만, 기존 경로는 커서와 기간 등 나머지 조회 조건을 해석하기 전에 반환해 잘못된 조건에도 200을 보냈다. 잘못된 커서, 시작 날짜, 역전된 기간을 추가한 HTTP 통합 테스트 1개가 실패했다. 조건을 먼저 해석하고 U21의 기간·권한 검증을 거친 뒤 빈 목록을 반환하도록 순서를 바꾸자, 통합 테스트 11개가 통과했다.
- 품질 명령(3-7 보완 뒤, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `audit --prod`가 모두 통과했다. 전체 테스트 2,431개와 공개 E2E 184개가 통과했고, 전체 문장 커버리지는 97.51%, 분기 커버리지는 91.30%다. 공개 조회 화면 6개는 정적 경로로 유지된다.

#### 단계 4 기록(진행 중)

- 브라우저 API의 RED와 GREEN 기록(4-3 보완, 2026-09-28): `Show` 교체 뒤 방문자 화면과 Google 로그인 버튼은 정상으로 표시됐지만, 로그인한 계정 화면은 일반 오류를 표시했다. 브라우저에서 `fetch`를 클라이언트 객체의 메서드로 호출하면, `Illegal invocation`이 발생하는 것을 확인했다. 같은 수신 객체 조건을 재현하는 단위 테스트 1개가 실패했고, 요청 전에 함수 참조를 분리한 뒤 API 클라이언트와 계정 영역 테스트 12개가 통과했다. 실제 세션의 계정 등록, 초대 수락, 다른 이메일의 수락 거부, 키보드 역할 변경, 마지막 관리자 보호, 역할 제거 뒤 403 응답까지 플랫폼 E2E 10개가 통과했다. Google OAuth의 실제 사용자 인증과 Test 4.19의 원래 화면 복귀·별도 첫 로그인 조건은 아직 완료 표시하지 않았다.
- 품질 명령(4-0 연결과 4-2·4-3 보완, 2026-09-28): 공통 명령 9개와 `test:e2e:platform`, `check:static`이 통과했다. 단위·통합 테스트는 217개 파일의 2,569개, 공개 E2E는 186개, 플랫폼 E2E는 10개다. 문장 커버리지는 96.25%, 분기 커버리지는 90.03%다. Clerk 키가 있는 별도 빌드와 키가 없는 공개 빌드에서 조회 화면 6개의 정적 렌더링과 클라이언트 비밀 값 검사를 각각 통과했다. Production 키와 웹훅, 쿠키·캡처 검토, 남은 단계 4 Quality Gate는 이어서 확인한다.

- 사용자 설정과 로그인 결정(4-0, 2026-09-28): 사용자는 Google OAuth를 유지하기로 결정했고, Clerk의 설치와 `ai-cost-dashboard` 연결, 테스트 계정 5명 등록을 완료했다. Vercel의 변수 이름과 환경만 확인한 결과, Clerk 키 2개는 Development와 Preview에 있다. Development 값을 커밋에서 제외하는 `.env.platform.local`로 받았고, 키의 개발 형식과 원격 `DATABASE_URL`의 부재를 값 출력 없이 확인했다. 로컬 시험 이메일의 변수 이름은 실제 설정 파일의 `PLATFORM_TEST_*_EMAIL`로 바로잡았다. Clerk Backend API에서 시험 사용자 5명의 존재와 기본 이메일 인증 상태만 읽었으며, 모두 확인된 이메일이었다. Production 키와 웹훅은 아직 준비하지 않았다.
- 실제 세션의 RED 기록(4-2 보완, 2026-09-28): 첫 플랫폼 E2E는 Clerk 시험 토큰 준비와 방문자 API 미호출만 통과했고, 계정 영역과 계정 화면의 테스트 3개가 실패했다. 브라우저 오류는 Core 3에서 제거된 `SignedOut`의 실행 예외였으며, 방문자 API 미호출 테스트는 오류 화면의 내용도 확인해야 했다. SDK의 같은 예외를 모의 구현한 뒤 계정 영역 단위 테스트 4개가 실패했다. `Show`로 교체한 뒤 단위 테스트 4개가 통과했고, 방문자 E2E에는 실제 본문 확인도 추가했다([공식 Core 3 오류 안내](https://clerk.com/docs/reference/nextjs/errors/signedout-is-not-available-in-clerk-nextjs)). 별도 플랫폼 빌드 폴더는 커밋에서 제외하고, Next.js가 추가한 형식 선언 경로는 명시적으로 관리한다.

- 시작(2026-09-28): 단계 1의 GitHub CI는 Billing & plans 오류로 시작되지 않았고, 단계 2와 3의 운영 반영도 기다린다. Clerk 변수 이름과 `.env.platform.local`이 아직 없으므로, 4-0의 사용자 작업은 완료 표시하지 않았다. 사용자의 2B 전체 구현 요청에 따라 계정 키 없이 검증할 수 있는 4-1 로컬 코드를 선행한다. 단계 4의 진행률은 4-0과 추가 품질 명령(`test:e2e:platform`, `check:static`)이 끝날 때까지 0%다.
- 공식 자료 확인(4-1, 2026-09-28): [Clerk `auth()` 문서](https://clerk.com/docs/reference/nextjs/app-router/auth)에서 Next.js App Router의 비동기 세션 조회를, [Clerk Backend Client 문서](https://clerk.com/docs/reference/backend/overview)에서 비동기 `clerkClient()`와 `users.getUser()`를 확인했다. [Backend User](https://clerk.com/docs/reference/backend/types/backend-user)는 기본 이메일과 전체 이름을 제공하고, [Verification](https://clerk.com/docs/reference/backend/types/backend-verification)의 상태가 `verified`일 때만 확인된 이메일로 사용한다. npm의 현재 버전은 계획의 `@clerk/nextjs` 7.9.7, `@clerk/testing` 2.2.39, `standardwebhooks` 1.1.1과 같고, `@clerk/localizations`는 4.20.0이다.
- RED 기록(4-1): Clerk 행위자와 신원 공급자 테스트 파일 2개가 어댑터 모듈 누락으로 실패했다. 서버 구성 루트의 설정별 선택 테스트 2개는 `identity` 함수 누락으로 실패했다.
- GREEN과 REFACTOR 기록(4-1): Clerk 세션 ID로 사용자 행을 조회하고, 활성 구성원 자격과 플랫폼 역할만 행위자에 포함한다. 사용자 행이 없으면, 등록 전 행위자이고, 삭제 처리한 사용자나 세션이 없으면, 익명 행위자다. 신원 공급자는 Backend API에서 기본 이메일의 확인 상태를 다시 조회하고, 오류는 `IDENTITY_PROVIDER_UNAVAILABLE`로 바꾼다. 서버 구성 루트는 Clerk 설정의 유무에 따라 실제 어댑터와 미설정 어댑터를 선택한다. PGlite·구성 루트 테스트 11개가 통과했다. 임시 위반 파일의 Clerk 서버 API, Clerk 화면 구성 요소, 플랫폼 API 클라이언트 가져오기를 `lint:arch`의 새 규칙 3개가 각각 검출했고, 파일을 제거한 뒤 위반 0건이다.
- 품질 명령(4-1 로컬 작업, 2026-09-28): 현재 정의된 `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `audit --prod`가 모두 통과했다. 전체 테스트 2,441개와 공개 E2E 184개가 통과했고, 전체 문장 커버리지는 97.50%, 분기 커버리지는 91.34%다. 공개 조회 화면 6개는 정적 경로다. 단계 4부터 필요한 `test:e2e:platform`과 `check:static`은 4-2에서 추가하므로, 단계 4 공통 Quality Gate는 완료 표시하지 않았다.
- RED 기록(4-2): 허용 출처와 Proxy matcher 테스트 파일 2개는 모듈 누락으로 실패했고, 정적 경로와 클라이언트 번들 확인 명령 2개는 스크립트 누락으로 실패했다. 문맥 막대의 계정 영역 테스트 1개는 버튼이 없어 실패했다. 공개 설정의 플랫폼 미설정 E2E는 구현 뒤 추가했으므로, RED 순서와 다르게 수행했다.
- GREEN과 REFACTOR 기록(4-2): `src/proxy.ts`는 보호 API에만 적용하고, 설정이 없으면, 통과시킨다. 허용 출처는 Vercel 주소를 HTTPS로 정규화하고, 로컬에서는 3000, 3100, 3200 포트의 localhost와 127.0.0.1을 허용한다. ClerkProvider는 설정이 있을 때 `<body>` 안에 두고, 계정 영역은 동적 클라이언트 구성 요소와 96px 고정 폭의 Presentation slot으로 연결했다. 설정이 없는 공개 E2E 1개는 계정 영역이 없고 POST /api/me가 503임을 확인했다. 공식 [Next.js Proxy 문서](https://nextjs.org/docs/app/api-reference/file-conventions/proxy)의 빌드 시점 matcher 상수 규칙을 적용했다.
- 정적·보안 변이 확인(4-2): 레이아웃에 `auth()`를 추가한 빌드에서는 조회 화면 6개가 모두 동적 경로가 되었고, `check:static`이 실패했다. Client Component에 `process.env.CLERK_SECRET_KEY`를 추가한 빌드에서는 클라이언트 번들과 소스 검사 모두 실패했다. 합성 비밀 값을 번들 파일에 넣은 경우에도 값 자체를 출력하지 않고, 검사에서 실패했다. 각 변이를 제거한 뒤 빌드와 검사가 통과했다.
- 계획과 다른 점(4-2): `@clerk/nextjs` 7.9.7을 추가한 클라이언트 번들에는 SDK 자체의 `*.default.env.CLERK_SECRET_KEY` 식별자 이름 1건이 포함된다. 값은 포함되지 않는다. 따라서 번들 검사에서는 정확한 SDK 내부 참조만 예외로 두고, 앱 Client Component의 서버 환경 변수 참조와 실제 비밀 값의 번들 포함은 별도로 거부한다. 패키지 자체의 이름만으로 품질 기준이 실패하는 것을 피하면서, 비밀 값 노출 방지는 유지한다.
- 플랫폼 E2E 준비(4-2): 별도 `playwright.platform.config.ts`, Clerk 시험 토큰 준비 프로젝트, 공개 화면 테스트 2개, 메모리 PGlite 소켓 서버와 별도 빌드 디렉터리 구성을 추가했다. [Clerk Playwright 문서](https://clerk.com/docs/guides/development/testing/playwright/overview)의 프로젝트 기반 `clerkSetup()`을 사용한다. 현재 `.env.platform.local`과 고정 사용자 이메일 5개가 없으므로, `pnpm test:e2e:platform`은 누락된 변수 이름을 출력하고, 실행 전 중단된다. 따라서 Test 4.12, Task 4.16~4.17과 단계 4 공통 Quality Gate는 완료 표시하지 않았다.
- 품질 명령(4-2 로컬 작업, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `check:static`, `audit --prod`가 통과했다. 전체 테스트 2,447개와 공개 E2E 185개가 통과했고, 전체 문장 커버리지는 97.50%, 분기 커버리지는 91.29%다. 조회 화면 6개는 정적 경로다. `test:e2e:platform`은 앞서 기록한 사용자 설정 누락으로 실행하지 못했다.
- RED와 GREEN 기록(4-3, 진행 중): 이동 주소 검증 테스트 파일 1개가 모듈 누락으로 실패했다. `/`로 시작하는 내부 경로만 허용하고, 외부 주소, `//`, 역슬래시, 제어 문자는 `/projects`로 바꾸는 함수와 테스트 2개가 통과했다. `src/app/sign-in/page.tsx`는 인증 설정이 없으면, 404로 처리하고, 설정이 있으면, `<SignIn routing="hash">`의 강제 이동 주소로 검증한 내부 경로를 전달한다. [Clerk SignIn 문서](https://clerk.com/docs/nextjs/reference/components/authentication/sign-in)는 hash 라우팅과 forceRedirectUrl을, [환경 변수 문서](https://clerk.com/docs/guides/development/clerk-environment-variables)는 `NEXT_PUBLIC_CLERK_SIGN_IN_URL`과 `NEXT_PUBLIC_CLERK_SIGN_UP_URL`을 지원한다. [웹훅 동기화 문서](https://clerk.com/docs/guides/development/webhooks/syncing)는 계정 삭제 시 `user.deleted`가 발생함을 설명한다. API 클라이언트, 첫 로그인 호출과 플랫폼 E2E는 아직 구현·검증하지 않아 Task 4.20~4.22와 Test 4.19는 완료 표시하지 않았다.
- 품질 명령(4-3 이동 주소와 로그인 화면, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `check:static`, `audit --prod`가 통과했다. 전체 테스트 2,449개와 공개 E2E 185개가 통과했고, 전체 문장 커버리지는 97.48%, 분기 커버리지는 91.28%다. 조회 화면 6개는 정적 경로다. Clerk 계정 설정이 없어 플랫폼 E2E와 실제 로그인 화면은 검증하지 못했다.
- RED 기록(4-3 API 클라이언트): 클라이언트의 토큰, 401 재시도, 등록 전 계정 준비, 멱등 키, 오류 응답 테스트 파일 1개가 모듈 누락으로 실패했다. 첫 로그인 호출의 중복 방지 테스트는 구현 뒤에 추가했다. 401 응답을 두 번 돌려주는 시험 대역이 같은 Response 객체를 재사용해 본문이 소진된 실패 1개는, 각 요청에 새 Response를 생성하도록 고친 뒤 통과했다.
- GREEN과 REFACTOR 기록(4-3 API 클라이언트): 기준정보 API는 토큰을 요청하지 않고, 보호 API는 Bearer 토큰을 보낸다. 401이면, Clerk의 `getToken({ skipCache: true })`로 한 번만 재시도하고, 409 `ACCOUNT_NOT_READY`이면, `POST /api/me`로 계정을 만든 뒤 원래 멱등 키를 유지해 요청을 다시 보낸다. 외부 주소에는 토큰을 보내지 않는다. `AuthArea`는 같은 탭의 같은 세션에서 `POST /api/me`를 한 번 요청하고, 유효한 현재 조직을 `ai-cost-dashboard:current-organization`에 유지하며, 선택이 없거나 제거됐으면, 첫 조직을 선택한다. API 클라이언트 단위 테스트 7개와 계정 영역 DOM 테스트 2개가 통과했다. [Clerk 세션 문서](https://clerk.com/docs/react/reference/objects/session)의 `getToken`은 `skipCache`를 지원한다. Task 4.22의 화면 오류 문구 정리와 Test 4.19의 실제 로그인 E2E는 아직 남아 있다.
- 품질 명령(4-3 로컬 API 클라이언트, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `check:static`, `audit --prod`가 통과했다. 전체 테스트 2,458개와 공개 E2E 185개가 통과했고, 전체 문장 커버리지는 97.46%, 분기 커버리지는 91.14%다. 조회 화면 6개는 정적 경로다. Clerk 키가 없어 `test:e2e:platform`은 실행하지 못했으므로, 단계 4의 공통 Quality Gate는 완료 표시하지 않았다.
- RED와 GREEN 기록(4-3 오류 문구): 플랫폼 화면 오류 변환의 테스트 파일 1개가 모듈 누락으로 실패했다. API 오류를 2A의 코드·문구·입력 항목 형식으로 옮기고, 예상하지 못한 오류는 `COPY.unexpectedError`로 바꾸는 테스트 2개가 통과했다. 계정 준비 실패의 공개 오류 문구를 알리는 DOM 테스트 1개는 알림이 없어 실패했고, 계정 영역에 배치 이동을 만들지 않는 겹침 알림을 추가한 뒤 통과했다. 실제 Clerk 로그인 E2E(Test 4.19)는 사용자 설정을 기다린다.
- 품질 명령(4-3 오류 문구 정리, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `check:static`, `audit --prod`가 통과했다. 전체 테스트 2,461개와 공개 E2E 185개가 통과했고, 전체 문장 커버리지는 97.46%, 분기 커버리지는 91.13%다. 조회 화면 6개는 정적 경로다. `test:e2e:platform`은 사용자 설정을 기다린다.
- RED 기록(4-4): 웹훅 수신 기록 PGlite 테스트 파일 1개는 저장소 모듈 누락으로 실패했고, 사용자 변경 PGlite 테스트 파일 1개는 U4·U5 모듈 누락으로 실패했다. 서명된 HTTP 통합 테스트 파일 1개는 웹훅 어댑터 모듈 누락으로 실패했다.
- GREEN과 REFACTOR 기록(4-4): 마이그레이션 0003은 `webhook_events`의 메시지 ID 기본키와 수신 시각 인덱스를 추가했다. 수신 ID는 사용자 변경·감사 기록과 같은 트랜잭션에 저장하고, 새 이벤트 때 30일 지난 기록을 삭제한다. U4는 계정 프로필과 활성 자격을 삭제 처리하고, 조직 ID 순서로 잠근 뒤 마지막 관리자 승계와 대기 초대의 이메일 삭제·취소를 수행한다. U5는 확인된 기본 이메일과 이름을 갱신한다. HTTP 경로는 Clerk의 서명 검증을 사용하고, Origin·멱등 키 대신 서명 시각과 `svix-id`를 확인한다. 지원하지 않는 이벤트는 저장하지 않고, 로그에는 이벤트 종류와 `svix-id`만 기록한다. PGlite 수신 기록 테스트 2개, 사용자 변경 테스트 5개, 서명된 HTTP 통합 테스트 9개가 통과했다. 감사 기록 추가 실패 시 계정 삭제와 수신 ID가 함께 롤백되는 것도 확인했다.
- 변이 확인(4-4): U5의 `svix-id` 중복 처리 결과를 무시한 변이는 PGlite 유스케이스 테스트 1개와 HTTP 통합 테스트 1개가 검출했다. 변이를 복구한 뒤 관련 테스트 14개가 다시 통과했다.
- 웹훅 운영 조사(4-4): [Clerk 웹훅 안내](https://clerk.com/docs/guides/development/webhooks/overview)는 실패 전달의 재시도 일정과 수동 Replay를 Svix 문서에 연결한다. [Svix 재시도 일정](https://docs.svix.com/retries)은 즉시, 5초, 5분, 30분, 2시간, 5시간, 10시간, 추가 10시간의 시도를 안내한다(2026-09-28 확인). 운영 문서에 실패 메시지 확인과 Replay 절차를 기록했다. 실제 Clerk 엔드포인트 등록과 마이그레이션 0003의 운영 DB 적용은 사용자 설정과 main 반영 뒤 확인한다.
- 품질 명령(4-4 로컬 작업, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `check:static`, `audit --prod`가 통과했다. 전체 테스트 2,477개와 공개 E2E 185개가 통과했고, 전체 문장 커버리지는 97.34%, 분기 커버리지는 90.98%다. 빌드의 `/api/webhooks/clerk`는 동적 경로이고, 조회 화면 6개는 정적 경로다. `test:e2e:platform`과 실제 Clerk 시험 웹훅, 운영 DB의 0003 적용은 사용자 설정을 기다린다.
- RED 기록(4-5): 내 계정 화면 테스트 파일 1개는 화면 모듈 누락으로 실패했다. 관리 묶음과 조직 선택 테스트 3개는 링크와 선택 상자가 없어 실패했다. 플랫폼 초대 E2E 2개를 작성했으나, Clerk 키와 고정 시험 사용자가 없으므로, 실행과 실패 확인은 아직 하지 못했다.
- GREEN과 REFACTOR 기록(4-5): `/account`는 조직·역할·가입 시각, 초대, 계정 정보와 탈퇴·수락 동작을 표시한다. 마지막 관리자인지 구성원 목록의 모든 쪽에서 확인하고, 조회에 실패하면, 탈퇴를 비활성화한다. 이동 막대는 현재 조직의 `membership.manage` 권한으로 조직 설정과 감사 기록 링크를 표시하고, 조직을 바꾸면, 저장한 조직 ID와 화면 상태를 갱신한다. 개인정보 처리 안내 링크는 방문자에게도 표시한다. 계정 화면은 공유 `PlatformTable`을 사용하며, 조직 설정과 감사 화면에도 같은 구성 요소를 적용할 수 있다. 계정 화면은 검색 색인을 막는다. [Clerk Playwright 시험 도우미 문서](https://clerk.com/docs/guides/development/testing/playwright/test-helpers)의 이메일 기반 로그인을 초대 E2E에 사용했다. 화면·클라이언트·이동 막대의 대상 테스트 13개가 통과했다.
- 공개 E2E 보완(4-5): 모델 목록 지연 로딩 테스트가 `networkidle` 대기에서 두 번 제한 시간을 넘겼다. 화면 링크에 시나리오 상태가 반영됐는지 기다리도록 바꾼 뒤 대상 테스트와 전체 공개 E2E 185개가 통과했다.
- 품질 명령(4-5 로컬 작업, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `check:static`, `audit --prod`가 통과했다. 단위·통합 테스트 2,488개와 공개 E2E 185개가 통과했고, 전체 문장 커버리지는 97.12%, 분기 커버리지는 90.97%다. 조회 화면 6개는 정적 경로다. `test:e2e:platform`은 키 2개와 고정 사용자 이메일 5개의 설정 검사에서 중단됐으므로, Test 4.27과 단계 4 Quality Gate는 완료 표시하지 않았다.
- RED 기록(4-6): 조직 설정 화면의 필수 테스트 4개와 클라이언트 연결 테스트 2개는 각 모듈이 없어 실패했다. 제거 확인 시험은 구현 뒤 추가해, 확인 전에는 API 콜백을 호출하지 않음을 검증했다. 플랫폼 E2E 3개는 작성했지만, Clerk 키와 고정 시험 사용자가 없어 실행과 실패 확인을 하지 못했다.
- GREEN과 REFACTOR 기록(4-6): 조직 설정은 구성원, 초대, 조직 정보의 탭 3개만 표시하며, 화살표·Home·End 키로 이동한다. 역할 변경 옆 창은 네 역할의 권한 설명과 마지막 관리자 경고를 표시하고, 구성원 제거는 확인 창 뒤에 실행한다. 초대 양식은 이메일과 역할을 검사하고, 서비스 주소 복사와 초대 메일을 발송하지 않는다는 안내를 제공한다. 현재 조직의 관리 권한이 없으면, 구성원과 초대 API를 요청하지 않고, 역할 안내를 표시한다. 구성원·초대 목록은 불투명 커서의 모든 쪽을 읽는다. 역할 이름, 순서, 설명은 `copy.ts`에 모았고, 화면에서는 도메인 모듈을 직접 가져오지 않는다. 화면·클라이언트 대상 테스트 7개가 통과했다.
- 품질 명령(4-6 로컬 작업, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `check:static`, `audit --prod`가 통과했다. 단위·통합 테스트 2,495개와 공개 E2E 185개가 통과했고, 전체 문장 커버리지는 96.52%, 분기 커버리지는 90.25%다. 조회 화면 6개는 정적 경로다. `test:e2e:platform`의 설정 누락이 이어져 Test 4.31과 단계 4 Quality Gate는 완료 표시하지 않았다.
- RED 기록(4-7): 감사 기록 테스트 파일은 화면과 클라이언트 모듈이 없어 실패했다. 다음 쪽 조회 실패 뒤 기존 기록을 유지하는 테스트 1개는 화면이 오류 문구만 남기고 표를 지워 실패했고, 오류를 표 안에 표시하도록 수정한 뒤 통과했다.
- GREEN과 REFACTOR 기록(4-7): 27개 감사 동작의 한국어 문구를 `copy.ts`에 정의하고, 모든 도메인 동작과 일치하는지 테스트한다. 현재 조직의 감사 기록은 50개씩 조회하며, 필터 적용 뒤 첫 페이지로 돌아가고, 다음 쪽은 불투명 커서로 이어서 조회한다. 관리 권한이 없는 구성원은 감사 API를 호출하지 않는다. 삭제된 행위자, 긴 사유의 전체 보기, 요청 ID 복사를 표시한다. 시각 표기는 2A의 `formatLocalDateTime`을 재사용한다. 단계 3의 U21이 반환하는 감사 기록만 표시하며, 개정본과 계산 실행 기록의 병합은 계획대로 단계 5에 남긴다. 대상 테스트 5개가 통과했다.
- 품질 명령(4-7 로컬 작업, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `check:static`, `audit --prod`가 통과했다. 단위·통합 테스트 2,500개와 공개 E2E 185개가 통과했고, 전체 문장 커버리지는 96.39%, 분기 커버리지는 90.05%다. 조회 화면 6개는 정적 경로다. Clerk 키와 고정 시험 사용자 설정이 없어 플랫폼 E2E는 아직 실행하지 못했다.
- RED 기록(4-8): 개인정보 안내 단위 테스트 파일 1개는 화면 모듈이 없어 실패했다. 미연결 공개 화면의 쿠키와 외부 요청을 확인하는 공개 E2E 1개는 화면 구현 뒤 추가해, RED 순서와 다르게 수행했다.
- 공개 화면 측정(4-8, 2026-09-28): 로컬 프로덕션 빌드(`localhost:3100`)와 운영 주소(`ai-cost-dashboard-six.vercel.app`)의 방문자 화면에서 쿠키 이름은 모두 0개였고, 브라우저 리소스 요청의 출처는 각 서비스 주소뿐이었다. Playwright CLI의 쿠키 이름·도메인과 리소스 출처만 읽었으며, 값은 출력하지 않았다. 로컬 공개 E2E도 같은 결과를 확인했다. 두 환경 모두 아직 Clerk가 연결되지 않았으므로, 연결 뒤 방문자와 로그인 사용자의 쿠키·외부 요청을 다시 측정해야 한다. 따라서 C6과 단계 4 Quality Gate의 방문자 측정 항목은 완료 표시하지 않았다.
- GREEN과 REFACTOR 기록(4-8): `/privacy`는 로그인 없이 읽는 정적 화면이며, 처리 정보·목적, Clerk·Neon·Vercel의 위치와 목적, 계정 삭제 뒤 남는 조직 기록, 브라우저 저장 정보, 측정한 쿠키 상태를 표시한다. [Clerk 쿠키 문서](https://clerk.com/docs/guides/how-clerk-works/cookies)의 `__session`과 `__client_uat`는 연결 뒤 확인할 이름으로만 적었다. [Vercel 지역 문서](https://vercel.com/docs/regions)는 `sin1`이 싱가포르임을 확인한다. [Clerk DPA](https://clerk.com/legal/dpa)의 계약 종료 뒤 90일 이내 삭제 조항은 개인 계정 삭제 기한과 다르므로, 화면에서 두 기한을 동일하게 설명하지 않았다. 법 제28조의8과 개인정보보호위원회 설명을 확인했지만, 화면은 법적 요건의 충족을 주장하지 않는다. 운영자 문의처는 사용자 확인을 기다리고, 실제 국외 이전 세부 사항과 거부 절차는 외부 안내 전에 법률 검토가 필요하다.
- 품질 명령(4-8 로컬 작업, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `check:static`, `audit --prod`가 통과했다. 단위·통합 테스트 2,502개와 공개 E2E 186개가 통과했고, 전체 문장 커버리지는 96.39%, 분기 커버리지는 90.05%다. 조회 화면 6개와 `/privacy`는 정적 경로다. `test:e2e:platform`은 Clerk 키와 고정 시험 사용자 설정이 없어 실행하지 못했다.
- RED 기록(5-1): 프로젝트, 시나리오, 입력 차이, 완전성, 한도, 개정본 입력 해시의 테스트 파일 6개가 모듈 누락으로 실패했다. 구현 뒤 이전 스키마 해시 테스트의 합성 입력 업무 묶음이 실제 변환 규칙의 `enterprise`와 달라 실패했고, 시험 데이터를 바로잡은 뒤 통과했다.
- GREEN과 REFACTOR 기록(5-1): 프로젝트와 시나리오의 이름·보관·복제 목적·예상 개정 ID 규칙, 충돌 때 최신 개정 정보, 개정본 입력의 경로별 차이, 선택 조합 합계의 미산정 판정, 결정 D6의 한도 8개를 도메인에 추가했다. 개정본, 계산 manifest와 실행의 자료형도 도메인에 정의했다. 개정본 입력 해시는 실험 설정과 릴리스 ID까지 정규화해 `canonicalJson`과 SHA-256으로 계산한다. 2A의 계산 입력과 공유하는 정규화 부분을 `normalize-scenario-input.ts`로 추출했고, 전사 기본과 업무 단위 기본의 계산 키가 각각 `run-963ec1fc0fe0b51f`, `run-6e7d3adef896d0c2`인 고정값 테스트 2개가 통과했다. 화면 입력의 해시와 2A 계산 입력 해시는 포함 범위가 달라 별도 함수로 유지한다.
- 품질 명령(5-1 로컬 작업, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `check:static`, `audit --prod`가 통과했다. 단위·통합 테스트 2,527개와 공개 E2E 186개가 통과했고, 전체 문장 커버리지는 96.42%, 분기 커버리지는 90.01%다. 새 DB 마이그레이션은 5-2에서 추가한다. Clerk 설정이 없어 단계 4의 플랫폼 E2E와 배포 확인은 계속 대기한다.
- RED 기록(5-2): 스키마 테스트 6개는 `projects` 테이블이 없어 실패했고, 프로젝트·시나리오·개정본·실행·사용량 저장소 테스트 5개 파일은 모듈이나 행 잠금 메서드가 없어 실패했다. 구현 뒤 마이크로초 차이의 수정 시각을 커서에 밀리초까지만 기록하면, 다음 프로젝트가 누락되는 테스트 1개가 실패했고, DB 시각 문자열을 그대로 커서에 담아 통과했다. 커서의 열 형식이 틀리면, SQL 입력 오류가 발생하는 테스트 2개도 공통 커서 검증을 추가한 뒤 통과했다. 저장소의 `insert` 메서드 4개와 최신 개정 조건부 갱신 메서드 1개는 별도 실패 테스트를 먼저 추가했다.
- GREEN과 REFACTOR 기록(5-2): 마이그레이션 0004는 프로젝트, 시나리오, 불변 개정본, 계산 실행의 4개 테이블을 추가한다. 조직 범위 복합 외래키, 활성 시나리오 이름과 실패하지 않은 실행의 부분 고유 인덱스, 실행 상태별 CHECK는 스키마에 선언했다. 시나리오의 최신 개정 외래키는 `DEFERRABLE INITIALLY DEFERRED`로, 개정본의 UPDATE·DELETE 거부와 실행의 상태 전이는 SQL 트리거로 추가했다. 생성 SQL은 복합 외래키가 참조할 고유 인덱스보다 먼저 나왔으므로, 적용 순서를 수동으로 바꾼 뒤 PGlite에서 확인했다. 저장소 포트와 어댑터는 조직 범위 조회·추가·커서 목록·잠금 조회·개수와 최근 24시간 저장 수 조회를 제공한다. `DrizzleUnitOfWork`가 새 저장소와 사용량 행 잠금을 같은 트랜잭션에 연결하고, 실패 시 사용량 증가를 되돌리는 테스트가 통과했다. 공통 커서는 수정 시각의 마이크로초와 UUID를 보존하며, 잘못된 형식은 DB에 보내기 전에 `VALIDATION_FAILED`로 거부한다.
- 품질 명령(5-2 로컬 작업, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `check:static`, `audit --prod`가 통과했다. 단위·통합 테스트 2,552개와 공개 E2E 186개가 통과했고, 전체 문장 커버리지는 96.23%, 분기 커버리지는 90.01%다. 마이그레이션 0004는 로컬 PGlite에만 적용했고, 운영 DB 적용은 단계 5의 main 반영 승인 뒤 확인한다. Clerk 설정이 없어 플랫폼 E2E는 대기한다.
- RED 기록(5-3): 서버 계산 단위 테스트와 DB 고정값 테스트 파일은 `CalculateRevision` 모듈이 없어 실패했다. 구현 뒤 비교 기준의 가정 해시에 기준정보 릴리스 ID가 남아, 릴리스 ID만 바꾸면 해시가 달라지는 테스트 1개가 실패했다. 정규화한 계산 입력에서 릴리스 ID를 제외한 뒤 통과했다.
- GREEN과 REFACTOR 기록(5-3): `CalculateRevision`은 DB 기준정보와 내용 해시로 2A의 `prepareScenario → reportOf → toResultDocument` 경로를 다시 실행한다. 결과 문서에서 `scenario`를 제외한 결과 해시, 기간·누적 합계 요약, 가정 해시와 비용 포함 범위의 비교 기준, 릴리스 내용 해시·엔진 버전·커밋 SHA·환율 참조를 담은 manifest를 만든다. 입력 준비 실패는 계산 키·입력 해시가 없는 `PREPARE_ERROR`, 계산 중 실패는 계산 키가 있는 `CALCULATION_ERROR` 실행으로 반환한다. 단조 증가 시계로 계산한 `durationMs`도 실행에 기록한다. 기본 시나리오 2개의 계산 키와 변형 시나리오 5개의 결과 해시는 고정값 테스트로 확인했고, 같은 입력의 브라우저 JSON 내보내기 문서와 서버 결과 문서가 같았다. `Server-Timing: calc;dur=` 머리글은 계산 API 경로가 생기는 5-6에서 연결하고, Task 5.15는 그때 완료 표시한다.
- 품질 명령(5-3 로컬 작업, 2026-09-28): `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `build`, `check:static`, `audit --prod`가 통과했다. 단위·통합 테스트 2,567개와 공개 E2E 186개가 통과했고, 전체 문장 커버리지는 96.25%, 분기 커버리지는 90.01%다. Clerk 설정이 없어 플랫폼 E2E는 대기한다.
- RED 기록(5-4): 개정본 저장기, 프로젝트·시나리오 유스케이스와 PGlite 저장 흐름의 테스트 파일은 모듈 누락으로 실패했다. 활동 이력 테스트 3개는 개정본·계산 기록을 조회하지 않아 실패했고, HTTP 테스트 2개는 계산 묶음이 빈 목록이거나 UUID 커서를 거부해 실패했다. 사용자 행의 선행 잠금 테스트 1개도 기존 조직 잠금 순서로 실패했다.
- GREEN과 REFACTOR 기록(5-4): `RevisionWriter`는 입력 구조·버전 변환, 전체 입력 정규화와 해시, 입력 크기와 사용량 한도, 개정본·최신 개정·실행·사용량의 원자적 저장을 처리한다. U22~U37은 조직 범위와 최신 권한, 보관 상태, 이름 충돌, 예상 개정 ID, 입력 변경 없음, 같은 조직 복제를 확인하며, 같은 기준 개정의 동시 저장 2개 중 1개만 성공하는 PGlite 테스트가 통과했다. 계산은 같은 트랜잭션의 기준정보 저장소를 사용하므로, 연결 수가 1개인 풀에서도 추가 연결을 기다리지 않는다. 사용자 행을 조직보다 먼저 `FOR NO KEY UPDATE`로 잠가 하루 저장 한도와 계정 삭제의 잠금 순서를 맞춘다.
- 활동 이력 보완(5-4): U21과 B12는 감사 기록, 개정본, 완료·실패 실행을 조직 범위 안에서 병합한다. 파생 이력 동작 3개는 저장하는 감사 동작과 별도로 정의하며, 커서는 자료 출처·UUID·마이크로초를 보존한다. 계산 입력 준비 실패의 계산 키는 null이므로, `RunSummary` 명세도 이에 맞췄다. 프로젝트의 `currentBaseline`은 null, 시나리오의 `isBaselineScenario`는 false로 반환하며, 단계 6에서 승인 예산 저장소를 연결한다.
- 품질 명령(5-4 로컬 작업, 2026-09-28): 공통 명령 9개와 `test:e2e:platform`, `check:static`이 통과했다. 단위·통합 테스트는 225개 파일의 2,630개, 공개 E2E는 186개, 실제 Clerk 세션 플랫폼 E2E는 10개다. 전체 문장 커버리지는 96.15%, 분기 커버리지는 89.73%이고, 도메인·애플리케이션 등 계층별 기준을 모두 충족했다. 공개 조회 화면 6개는 정적 경로이고, 마이그레이션 0004는 운영에 적용하지 않았다.

- RED 기록(5-5): U38~U42와 저장 결과 CSV 표의 테스트 파일 2개는 구현 모듈이 없어 실패했다. 같은 키의 완료 실행 재사용, 실패 실행 재시도, 버전·릴리스 거부, 저장 용량 한도, 실패 보고서·파일, 조직 범위와 역할을 검증하는 테스트를 먼저 작성했다.
- GREEN과 REFACTOR 기록(5-5): U38은 조직 사용량 행을 잠그고, 현재 계산 키의 완료 실행을 재사용하거나 새 실행과 결과 저장량을 함께 기록한다. U39~U41은 저장 결과만 읽으며, 실패 실행의 보고서와 파일은 409 RUN_FAILED다. U42의 실패 목록은 조직 관리 권한을 확인하고, 마이크로초를 보존한 커서로 대상 이름과 개정 번호를 조회한다. CSV 열 정의는 공통 매퍼로 분리했으며, 변형 시나리오 7개의 저장 CSV가 2A CSV와 모든 셀에서 같았다.
- 시험 실행 보완(5-5): 공개 E2E와 플랫폼 E2E를 병렬 실행했을 때 기본 test-results 폴더가 서로 삭제되어 추적 파일 오류가 발생했다. 플랫폼 결과를 별도 test-results-platform 폴더에 저장하도록 수정했으며, 공개 E2E 186개를 재실행해 통과했다. 전체 단위·통합 테스트는 227개 파일의 2,649개이고, 문장 커버리지는 96.14%, 분기 커버리지는 89.68%다.
- 품질 명령(5-5 로컬 작업, 2026-09-28): 공통 명령 9개와 `test:e2e:platform`, `check:static`이 통과했다. 플랫폼 E2E 10개를 결과 폴더 분리 뒤 재실행해 모두 통과했다. 공개 조회 화면 6개는 정적 경로이고, 저장 데이터와 환경 설정의 운영 변경은 수행하지 않았다.

- RED 기록(5-6): 프로젝트·시나리오·계산 API의 통합 테스트 파일 3개는 경로 조립 모듈 누락으로 실패했다. 구현 뒤 테스트 2개가 파일 원문 대신 JSON null을 반환하거나 Server-Timing 머리글을 잃어 실패했고, 공통 응답 처리 보완 뒤 통과했다.
- GREEN과 REFACTOR 기록(5-6): D1~D17와 E1~E5를 서버 구성에 연결하고, 요청 스키마를 인프라의 project-schemas.ts에 모았다. 본문의 input은 unknown으로 받아 파서 포트로 검증하고, 업무 변경과 멱등 성공 기록은 전달받은 트랜잭션을 공유한다. HTTP 테스트 14개는 22개 API의 성공 구조, 멱등 재전송, 조직 범위와 권한, 최신 개정 충돌 정보, 한도 상세, 실패 재시도, JSON·CSV 원문과 파일 머리글을 확인했다.
- 처리 머리글과 파일 응답(5-6): 공통 응답은 파일 문자열을 JSON으로 다시 직렬화하지 않고, 다운로드 형식·no-store·요청 ID를 유지한다. 변경 요청의 첫 응답은 유스케이스가 반환한 Server-Timing: calc;dur= 머리글을 전달하며, 계산 시간은 실행 기록의 duration_ms와 같다. 멱등 재전송은 저장한 상태와 본문을 반환하고, 계산을 다시 실행하지 않는다. Task 5.15도 이 단계에서 완료 표시했다.
- 품질 명령(5-6 로컬 작업, 2026-09-28): 공통 명령 9개와 test:e2e:platform, check:static이 통과했다. 단위·통합 테스트는 230개 파일의 2,663개이고, 공개 E2E 186개와 실제 Clerk 세션 플랫폼 E2E 10개가 통과했다. 전체 문장 커버리지는 96.05%, 분기 커버리지는 89.62%이며, 계층별 기준을 충족했다. 공개 조회 화면 6개는 정적 경로다.

- RED 기록(5-7): 프로젝트 목록·상세, 개정 이력, 저장 보고서의 단위 테스트 파일 4개는 구성 요소 누락으로 실패했다. 새 이동 묶음과 계산 실패 탭의 테스트 3개도 실패했고, 탭과 내용 영역의 연결 검사 1개를 추가해 실패를 확인했다. 플랫폼 E2E의 첫 RED 실행은 없는 구성 요소를 가져오는 타입 검사에서 중단됐으며, 화면 구현 뒤 실제 Clerk 세션으로 실행했다.
- GREEN과 REFACTOR 기록(5-7): 보호 화면 4개를 Clerk 세션과 D·E API에 연결했다. 프로젝트는 승인 예산 없음·보관·권한·빈 목록을 구분하고, 개정 이력은 위아래 화살표와 Enter로 선택해 revision 주소 인자를 갱신한다. 조직 설정의 계산 실패 탭은 한국어 사유와 선택 개정의 링크를 표시하며, 감사 기록은 계산 실행 완료·실패를 구분한다. 공통 표의 caption·scope·키보드 스크롤과 탭의 내용 영역 연결을 보완했다.
- 저장 보고서(5-7): storedReportView는 결과 문서만 사용해 표시 데이터를 만들고, 2A의 ReportSection·Decision·ItemList와 결론 문구 규칙을 재사용한다. 저장한 금액과 9개 절을 표시하며, 근거 버튼은 표시하지 않는다. JSON·CSV 다운로드는 보호 API로 연결하고, 보고서 작업과 대시보드의 개정 주소를 제공한다. 승인 동작은 계획대로 단계 6에서 연결한다.
- 사용자 이름 보완(5-7): 캡처에서 표시 이름이 없는 활성 계정이 삭제된 사용자로 표시되는 것을 확인했다. 실패 테스트 2개를 추가하고, 사용자 참조 DTO에 선택 속성 isDeleted를 추가해 DB의 삭제 시각으로 판단하도록 수정했다. 계정·초대·구성원·감사·프로젝트·개정의 이름 표시는 공통 함수로 처리하며, 활성 계정의 빈 이름은 이름 없음이다. 따라서 표시 이름의 null만으로 계정 삭제를 판단하지 않는다.
- E2E 보완(5-7): 병렬 시험에서 조회자에게 다른 조직의 정상 초대가 생겨, 초대 목록 전체가 빈 상태라는 검사가 실패했다. 거부 대상 초대 ID가 보이지 않는지 확인하고, 페이지 이동 뒤 조직 표와 세션이 준비된 다음 API를 호출하도록 수정했다. 403의 이메일 확인 검사는 유지한다.
- 캡처 검토(5-7): 새 화면 4개를 2560×1440, 1920×1080, 1536×864, 1440×900, 390×844로 캡처해 20개 이미지를 검토했다(captures/phase2b-5-7). 모든 해상도에서 문서 가로 넘침은 0px이며, 넓은 화면의 3개 요약 카드·7:5 개정 이력·보고서 작업 영역과 좁은 화면의 세로 배치를 확인했다. Task 5.44의 문맥 막대 3개 상태 검토는 5-8 뒤에 수행하므로, 아직 완료 표시하지 않았다.
- 품질 명령(5-7 로컬 작업, 2026-09-28): 공통 명령 9개와 `test:e2e:platform`, `check:static`이 통과했다. 단위·통합 테스트는 236개 파일의 2,674개이고, 공개 E2E 186개와 실제 Clerk 세션 플랫폼 E2E 15개가 통과했다. 전체 문장 커버리지는 95.04%, 분기 커버리지는 88.02%이며, 도메인·애플리케이션 등의 계층별 기준을 충족했다. 조회 화면 6개는 정적 경로이고, 프로젝트 상세·개정 이력·저장 보고서의 틀은 요청 때 렌더링한다.

- RED 기록(5-8): 저장한 개정본의 주소·입력 변경·복원 테스트 2개와 저장·충돌 창 테스트 3개는 기능 또는 모듈 누락으로 실패했다. 후속 보완에서는 로그인 전 입력의 출처 보존과 계정별 충돌 입력 보관 테스트 2개, 저장 문맥을 유지한 입력 칸 초기화 테스트 1개, 개정 주소의 보기 상태 복원 테스트 1개가 실패했다. 문맥 막대 상태 3개의 단위 테스트와 플랫폼·미설정 E2E는 구현 뒤 추가했으므로, RED 순서와 다르게 수행했다.
- GREEN과 REFACTOR 기록(5-8): 시나리오 저장소는 개정 문맥·입력 해시 비교·탭별 변경 입력·resetKey를 관리한다. 개정 주소와 이동 막대에는 rev와 보기 상태를 유지하고, 공유 주소에는 입력만 포함한다. 프로젝트 저장 창과 새 개정본 창은 서버 응답을 저장 문맥으로 전환하며, 같은 멱등 키로 응답 손실을 한 번 재시도한다. 문맥 막대의 플랫폼 작업은 묶음 속성으로 연결하고, 기존 브라우저 저장 버튼은 브라우저 저장·불러오기로 구분했다.
- 충돌과 복원 보완(5-8): 충돌 창은 최신 개정 열기, 내 변경을 새 시나리오로 저장, 취소를 제공한다. 최신 개정을 선택하면, 내 입력은 사용자와 최신 개정 ID에 연결해 현재 탭에 보관하며, 새로 고친 뒤에도 다시 열 수 있다. 초기 구현에서는 보관한 입력이 화면의 입력 칸에 반영되지 않아 실제 E2E가 실패했고, 입력 칸의 초기화 키를 증가시키는 restoreDraft로 수정했다. 공유 링크의 출처는 처음 연 주소에서 판단하고, 편집 중 생성한 s 인자로 판단하지 않는다.
- 캡처와 고정 위치(5-8): 방문자·로그인 사용자·저장한 개정본 상태를 5개 해상도로 캡처했다(captures/phase2b-5-8, 15개). 모든 문서 가로 넘침은 0px이고, 1920×1080·1536×864·1440×900에서 실험 효과 영역은 1행·2행 문맥 막대 아래 24±1px로 고정된다. 2560×1440에서는 내용이 화면 높이에 들어가 고정 위치까지 스크롤되지 않으므로, 캡처와 가로 넘침만 확인했다. 5-7의 새 화면 20개 캡처를 합쳐 Task 5.44를 완료 표시했다.

- 품질 명령(5-8 로컬 작업, 2026-09-28): 공통 명령 9개와 test:e2e:platform, check:static이 통과했다. 단위·통합 테스트는 239개 파일의 2,687개이고, 공개 E2E 187개와 실제 Clerk 세션 플랫폼 E2E 21개가 통과했다. 전체 문장 커버리지는 94.68%, 분기 커버리지는 87.51%이며, 모든 계층별 기준을 충족했다. 조회 화면 6개는 정적 경로이고, 비밀 값 검사와 DB 스키마 검사에서 위반이 없다.

- RED 기록(5-9): JSON 내려받기 직후 재실행과 다른 탭의 덮어쓰기 뒤 저장 알림 테스트 2개가 실패했다. 창 밖의 역방향 초점 이동 테스트 1개, 배분값의 접근 가능한 이름·설명 테스트 1개, 근거 버튼이 있는 행 머리글 이름 테스트 2개도 실패했다. 2560×1440에서 참여율 오류 12개로 세로 스크롤 막대가 새로 생길 때, 입력 칸 전체를 측정한 E2E는 최대 15.30px 이동으로 실패했다. 다시 계산의 반복 실패와 비동기 불러오기 취소는 기존 구현에서 통과했다.
- 다운로드·저장 알림·초점(5-9): JSON 파일을 만든 직후 1초 동안 다시 생성하지 않고, 그 뒤에는 다시 내려받을 수 있다. 16ms 간격의 두 번 누르기는 E2E에서 파일 1개를 만들며, 실패 때는 즉시 재시도할 수 있다. 저장 성공 알림을 저장 항목의 ID와 시각에 연결해, 다른 탭이 바꾸거나 삭제하면, 기존 알림을 지운다. 창 밖의 Shift+Tab은 창의 마지막 요소로 이동하며, 비동기 HTTP 시험 어댑터의 응답 전에 창을 닫으면, 늦은 결과가 현재 입력을 바꾸지 않는다.
- 실패 알림·배분값·행 머리글(5-9): 조합·전환 지점·실험의 반복 실패 알림은 각 화면에서 1개만 유지하는 기존 동작을 테스트로 확인했다(보강 C4). GPU·좌석형 셀의 배분값은 단추 이름과 aria-describedby에 포함하고, 배분값 설명은 표 위에도 표시한다(화면 rev6). 보고서·실험 표의 행 머리글은 업무 이름만 aria-labelledby로 연결하고, 근거 버튼 이름은 따로 유지한다(근거 C2). 실제 Windows 내레이터의 발화 확인은 사용자 검증을 기다리므로, 근거 C2의 수동 확인은 완료로 표시하지 않는다.
- 요약 실패 표시의 선택(5-9, 보강 C6): 현재 방식과 이전 결과 전체를 흐리게 표시한 비교 캡처를 만들었다(captures/phase2b-5-9/summary-failure-current.png, summary-failure-dimmed.png). 현재 방식은 실패 안내를 표시하며, 이전 금액과 근거를 읽기 쉽게 유지한다. 사용자가 2026-09-28에 현재 표시 유지를 선택했다. 따라서 이전 결과의 흐림 표시는 적용하지 않고, 실패 안내와 이전 입력 기준 문구를 유지한다.
- 스크롤 막대와 배치(5-9, 화면 rev9 C2): 문서 요소에 scrollbar-gutter: stable을 지정해 오류 표시 전부터 스크롤 막대 공간을 확보하고, 인쇄에서는 auto로 되돌린다. Chromium에서 스크롤 막대 공간은 15px이며, 폭을 17px로 강제한 환경에서도 입력 칸 위치를 비교한다. 공간을 확보한 상태에서는 documentElement.clientWidth가 본문 폭보다 클 수 있으므로, 가로 넘침과 오른쪽 경계 검사는 문서의 실제 경계 상자 폭을 기준으로 한다. 내부 표와 입력의 넘침 검사는 유지한다.

- 캡처·품질 명령(5-9 로컬 작업, 2026-09-28): 스크롤 막대 폭을 17px로 강제한 2560×1440에서, 오류 표시 전후 40개 입력 칸의 최대 이동은 0.00px이다. 공개 화면 6개를 5개 해상도로 캡처한 30개 이미지와 저장 화면·문맥 막대 캡처를 검토했고, 본문과 표의 배치를 유지한다. 공통 명령 9개와 test:e2e:platform, check:static이 통과했다. 단위·통합 테스트는 239개 파일의 2,693개이고, 공개 E2E 193개, 실제 Clerk 세션 플랫폼 E2E 21개가 통과했다. 전체 문장 커버리지는 94.70%, 분기 커버리지는 87.53%이며, 계층별 기준을 충족한다.

- 변이 확인과 운영 측정 준비(5-10): 예상 개정 확인 제거, 프로젝트 조회의 조직 조건 제거, 시나리오의 조직·프로젝트 복합 외래키를 단일 외래키로 변경, 결과 해시에 입력 포함의 변이는 각각 관련 테스트 1개가 검출했다. 사용량 한도 확인 제거는 테스트 4개가 검출했고, 이동 막대에 rev 대신 s를 넣은 변이는 실제 Clerk 플랫폼 E2E 1개가 검출했다. 모든 파일은 원래 바이트로 복구했고, 복구 뒤 관련 단위·통합 테스트 49개와 저장 개정 E2E(시험 토큰 준비 포함 2개)가 통과했다. 운영 저장 20회의 p95, pg_column_size 집계와 동시 저장 절차는 docs/operations/platform-performance-check.md에 기록했다.
- 단계 5의 남은 확인(5-10): 운영 반영·태그와 프로덕션 저장 시간·행 크기·동시 저장은 사용자 승인 이후 수행한다(Task 5.40~5.43). 실제 내레이터 확인도 남아 있으므로, 단계 5 전체를 완료로 표시하지 않는다. 사용자가 2B 전체의 로컬 구현을 요청했으므로, 승인 예산과 공개 링크의 로컬 작업을 계속 진행한다.


### 단계 6: 승인 예산과 전망 비교

- RED 기록(6-1): 승인 예산 상태, 스냅숏, 전망 비교 테스트 파일 3개가 모듈 누락으로 실패했다. 승인·대체·철회, 미산정·실패 실행 거부, 두 통화의 금액 복사, 비교 차단 4개, 변경 종류 5개, 비용 포함 범위 안내, 기준 0과 10진 연산의 속성 테스트를 작성했다.
- GREEN과 REFACTOR 기록(6-1): 승인 상태에서만 대체·철회를 허용하고, 승인·철회 사유의 공백과 1~500자 길이를 확인한다. 스냅숏은 실행 금액을 다시 계산하지 않고, 계산 통화·표시 통화의 기간·누적 금액과 적용 환율을 복사해 고정한다. 전망 비교는 완전성·계산 통화·기간 구성·업무 범위를 먼저 확인하고, 차단된 비교에는 금액을 반환하지 않는다. 비용 포함 범위·단가 조건 차이는 안내로 반환하며, 가정 해시·가격 릴리스·엔진 버전으로 변경 종류를 구분한다.
- 검증과 계층(6-1): 새 도메인 테스트 27개와 기존 2A 예산 비교 테스트 7개, typecheck가 통과했다. 차이·증감률 계산은 기존 compareWithBudget을 사용하므로, Decimal의 소수점 이하 12자리 half-even 규칙도 같다. 초기 타입 참조와 승인 확인 함수 사이의 순환 의존은 승인 조건을 approval.ts로 분리해 제거했고, lint:arch는 위반 0건이다. 단계 6의 전체 공통 품질 기준은 API와 화면을 연결한 뒤 확인하므로, 아직 완료 표시하지 않는다.

- RED 기록(6-2): 마이그레이션 0005의 스키마 테스트 14개가 테이블 누락으로 실패했고, 저장소 테스트 파일 1개가 어댑터 누락으로 실패했다. 프로젝트·시나리오·개정본·실행의 복합 외래키, 현재 승인 1개, 불변 금액과 삭제·TRUNCATE 거부, 대체·철회 열 조합, 지연 외래키를 확인했다.
- GREEN과 REFACTOR 기록(6-2): budget_baselines의 스키마·저장소·트랜잭션 포트를 추가하고, 마이그레이션 0005에서 상태 전이 트리거와 지연 확인 대체 외래키를 선언했다. 이전 승인 참조와 대체 참조는 같은 프로젝트의 예산을 참조한다. 대체·철회 열은 해당 상태에서 모두 설정하고, 다른 상태에서는 모두 null이어야 하므로, 일부 열만 설정하는 조합도 CHECK로 거부한다. Drizzle이 만든 SQL은 자기 참조 외래키보다 복합 고유 인덱스를 먼저 생성하도록 순서를 조정했다.
- 검증(6-2): 새 스키마·저장소 테스트 16개, 기존 DB와 프로젝트 저장 흐름을 포함한 33개 파일의 163개 테스트가 통과했다. typecheck, lint, lint:arch와 db:check도 통과했으며, Drizzle 스키마와 스냅숏·마이그레이션이 일치한다. 모든 DB 변경은 로컬 PGlite 테스트에서 수행했고, 운영 마이그레이션은 실행하지 않았다.

- 6-3: U43~U47과 F1~F5, 프로젝트·시나리오 응답의 승인 정보를 연결했다. RED는 유스케이스와 API 파일 2개가 모듈 누락으로 실패했고, GREEN은 유스케이스 13개와 HTTP 10개, 도메인 27개가 통과했다. 승인 대체는 이전 행 UPDATE 뒤 새 행 INSERT, 감사 기록 2개를 같은 트랜잭션에 저장한다. 새 행 저장 실패 때 이전 상태와 감사 기록을 복구하는 테스트가 통과했다. 이력의 최대 200개와 별도로 현재 승인을 조회하고, 비교 금액은 승인 스냅숏을 사용한다. 실험 복제는 기존 시나리오와 승인 예산을 유지한다. 타입·린트·계층 검사를 확인했고, 전체 품질 명령은 단계 6 완료 때 실행한다.

- 6-4: 화면 테스트 파일 1개가 구성 요소 누락으로 실패한 뒤, 승인 없음·비교 차단·변경 종류 5개·기준 0·권한 안내·사유·재시도·충돌 테스트 11개가 통과했다. 승인 예산, 개정 이력의 승인 창, 실험 복제를 연결했고, 관련 단위·HTTP·화면 테스트 75개가 통과했다. 금액은 CostValueCell, 항목 이름은 공통 표시 함수를 사용한다. 승인 당시 표시 금액과 환율, 계산 통화의 비교 금액, 승인·대체·철회 이력을 표시한다.
- 실제 Clerk 확인(6-4): 키보드 승인, 편집자의 새 개정, 전망 비교, 대체, 철회, 편집자 API 403, 미산정 승인 비활성화, 실험 복제 뒤 원본 유지의 플랫폼 E2E 4개가 통과했다(시험 토큰 준비 포함 5개). 조직 생성 API가 없으므로, 로컬 시험 DB에 별도 조직·관리자 구성원·사용량 행을 준비했고, 모든 승인·초대·저장 요청은 실제 API와 Clerk 세션으로 실행했다. 화면 4개와 해상도 5개의 캡처 20개를 검토했고, 문서 가로 넘침이 없다. 타입·린트·계층 검사도 통과했다.

- 6-5: 근거 입력 이름 테스트 파일 1개가 모듈 누락으로 실패했고, API 고정비 표시 테스트 6개가 배분값 누락으로 실패했다. 5개 조회 화면의 근거 창에 기간·업무 이름을 연결했으며, 모델 구성 실험의 파생 업무도 원래 업무 이름과 분담 요청으로 표시한다. API 대안의 양수 고정비가 셀 금액에 포함되면, 배분값과 접근 가능한 설명을 표시한다. 토큰 직접 비용과 고정비 배분액의 차이를 안내하고, 배분 방식은 기존 금액 근거에서 확인한다. GREEN은 관련 화면·계산 테스트 41개 파일의 493개이며, 타입·계층 검사가 통과했다. 계산 입력·계산식·반올림은 바꾸지 않았다.

- 변이 확인(6-6): 미산정 승인 허용, 예상 이전 승인 확인 제거, 기준 0의 증감률 계산, 조건이 다른 비교를 가격 변경으로 표시, 승인 금액을 실행 결과에서 다시 조회의 변이 5개를 각각 테스트 1개가 검출했다. 모든 파일을 원래 바이트로 복구했다. 운영 동시 승인 201·409와 대체·철회 확인 절차는 docs/operations/platform-performance-check.md에 추가했다. 운영 반영과 마이그레이션 0005의 운영 적용은 사용자 승인 이후 수행한다.
- 전체 품질 확인(6-6): 공통 명령 9개와 test:e2e:platform, check:static이 통과했다. 단위·통합 테스트는 248개 파일의 2,775개, 공개 E2E는 193개, 실제 Clerk 플랫폼 E2E는 25개다. 전체 문장 커버리지는 94.44%, 분기는 87.19%이며, 모든 계층별 기준을 충족한다. 처음 애플리케이션 분기가 89.59%였으므로, 표시 통화가 다른 승인 비교·실패 전망·최신 실행 없음·비용 범위 변경의 검증 사례를 추가했다. 플랫폼 실행은 로컬 DB 연결 수에 맞춰 동시 브라우저 2개로 제한했고, editor 이메일을 other-editor 이메일과 부분 일치로 선택하는 기존 테스트를 정확한 셀 일치로 수정했다. 조회 화면 6개는 정적 경로이고, 새 화면 4개·해상도 5개의 캡처에서 가로 넘침이 없다.
- M06 완료 조건 6개(6-6): 조건 차이는 forecast-comparison의 ‘비용 포함 범위나 단가 조건이 바뀌면, 금액과 바뀐 배포 방식·비용 항목을 함께 반환한다’, 기준 0은 ‘승인 금액이 0이면, 증감률은 적용 불가이며, 절대 차이는 계산한다’, 미산정 승인 차단은 budgets의 ‘incomplete 실행을 승인하지 않는다’로 확인했다. 승인 금액 고정은 ‘승인 뒤 실행 결과가 달라져도 비교 기준 금액은 승인 스냅숏이다’와 DB 스냅숏 변경 거부로 확인했다. 승인 근거는 ‘완전한 실행의 금액을 승인하고, 대체 때 감사 기록 2개와 이전 승인 참조를 남긴다’로 확인했다. 실험 원본 유지·중복 효과는 ‘실험 복제는 원본과 승인 예산을 바꾸지 않고, 준비되지 않은 입력을 반환한다’와 기존 run-optimization-experiments의 ‘같은 업무에 적용한 실험의 절감액을 더하지 않고 결합 결과로 다시 계산하며, 차이를 실험 간 중복 효과로 표시한다’로 확인했다.

### 단계 7: 공개 링크와 가져오기

- 7-1: 도메인·난수 토큰·DB 스키마 테스트 파일 3개가 모듈 누락으로 실패했다. 토큰은 서버 난수 32바이트의 base64url 43자이며, 1,000개의 고유성을 확인했다. 마이그레이션 0006은 토큰 해시의 고유·형식 제약, 조직·개정본 복합 외래키, 첫 폐기만 허용하는 트리거와 삭제·TRUNCATE 거부를 추가했다. 토큰 원문은 저장소 포트에 없으며, 조회는 해시로 수행한다. 새 테스트 9개와 기존 승인 예산 16개, 타입·계층·스키마 검사가 통과했다. TRUNCATE는 기존 reject_truncate 함수의 P0001 오류를 사용한다. 사용자 전체 구현 요청에 따라 단계 6의 운영 확인을 기다리는 동안 단계 7 로컬 작업을 이어간다.

- 7-2: 유스케이스와 API 테스트 파일 2개가 모듈 누락으로 실패한 뒤, 공개 링크 유스케이스 8개·HTTP 3개와 공통 멱등·HTTP 테스트를 포함한 36개가 통과했다. U48~U53과 G1~G6을 연결하고, 목록의 이름·폐기자의 표시, 관리자 폐기 감사, 링크 한도 20개와 최신 완료 실행 우선 조회를 확인했다. 공개 DTO는 조직·프로젝트·작성자·개정 ID를 포함하지 않으며, manifest의 scenarioRevisionId도 제외한다. 익명 조회의 실제 SQL 기록에 INSERT·UPDATE·DELETE가 없고, 익명 성공·오류 응답에 no-store·noindex·no-referrer를 적용했다.
- 토큰과 멱등 기록의 보완(7-2): 기존 공통 멱등 처리가 성공 응답을 그대로 저장하므로, G2에 그대로 사용하면 토큰 원문이 idempotency_keys에 남는다. 결정 K20의 해시 저장·1회 표시를 지키기 위해 저장 응답 변환을 추가했다. G2의 첫 응답은 토큰과 주소를 반환하고, 재전송은 같은 링크와 null인 token·url을 반환한다. 링크를 다시 만들지 않으며, 주소를 분실하면, 사용자가 새 링크를 발급한다. HTTP 테스트가 멱등 기록에도 원문이 없음을 확인한다. 타입·린트·계층 검사가 통과했다.

- 7-3: 발급·공개 보기 화면 테스트 파일 2개가 모듈 누락으로 실패한 뒤, 관련 화면 테스트 55개가 통과했다. 개정 이력·조직 설정에 공개 링크 탭을 연결하고, 발급 전 공개 범위 확인, 최초 주소 표시·복사, 폐기 확인 창을 추가했다. 보호 보고서와 공개 보고서는 같은 저장 문서 표시 구성 요소를 공유하며, 공개 화면은 조직·프로젝트 링크를 만들지 않는다. 입력은 내 브라우저의 사본으로 열거나, 편집 가능한 프로젝트에 public_link_copy 출처로 저장할 수 있다.
- 실제 Clerk·익명 확인(7-3): 편집자 발급, 새 익명 문맥의 입력·보고서 조회, 프로젝트 복사, 관리자 폐기, 폐기 뒤 오류 표시가 통과했다(시험 토큰 준비 포함 E2E 2개). 주소 fragment가 바뀌면, 이전 토큰의 결과를 표시하지 않는 확인도 통과했다. 요청 URL에 공개 토큰이 없으며, 로그인 복귀 주소는 /shared만 사용한다. 토큰은 탭의 임시 저장소에 보관한 뒤 fragment로 복구하고, 임시 값을 지운다. 공개 화면 해상도 5개의 캡처에서 가로 넘침이 없고, 발급 토큰은 캡처하지 않았다. 타입·린트·계층 검사가 통과했다.

- 7-4: 가져오기 유스케이스·HTTP 테스트 파일 2개가 모듈 누락으로 실패한 뒤, 새 테스트 8개가 통과했다. H1의 준비 콜백은 항목의 버전 변환·이름·의미 검증을 쓰기 트랜잭션 전에 마치고, 저장은 프로젝트·사용량 잠금 아래 한 트랜잭션에서 수행한다. 중복은 대상 프로젝트의 과거 개정본까지 입력 해시로 확인하며, 같은 배치 안의 중복도 추가하지 않는다. 같은 이름에는 번호를 추가하고, 잘못된 항목은 오류로 구분하며, 조직 개정 한도 초과는 이번 저장 전체를 롤백한다. 실제 Clerk E2E에서 브라우저의 버전 1·3을 가져와 만듦 2개와 읽을 수 없는 항목 1개를 확인했다. 삭제 선택은 만들어졌거나 중복인 원본만 삭제하고, 업로드 뒤 바뀐 항목은 유지한다. 공통 HTTP·멱등 처리와 관련 테스트 13개 파일의 95개, 타입·린트·계층 검사가 통과했다.

- 7-5: 입력 스키마 버전 1·2·3의 고정 공유 문자열을 만들고, 방문자의 입력을 로그인 뒤 새 프로젝트에 저장하는 실제 Clerk E2E 3개가 기존 5-8 구현에서 처음부터 통과했다(시험 토큰 준비 포함 4개). 직원 수가 로그인 전후 유지되고, 서버 개정본은 버전 3과 share_link 출처다. 따라서 제품 코드는 추가로 바꾸지 않고, 이전 버전 호환과 출처를 고정 테스트로 보강했다. 타입 검사를 확인했다.

- 7-6 RED: 전체 머리글 E2E 1개는 nosniff가 없어서 실패했다. 같은 발급 요청의 재전송은 현재 역할·구성원 자격·계정 삭제를 확인하지 않아 테스트 3개가 실패했다. 문구 검사 2개는 기존 copy.ts에서 통과했고, 제품 문구 변경은 필요하지 않았다.
- 7-6 GREEN과 REFACTOR: 모든 경로의 보안 머리글과 플랫폼·API의 noindex를 추가하고, 공개 공유 경로의 no-referrer를 마지막 규칙으로 설정했다. 저장된 멱등 응답을 반환하기 전에도 계정·조직 범위·현재 권한을 다시 확인한다. 각 변경 경로의 재확인 콜백을 필수 자료형으로 정의해 새 경로의 누락을 방지하고, 기존 접근 확인과 트랜잭션 처리를 재사용했다. 초대 수락·거절의 재전송도 신원 공급자의 현재 이메일을 확인하고, 수락 뒤 제거된 구성원에게 조직 응답을 반환하지 않는다. 타입·린트·계층 검사와 정적 화면 6개·클라이언트 비밀 값 검사가 통과했다. 전체 품질 명령은 7-9에서 수행한다.
- 7-6 요청 제한: [Vercel WAF 안내](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)를 2026-09-28에 확인했다. Hobby는 요청 제한 규칙 1개를 제공하므로, A1~A4·G5·G6의 GET을 OR 경로 조건과 IP별 60초 60회로 집계하는 WAF를 선택했다. 메모리 방식의 구현과 Test 7.18은 적용하지 않는다. 운영 문서에 Log 확인 → 429 적용 → 사용자 Publish와 실제 61번째 요청의 절차를 기록했다. 외부 규칙은 게시하지 않았고, 운영의 요청 제한 확인은 완료하지 않았다.
- 7-6 DB 역할(N7): [Neon 역할 안내](https://neon.com/docs/manage/roles)에서 SQL 역할도 부모에서 자식 브랜치로 복사됨을 확인했다. 현재 Production·Preview의 배포별 브랜치와 소유자 연결 주소는 사용자 결정대로 유지한다. 제한 역할의 배포별 비밀 값 주입을 확인하기 전에는 앱 역할을 분리하지 않는다. 운영 문서에 판단 사유, 소유자가 DDL로 트리거를 해제할 수 있는 한계와 분리 시 검증 절차를 기록했다.

- 7-7 RED: 개인정보 절·내용 테스트 2개, 계정 삭제 뒤 멱등 응답의 프로필 보존 테스트 1개, 주간 SQL 파일 누락 테스트 1개가 실패했다. 개인정보 안내에 공개 범위·사본 회수 제한·입력 포함 주소·가져오기 삭제·예정된 암호화 백업 90일과 복원 뒤 삭제 재적용을 추가했다. 운영자 문의처와 실제 보관 위치는 미확정 상태로 유지한다.
- 7-7 GREEN과 REFACTOR: 계정 삭제의 같은 DB 트랜잭션에서 멱등 응답의 사용자 프로필과 초대 수신자 이메일을 정리한다. 명령 키·해시와 조직이 작성한 메모는 유지해 업무 재실행과 조직 기록 훼손을 방지한다. 읽기 전용 주간 SQL은 모든 조직의 최근 7일 실패, 개정 수, 입력·결과 바이트를 합산하고, 사용량 불일치를 확인한다. 관련 테스트 14개와 보안·개인정보 E2E 2개, 타입·린트·계층 검사가 통과했다. SQL 통합 시험은 PGlite의 bigint 숫자 반환 형식으로 확인했다.
- 7-7 운영 문서: 환경 변수·배포·주간 기록·장애·계정과 자료 삭제·미리보기 정리·과거 엔진 재현과 백업 절차를 기록했다. [Neon 비밀번호 교체](https://neon.com/docs/security/security-overview#rotate-credentials)와 [Vercel 변수 교체](https://vercel.com/docs/environment-variables/rotating-secrets)를 2026-09-28에 확인해 N6 절차를 추가했다. 현재 Vercel Storage의 Rotate Secrets와 수동 Neon Roles 재설정을 구분하며, 새 배포의 변수 적용과 각 브랜치 확인을 요구한다. 실제 비밀 값·배포·DB 설정은 변경하지 않았다.

- 7-8 RED: 백업 모듈이 없어 암호화·복원 테스트 파일 2개가 실패했다. 구현 뒤 기본 public 스키마의 중복 생성과 계산 결과 해시의 scenario 제외 규칙을 확인해, 빈 메모리 스키마 정리와 기존 resultHashOf 재사용으로 수정했다. 현재 운영의 초기 0000처럼 계산 테이블이 없는 백업은 존재하지 않는 테이블 조회로 실패했고, 초기 스키마 테스트를 먼저 추가한 뒤 보완했다.
- 7-8 GREEN과 REFACTOR: 운영자 CLI는 직접 연결의 읽기 전용 REPEATABLE READ 스냅숏을 pg_dump와 공유하고, public·drizzle의 SQL·행별 SHA-256·DB 제약을 확보한다. gzip·scrypt·AES-256-GCM 뒤 새 메모리 PGlite 복원이 성공한 암호화 파일만 기록한다. 평문 SQL·연결 주소·비밀번호·행을 로그나 파일에 남기지 않는다. 기존 파일 덮어쓰기와 자동 삭제를 수행하지 않으며, SQL 512MiB의 메모리 처리 한계를 기록했다. 백업 모듈은 DB 폴더의 CLI 전용 예외로 지정했고, 앱 코드가 가져오면 계층 검사가 거부한다.
- 7-8 확인: 실제 WASM pg_dump로 마이그레이션 0000~0006과 앱 테이블 18개(승인·실행·릴리스·공개 링크·구성원·감사 포함)를 output/playwright/phase7-backup.aicdb에 암호화하고, 복원 CLI의 verified=true를 확인했다. 원본과 행 수·전체 내용 해시·DB 제약이 같고, 계산 결과 해시도 기존 규칙과 같다. 초기 0000 스키마 복원, 변조·잘못된 암호·내용 비교 실패·네이티브 명령의 읽기 전용·비밀 값 인자 제외와 연결 종료를 포함한 테스트 8개와 타입·린트·계층 검사가 통과했다. 실제 운영 백업과 네이티브 pg_dump의 운영 연결은 수행하지 않았다.
- 7-8 의존성: [PGlite 공식 pg_dump 도구](https://pglite.dev/docs/pglite-tools)의 @electric-sql/pglite-tools 0.4.8을 개발 의존성으로 고정했다. 기존 PGlite 0.5.8과 같은 peer 버전이며, 실제 SQL 덤프·복원 시험에 사용한다. 추가된 패키지는 1개이고, 공개 앱 번들에서 사용하지 않는다. GitHub 백업 워크플로는 추가하지 않았다. 결정 D8의 주기·보관 위치 답변과 운영 비밀 값 등록은 기다리면서, 일정에 의존하지 않는 로컬 스크립트·시험을 준비했다.

- 7-9 다른 조직 확인: 기존 실제 Clerk 계정 2명의 앱 ID로 격리된 로컬 조직 A·B를 준비했다. B의 편집자가 A의 ID를 보낸 대상 API 40개는 모두 404 NOT_FOUND였고, B10·B11은 403 INVITATION_EMAIL_MISMATCH였다. 소유한 시나리오와 다른 조직의 개정을 섞은 참조 2개도 404다. 화면 4개는 자료 API의 404와 동일한 안내를 표시하며, 페이지 셸의 상태까지 404라고 보고하지 않는다. 표준 오류 안내의 후속 설명과 15px 스크롤 막대 공간은 테스트의 초기 가정과 달랐고, 기존 계약·측정 방식으로 바로잡았다.
- 7-9 보완: 실제 계정 세션·쿠키가 있어도 잘못된 Bearer 요청은 401이다. 보호 화면 중 account·calculations의 검색 차단 머리글 누락은 새 E2E가 실패한 뒤 보완했다. 모바일 Clerk 로그인 창은 7px 가로 넘침으로 실패했고, [Clerk appearance 안내](https://clerk.com/docs/guides/customizing-clerk/appearance-prop/overview)의 요소 폭과 grid의 최소 폭을 설정해 해결했다. Google와 이메일 방식은 유지한다.
- 7-9 변이: 공개 응답의 조직 이름·폐기 링크 조회·원문 토큰 저장·중복 확인 제거·공개 토큰 로그 추가는 각각 1·1·4·2·1개의 실패 테스트로 검출했다. 각 변이 뒤 파일을 원래 바이트로 복구하고, SHA-256이 같은지 확인했다. 기록은 output/playwright/phase7-mutations.json과 개별 로그다.
- 7-9 전체 품질: typecheck, lint, format:check, lint:arch, db:check, test:coverage, test:e2e, test:e2e:platform, build, check:static, audit --prod가 통과했다. 단위·통합은 263개 파일의 2,832개, 공개 E2E는 194개, 실제 Clerk 플랫폼 E2E는 32개다. 문장 커버리지는 전체 93.62%, 도메인 99.63%, 애플리케이션 96.82%, 인프라 90.80%, 화면 90.31%다. 분기는 도메인 98.19%, 애플리케이션 90.19%, 인프라 86.79%, 화면 79.42%다. 처음 앱 분기가 89.75%로 기준에 미달했으므로, 실패·없는 실행의 공개 내보내기, 조직 전용 정보 공개 거부, 중복 항목 ID·준비 중 저장소 장애의 실제 검증 사례를 추가했다.
- 7-9 화면·기준: 공개 화면과 새 관리 화면·탭·창 21개, 해상도 5개의 캡처 105개를 captures/phase2b-7-final에 기록했다. 모바일 21개 상태의 모음과 주요 넓은 화면을 직접 검토했고, 가로 넘침이 없다. 플랫폼 전체 검사는 기존 프로젝트·저장 문맥 3상태·승인·공개 화면의 해상도 캡처도 다시 생성한다. [운영 반영 검토](../operations/phase2b-release-review.md)에 2B 기준 16개, 1차 기준 8개, 2A 기준 10개의 테스트·절차를 각각 대응했다. 실제 Windows 내레이터, Google 로그인, 운영 환경 변수·웹훅·WAF·백업·배포 확인은 사용자 작업·승인을 기다린다.
- 7-9 완료 범위: 단계 2~7의 로컬 구현과 검증을 마쳤다. 코드·증거·문체를 검토하고, 운영 미확인 항목을 완료 표시하지 않았다. 현재 단계 7의 남은 체크박스는 사용자 백업 등록, main·태그 반영, 공통 운영 Quality Gate, 운영 마이그레이션 0006의 4개다. 환경 변수와 외부 설정을 변경하거나, 브랜치·main·태그를 push하지 않았다.
