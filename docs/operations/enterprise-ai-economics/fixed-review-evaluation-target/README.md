# R2 고정 평가 → 재검토 target 연결

기존 target_revision lookup는 실제 고정 decision evaluation을 발견하지 못해404를 반환했다. 같은 tx의 typed TCA/Economic1/Decision strict readers를 evaluation_run과 target_revision에서 공유한다. 정확한 organization/dataMode/service scope를 요구하고 고정 문서에서 자료 참조·source graph를 복원해 현재 권한/이용권을 검사한다. 안건·대안 target도 해당 고정 안건의 canonical source 권리를 대사한다. 실제 source가 있는 새 조건·signal 저장에는 read/process/internal_report를, 과거 target 조회에는 현재 read만 요구한다. 고정 문서와 과거 선택을 변경하거나 GET에서 새 signal을 만들지 않는다.

원래 V3/V4 followup의 실제 evaluation404 RED 보고서는 그대로 보존했다. 기존 HTTP 반례는 이제201이며 같은-service fixed evaluation target 조건과case target조건을 실제 등록 감사/UoW로 저장하고 원래 평가payload·fingerprint·신호0을 대사한다. 전용4개 DB 시험은 genuine target두kind, 타 조직/모드/동일조직타service 비존재, process-only회수/read회수, manual GET의{}와 자동쓰기0을 검사한다. 마지막 보강에서 case/alternative source 권리도 검사했다. 영향5파일39시험 PASS, type/scoped ESLint0warnings/Prettier/architecture PASS다.

자료·actor/config는 합성demo이고 DB/PGlite/migration/strictreader/HTTP factory는 실제 구현이다. Next/browser/실인증·고객·livePG 두 세션 경합과billing정정→신호 자동생성은 별도 미실행이다. residual HTTP 파일의 BASELINE_MISSING generic422 확인은 아직 남은 EE-FLOW02 기능이며 이 R2 수리로 PASS 승격하지 않는다. EE-FLOW04/EE-MODEL13 전체 UI·새평가 link 여정도 별도 검증한다. Native JSON/log bytes는 artifact-manifest.json으로 대사한다.
