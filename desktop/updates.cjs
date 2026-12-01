// Free release notifications + manual installation. No executable is run and
// no app bundle is replaced. Network access stays out of the renderer.
const https = require('node:https');
const { EventEmitter } = require('node:events');
const semver = require('semver');
const RELEASES = 'https://github.com/marceauboul/barbellistics/releases';
const API = 'https://api.github.com/repos/marceauboul/barbellistics/releases/latest';
const MAX_RESPONSE = 2*1024*1024;

function latestRelease(version) {
  return new Promise((resolve,reject) => {
    let request,settled=false;
    const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(deadline);error ? reject(error) : resolve(value);};
    // An absolute deadline also bounds a server that keeps sending tiny chunks.
    const deadline=setTimeout(()=>{finish(new Error('Release check timed out.'));request?.destroy();},15000);
    deadline.unref();
    request=https.get(API,{ headers:{Accept:'application/vnd.github+json','User-Agent':`Barbellistics/${version}`},timeout:15000 },response => {
      response.on('error',()=>finish(new Error('Release response interrupted.')));
      response.on('aborted',()=>finish(new Error('Release response interrupted.')));
      if(response.statusCode===404) {response.resume();finish(null,null);return;}
      if(response.statusCode!==200) {response.resume();finish(new Error('Release check failed.'));return;}
      const chunks=[];let length=0;
      response.on('data',chunk => {
        if(settled)return;
        length+=chunk.length;
        if(length>MAX_RESPONSE) {finish(new Error('Release response is too large.'));response.destroy();return;}
        chunks.push(chunk);
      });
      response.on('end',()=>{if(settled)return;try{finish(null,JSON.parse(Buffer.concat(chunks).toString('utf8')));}catch{finish(new Error('Invalid release response.'));}});
    });
    request.on('timeout',()=>request.destroy(new Error('Release check timed out.')));
    request.on('error',()=>finish(new Error('Release check unavailable.')));
  });
}
function releaseNotes(value) {
  return (typeof value==='string' ? value : '').slice(0,8000).replace(/<br\s*\/?\s*>|<\/p>/gi,'\n').replace(/<[^>]*>/g,'').replace(/[\u0000-\u0008\u000b-\u001f]/g,'').trim();
}
function selectRelease(release,{version,platform,arch}) {
  if(!release || typeof release!=='object' || release.draft!==false || release.prerelease!==false) return null;
  const tag=typeof release.tag_name==='string' && release.tag_name.length<=65 ? release.tag_name : '';
  const next=tag.startsWith('v') ? semver.valid(tag.slice(1)) : null;
  if(!next || semver.prerelease(next) || !semver.gt(next,version) || tag!==`v${next}`) return null;
  const suffix=platform==='darwin' && ['arm64','x64'].includes(arch) ? `mac-${arch}.dmg` : platform==='win32' && arch==='x64' ? 'win-x64.exe' : null;
  const filename=suffix ? `Barbellistics-Local-${next}-${suffix}` : null;
  const url=filename ? `${RELEASES}/download/${tag}/${filename}` : null;
  const assets=Array.isArray(release.assets) ? release.assets.slice(0,256) : [];
  const matches=assets.filter(asset => asset.name===filename && asset.browser_download_url===url && asset.state==='uploaded' && Number.isSafeInteger(asset.size) && asset.size>0);
  return {version:next,notes:releaseNotes(release.body),url:matches.length===1 ? url : null};
}
class DesktopUpdates extends EventEmitter {
  constructor({version,platform,arch,request=latestRelease,backup,openExternal,automatic=true,development=false}) {
    super();Object.assign(this,{request,backup,openExternal,platform,arch});
    this.state={version,development,automatic,phase:'idle',availableVersion:null,notes:'',downloadAvailable:false,checkedAt:null,error:'',message:'',busy:false};
    this.asset=null;
  }
  snapshot() { return {...this.state}; }
  change(fields) {Object.assign(this.state,fields);this.emit('state',this.snapshot());}
  setAutomatic(value) {this.change({automatic:value});}
  async check() {
    if(this.state.busy) return this.snapshot();
    this.asset=null;
    this.change({busy:true,phase:'checking',error:'',message:'',availableVersion:null,downloadAvailable:false,notes:''});
    try {
      const release=await this.request(this.state.version);
      const selected=selectRelease(release,{version:this.state.version,platform:this.platform,arch:this.arch});
      // A malformed upstream response is not evidence that the app is current.
      if(release && (typeof release.tag_name!=='string' || !semver.valid(release.tag_name.replace(/^v/,'')))) throw new Error('Invalid release metadata.');
      this.asset=selected?.url || null;
      this.change({phase:!release ? 'unpublished' : selected ? 'available' : 'current',availableVersion:selected?.version || null,
        notes:selected?.notes || '',downloadAvailable:!!this.asset,checkedAt:new Date().toISOString()});
    } catch {
      this.change({phase:'error',error:'Could not check for updates. Check your internet connection and try again. Your saved library is unchanged.'});
    } finally {this.change({busy:false});}
    return this.snapshot();
  }
  async download() {
    if(this.state.busy || !this.asset || this.state.phase!=='available') return this.snapshot();
    this.change({busy:true,error:'',message:''});
    try {
      await this.backup(this.state.availableVersion);
      await this.openExternal(this.asset);
      this.change({message:'Backup saved. The official installer download has opened in your browser. Quit Barbellistics before replacing the app; your library stays in its separate data folder.'});
    } catch {
      this.change({error:'Could not prepare the download. Check free disk space and access to the data folder, then try again. Your installed app and saved data are unchanged.'});
    } finally {this.change({busy:false});}
    return this.snapshot();
  }
  openReleases() {return this.openExternal(this.state.availableVersion ? `${RELEASES}/tag/v${this.state.availableVersion}` : RELEASES);}
}
module.exports={DesktopUpdates,RELEASES,latestRelease,selectRelease,releaseNotes};
