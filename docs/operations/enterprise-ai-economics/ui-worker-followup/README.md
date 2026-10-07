# Windows UI 독립 후속 실행 결과

실행 ID `UI-WIN-20261007-r2`. 전용 `enterprise-ui`, 브랜치 `codex/windows-enterprise-ui`, 원본 기준선 `8fdb09c38ae216f3b85b9940222d51fd349cbd36`, 직전 UI 커밋 `d0b41dc85c02994848d30d0b0cd26958bedf0caa`를 이어 구현했습니다. 원본 Desktop과 다른 worktree를 수정하지 않았습니다. 공통 root/shell/auth/query/container/context/UoW/schema/SQL/공식 진행표는 변경하지 않았습니다.

E07 독립 UI의 EE-UX-08/13/14와 TC 상세입니다. 전체 55작업·180기준, 서버 인수 또는 고객 실제 성과 완료로 확대하지 않습니다. 기존 [r1 결과](../ui-worker/README.md)와 기준별 pass를 보존합니다.

## 구현과 계산 범위

- S07에는 `CONTRACT-TRANSITION`의 합성 해지·갱신·벌금·중복 운영 조건과 시점 preview→확인→브라우저 불변 고정을 추가했습니다. 기존 B 계약의 미확인 상태는 보존했습니다. 10월은 유지300만/전환610만/증분310만/이후 기존 의무300만/동시운영3개월, 12월은 전환470만/이후 기존 의무100만/동시운영1개월입니다. 기존 지급을 한번 포함하고 해당 분기 전액 인식 정책을 TCA recognition 도메인에 별도 전달했습니다. 해지·갱신 미확인은 금액·원가·의무·동시운영 미산정이며 고정할 수 없습니다.
- S05 수요 정책은 같은 월·문의 모집단의 요청2만=한도내1.5만+거부/대기/대체0.5만을 보존합니다. 한도0·대체품질 미확인·잘못된 수량을 처리하고 정책 고정과 실제 서비스 적용을 구분합니다. 처리분기 공수는8분/건 가정이고 초과분기의 공수·용량은 미확인입니다.
- S05 재투입은 별도 합성 원천100시간/6000분의 출발·대상·운영 역할·월·책임·완료 기준을 저장합니다. 80+80시간 중복 배정과 역할 불일치를 거부하고 예정→배정확인→실행→합성관측을 다른 사건으로 보존합니다. 근거가 없는 단계와 실행 없는 관측을 거부합니다. 실제 고객 관측·인사 배정을 실행하지 않으며 위 월간86.7시간 사례와 합산하지 않습니다.
- S04 TC 상세는 기존 TCA 도메인 원장·포함 관계·인식 규칙을 사용합니다. 초기 알려진 월 부분합4500만과 전체 미산정을 유지합니다. 인력 월900만·교육 월50만 가정을 추가하면 월5450만/첫달현금8200만입니다. 시설·전력 설명 행과 구형 엔진 합계를 중복 합산하지 않습니다. 가상 공급A/B의 지역·지원·네트워크·임대단위 차이와 검토 대상 저장을 연결했습니다. 공급 선택이 원장을 자동 대체하지 않습니다.
- 기술 상세는 기존 실제 공개 bundled `inferencex-2026-09-29`를 exact ID로 읽습니다. 내용해시·모델/하드웨어·프레임워크/정밀도·입출력 길이·측정일·구성·측정점·실행URL/출처를 보존했습니다. 최신 자료나 가상 공급 후보의 실제 성능으로 표시하지 않습니다.
- Goodput 상세는 독립 합성 고유 요청의 품질·SLO 교집합 가정과 총 호출을 분리합니다. 통과율0은 비용을 유지하고 결과당 비용을 미산정으로 표시합니다. 재시도를 고유 분모에 더하지 않습니다. 고정 원장에 재시도 비용이 포함된 가정이며 호출 편집으로 비용행을 자동 수정하지 않습니다. 공개 기술 운영점에 손실/품질 계수를 추가 적용하지 않았습니다.
- 새 demo DTO/명령은 OPS-MONTH·CONTRACT-TRANSITION·TC-DETAIL 저장키를 구분합니다. 기존 Web Locks, 기대generation, 요청멱등, 명령지문·문서hash를 사용하고 재투입 전체 이력을 저장/읽기 시 다시 검사합니다. 재조회 후 현재 초안을 유지하며 손상 기록을 자동 초기화하지 않습니다.

## 실제 검증

- 신규 모듈 부재 RED와 Money 계약 반례를 확인한 뒤 GREEN으로 진행했습니다. [RED 기록](evidence/red-record.log)은 실제 도구 출력에서 복사했습니다.
- 최종 owning17파일/91시험 pass, fail0. UI 컴포넌트·application 산술·browser 저장의 정상/반례를 포함합니다. [실행 결과](evidence/owning-tests.log).
- 실제 Chromium18시험 pass, fail0. 후속5흐름과 기존13회귀를 함께 실행했습니다. 11화면×7해상도(1920/2560/1440/1536/390/320/768)와 모든 화면의 실제Chrome200%를 확인했습니다. 추가로 공개기술320px와 200% 수요·재투입 탭을 확인했습니다. [원결과](evidence/browser-results.json).
- 저장·재방문·시점 갱신·반복클릭·취소·Escape/초점복원·뒤로가기·두탭 stale 이후 입력유지/재저장·역할/용량 초과·관측 선행·TC0분모를 실제 브라우저에서 확인했습니다. 전용port3184, `.data/ui` 예약경로, 고객 DB/인증값을 비운 프로세스 환경을 사용했습니다. mock 기록은 브라우저 저장만 사용합니다.
- 최종 typecheck, 변경파일 ESLint/Prettier, lint:arch 모두 exit0. 아키텍처1251modules/6273dependencies, 위반0. git diff --check exit0. [검증 상태](verification-results.json).
- [180기준 상태](criterion-results.csv)는 UI pass12/fail0/unrun168입니다. r1의9pass를 보존하고 EE-UX-08/13/14의 실제 합성 UI 증거만 추가했습니다. TC 추가 국소 증거를 원문 기준 전체 통과로 확대하지 않았습니다.

```powershell
pnpm exec vitest run test/unit/presentation/enterprise test/unit/application/enterprise/demo-planning.test.ts test/unit/application/enterprise/demo-tc-detail.test.ts test/unit/application/enterprise/demo-observations.test.ts test/unit/application/enterprise/demo-economics.test.ts test/unit/application/enterprise/demo-portfolio.test.ts test/unit/application/enterprise/demo-investment-panels.test.ts test/unit/infrastructure/enterprise/browser-demo-review-repository.test.ts test/unit/infrastructure/enterprise/browser-demo-planning-repository.test.ts
pnpm exec playwright test --config test/support/enterprise-ui-playwright.config.ts
pnpm typecheck
pnpm lint:arch
```

## 남은 통합 의존성

통합 담당은 서버 demand/redeployment 명령 DTO와 investments 고정 DB refs leaf가 준비 중임을 확인했습니다. UI 소유 demo DTO를 계속 사용하고 신규 공통 TC Input7/Result3를 복제하지 말라는 요청을 따랐습니다. 서버 leaf가 준비되면 별도 계약으로 연결합니다.

서버/API/DB 대사, 현재 권한 교집합·자료별 projection, withdrawal, 서버 CSV/보고서, 공유 Input7/Result3 연결은 **unrun**입니다. 브라우저 합성 관측은 실제 측정권한·고객 실행근거의 대체 증거가 아닙니다. 고객 연결 CUSTOMER-01~05, 실제 운영 적용/인사 배정/모델 호출/외부발송/실승인/지급/계약체결/운영DB/인증설정/push/merge/배포는 보류했습니다.

추측 읽기 경로 부재와 Python stdout 인코딩 오류의 정확한 메시지와 같은 worktree의 정정 경로는 [read-errors.txt](evidence/read-errors.txt)에 보존했습니다. 다른 환경으로 우회하지 않았으며 전역 설정·credentials·다른 프로세스/DB를 변경하지 않았습니다.

## 증거와 변경 파일

[evidence-manifest.json](evidence-manifest.json)은 Git에 저장될 정규화 bytes의 SHA256입니다. [changed-files.txt](changed-files.txt)에 후속 변경 경로를 기록했습니다. 실제 브라우저 증거: [계약 모바일](evidence/followup-contract-mobile.png), [수요 모바일](evidence/followup-demand-mobile.png), [재투입4단계](evidence/followup-redeployment-mobile.png), [공개기술 모바일](evidence/followup-technical-mobile.png), [Goodput 모바일](evidence/followup-goodput-mobile.png), [실제200%](evidence/followup-zoom-200.png).
