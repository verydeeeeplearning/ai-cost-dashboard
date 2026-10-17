# UI/UX 전용 합성 브라우저 검사

이 시험은 `test/support/uiux-playwright.config.ts`와 전용 Next 서버(포트 3201)를 사용합니다. 일반 `pnpm test:e2e`의 제품 서버(포트 3100)와 준비 자료가 다르므로 기본 Playwright 목록에서는 제외합니다. 기존 일반 E2E는 유지합니다.

저장소 루트에서 검증 자료 보존·48GiB 상한을 확인하는 실행기를 사용합니다.

```powershell
python docs/operations/enterprise-decision-workflow/implementation-20261010/native/uiux-20261013/run.py serve-uiux
```

위 서버의 READY를 확인한 뒤 다른 실행 창에서 한 번에 하나의 품질 명령만 실행합니다.

```powershell
python docs/operations/enterprise-decision-workflow/implementation-20261010/native/uiux-20261013/run.py uiux-browser exec playwright test --config test/support/uiux-playwright.config.ts
```

서버의 `__fixture/bootstrap`에 있는 runId와 PID를 확인하고, 같은 Origin과 `x-enterprise-test-run-id` 헤더로 `POST /__fixture/stop`을 보내 종료합니다. 서버의 `server-final.json`과 실행기의 구성 복원 기록을 확인합니다. 다른 서버나 기존 자료를 삭제하지 않습니다.

실제 Next·합성 DB의 저장·권리 시험과 표시 fixture 시험을 구분합니다. `hostile.spec.ts`는 그래프 표시·조작의 합성 응답을 주입합니다. `names.spec.ts`는 표시 이름만 길게 바꿉니다. 이 두 시험은 실제 고객 데이터 연결·고정 자료 저장의 증거가 아닙니다. `finish-capture.spec.ts`는 독립 검토용 캡처이며 별도 기능 완료율로 계산하지 않습니다.
