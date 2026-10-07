# 외부 안건 대상의 현재 자료 권한

기준선 `34f6020`의 실제 HTTP canary에서 resource/contract/portfolio 안건 조회는 viewer에게 200을 반환하고, 실제 editor의 새 저장도 cached admin actor를 통해 201을 반환했다. 합성 금액 9876543의 노출을 검사한 신규6시험이 모두 실패했다. `red.log`는 이 결과를 보존한다(2026-10-07T15:52:40Z, 12.94초).

`resolveDecisionTargetReferences`는 같은 snapshot에서 불변 target reader와 portfolio의 고정 case/alternative/resource/baseline 그래프를 읽어 자료 권한을 모은다. 자원과 조합은 billing, 계약은 commercial_contract와 고정 source별 권한의 교집합을 요구한다. cycle/깊이/노드 한도 및 미연결 reader는 거부한다. 최신 head로 고정 참조를 교체하지 않는다. 안건 생성·정정·조회·목록·평가·선택·성공 replay와 이전 선택의 참조도 같은 helper를 사용한다. 실제 현재 membership은 기존 currentAccess reader가 새로 확인한다.

같은6시험은 viewer의 GET과 editor의 성공 replay/새 쓰기를 정확히403으로 거부하고 응답에 canary 금액이 없는지 확인한다. admin 복원 후에는 원래201/body가 같고 SQL JSONB text, 안건1건과 생성 감사1건이 그대로다. 생성 거부 후에는 안건·감사0건이다. 이는 합성 demo 자료를 사용하는 actual PGlite/API 시험이며 실고객·Clerk 인증 증거가 아니다.

GREEN: `pnpm exec vitest run test/integration/http/enterprise/decision-target-access.test.ts test/integration/http/enterprise/decisions-api.test.ts test/integration/db/enterprise/decision-target-common-integration.test.ts` 3파일17시험 PASS(exit0, 2026-10-07T15:54:24Z, 21.08초). 전체 typecheck·3TS ESLint 경고0·Prettier·lint:arch1466모듈/7325의존성·TC source artifact49 a57e3c1473717a42e4fb4e4ff3adcac48d598530960df32ed2523a3f136146c1 유지 PASS.

고정 대상 권한의 이 국소 증거를 180개 전체 수용 완료로 환산하지 않는다. 세 대상의 UI 여정, source 권리 및 경제성 출력의 모든 projection, 보고서/CSV 전체 교차검증은 별도 범위다. 현재 실제 고객 연결 CUSTOMER-01~05와 운영 변경은 보류한다.
