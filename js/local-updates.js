// The browser opens the official installer; the user replaces the application.
// Release notes are untrusted text, never remote HTML.
(() => {
  const bridge=window.barbellisticsLocal;if(!bridge) return;
  let state;
  const editing=()=>!!document.querySelector('#log-overlay.open');
  const feedback=error=>window.BarbellisticsLocalUI.showError(error);
  async function action(fn) {
    try{render(await fn());}catch{feedback(new Error('The update action could not be completed. Your saved library is unchanged.'));}
  }
  function open(check=false) {
    if(editing()){feedback(new Error('Save or close your workout before opening Updates.'));return;}
    if(document.getElementById('wd-overlay')?.classList.contains('open'))closeWorkoutDetail();
    document.getElementById('import-section').style.display='none';document.getElementById('dashboard').style.display='block';
    switchTab('settings');switchSettingsTab('updates');
    if(check)action(()=>bridge.checkForUpdates());
  }
  function render(next) {
    if(!next)return;state=next;
    const labels={idle:'Keep your app up to date',checking:'Checking for updates…',current:'You’re up to date',available:'A new version is available',unpublished:'No published releases yet',error:'Could not check for updates'};
    document.getElementById('local-update-version').textContent=`Version ${state.version}`;
    document.getElementById('local-update-heading').textContent=labels[state.phase] || 'Software updates';
    document.getElementById('local-update-message').textContent=state.error || state.message || (state.phase==='unpublished' ? 'The first official desktop release hasn’t been published yet. You can check again later.' : state.availableVersion ? `Barbellistics ${state.availableVersion}${state.downloadAvailable ? ' is ready to download.' : ' is available; an installer for this computer is not published yet.'}` : 'Updates come from Barbellistics on GitHub. Checks use the internet; your workouts and API keys are not sent.');
    const notes=document.getElementById('local-update-notes');notes.textContent=state.notes || '';notes.hidden=!state.notes;
    const automatic=document.getElementById('local-update-automatic');automatic.checked=state.automatic;automatic.disabled=state.busy;
    document.getElementById('local-update-check').disabled=state.busy;
    const download=document.getElementById('local-update-download');download.hidden=!state.downloadAvailable;download.disabled=state.busy;
    document.getElementById('local-update-releases').disabled=state.busy;
    document.getElementById('local-update-badge').hidden=!state.availableVersion;
    document.getElementById('local-update-last-check').textContent=state.checkedAt ? `Last checked ${new Date(state.checkedAt).toLocaleString()}` : '';
  }
  function setup() {
    _validSettingsSections.add('updates');
    const tab=document.createElement('button');tab.type='button';tab.className='settings-sidebar-item';tab.textContent='Updates';tab.setAttribute('onclick',"switchSettingsTab('updates')");document.querySelector('.settings-sidebar').append(tab);
    const content=document.createElement('div');content.id='settings-updates';content.className='settings-tab-content';
    content.innerHTML=`<section class="settings-section local-updates-panel">
      <div class="local-update-brand"><img src="icon.svg" alt="" width="56" height="56"><div><h3>Barbellistics</h3><p class="local-note" id="local-update-version"></p></div></div>
      <h3 id="local-update-heading">Software updates</h3><p class="local-note" id="local-update-message" role="status" aria-live="polite"></p>
      <pre id="local-update-notes" class="local-update-notes" hidden></pre>
      <div class="local-tools"><button type="button" class="btn btn-primary" id="local-update-check" disabled>Check for updates</button><button type="button" class="btn btn-primary" id="local-update-download" hidden>Download update</button><button type="button" class="btn btn-secondary" id="local-update-releases">View releases</button></div>
      <p class="local-note" id="local-update-last-check"></p><label class="source-toggle"><input type="checkbox" id="local-update-automatic" disabled> Check automatically</label>
      <p class="local-note">Installed apps check after startup and every six hours while open. You choose when to download and install.</p>
      </section><section class="settings-section"><h3>Update the app, keep your library</h3><ol class="local-update-instructions"><li>Choose Download update. A backup of saved workouts and settings is made first.</li><li>Quit Barbellistics after saving any edits.</li><li id="local-update-install-step"></li><li>Open Barbellistics again. Your library and saved preferences stay in place.</li></ol><p class="local-note">This free update flow uses manual installation. macOS or Windows may show a warning because the downloads are not publisher-signed. Saved API keys stay in protected storage; an updated Mac app may ask for Keychain permission again.</p><button type="button" class="btn btn-secondary" id="local-update-backups">Open backups</button></section>`;
    document.querySelector('.settings-content').append(content);
    document.getElementById('local-update-install-step').textContent=bridge.platform==='darwin' ? 'Open the downloaded disk image, drag Barbellistics Local into Applications, and choose Replace when asked.' : 'Run the downloaded installer using the existing installation location. You do not need to uninstall first.';
    document.getElementById('local-update-check').onclick=()=>action(()=>bridge.checkForUpdates());
    document.getElementById('local-update-download').onclick=()=>action(()=>bridge.downloadUpdate());
    document.getElementById('local-update-releases').onclick=()=>bridge.openReleases().catch(feedback);
    document.getElementById('local-update-backups').onclick=()=>bridge.showBackupFolder().catch(feedback);
    document.getElementById('local-update-automatic').onchange=event=>action(()=>bridge.setAutomaticUpdates(event.target.checked));
    const badge=document.createElement('button');badge.id='local-update-badge';badge.className='desktop-update-badge';badge.type='button';badge.hidden=true;badge.textContent='Update available';badge.onclick=()=>open();document.getElementById('desktop-settings-nav').append(badge);
    bridge.onUpdateState(render);bridge.getUpdateStatus().then(render).catch(feedback);
  }
  window.BarbellisticsLocalUpdates={setup,open};
})();
