# Windows UI 실행 결과

실행 ID: `UI-WIN-20261007-r1`. 기준선 `8fdb09c38ae216f3b85b9940222d51fd349cbd36`, 작업 브랜치 `codex/windows-enterprise-ui`. 전용 worktree만 수정했으며 공통 root/shell/auth/query/composition/schema/SQL/공식 원장은 수정하지 않았습니다.

E07-2~8과 E08-4의 **UI 국소 구현과 합성 브라우저 증거**입니다. 전체 55작업·180기준 완료나 서버/고객 인수로 확대하지 않습니다. 고객 연결 CUSTOMER-01~05는 보류입니다.

## 구현

- 보존된 S01~S11 화면을 이어서 사용합니다. S10에는 명시적 합성 예시 불러오기→CSV 행 검증→미리보기→확인→브라우저 확정/정정을 연결했습니다. 정정은 이전 개정을 남기며 청구·공수·품질을 구분합니다. 10월 부분 자료를 Q4 전체 절감으로 표시하지 않습니다.
- S10 측정 계획과 후속 검토 기록을 저장합니다. 합성 자료 확정·후속 기록·새 투자 평가·재무 확인은 서로 다른 행동입니다.
- S11에는 포함량/사용한도/지원/환불/품질 조건의 시연 저장과 재조회, 별도 상품 매출의 미리보기·확정·정정을 연결했습니다. 매출은 청구 원천과 다른 P-PRODUCT 범위에 저장합니다. 실제 과금·실매출·재무 확인을 실행하지 않습니다.
- 새 typed demo DTO/저장 포트와 browser adapter는 Web Locks, 기대 세대, 요청 ID, 명령 지문·문서 해시, 정정 계보·범위·중복 검사를 사용합니다. 손상 자료를 자동으로 초기화하지 않습니다. 실패/충돌에도 현재 입력·미리보기를 유지합니다.
- S06/S07의 별도 합성 패널은 기존 도메인에서 60/30/미배분10, 선납 2400만/월200만/미사용1800만, 구매 원가800만/현금1680만/임대960만, 합성10% NPV 413223.140495867769원/2년말 회수를 계산합니다. PF-Q4·B-CASH에 더하지 않습니다.
- K01~09 공통 상태 컴포넌트, 접근 가능한 native dialog와 Escape/초점 복원, 저장본 조회 중 편집 방지, 불변 P01을 추가했습니다. P01은 같은 저장 ID/지문/선택 기록만 출력하고 미저장 이유를 섞지 않습니다. A4 출력은 검토서만 남깁니다.

## 검증

- 최초 보존 회귀: 10파일/59시험 pass. 신규 RED: demo-observations 모듈 부재로 실패를 확인했습니다.
- 최종 owning: 13파일/74시험 pass. 아래 명령과 [owning-tests.log](evidence/owning-tests.log)를 참조합니다.
- 실제 Chromium 최종: 13시험 pass, fail 0. 11화면×1920×1080/2560×1440/1440×900/1536×864/390×844/320×844/768×900 = 77화면·해상도 조합과 실제200% 확대 11화면을 확인했습니다. 사용자 브라우저 설정을 바꾸지 않고 격리 프로필의 Chrome 확대 UI를 사용했으며 `devicePixelRatio=2`를 검증했습니다.
- 저장·재방문·정정·반복클릭·취소·뒤로가기·다중탭 충돌·저장 실패·상품 분모0·매출 분리·고정 선택·P01·Tab/ShiftTab/Escape/초점 복원·reduced motion을 실제 브라우저에서 검증했습니다.
- owning ESLint/Prettier, typecheck, lint:arch의 최종 로그를 evidence에 보관합니다. Windows pnpm.ps1의 배열 인수 결합 문제는 Node spawn의 개별 인수 전달로 해결했고 전역 Git/보안 설정은 변경하지 않았습니다.
- [criterion-results.csv](criterion-results.csv)는 180개 원문을 보존한 **UI 증거 상태**입니다. pass9/fail0/unrun171입니다. unrun을 성공으로 처리하지 않습니다. K01~09의 독립 컴포넌트 통과를 모든 화면의 권한·철회 E2E 통과로 확대하지 않았습니다.

```powershell
pnpm exec vitest run test/unit/presentation/enterprise test/unit/application/enterprise/demo-economics.test.ts test/unit/application/enterprise/demo-portfolio.test.ts test/unit/application/enterprise/demo-observations.test.ts test/unit/application/enterprise/demo-investment-panels.test.ts test/unit/infrastructure/enterprise/browser-demo-review-repository.test.ts
pnpm exec playwright test --config test/support/enterprise-ui-playwright.config.ts
pnpm typecheck
pnpm lint:arch
```

## 남은 연결과 미실행

- E04~E06 서버 read DTO·HTTP factory·composition과 UI 값의 API/DB 대사, 실제 조직 권한 교집합·행별 허용 projection·현재 근거 철회·서버 정정 generation은 통합 담당/주담당 증거가 필요합니다. 새 BrowserDemoWorkspaceRepository는 고객 저장 포트의 대체 증거가 아닙니다.
- 계약 전환 시점의 현금/기간원가/잔여의무/중복운영 동시 갱신(EE-UX-08), 수요 한도의 거부/대기/대체량(EE-UX-13), 재투입 계획·중복배정·실제 결과(EE-UX-14)는 해당 도메인/저장 DTO를 UI에 연결하고 추가 브라우저 검증해야 합니다. 현재 화면의 미확인 상태와 별도 합성 계산 패널만 검증했습니다.
- 기존 TC의 5400만 부분합/교육비·공급 후보 채택·Goodput·training 상세, J01~10 전체 여정, 모든 화면의 K01~09 권한/철회 반례는 최종 연결 증거가 남습니다.
- P01 browser 화면/A4 PDF는 검증했으나 서버 보고서/CSV/현재 권한/공유 export 대사(U06, EE-UX-10)는 미실행입니다. 공개 고정자료를 가상 출처로 대체하지 않았으며 현재 공개 수집/발행은 UI worker 범위 밖입니다.
- 실제 고객 업로드·API·승인·지급·계약체결·모델호출·운영 DB·인증·외부발송·push/merge/배포는 실행하지 않았습니다.

## 변경 파일

[changed-files.txt](changed-files.txt)에 커밋의 모든 코드·시험·보고·증거 경로를 기록했습니다. [verification-results.json](verification-results.json)은 검증별 종료 코드와 적용 범위입니다. 브라우저 재실행 전에 전용 worktree에서 `pnpm dev --port 3184 --hostname 127.0.0.1`을 실행하고 고객 DB/인증 자격 증명을 비운 격리 환경을 사용합니다. `.data/ui`는 전용 예약 경로이며 이번 mock은 브라우저 저장만 사용했습니다.

## 증거

[evidence-manifest.json](evidence-manifest.json)에 각 실제 캡처·PDF·로그의 SHA256을 기록했습니다. [브라우저 원결과](evidence/browser-results.json), [P01 A4 검토서](evidence/P01-frozen-review.pdf), [모바일 정정 이력](evidence/S10-correction-390.png), [200% 모바일 배치](evidence/S10-zoom200.png)를 참조합니다. 스크린샷·PDF는 합성 브라우저 출력이며 제품의 서버 내보내기 기능 통과를 뜻하지 않습니다.
