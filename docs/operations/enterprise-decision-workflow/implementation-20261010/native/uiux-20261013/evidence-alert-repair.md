# 권리 회수 alert 시험의 표시 계약 수정

2026-10-14 부모 작업의 수정 승인으로 `test/e2e/enterprise-evidence-acceptance/v1.spec.ts:239`의 assertion만 변경했습니다. 숫자 `403` 포함 기대를 현재 권한 거부·제한 표시 초기화·조회 권한 재확인 안내의 정확한 전체 문구 기대(`toHaveText`)로 맞췄습니다.

실제 HTTP403·응답 noCanary, 화면 main noCanary·receipt 제거·전후 counts 불변·권리 복원 다운로드200·bytes/hash 동일성 검사는 그대로 유지했습니다. 제품·skip·timeout은 변경하지 않았습니다. 시험·서버·빌드는 실행하지 않았으며 검증 완료 상태가 아닙니다. 48GiB guard로 부모 QA가 종료된 상태를 바꾸지 않습니다.

- 수정 전 SHA256: `dd26c11f979d9c79b7f27586271878bb334501be909ccb6b32d67312a7d64bd9`
- 보존 원문: `evidence-alert-before-974eb7d7-f90b-4125-a278-87ce8fabd517-dd26c11f979d9c79b7f27586271878bb334501be909ccb6b32d67312a7d64bd9.bin` (이 문서와 같은 폴더)
- 수정 후 SHA256: `8728825446620a65701ace02640dbff3832ef6197cfaa362d20218c996092a95`

기존 실패와 실제 HTTP/화면 확인 범위는 `evidence-rights-revocation-triage.md`를 따릅니다. 이후 실행 시 중단됐던 화면 캐시·저장 불변·권리 복원 검증까지 끝나야 전체 여정을 통과로 기록할 수 있습니다.
