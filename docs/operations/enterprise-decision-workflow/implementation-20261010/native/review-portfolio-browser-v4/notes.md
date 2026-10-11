# v4 시각 검증 범위

v3에서 검토 초안·제출·충돌과 초안 보존·명시 조회·완료·새로고침 유지·권한 회수 후 자료 제거를 실제 SQL·HTTP·React 화면으로 확인했습니다. 해당 기능 검증은 v3 기록을 기준으로 합니다.

v4는 `screens.module.css`의 두 선언을 기존 토큰으로 바꾼 뒤 화면의 대비를 다시 확인하기 위한 별도 빌드입니다. `notice` 배경은 `var(--enterprise-blue-light)`, `form label` 글자색은 `var(--enterprise-ink)`를 사용합니다. 제품 로직·새 토큰·계산·권한 동작을 추가하지 않았습니다. harness 파일은 v3를 복제하고 출력 위치와 loopback 포트를 3196으로 바꿨습니다. v1·v2·v3 기록은 보존합니다.

v4는 새 격리 SQL fixture를 사용합니다. 따라서 v3와 request ID·evaluation ID·portfolio ID가 다릅니다. 합성 session과 실제 제품 route를 사용하며 Next·Clerk·실제 고객 검증으로 확대하지 않습니다.
