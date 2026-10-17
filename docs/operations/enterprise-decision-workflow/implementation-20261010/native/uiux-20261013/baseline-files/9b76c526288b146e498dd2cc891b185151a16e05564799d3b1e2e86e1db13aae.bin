export type AcpTheme = 'light' | 'dark'
export const THEME_STORAGE_KEY = 'acp-optimizer-theme'
export const ACP_THEME_EVENT = 'acp-theme-change'
export const THEME_BOOTSTRAP_SCRIPT = `(function(){var t;try{t=localStorage.getItem('${THEME_STORAGE_KEY}')}catch(e){}if(t!=='light'&&t!=='dark'){try{t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}catch(e){t='light'}}document.documentElement.dataset.theme=t})()`

export function resolveAcpTheme(saved: string | null, prefersDark: boolean): AcpTheme {
  return saved === 'light' || saved === 'dark' ? saved : prefersDark ? 'dark' : 'light'
}

export function applyAcpTheme(
  theme: AcpTheme,
  root: HTMLElement,
  storage: Pick<Storage, 'setItem'>,
): boolean {
  try {
    storage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    return false
  }
  root.dataset.theme = theme
  return true
}
