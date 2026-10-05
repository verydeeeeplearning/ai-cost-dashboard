## verdict

1. Resolved — incremental unknown costs. `repair-evidence/partial-result.png` visibly shows 5,400만 원, 전체 TCA 미산정, one remaining unknown, labor 900 and education 미확인. `partial-dialog.png` visibly preserves 900 and the other input blank. The optional inputs and submit handler in app.js preserve blank as null and validate supplied values; checks.json confirms partial_amount, partial_unknown, and blank_preserved.
2. Resolved — mobile navigation dismissal. `repair-evidence/menu-open.png` shows a visible, full-width 메뉴 닫기 control; `menu-closed.png` shows the restored page with its menu trigger. app.js routes the close control, current navigation selection, and Escape through closeMenu; checks.json confirms touch_close, close_focus, and current_nav_close.

Regressions introduced by this fix batch: none found in the supplied repair captures or final home captures ev-0342.png (390), ev-0344.png (1440), and ev-0346.png (1920). The captures are valid and preserve the comparison/evidence layout, disclosure, and unknown-cost warning. This ship covers the scored fixes, not the whole surface.

## remaining

clear

disposition: ship
