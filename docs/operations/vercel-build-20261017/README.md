# Vercel 빌드 파일 제외 오류

사용자가 제공한 로그의 `22c48da` 미리보기 빌드는 TypeScript 단계에서 실패했습니다. `.vercelignore`의 `captures/` 규칙이 루트 화면 캡처 폴더뿐 아니라 `src/app/api/organizations/[organizationId]/enterprise/evidence/captures/`에도 적용됐습니다. Vercel이 `retention/route.ts`와 `expiry/route.ts`를 제거한 뒤, 두 모듈을 가져오는 통합 시험에서 TS2307이 발생했습니다.

`.vercelignore`와 `.gitignore`의 규칙을 `/captures/`로 바꿔 루트 폴더에만 적용합니다. `.prettierignore`의 같은 규칙도 수정하고, 새로 서식 검사에 포함된 두 API 파일의 서식만 정리했습니다. API 동작과 타입 검사 설정은 유지합니다. 제외 규칙의 동작은 [Vercel 공식 문서](https://vercel.com/docs/deployments/vercel-ignore)를 함께 확인했습니다.

## 확인 결과

- [변경 전](ignore-before.json): Git·Vercel 규칙 모두에서 API 두 개와 루트 캡처 두 개가 제외됩니다.
- [변경 후](ignore-after.json): 추적 제품·시험·스크립트 등 4,783개 중 제외되는 파일은 없습니다. 루트 캡처 두 개는 계속 제외됩니다. 실제 Git ignore 엔진에 UTF-8 NUL 구분 경로를 전달했습니다.
- [타입 검사](typecheck-01.log): 종료 코드 0입니다.
- [새 일반 빌드](ordinary-build-01.log): 종료 코드0입니다. 빌드 ID는 `7d0e8b4a-24bd-4950-9c44-c3afa21c7cd5`이며 원래 TypeScript 검사까지 마쳤습니다. 후속 성능 보완의 최종 고정본은 별도로 기록합니다.
- [API 진입점 회귀](retention-entry-01.log): 1파일4시험 통과입니다. 현재 관리자·멱등·CAS·감사 rollback·조직/모드 권리를 확인했습니다.
- [성능 보완을 포함한 최종 후보 빌드](ordinary-build-04.log): `50a34962-a12a-4d86-b6c2-9a15e021987a`가 종료0입니다. TypeScript 검사도 통과했고, [7,492개 입력 대조](ordinary04-source-check.json)에서 현재 작업 소스와 차이가 없습니다. 현재 이 고정본으로 전체 회귀를 이어갑니다.

원래 로그는 [제공된 빌드 로그](provided-build.log), 수정 전 파일은 `preimages/`에 보존합니다. 초기 줄바꿈 입력을 고친 재현 기록도 남겼으며 최종 판단에는 정확한 NUL 구분 경로 기록을 사용합니다.

제공된 로그에서 `db:deploy`는 빌드 실패 전에 마이그레이션 적용을 마쳤습니다. 이번 수정에서는 원격 DB·Vercel 설정을 변경하거나 배포·push·마이그레이션을 다시 실행하지 않았습니다. 새 배포 성공과 기존 고객 시연 84개 기준의 최종 완료는 별도 실행 결과로 판단합니다.
