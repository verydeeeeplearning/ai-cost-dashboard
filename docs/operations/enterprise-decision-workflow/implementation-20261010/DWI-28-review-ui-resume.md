# DWI-28 검토 요청 UI 재개

2026-10-11 사용자의 재개 지시에 따라 통합 작업 폴더에서 작성했습니다. 기존 미커밋 백엔드와 DTO 계약을 사용합니다.

고정 안건 화면의 `#review-requests`에서 목록·상세 조회, 초안 저장·제출, 서버가 허용한 상태 변경, 활성 편집자·관리자 배정을 연결합니다. 투자 승인과 검토 완료를 구분합니다. 이전 고정 평가의 수정 요청은 새 평가에 대체 요청을 만들고, 초안만 저장하면 이전 상태를 유지합니다.

현재 조직·자료 모드·안건·평가·지문을 조회 응답과 대조합니다. 조회 실패에서는 내용과 초안을 지웁니다. POST 409에서는 초안을 보존하고 다시 조회해야 합니다. 저장 결과가 미확정이면 입력을 잠그고 같은 명령 키와 본문을 재전송합니다. 조직·세션·고정 평가가 바뀌면 진행 중 요청을 취소합니다. 저장 뒤 최신 개정이 다시 바뀌면 초안을 보존하고 재조회를 안내합니다.

DOM 시험은 생성 문맥·담당 선택, 500 재전송, 409 보존·GET 권한 취소를 확인합니다. API client 시험은 경로·고정 평가·기대 개정·대체 head·멱등키와 잘못된 식별자 차단을 확인합니다. 정식 시험 실행과 통합 결과는 root의 검증 기록을 따릅니다. 이 문서는 통과를 미리 선언하지 않습니다.

실제 고객 연결·운영 DB·push·배포는 수행하지 않았습니다. 새 CSS·의존성·migration은 추가하지 않았습니다.

검증 기록은 `native/review-ui-resume-workspace-regression-result.json`과 연결 로그입니다. 기존 workspace 회귀와 신규 DOM/API client를 함께 실행하여 3개 파일·11개 시험이 통과했습니다. `review-ui-resume-redaction-tests`는 다른 평가의 POST 응답을 지우는 반례를 포함해 6개 시험이 통과했습니다. 변경한 소스·시험은 보호 실행기로 Prettier를 적용했습니다.

React 검토에서는 기존 화면 컴포넌트와 CSS를 재사용하고, 세션·고정 평가별 key, AbortController, ref 기반 중복 전송 방지, useEffectEvent 초기 조회, label과 fieldset을 확인했습니다. 전체 타입·계층·정적 검사와 브라우저 검증은 통합 담당자의 결과를 따릅니다.

후속 계약 검토에서 대체 요청의 이전 head는 제출(`submitted`)에만 전송하도록 수정했습니다. 철회·검토 완료에서는 `null`을 전송합니다. 대체 요청의 제출·철회·검토 완료 body 반례를 추가한 `native/review-ui-resume-transition-regression-result.json`은 3개 파일·14개 시험 통과를 기록합니다.

계층 검사 후 검토 API 호출 container를 `src/app/enterprise/decision-workspace-review-requests.tsx`로 이동했습니다. 표시에는 기존 presentation 컴포넌트만 사용합니다. 검토 GET 권리·문맥 오류는 상위 workspace의 그래프·열린 근거도 지웁니다. 명령 POST 409의 초안 보존은 유지합니다. StrictMode의 초기 cleanup에서 취소한 요청 ref를 정리하여 다음 초기 조회가 막히지 않도록 했습니다. `native/review-ui-resume-layer-regression-result.json`은 기존 회귀와 두 반례를 포함해 3개 파일·16개 시험 통과를 기록합니다.

초기 조회는 mounted guard와 `queueMicrotask`로 effect 다음에 시작하도록 조정했습니다. 취소된 초기 조회와 StrictMode 재마운트를 구분하며 lint rule을 끄지 않았습니다. `native/review-ui-resume-effect-tests-result.json`은 3개 파일·16개 시험 통과, `native/review-ui-resume-effect-lint-result.json`은 소유 소스·시험 6개의 ESLint 통과를 기록합니다. 이 검증 뒤 브라우저 통합 확인을 위해 코드를 고정했습니다.

브라우저 검토 후 새 요청 작성과 기존 요청 처리를 구분했습니다. 상세를 선택한 동안 새 create 버튼과 대체 요청 선택은 숨깁니다. 기존 초안 제출은 “이 요청 제출”로 표시합니다. “새 검토 요청 작성”은 상세·대체 대상·사유·담당 선택을 초기화하며, 처리 중·충돌·저장 결과 미확정에는 실행하지 않습니다. `native/review-ui-resume-actions-tests-result.json`은 기존 16개와 새 작성 전환 반례를 포함해 3개 파일·17개 시험 통과를 기록합니다.
