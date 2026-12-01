// SPDX-License-Identifier: GPL-2.0-or-later
export const nativePluginFiles=Object.freeze({
 effects:'OpenRGBEffectsPlugin.dll',scheduler:'OpenRGBSchedulerPlugin.dll',
 'http-hook':'OpenRGBHttpHookPlugin.dll','hardware-sync':'OpenRGBHardwareSyncPlugin.dll',
 e131:'OpenRGBE131ReceiverPlugin.dll','visual-map':'OpenRGBVisualMapPlugin.dll',
 skin:'OpenRGBSkinPlugin.dll',
});

export function nativePluginFile(id,platform=process.platform){
 const filename=nativePluginFiles[id];
 return platform==='linux'?'lib'+filename.replace(/\.dll$/,'.so'):filename;
}
