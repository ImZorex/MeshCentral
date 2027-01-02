// P3i: minimal runtime i18n for the SPA. Strings keyed here; pages migrate incrementally (P4).
// Language persists in localStorage and sets <html lang>. zh-CN falls back to en per key.
export type Lang = 'en' | 'zh-CN'
const STORE = 'mc.lang'
const STRINGS: Record<string, Partial<Record<Lang, string>>> = {
  'nav.dashboard': { en: 'Dashboard', 'zh-CN': '仪表板' },
  'nav.devices': { en: 'Devices', 'zh-CN': '设备' },
  'nav.users': { en: 'Users', 'zh-CN': '用户' },
  'nav.groups': { en: 'Device Groups', 'zh-CN': '设备组' },
  'nav.policies': { en: 'Policies', 'zh-CN': '策略' },
  'onboard.title': { en: 'Welcome to MeshCentral Next', 'zh-CN': '欢迎使用 MeshCentral Next' },
  'onboard.subtitle': { en: 'Three steps to get your fleet online.', 'zh-CN': '三步让您的设备集群接入网络' },
  'onboard.step.groups': { en: 'Create your first device group', 'zh-CN': '创建首个设备分组' },
  'onboard.step.invite': { en: 'Generate an agent invite link', 'zh-CN': '生成设备邀请链接' },
  'onboard.step.connect': { en: 'Connect your first device', 'zh-CN': '连接首台设备' },
  'common.dismiss': { en: 'Dismiss', 'zh-CN': '忽略' },
  'nav.shares': { en: 'Shares', 'zh-CN': '共享' },
  'nav.events': { en: 'Events', 'zh-CN': '事件' },
  'nav.server': { en: 'Server', 'zh-CN': '服务器' },
  'nav.settings': { en: 'Settings', 'zh-CN': '设置' },
  'nav.terminal': { en: 'Terminal', 'zh-CN': '终端' },
  'nav.files': { en: 'Files', 'zh-CN': '文件' },
  'act.logout': { en: 'Sign out', 'zh-CN': '退出登录' },
  'act.toggleTheme': { en: 'Toggle theme', 'zh-CN': '切换主题' },
  'act.toggleDensity': { en: 'Toggle density', 'zh-CN': '切换显示密度' },
  'act.commandPalette': { en: 'Command palette (Ctrl+K)', 'zh-CN': '命令面板 (Ctrl+K)' },
  'cmd.goto': { en: 'Go to', 'zh-CN': '前往' },
  'cmd.devices': { en: 'Devices', 'zh-CN': '设备' },
  'cmd.actions': { en: 'Actions', 'zh-CN': '操作' },
  'cmd.placeholder': { en: 'Type a command or device name…', 'zh-CN': '输入命令或设备名称…' },
  'lbl.name': { en: 'Name', 'zh-CN': '名称' },
  'lbl.actions': { en: 'Actions', 'zh-CN': '操作' },
  'lbl.status': { en: 'Status', 'zh-CN': '状态' },
  'lbl.group': { en: 'Group', 'zh-CN': '分组' },
  'lbl.lastSeen': { en: 'Last seen', 'zh-CN': '最近在线' },
}
let lang: Lang = ((typeof localStorage !== 'undefined' && (localStorage.getItem(STORE) as Lang)) || 'en')
if (typeof document !== 'undefined') document.documentElement.lang = lang
const subs = new Set<() => void>()
export function getLang(): Lang { return lang }
export function setLang(l: Lang) {
  lang = l
  try { localStorage.setItem(STORE, l) } catch (x) { }
  if (typeof document !== 'undefined') document.documentElement.lang = l
  subs.forEach(f => f())
}
export function onLangChange(f: () => void) { subs.add(f); return () => { subs.delete(f) } }
export function tl(key: string, fallback: string): string {
  const e = STRINGS[key]
  if (e == null) return fallback
  return e[lang] ?? e.en ?? fallback
}
export function t(key: string): string {
  const e = STRINGS[key]
  if (e == null) return key
  return e[lang] ?? e.en ?? key
}
