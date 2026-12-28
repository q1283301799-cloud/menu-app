/* Menu App v3.135 — PlatformBridge
   统一封装 Android / Windows 桌面 / 浏览器平台差异。业务模块不再直接判断 AndroidBridge 方法是否存在，
   而是调用本文件提供的语义接口；原生行为与回调名保持 v3.132 不变。 */
(function(){
  'use strict';
  const VERSION = '3.175';

  function raw(){
    try{ return (typeof window !== 'undefined' && window.AndroidBridge) ? window.AndroidBridge : null; }
    catch(_){ return null; }
  }
  function hasMethod(name){
    const b = raw();
    return !!(b && typeof b[name] === 'function');
  }
  function isDesktop(){
    const b = raw();
    return !!(b && b.isDesktop === true);
  }
  function invoke(name, args){
    const b = raw();
    if(!b || typeof b[name] !== 'function') throw new Error('原生桥不可用：' + name);
    return b[name].apply(b, args || []);
  }
  function canNativePickImage(){
    return !isDesktop() && hasMethod('pickImage');
  }
  function canPickWallImages(){
    return hasMethod('pickWallImages');
  }
  function hasFolderApi(){
    return hasMethod('pickFolder') && hasMethod('saveFileEx');
  }
  function canSaveFileEx(){
    return hasMethod('saveFileEx');
  }
  function canDeleteImage(){
    return hasMethod('deleteImage');
  }
  function canDeleteVideo(){
    return hasMethod('deleteVideo');
  }
  function canListMediaFiles(){
    return hasMethod('listMediaFiles');
  }
  function canPickFolder(){
    return hasMethod('pickFolder');
  }

  window.PlatformBridge = {
    version: VERSION,
    isDesktop: isDesktop,
    hasMethod: hasMethod,
    invoke: invoke,
    canNativePickImage: canNativePickImage,
    canPickWallImages: canPickWallImages,
    hasFolderApi: hasFolderApi,
    canSaveFileEx: canSaveFileEx,
    canDeleteImage: canDeleteImage,
    canDeleteVideo: canDeleteVideo,
    canListMediaFiles: canListMediaFiles,
    canPickFolder: canPickFolder,
    pickImage: function(){ return invoke('pickImage', []); },
    pickWallImages: function(){ return invoke('pickWallImages', []); },
    saveWallPhoto: function(dataUrl){ return invoke('saveWallPhoto', [dataUrl]); },
    saveDiaryPhoto: function(dataUrl){ return invoke('saveDiaryPhoto', [dataUrl]); },
    saveFileEx: function(name, base64, kind){ return invoke('saveFileEx', [name, base64, kind]); },
    saveFileQuiet: function(name, base64, kind){ return invoke('saveFileQuiet', [name, base64, kind]); },
    deleteImage: function(url){ return invoke('deleteImage', [url]); },
    deleteVideo: function(url){ return invoke('deleteVideo', [url]); },
    listMediaFiles: function(){ return invoke('listMediaFiles', []); },
    pickFolder: function(kind){ return invoke('pickFolder', [kind]); }
  };
})();