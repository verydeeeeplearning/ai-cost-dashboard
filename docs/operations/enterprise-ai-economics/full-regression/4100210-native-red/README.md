# 4100210 고정 전체 native 검증 RED

2026-10-08T01:14:38.5789273Z부터 01:46:36.0218532Z까지 별도 native PowerShell runner로 실행했으며 exit1이다. source/config2495개 raw SHA-256을 실행 전후 대사했고 변경0이다. 다른 통합 구현은 별도 worktree에서 진행했다.

native stdout의 파일 기준은680pass/1fail/1skip, 시험은6949pass/1fail/2skip(전체6952)이다. JSON의 suite count는 describe 집계를 포함하므로 파일 수로 바꾸지 않는다. 유일한 실패는 minimum-font-size.test.ts이며 review-output.module.css:46의12px가 기존13px 최소 기준을 위반한다. 최종 coverage-summary는 생성되지 않았으며 full coverage gate PASS가 아니다.

명령·원문 stdout·고정 파일 목록을 그대로 보존한다. test-results.json.gz는 native JSON을 mtime0 gzip으로 무손실 압축한 산출물이며 manifest에 압축/복원 bytes와 SHA-256이 있다. 원문 .data 실행 폴더도 보존한다. 이후 교정과 재실행은 새 디렉터리에 기록한다. branch/statement threshold 및 시험 제외는 변경하지 않았다.

교정 후 기존 최소 글자 크기 회귀2개는PASS(exit0). source의13px로 교정했으며 시험의13px 기준은 그대로다. 해당 국소 결과를 전체 coverage PASS로 대신하지 않는다.
