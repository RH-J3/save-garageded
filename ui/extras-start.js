// EXTRAS: the start screen of this unofficial version of Save Garage (not in official Save Garage). On Windows, before a
// save is open, it takes the place of "Choose your console" and the Xbox steps (Connect, Sign in, Download, Operations)
// with one page of three rows: Connect, Download my saves, Open the editor. It runs the same Xbox jobs, through the
// same API, as Save Garage's own Xbox steps (ui/xbox-download.js), and keeps their safety stops: the account found on
// this PC is shown and confirmed before anything is read, and edits not sent yet are never thrown away without a tick.
// PS5 and "Use the step-by-step pages" go to Save Garage's own steps, unchanged. Sending back stays Save Garage's own
// Send to Xbox (with its warning) at the end of the editor.
(() => {
  'use strict';
  const H = () => window.SGExtrasHost;
  const PC = () => window.SGPlatformChoice;
  const CLASSIC = 'vice-versa-step-pages', ACK = 'vice-versa-xbox-ack';
  const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const put = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private window */ } };
  const R = {busy: '', msg: null, lose: false, ack: get(ACK) === '1'};
  const STAGE = {xbox_signing_in: 'Checking the Xbox app’s sign-in on this PC…', xbox_account_ready: 'Signed in', xbox_connecting: 'Connecting to your Xbox cloud saves…',
    xbox_connected: 'Connected', xbox_downloading: 'Downloading your saves (a backup is kept on this PC)…', xbox_downloaded: 'Downloaded', xbox_prepared: 'Opening the editor…'};

  function take(st, view) {
    const pc = PC();
    // a save file opened from this computer keeps Save Garage's own pages; the Xbox editor (also kept on this computer) doesn't
    if (!pc || !pc.isSupported() || get(CLASSIC) === '1' || (st.localEdit && !st.xboxCloud?.editorActive)) return false;
    const p = pc.getPlatform();
    if (p === 'playstation') return false;
    if (p === 'xbox') {
      const x = st.xboxCloud || {};
      if (x.editorActive && view === 'edit') return false;
      if (window.SGXboxFlow?.getStep?.() !== 'connect') return false;     // Save Garage's own Xbox steps are in use (Send back)
    }
    return true;
  }

  const X = () => (H()?.S.state?.xboxCloud) || {};
  const fmtTime = s => { try { return new Date(s).toLocaleString([], {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}); } catch { return ''; } };
  const isAuto = s => /SARC0015/i.test(s.slot || '') ;
  const slotNo = s => (m => m ? Number(m[1]) + 1 : null)(/SARC([0-9]{4})/.exec(s.slot || ''));
  const errText = e => (window.SGXboxFlow?.errors || {})[e.code] || e.message || 'Something went wrong.';

  async function job(path, body) {
    const h = H();
    await h.api(path, body || {});
    for (let i = 0; i < 1800; i++) {
      await new Promise(r => setTimeout(r, 700));
      const st = await h.api('/api/state');
      const j = st.job || {};
      if (j.stage && STAGE[j.stage] && R.busy !== STAGE[j.stage] && j.status === 'running') { R.busy = STAGE[j.stage]; h.onState(st); h.redraw(); }
      if (j.status !== 'running') {
        h.onState(st);
        if (j.status === 'error') throw Object.assign(new Error(j.error?.message || j.error?.code || 'xbox_cloud_failed'), {code: j.error?.code, detail: j.error?.detail});
        return st;
      }
    }
    throw new Error('It took too long. Check the Xbox app on this PC, then try again.');
  }
  async function run(label, fn) {
    if (R.busy) return;
    R.busy = label; R.msg = null; H().redraw();
    try { await fn(); }
    catch (e) { R.msg = {bad: true, text: errText(e), detail: e.detail || ''}; }
    finally { R.busy = ''; H().redraw(); }
  }

  const connect = () => run('Checking the Xbox app’s sign-in on this PC…', async () => {
    PC().selectPlatform('xbox');
    await job('/api/xbox-cloud/signin');
    if (!(X().games || []).length) throw Object.assign(new Error('GTA VI wasn’t found for the Xbox account signed in to the Xbox app on this PC.'), {code: 'xbox_game_not_played'});
  });
  const confirm = () => run('Connecting to your Xbox cloud saves…', async () => {
    const g = (X().games || [])[0];
    await job('/api/xbox-cloud/confirm', {titleId: g.id});
  });
  const download = () => run('Downloading your saves (a backup is kept on this PC)…', async () => {
    await job('/api/xbox-cloud/download');
    R.lose = false;
    R.busy = 'Opening the editor…'; H().redraw();
    await job('/api/xbox-cloud/editor', {fetchKeys: !X().keys});
    toEditor();
  });
  const openEd = () => run('Opening the editor…', async () => { await job('/api/xbox-cloud/editor', {fetchKeys: !X().keys}); toEditor(); });
  // Save Garage's Xbox steps open the editor on their own Edit step, which they only reach once their "I understand this
  // is experimental" box is ticked; this page asked the same, so it ticks theirs (through their own change listener)
  function toEditor() {
    const f = window.SGXboxFlow;
    if (!f) return;
    const box = document.createElement('input');
    box.type = 'checkbox'; box.checked = true; box.setAttribute('data-xbox-ack', ''); box.hidden = true;
    document.body.appendChild(box);
    box.dispatchEvent(new Event('change', {bubbles: true}));
    box.remove();
    f.go('edit');
    window.scrollTo(0, 0);
    // open the newest manual save (never the Autosave, which the game writes over)
    const h = H(), pick = () => {
      const all = (h.S.state?.slots || []).filter(s => !h.isAuto(s)).sort((x, y) => String(y.savedAt || '').localeCompare(String(x.savedAt || '')));
      if (!all.length) return false;
      if (h.S.slot !== all[0].file) { h.S.slot = all[0].file; h.redraw(); }
      return true;
    };
    let n = 0; const t = setInterval(() => { if (pick() || ++n > 20) clearInterval(t); }, 300);
  }

  function row(n, state, title, body, action) {
    const mark = state === 'done' ? H().ic('check') : `<span>${n}</span>`;
    return `<li class="vvs-row is-${state}"><span class="vvs-n" aria-hidden="true">${mark}</span><div class="vvs-t"><h2>${title}</h2>${body}</div><div class="vvs-a">${action || ''}</div></li>`;
  }
  const btn = (act, text, primary, off) => `<button type="button" class="btn${primary ? ' primary' : ''}" data-vvs="${act}"${off ? ' disabled' : ''}>${text}</button>`;

  function xboxRows() {
    const h = H(), esc = h.esc, x = X(), busy = !!R.busy;
    const signed = !!x.identity, conn = !!x.connected, saves = x.saves || [], got = !!x.batch && saves.length > 0;
    const pend = x.pending || 0;
    const who = signed ? esc(x.identity.gamertag || 'your account') : '';
    // 1. Connect
    let s1, b1, a1;
    if (conn) { s1 = 'done'; b1 = `<p>Connected as <b data-no-i18n>${who}</b>.</p>`; a1 = btn('connect', 'Use another account', false, busy); }
    else if (signed && (x.games || []).length) {
      s1 = 'now';
      b1 = `<p>The Xbox app on this PC is signed in as <b data-no-i18n>${who}</b>. Is this the account that plays GTA VI?</p>`;
      a1 = `${btn('confirm', 'Yes, connect', true, busy || !R.ack)}${btn('connect', 'Check again', false, busy)}`;
    } else {
      s1 = 'now';
      b1 = `<p>Open the Xbox app on this PC and sign in with the account that plays GTA VI. Then press Connect.</p>`;
      a1 = btn('connect', 'Connect', true, busy || !R.ack);
    }
    if (!R.ack && !conn) b1 += `<label class="vvs-ack"><input type="checkbox" data-vvs-ack> I know Xbox support is experimental, and I keep a copy of my save</label>`;
    // 2. Download
    let s2 = !conn ? 'wait' : got ? 'done' : 'now', b2, a2;
    const newest = saves.filter(s => !isAuto(s))[0];
    if (got) b2 = `<p>${saves.length} save${saves.length > 1 ? 's' : ''} downloaded${x.batch && /\d{4}-\d{2}-\d{2}/.test(x.batch) ? '' : ''}. Newest manual save: <b data-no-i18n>${esc(newest ? (newest.title || newest.slot) : '-')}</b>${newest?.savedAt ? ` (${esc(fmtTime(newest.savedAt))})` : ''}.</p>`;
    else b2 = '<p>Gets every GTA VI save from your Xbox cloud and keeps a backup on this PC. Make a fresh manual save on the Xbox first, then quit the game.</p>';
    if (pend) b2 += `<p class="vvs-warn">${pend} edited save${pend > 1 ? 's haven’t' : ' hasn’t'} been sent to the Xbox yet. Downloading again starts over from the Xbox.</p>
      <label class="vvs-ack"><input type="checkbox" data-vvs-lose ${R.lose ? 'checked' : ''}> I don’t need those edits</label>`;
    a2 = btn('download', got ? 'Download again' : 'Download my saves', !got, !conn || busy || (pend && !R.lose));
    // 3. Open the editor
    const s3 = got ? 'now' : 'wait';
    const b3 = got ? `<p>Pick a save and change what you want. When you’re done, Send to Xbox is at the bottom of the editor.</p>`
      : '<p>Opens right after the download.</p>';
    const a3 = x.editorActive ? btn('back', 'Back to the editor', true, busy) : btn('open', 'Open the editor', got, !got || busy);
    return `<ol class="vvs-rows">${row(1, s1, 'Connect', b1, a1)}${row(2, s2, 'Download my saves', b2, a2)}${row(3, s3, 'Open the editor', b3, a3)}</ol>
      ${got && newest ? `<p class="vvs-tip">Tip: always edit a manual save (${esc(newest.slot && slotNo(newest) ? 'Manual save ' + slotNo(newest) : 'not the Autosave')}), never the Autosave. The game writes over the Autosave.</p>` : ''}`;
  }

  function render(main, st) {
    const h = H(), esc = h.esc, ic = h.ic, p = PC().getPlatform();
    document.body.classList.add('vvs-on');
    const status = R.busy ? `<p class="vvs-busy" role="status">${ic('spinner')}<span>${esc(R.busy)}</span></p>` : '';
    const msg = R.msg ? `<div class="callout danger vvs-msg" role="alert"><p>${esc(R.msg.text)}</p>${R.msg.detail ? `<details><summary>Details</summary><p data-no-i18n>${esc(R.msg.detail)}</p></details>` : ''}</div>` : '';
    const html = p === 'xbox'
      ? `<section class="vvs"><div class="vvs-head"><h1>Get your saves</h1><span class="risk caution">${h.sign('caution')}Xbox: experimental, Windows only</span></div>
          ${status}${msg}${xboxRows()}
          <p class="vvs-alt"><button type="button" class="link" data-vvs="ps5">Use a PS5 instead</button> · <button type="button" class="link" data-vvs="file">Open a save file on this computer</button> · <button type="button" class="link" data-vvs="classic">Use the step-by-step pages</button></p></section>`
      : `<section class="vvs"><div class="vvs-head"><h1>Get your saves</h1></div><p class="vvs-lead">Which console do you play on?</p>
          <div class="vvs-pick">
            <button type="button" class="vvs-tile" data-vvs="xbox">${ic('pc')}<b>Xbox Series X|S</b><span>Connect, download, edit. Three steps on this page.</span><span class="risk caution">${h.sign('caution')}Experimental, Windows only</span></button>
            <button type="button" class="vvs-tile" data-vvs="ps5">${ic('console')}<b>PS5</b><span>Pair with your PS5 over your home network.</span></button>
          </div>
          <p class="vvs-alt"><button type="button" class="link" data-vvs="file">Open a save file on this computer</button></p></section>`;
    if (main.dataset.vvs !== html || !main.querySelector('.vvs')) { main.dataset.vvs = html; main.innerHTML = html; }
  }

  document.addEventListener('change', e => {
    if (e.target.matches?.('[data-vvs-ack]')) { R.ack = e.target.checked; put(ACK, R.ack ? '1' : null); H().redraw(); }
    if (e.target.matches?.('[data-vvs-lose]')) { R.lose = e.target.checked; H().redraw(); }
  });
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-vvs]');
    if (!b || b.disabled) return;
    const k = b.dataset.vvs;
    if (k === 'xbox') { PC().selectPlatform('xbox'); H().redraw(); }
    else if (k === 'ps5') { PC().selectPlatform('playstation'); document.body.classList.remove('vvs-on'); }
    else if (k === 'file') { put(CLASSIC, '1'); document.body.classList.remove('vvs-on'); H().findGo({view: 'download', open: 'localPick', find: 'Open a save on this computer'}); }
    else if (k === 'classic') { put(CLASSIC, '1'); document.body.classList.remove('vvs-on'); H().redraw(); }
    else if (k === 'connect') connect();
    else if (k === 'confirm') confirm();
    else if (k === 'download') download();
    else if (k === 'open') openEd();
    else if (k === 'back') toEditor();
    else if (k === 'to-editor') { window.SGXboxFlow?.go('edit'); window.scrollTo(0, 0); }
    else if (k === 'to-start') goStart();
  });
  function goStart() {
    put(CLASSIC, null);
    const pc = PC(), f = window.SGXboxFlow;
    if (pc?.getPlatform() === 'playstation') pc.selectPlatform(null);
    if (pc?.getPlatform() === 'xbox' && f && f.getStep() !== 'connect') f.go('connect');
    H()?.redraw();
  }
  // the masthead's way back to this screen, once a save is closed or the step pages were chosen
  function backBtn() {
    const side = document.querySelector('.mast-side');
    if (!side || document.getElementById('vvs-start')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'vvs-start'; b.className = 'pill vvs-pill';
    b.textContent = 'Start screen';
    b.addEventListener('click', goStart);
    side.prepend(b);
  }
  setInterval(() => {
    const h = H();
    if (!h) return;
    if (PC()?.isSupported()) backBtn();
    // Save Garage draws Send to Xbox in the editor as a plain button, which reads as greyed out: make it the main one
    // after Send to Xbox, Save Garage's own Send back step shows; its Previous / Next are hidden here, so this page
    // puts its own way back on top: to the editor (opened again if the send closed it) or to the start screen
    const f = window.SGXboxFlow, main = document.getElementById('main');
    if (f && main && PC()?.getPlatform() === 'xbox' && f.getStep() === 'send' && !main.querySelector('.vvs-back')) {
      main.insertAdjacentHTML('afterbegin', `<div class="vvs-back row"><button type="button" class="btn primary" data-vvs="to-editor">Back to the editor</button><button type="button" class="btn" data-vvs="to-start">Start screen</button></div>`);
    }
    const sx = document.querySelector('.sgxb-editor-send [data-xbox-action="send-edits"]');
    if (sx && !sx.classList.contains('primary')) sx.classList.add('primary');
    // the editor's page is drawn again only when what it shows changes, so a Send to Xbox drawn switched off while a job
    // ran (saving the edits) stayed off after the job ended: draw it again once nothing is running
    if (sx && sx.disabled && h.S.state?.job?.status !== 'running' && !R.busy && Date.now() - (R.sxAt || 0) > 5000) { R.sxAt = Date.now(); h.redraw(); }
    // Save Garage's own Sign in, Download and Operations steps have no way on here (their Previous / Next are hidden):
    // anyone who lands on one is taken to this page's start screen, which does the same three things
    if (f && PC()?.getPlatform() === 'xbox' && PC()?.isSupported() && get(CLASSIC) !== '1' && !R.busy && h.S.state?.job?.status !== 'running'
        && !['connect', 'edit', 'send'].includes(f.getStep())) { f.go('connect'); h.redraw(); }
    const on = h.S.shownView === 'vv-start';
    document.body.classList.toggle('vvs-on', on);
    document.body.classList.toggle('vvs-flow', !!PC()?.isSupported() && get(CLASSIC) !== '1' && PC()?.getPlatform() !== 'playstation');
    const b = document.getElementById('vvs-start');
    if (b) b.hidden = on || !PC()?.isSupported();
  }, 500);

  window.SGExtrasStart = {take, render, goStart};
})();
