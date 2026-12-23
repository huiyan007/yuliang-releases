/* Mobile presentation only. Ledger storage key and financial operations stay unchanged. */
const mobileOriginalDownload=downloadJson;
downloadJson=function(value,name){if(window.AndroidBackup){AndroidBackup.save(JSON.stringify(value,null,2),name);return}mobileOriginalDownload(value,name)};
// Promise bridge: network and credential encryption run off the UI thread.
const bridgePending=new Map();let bridgeId=0;
window.mobileNativeResult=(id,value)=>{const p=bridgePending.get(id);if(!p)return;bridgePending.delete(id);clearTimeout(p.timer);value.status==='error'?p.reject(Error(value.message)):p.resolve(value)};
function androidCall(route,body={}){return new Promise((resolve,reject)=>{if(!window.AndroidSync)return reject(Error('同步功能需要安装安卓 APK 后使用。'));const id=String(++bridgeId);const timer=setTimeout(()=>{bridgePending.delete(id);reject(Error('操作超时，请检查网络后重试。'))},90000);bridgePending.set(id,{resolve,reject,timer});AndroidSync.call(id,route,JSON.stringify(body))})}
async function ledgerHash(text){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('').toUpperCase()}
function requireDav(r,codes){if(!codes.includes(r.code))throw Error(({401:'账号或应用密码不正确',403:'云端拒绝访问',404:'目录不存在',409:'同步目录冲突',412:'云端刚被另一台设备更新，请重新同步',423:'云端文件被锁定',429:'请求过于频繁，请稍后重试'})[r.code]||'WebDAV 操作失败（HTTP '+r.code+'）')}
async function dav(method,suffix='',body='',condition=''){return androidCall('/request',{method,suffix,body,condition})}
function verifyFolder(r){requireDav(r,[200,207]);const doc=new DOMParser().parseFromString(r.body,'application/xml');if(doc.querySelector('parsererror')||!Array.from(doc.getElementsByTagNameNS('DAV:','propstat')).some(p=>/\s200\s/.test(p.getElementsByTagNameNS('DAV:','status')[0]?.textContent||'')&&p.getElementsByTagNameNS('DAV:','collection').length))throw Error('云端目标不是可读取的 WebDAV 文件夹，未上传数据。')}
async function ensureFolder(){let r=await dav('PROPFIND','YuliangFinance/');if(r.code!==404&&!(r.code===409&&r.body.includes('AncestorsNotFound'))){verifyFolder(r);return}verifyFolder(await dav('PROPFIND'));requireDav(await dav('MKCOL','YuliangFinance/'),[200,201,204,405]);verifyFolder(await dav('PROPFIND','YuliangFinance/'))}
async function mobileSync(d){
 validateLedger(JSON.parse(d.data));const hash=await ledgerHash(d.data);await ensureFolder();const r=await dav('GET','YuliangFinance/state.json');requireDav(r,[200,404]);let cloud=null,remote='',revision='missing',remoteHash='';
 if(r.code===200){
  try{cloud=JSON.parse(String(r.body).replace(/^\uFEFF/,''))}catch(e){throw Error('读取云端封装失败：响应不是有效 JSON。请确认 WebDAV 地址指向正确目录；云端未被修改。')}
  if(!cloud||typeof cloud!=='object'||![1,2,3,4,5].includes(Number(cloud.format))||typeof cloud.revision!=='string'||!cloud.revision||typeof cloud.data!=='string')throw Error('云端封装字段不兼容：format='+String(cloud?.format)+'，data 类型='+typeof cloud?.data+'。云端未被修改。');
  let parsed;try{parsed=JSON.parse(cloud.data.replace(/^\uFEFF/,''))}catch(e){throw Error('云端账本内容无法解析为 JSON，未覆盖数据。')}
  try{validateLedger(parsed)}catch(e){throw Error('云端账本校验未通过：'+e.message+' 未覆盖数据。')}
  remote=cloud.data.replace(/^\uFEFF/,'');revision=cloud.revision;
  try{remoteHash=await ledgerHash(remote)}catch(e){throw Error('云端账本摘要计算失败：'+e.message+' 未覆盖数据。')}
 }

 const baseline=await androidCall('/baseline');
 if(d.mode&&d.expected!==revision)throw Error('云端版本已变化，请重新同步后选择。');
 if(cloud&&hash===remoteHash){await androidCall('/ack',{revision,hash});return {status:'ok',message:'手机与云端一致'}}
 const localChanged=hash!==baseline.hash,remoteChanged=revision!==baseline.revision;
 if(!d.mode&&((cloud&&(!baseline.hash||(localChanged&&remoteChanged)))||(!cloud&&baseline.hash)))return {status:'conflict',revision,remoteData:remote,missing:!cloud,updated:cloud?.updatedUtc||'',message:cloud?'手机与云端有不同版本，请选择保留的账本。首次连接建议使用云端版本。':'云端文件已不存在，请确认是否重新上传手机账本。'};
 if(d.mode==='cloud'||(!d.mode&&cloud&&!localChanged)){if(!cloud)throw Error('云端没有账本');await androidCall('/backup',{data:d.data,tag:'before-download'});return {status:'ok',message:'已下载云端账本，原手机账本已备份',data:remote,revision}}
 if(cloud&&(!r.etag||r.etag.startsWith('W/')))throw Error('服务器未提供强版本标记，已阻止覆盖上传。');
 await androidCall('/backup',{data:d.data,tag:'before-upload'});if(cloud)await androidCall('/backup',{data:remote,tag:'cloud-before-overwrite'});
 const newRev=crypto.randomUUID().replaceAll('-','');const envelope={format:5,revision:newRev,updatedUtc:new Date().toISOString(),device:'余量 Android',data:d.data};requireDav(await dav('PUT','YuliangFinance/state.json',JSON.stringify(envelope),cloud?r.etag:'*'),[200,201,204]);await androidCall('/ack',{revision:newRev,hash});return {status:'ok',message:'手机账本已上传，电脑点击同步即可获取'};
}
const desktopNativeCall=nativeCall;
nativeCall=async function(route,body){
 if(route==='/sync')return mobileSync(body);
 if(route==='/ack'){validateLedger(JSON.parse(body.data));return androidCall('/ack',{revision:body.revision,hash:await ledgerHash(body.sourceData||body.data)})}
 if(route==='/test'){verifyFolder(await dav('PROPFIND'));return {status:'ok',message:'连接成功，可以读取 WebDAV 根目录。本次未上传账本。'}}
 return androidCall(route,body);
};
// A late local edit must not be replaced by a download or marked as uploaded.
const nativeWithSyncGuard=nativeCall;
nativeCall=async function(route,body){if(route!=='/sync')return nativeWithSyncGuard(route,body);const snapshot=localStorage.getItem(KEY);const result=await nativeWithSyncGuard(route,body);if(snapshot!==localStorage.getItem(KEY))syncChanged=true;return result};

