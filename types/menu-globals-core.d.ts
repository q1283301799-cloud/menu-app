// v3.151 checkJs 门禁（核心 5 文件）：与 menu-globals.d.ts 分开，避免共享脚本内已有 const/function 与 d.ts 重复声明。
// 这里只补充跨模块/插件式 window 全局、旧 WebView 扩展字段与外部模块符号；核心文件内部的函数/变量仍由 tsc 正常推断。
interface Window {
  [key: string]: any;
}
interface Element {
  onclick: any;
  hidden: any;
  style: any;
  value: any;
  checked: any;
  disabled: any;
  dataset: any;
  focus(): void;
  click(): void;
}
interface HTMLElement {
  value: any;
  checked: any;
  disabled: any;
}
interface EventTarget {
  id: any;
  tagName: any;
  src: any;
  checked: any;
  matches(sel: string): boolean;
  closest(sel: string): any;
}
interface Event {
  button: any;
  clientX: any;
  clientY: any;
}
interface Navigator {
  deviceMemory: any;
  connection: any;
}
interface Performance {
  memory: any;
}
interface Node {
  classList: any;
  querySelector: any;
}

declare var AndroidBridge: any;
declare var MenuNative: any;
declare var MenuNativeTasks: any;
declare var PlatformBridge: any;
declare var MenuMedia: any;
declare var MenuMediaLibrary: any;
declare var MenuMediaExtras: any;
declare var MenuStorageFiles: any;
declare var MenuDrafts: any;
declare var MenuSettingsSubnav: any;
declare var MenuBackupCrypto: any;
declare var ReleaseSignature: any;
declare var MenuDataHealth: any;
declare function handleDishCancel(...args: any[]): any;
declare function handleDishExitAfterClose(...args: any[]): any;
declare function handleMemoCancel(...args: any[]): any;
declare function handleMemoExitAfterClose(...args: any[]): any;
declare var MenuBackupTools: any;
declare var MenuCloudAdapters: any;
declare var MenuLan: any;
declare var MenuModules: any;
declare var MenuV3114: any;
declare var MenuIngredientParser: any;
declare var MenuIngredientEditor: any;
declare var MenuIngredientClassifier: any;
declare var MenuLiquidGlassBoot: any;
declare var MenuV3148: any;
declare var MenuKitchenV4: any;
declare var MenuFocusV4: any;
declare var MenuApiCenter: any;
declare var MenuDrinks: any;
declare var MenuDiary: any;
declare var MenuWall: any;
declare var MenuService: any;
declare var MenuPlatform: any;
declare var MenuOcrImport: any;
declare var MenuPotatoGame: any;
declare var MenuGrowth: any;
declare var mm3114Api: any;

declare function apiEnabled(id?: string): boolean;
declare function apiRecord(...args: any[]): any;
declare function renderLeftovers(...args: any[]): any;
declare function refreshAll(...args: any[]): any;
declare function renderPlans(...args: any[]): any;
declare function renderReminders(...args: any[]): any;
declare function syncWidget(...args: any[]): any;
declare var familyKeywords: any;
declare var safeHits: any;
declare function makeCloudBackupJson(...args: any[]): any;

declare var MenuErrorReport: any;
declare function reportMenuError(scope: string, err: any, userMessage?: string, context?: any): any;

declare function renderReader(...args: any[]): any;
declare function openReader(...args: any[]): any;
declare function pdfReaderPageUrl(...args: any[]): string;
