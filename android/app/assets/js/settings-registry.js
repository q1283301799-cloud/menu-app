/* 设置注册表：稳定 ID、旧链接别名、搜索关键词、状态摘要（v3.165） */
(function(){
  'use strict';
  const TABS = ['general', 'appearance', 'data', 'api', 'about'];
  const PAGES = [
    /* 通用 */
    { tab:'general', id:'language', title:'界面语言', legacyIds:['settings-anchor-general-0'], keywords:['language','locale','yuyan','i18n','shezhi','tongyong'], summary:'language' },
    { tab:'general', id:'github', title:'GitHub 项目', legacyIds:['settings-anchor-general-1'], keywords:['github','repo','source','project','tongyong'] },
    /* 外观 */
    { tab:'appearance', id:'background', title:'背景图', legacyIds:['settings-anchor-appearance-0'], keywords:['background','bg','image','beijingtu','waiguan'], summary:'background' },
    { tab:'appearance', id:'backgroundEffects', title:'背景效果', legacyIds:['settings-anchor-appearance-1'], keywords:['opacity','blur','effects','glass','beijingxiaoguo','waiguan'], summary:'backgroundEffects' },
    { tab:'appearance', id:'navigation', title:'导航布局', legacyIds:['settings-anchor-appearance-2'], keywords:['navigation','layout','rail','tabs','daohang','waiguan'], summary:'navigation' },
    { tab:'appearance', id:'theme', title:'明暗模式', legacyIds:['settings-anchor-appearance-3'], keywords:['theme','dark','light','mode','mingan','zhuti','waiguan'], summary:'theme' },
    { tab:'appearance', id:'performance', title:'性能模式', legacyIds:['settings-anchor-appearance-4'], keywords:['performance','speed','smooth','xingneng','waiguan'], summary:'performance' },
    { tab:'appearance', id:'imageWall', title:'图片墙', legacyIds:['settings-anchor-appearance-5'], keywords:['wall','gallery','images','tupianqiang','waiguan'] },
    { tab:'appearance', id:'fonts', title:'字体', legacyIds:['settings-anchor-appearance-6'], keywords:['font','typeface','ziti','waiguan'], summary:'fonts' },
    /* 数据 */
    { tab:'data', id:'storageOverview', title:'存储容量总览', legacyIds:['storageOverviewCard'], keywords:['storage','space','capacity','cunchu','size','shuju'] },
    { tab:'data', id:'storageLocations', title:'文件保存位置', legacyIds:['storageLocationsCard'], keywords:['path','folder','location','directory','baocunweizhi','shuju'] },
    { tab:'data', id:'storageHealth', title:'存储健康趋势', legacyIds:['storageHealthCard'], keywords:['health','trend','orphans','missing','duplicates','trash','jiankang','qushi','shuju'] },
    { tab:'data', id:'mediaHub', title:'内容总管理', legacyIds:['dataMediaHubCard'], keywords:['media','content','manager','hub','neirong','images','videos','shuju'] },
    { tab:'data', id:'preferences', title:'偏好设置', legacyIds:['settings-anchor-data-3'], keywords:['preferences','confirm','settings','pianhao'] },
    { tab:'data', id:'diet', title:'忌口与过敏原提醒', legacyIds:['settings-anchor-data-4'], keywords:['diet','allergy','allergen','avoid','jikou'], dirty:true },
    { tab:'data', id:'cookHistory', title:'做饭历史', legacyIds:['settings-anchor-data-5'], keywords:['history','cook','cooking','zuofan'] },
    { tab:'data', id:'profiles', title:'家庭档案', legacyIds:['settings-anchor-data-6'], keywords:['profile','family','member','jiating'] },
    { tab:'data', id:'stats', title:'数据概览', legacyIds:['settings-anchor-data-7'], keywords:['stats','overview','count','shujugaolan'] },
    { tab:'data', id:'bookLibrary', title:'菜谱书库（仅阅读）', legacyIds:['bookLibraryCard'], keywords:['book','library','pdf','reader','shuku'] },
    { tab:'data', id:'bookShortcut', title:'菜谱书库', legacyIds:['bookLibraryPlaceholder'], keywords:['book','library','shortcut','shuku'] },
    { tab:'data', id:'autoBackup', title:'自动备份', legacyIds:['settings-anchor-data-10'], keywords:['backup','auto','snapshot','zidongbeifen','beifen','shuju'], summary:'autoBackup' },
    { tab:'data', id:'migration', title:'数据迁移打包（电脑 / 手机通用）', legacyIds:['migrationCard'], keywords:['migration','export','import','package','qianyi'] },
    { tab:'data', id:'mediaManager', title:'媒体管理', legacyIds:['mediaManagerCard'], keywords:['media','cleanup','trash','meiti'] },
    { tab:'data', id:'health', title:'数据健康检查', legacyIds:['settings-anchor-data-13'], keywords:['health','check','repair','jiankang'] },
    { tab:'data', id:'webdav', title:'WebDAV 加密备份', legacyIds:['settings-anchor-data-14'], keywords:['webdav','cloud','encrypt','backup','beifen','shuju'], dirty:true },
    { tab:'data', id:'deviceSync', title:'设备同步', legacyIds:['settings-anchor-data-15'], keywords:['sync','device','pair','p2p','tongbu'] },
    { tab:'data', id:'export', title:'菜品库导出', legacyIds:['settings-anchor-data-16'], keywords:['export','dishes','json','daochu'] },
    { tab:'data', id:'videoStorage', title:'视频存储', legacyIds:['settings-anchor-data-17'], keywords:['video','storage','compress','shipin'] },
    { tab:'data', id:'buildInfo', title:'构建信息', legacyIds:['settings-anchor-data-18'], keywords:['build','version','commit','goujian'] },
    { tab:'data', id:'diagnostics', title:'运行诊断', legacyIds:['settings-anchor-data-19'], keywords:['diagnostics','debug','runtime','zhenduan'] },
    { tab:'data', id:'logs', title:'报错日志', legacyIds:['settings-anchor-data-20'], keywords:['logs','error','debug','rizhi'] },
    { tab:'data', id:'netdisk', title:'网盘管理与跨设备恢复', legacyIds:['netdiskManagerCard'], keywords:['netdisk','baidu','cloud','wangpan'] },
    /* API */
    { tab:'api', id:'apiCenter', title:'API 管理中心', legacyIds:['settings-anchor-api-0'], keywords:['api','key','model','ocr','center'] },
    { tab:'api', id:'apiLogs', title:'API 调用日志', legacyIds:['settings-anchor-api-1'], keywords:['api','logs','calls','request'] },
    /* 关于 */
    { tab:'about', id:'updates', title:'检查更新', legacyIds:['settings-anchor-about-0'], keywords:['update','version','upgrade','gengxin'] },
    { tab:'about', id:'terms', title:'用户守则', legacyIds:['settings-anchor-about-1'], keywords:['terms','rules','policy','shouze'] },
    { tab:'about', id:'changelog', title:'更新日志', legacyIds:['settings-anchor-about-2'], keywords:['changelog','release','history','rizhi'] },
    { tab:'about', id:'propertyTests', title:'属性测试', legacyIds:['settings-anchor-about-3'], keywords:['property','test','qa','shuxing'] }
  ];
  const BY_TAB = {};
  const BY_KEY = {};
  const ALIAS = {};
  PAGES.forEach(function(def){
    BY_TAB[def.tab] = BY_TAB[def.tab] || [];
    BY_TAB[def.tab].push(def);
    BY_KEY[def.tab + '/' + def.id] = def;
    (def.legacyIds || []).forEach(function(alias){ ALIAS[def.tab + '/' + alias] = def.id; });
    ALIAS[def.tab + '/' + def.id] = def.id;
  });
  function norm(s){ return String(s == null ? '' : s).trim().toLowerCase(); }
  function resolveId(tab, id){
    const raw = String(id == null ? '' : id).trim();
    if(!raw) return '';
    if(BY_KEY[tab + '/' + raw]) return raw;
    if(ALIAS[tab + '/' + raw]) return ALIAS[tab + '/' + raw];
    return '';
  }
  function get(tab, id){ return BY_KEY[tab + '/' + resolveId(tab, id)] || null; }
  function entries(tab){ return (BY_TAB[tab] || []).slice(); }
  function all(){ return PAGES.slice(); }
  function legacyIds(tab, id){
    const d = get(tab, id);
    return d ? (d.legacyIds || []).slice() : [];
  }
  function selectedText(id){
    const s = /** @type {HTMLSelectElement|null} */ (document.getElementById(id));
    if(!s) return '';
    const o = s.options ? s.options[s.selectedIndex] : null;
    return o ? String(o.textContent || '').trim() : '';
  }
  const SUMMARY = {
    language: function(){ return selectedText('settingsLang'); },
    background: function(){ try { return (window.appCfg && appCfg.bg && appCfg.bg.image) ? '已设置' : '未设置'; } catch(_) { return ''; } },
    backgroundEffects: function(){
      const a = document.getElementById('opacityVal'), b = document.getElementById('blurVal');
      return [a ? String(a.textContent || '').trim() : '', b ? String(b.textContent || '').trim() : ''].filter(Boolean).join(' · ');
    },
    navigation: function(){
      const b = document.querySelector('#layoutChoice .chip.on') || document.querySelector('#layoutChoice .chip[aria-pressed="true"]');
      return b ? String(b.textContent || '').trim() : '';
    },
    theme: function(){
      try { return document.documentElement.getAttribute('data-theme') === 'dark' ? '深色' : '浅色'; } catch(_) { return ''; }
    },
    performance: function(){ return selectedText('perfMode'); },
    fonts: function(){ return selectedText('fontFamily'); },
    autoBackup: function(){
      const c = document.getElementById('autoBackupToggle');
      return c ? (c.checked ? '已开启' : '已关闭') : '';
    }
  };
  function summary(tab, id){
    const d = get(tab, id);
    if(!d || !d.summary || !SUMMARY[d.summary]) return '';
    try { return String(SUMMARY[d.summary]() || '').trim(); } catch(_) { return ''; }
  }
  function iconFor(tab, id){
    const d = get(tab, id);
    if(!d) return '•';
    if(d.id === 'theme') return '◐';
    if(d.id === 'language') return '文';
    if(d.id === 'mediaHub') return '▦';
    if(d.id === 'webdav' || d.id === 'autoBackup') return '☁';
    if(d.id === 'apiCenter') return 'API';
    if(tab === 'appearance') return '◈';
    if(tab === 'data') return '▤';
    return '•';
  }
  window.MenuSettingsRegistry = {
    tabs: TABS,
    all: all,
    entries: entries,
    get: get,
    resolveId: resolveId,
    legacyIds: legacyIds,
    summary: summary,
    iconFor: iconFor
  };
})();
