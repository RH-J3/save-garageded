// EXTRAS: "Fast tests" of this unofficial version of Save Garage (not in official Save Garage): three things that make
// trying an edit on the console quicker.
//   1. Live updates (engine/extras_live.py): this install takes its app files straight from a GitHub repository the
//      user names, so a new version needs no download, unpack and start. Off until set up.
//   2. Test packs (engine/extras_pack.py): versions of the open save, each with its own edits, put into other save
//      slots and sent in one go, so one start of the game covers many tests (Xbox cloud editor only).
//   3. A Send to Xbox button that stays in reach while editing (it presses Save Garage's own, with its warning).
// Everything goes through the same jobs and the same Send to Xbox as Save Garage's own Xbox steps.
(() => {
  'use strict';
  const H = () => window.SGExtrasHost;
  const esc = v => H().esc(v), ic = n => H().ic(n);
  const PACK = 'vice-versa-pack-v1', RECONNECT = 'vice-versa-live-reconnect';
  const ls = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } return null; };
  const ss = (k, v) => { try { if (v === undefined) return sessionStorage.getItem(k); v === null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch { /* private window */ } return null; };
  const R = {live: null, liveMsg: null, liveBusy: '', form: false, tests: ls(PACK)?.tests || [], name: '', target: '', ok: false, run: null, checked: 0};
  const ERR = {
    live_bad_repo: 'That doesn’t look like a GitHub repository. Write it as owner/name.',
    live_bad_token: 'That doesn’t look like a GitHub token.',
    live_token_refused: 'GitHub refused the token. Make a new read-only token for this repository and paste it again.',
    live_not_found: 'GitHub can’t find that repository or branch with this token. A private repository needs a token that may read it.',
    live_offline: 'GitHub couldn’t be reached. Check the internet connection, then try again.',
    live_github: 'GitHub gave an answer this page didn’t expect. Try again in a minute.',
    live_too_big: 'The download was bigger than expected, so it was left alone.',
    live_bad_archive: 'The download didn’t look like this app, so nothing was changed.',
    live_write_failed: 'The new files couldn’t be written on this computer. Nothing was changed.',
    live_not_set_up: 'Set up live updates first.',
    live_blocked_git: 'This copy is a git checkout. Update it with git pull instead.',
    live_blocked_frozen: 'This build can’t update itself in place. Use the zip build.',
    live_blocked_readonly: 'This folder can’t be written to. Move the app to a folder you can write in.',
    live_blocked_layout: 'This copy isn’t laid out as the zip build is, so it can’t update itself in place.',
    busy: 'Wait for the current step to finish, then try again.',
    pack_xbox_editor_only: 'Test packs work in the Xbox editor only. Connect and download your Xbox saves first.',
    pack_bad_name: 'A test’s name may use letters, numbers, spaces and . , + _ ( ) # / - only, up to 40.',
    pack_bad_target: 'Each test needs its own save slot. The open save and the Autosave can’t hold a test.',
    selection_changed: 'The saves changed since this page read them. Try again.'};
  const say = e => ERR[e?.code] || (window.SGXboxFlow?.errors || {})[e?.code] || e?.message || 'Something went wrong.';
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // ------------------------------------------------------------------ live updates
  async function liveLoad() {
    if (R.loading) return;
    R.loading = true;
    try { R.live = await H().api('/api/extras/live'); } catch { R.live = {configured: false, failed: true}; }
    pill(); if (H()) H().redraw();
  }
  async function liveCheck(quiet) {
    if (!R.live?.configured || R.liveBusy) return;
    try { R.live = await H().api('/api/extras/live', {action: 'check'}); if (!quiet) R.liveMsg = {text: R.live.new ? 'There is a new version.' : 'You have the newest version.'}; }
    catch (e) { if (!quiet) R.liveMsg = {bad: true, text: say(e)}; }
    R.checked = Date.now(); pill(); if (!quiet) H().redraw();
  }
  const isNew = () => !!(R.live?.configured && R.live.latest && R.live.latest.sha !== R.live.sha);
  async function liveApply() {
    if (R.liveBusy) return;
    if (H().S.state?.job?.status === 'running') { R.liveMsg = {bad: true, text: ERR.busy}; H().redraw(); return; }
    R.liveBusy = 'Getting the new version…'; R.liveMsg = null; pill(); H().redraw();
    try {
      const r = await H().api('/api/extras/live', {action: 'apply'});
      R.live = r;
      if (r.kind === 'none') R.liveMsg = {text: 'You have the newest version.'};
      else if (r.kind === 'restart') {
        R.liveBusy = 'Starting again with the new version…'; pill(); H().redraw();
        const x = H().S.state?.xboxCloud;
        if (x?.connected && x.identity?.xuid) ss(RECONNECT, JSON.stringify({xuid: String(x.identity.xuid), editor: !!x.editorActive}));
        await H().api('/api/extras/live', {action: 'restart'});
        await sleep(1500);
        for (let i = 0; i < 120; i++) {
          try { const res = await fetch('/api/state', {cache: 'no-store'}); if (res.ok) break; } catch { /* not up yet */ }
          await sleep(1000);
        }
        location.reload(); return;
      } else if (r.changed.some(f => f.startsWith('ui/'))) { H().toast('Updated. Reloading the page…', 'ok'); await sleep(400); location.reload(); return; }
      else R.liveMsg = {text: `Updated (${r.count} file${r.count > 1 ? 's' : ''}). Nothing needed a restart.`};
    } catch (e) { R.liveMsg = {bad: true, text: say(e)}; }
    R.liveBusy = ''; pill(); H().redraw();
  }
  async function liveSetup() {
    const repo = document.getElementById('vf-repo')?.value || '', branch = document.getElementById('vf-branch')?.value || 'main', token = document.getElementById('vf-token')?.value || '';
    try { R.live = await H().api('/api/extras/live', {action: 'setup', repo, branch, token}); R.form = false; R.liveMsg = null; await liveCheck(false); }
    catch (e) { R.liveMsg = {bad: true, text: say(e)}; }
    H().redraw();
  }
  // a small button that follows the page: shown only when a newer version is out (or while one is being put in)
  function pill() {
    let p = document.getElementById('vf-pill');
    const show = R.liveBusy || isNew();
    if (!show) { p?.remove(); return; }
    if (!p) { p = document.createElement('button'); p.type = 'button'; p.id = 'vf-pill'; p.className = 'vf-pill'; p.addEventListener('click', liveApply); document.body.appendChild(p); }
    p.disabled = !!R.liveBusy;
    p.textContent = R.liveBusy || 'New version ready. Update now';
    p.title = R.live?.latest?.message || '';
  }
  function liveHtml() {
    const L = R.live;
    if (!L) { liveLoad(); return card('Live updates', '', `<p class="detail">${ic('spinner')} Checking…</p>`); }
    const msg = R.liveMsg ? `<div class="callout ${R.liveMsg.bad ? 'danger' : ''}" role="status"><p>${esc(R.liveMsg.text)}</p></div>` : '';
    const blocked = L.blocked ? `<div class="callout"><p>${esc(ERR['live_blocked_' + L.blocked] || '')}</p></div>` : '';
    if (!L.configured || R.form) {
      return card('Live updates', 'Get new versions without downloading a zip. For people who build this version from their own GitHub repository.',
        `${blocked}${msg}<ol class="vf-steps"><li>On GitHub, make a token that can only <b>read</b> your repository (Settings, Developer settings, Fine-grained tokens, Contents: Read-only).</li><li>Fill this in once. The token stays on this computer.</li></ol>
        <div class="vf-form"><label>Repository <input id="vf-repo" type="text" autocomplete="off" spellcheck="false" placeholder="owner/name" value="${esc(L.repo || '')}"></label>
        <label>Branch <input id="vf-branch" type="text" autocomplete="off" spellcheck="false" value="${esc(L.branch || 'main')}"></label>
        <label>Token <input id="vf-token" type="password" autocomplete="off" spellcheck="false" placeholder="${L.token ? 'Kept. Leave empty to keep it' : 'github_pat_…'}"></label></div>
        <div class="row"><button type="button" class="btn primary" data-vf="setup">Save</button>${L.configured ? '<button type="button" class="btn" data-vf="form-off">Cancel</button>' : ''}</div>`);
    }
    const have = L.sha ? L.sha.slice(0, 7) : 'not yet updated here';
    const latest = L.latest ? `<p class="detail">Newest: <b data-no-i18n>${esc(L.latest.sha.slice(0, 7))}</b> <span data-no-i18n>${esc(L.latest.message || '')}</span></p>` : '';
    return card('Live updates: on', `From <b data-no-i18n>${esc(L.repo)}</b> (${esc(L.branch)}). This copy: <b data-no-i18n>${esc(have)}</b>.`,
      `${blocked}${latest}${msg}${R.liveBusy ? `<p class="detail">${ic('spinner')} ${esc(R.liveBusy)}</p>` : ''}
      <div class="row"><button type="button" class="btn${isNew() ? ' primary' : ''}" data-vf="apply" ${R.liveBusy || L.blocked ? 'disabled' : ''}>${isNew() ? 'Update now' : 'Update now (check first)'}</button>
      <button type="button" class="btn" data-vf="check" ${R.liveBusy ? 'disabled' : ''}>Check</button>
      <button type="button" class="btn" data-vf="form-on">Change</button><button type="button" class="btn" data-vf="forget">Turn off</button></div>
      <p class="detail">A small change loads in a few seconds and keeps the Xbox connection. A big one starts the app again and connects again by itself.</p>`);
  }

  // after a restart for a new version: the Xbox account that was connected is connected again, only when the Xbox app
  // still names the very same account (the one the person confirmed before), and the editor is opened as it was
  async function job(path, body) {
    const h = H();
    const out = await h.api(path, body || {});
    for (let i = 0; i < 1800; i++) {
      await sleep(600);
      const st = await h.api('/api/state');
      if (st.job?.status !== 'running') {
        h.onState(st);
        if (st.job?.status === 'error') throw Object.assign(new Error(st.job.error?.message || st.job.error?.code || 'failed'), {code: st.job.error?.code, detail: st.job.error?.detail});
        return st;
      }
    }
    throw new Error('It took too long.');
  }
  async function reconnect() {
    let want = null;
    try { want = JSON.parse(ss(RECONNECT) || 'null'); } catch { /* none */ }
    ss(RECONNECT, null);
    if (!want?.xuid) return;
    for (let i = 0; i < 40 && !H()?.S.state; i++) await sleep(250);
    const h = H(), x = () => h.S.state?.xboxCloud || {};
    if (!h?.S.state || x().connected || !x().supported) return;
    R.liveBusy = 'Connecting to Xbox again…'; pill();
    try {
      window.SGPlatformChoice?.selectPlatform?.('xbox');
      await job('/api/xbox-cloud/signin');
      const g = (x().games || [])[0];
      if (!g || String(x().identity?.xuid || '') !== want.xuid) throw new Error('another account');
      await job('/api/xbox-cloud/confirm', {titleId: g.id});
      if (want.editor && x().batch) { await job('/api/xbox-cloud/editor', {fetchKeys: !x().keys}); window.SGXboxFlow?.go('edit'); }
      h.toast('Updated and connected to Xbox again.', 'ok');
    } catch { h.toast('Updated. Connect to Xbox again from the start screen.', 'info'); }
    R.liveBusy = ''; pill(); h.redraw();
  }

  // ------------------------------------------------------------------ test packs
  const slots = () => H().S.state?.slots || [];
  const manual = s => (slots()).filter(x => x.xboxContainer && !H().isAuto(x) && x.file !== s.file);
  const label = x => `${x.subtitle || x.file} · ${x.inner || ''}`;
  const keep = () => ls(PACK, {tests: R.tests});
  function edits(s) {
    const d = H().draftList(H().draftOf(s.file));
    return JSON.parse(JSON.stringify(d));
  }
  function editCount(e) {
    let n = 0;
    for (const v of Object.values(e || {})) n += Array.isArray(v) ? v.length : v && typeof v === 'object' ? (Object.keys(v).length ? 1 : 0) : v ? 1 : 0;
    return n;
  }
  function packHtml(s) {
    const st = H().S.state || {};
    if (!st.xboxCloud?.editorActive) return card('Test pack', 'Many tests in one send.', '<p class="detail">Test packs work in the Xbox editor. Connect and download your Xbox saves first.</p>');
    const free = manual(s), used = new Set(R.tests.map(t => t.container));
    const open = free.filter(x => !used.has(x.xboxContainer));
    if (!open.some(x => x.xboxContainer === R.target)) R.target = open[0]?.xboxContainer || '';
    const mine = editCount(edits(s));
    const rows = R.tests.map((t, i) => { const x = slots().find(z => z.xboxContainer === t.container);
      return `<li><b data-no-i18n>T${i + 1} ${esc(t.name)}</b><span class="detail">${t.count ? `${t.count} edit${t.count > 1 ? 's' : ''}` : 'no edits (control)'} · goes over <span data-no-i18n>${esc(x ? label(x) : t.container)}</span></span>
        <button type="button" class="btn" data-vf="t-del" data-k="${i}">Remove</button></li>`; }).join('');
    const gone = R.tests.some(t => !slots().some(z => z.xboxContainer === t.container) || t.base !== s.file);
    return card('Test pack', `Put several versions of <b data-no-i18n>${esc(s.subtitle || s.file)}</b> into other save slots and send them together. In the game, Load Game switches between them, so one start of the game covers every test.`,
      `<ol class="vf-steps"><li>Make the edits for one test anywhere in the editor. Don’t press Save edits.</li><li>Come back here and add them as a test. Then change the edits for the next test and add again.</li><li>Send the pack. On the Xbox, start GTA VI and load T1, T2, …</li></ol>
      ${free.length ? '' : '<div class="callout danger"><p>This download has no other manual save to put a test in. On the Xbox, make a few spare manual saves, quit the game, then download again.</p></div>'}
      <div class="vf-form"><label>Name of this test <input id="vf-name" type="text" maxlength="40" autocomplete="off" placeholder="Body grade 3" value="${esc(R.name)}"></label>
      <label>Goes over this save <select id="vf-target">${open.map(x => `<option value="${esc(x.xboxContainer)}" ${x.xboxContainer === R.target ? 'selected' : ''}>${esc(label(x))}</option>`).join('')}</select></label></div>
      <div class="row"><button type="button" class="btn primary" data-vf="t-add" ${open.length && R.tests.length < 14 ? '' : 'disabled'}>Add my current edits as a test (${mine})</button>
      <button type="button" class="btn" data-vf="t-ctl" ${open.length && R.tests.length < 14 ? '' : 'disabled'}>Add a copy with no edits</button></div>
      ${R.tests.length ? `<ul class="vf-tests" role="list">${rows}</ul>
        ${gone ? '<div class="callout danger"><p>These tests were made for another save or download. Remove them and add them again.</p></div>' : ''}
        <label class="vvs-ack"><input type="checkbox" id="vf-ok" ${R.ok ? 'checked' : ''}> The saves in those slots can be replaced (a backup of each is kept on this PC)</label>
        <div class="row"><button type="button" class="btn primary" data-vf="t-send" ${R.ok && !gone && !R.run?.busy ? '' : 'disabled'}>Send the pack to Xbox</button>
        <button type="button" class="btn" data-vf="t-clear">Clear the list</button></div>` : ''}
      <p class="detail">The open save itself is not changed, and the Autosave is never used. Keep the save you test from in a slot no test goes over.</p>`);
  }
  function addTest(s, control) {
    const name = (document.getElementById('vf-name')?.value || '').trim() || (control ? 'Control' : 'Test ' + (R.tests.length + 1));
    if (!/^[A-Za-z0-9 .,+_()#/-]{1,40}$/.test(name)) { H().toast(ERR.pack_bad_name, 'error'); return; }
    const e = control ? {} : edits(s), count = editCount(e);
    if (!control && !count) { H().toast('There are no edits to add yet. Make an edit first, or add a copy with no edits.', 'info'); return; }
    R.tests.push({name, container: R.target, edits: e, count, base: s.file});
    R.name = ''; keep(); H().redraw();
  }
  // building and sending go on while the page behind changes (putting the tests in closes the editor), so they say
  // where they are in a box of their own
  function box() {
    let b = document.getElementById('vf-run');
    if (!R.run) { b?.remove(); return; }
    if (!b) { b = document.createElement('div'); b.id = 'vf-run'; b.className = 'vf-run'; b.setAttribute('role', 'status'); document.body.appendChild(b); }
    const r = R.run;
    b.innerHTML = `<h3>Test pack</h3><p>${r.busy ? ic('spinner') + ' ' : ''}${esc(r.text)}</p>${r.detail ? `<p class="detail" data-no-i18n>${esc(r.detail)}</p>` : ''}
      ${r.done ? `<ol>${r.done.map(t => `<li data-no-i18n>${esc(t)}</li>`).join('')}</ol><p class="detail">On the Xbox: start GTA VI, Load Game, pick a test. To switch, pause and load the next one.</p>` : ''}
      ${r.busy ? '' : `<div class="row">${r.sendAgain ? '<button type="button" class="btn primary" data-vf="t-resend">Try the send again</button>' : ''}<button type="button" class="btn${r.sendAgain ? '' : ' primary'}" data-vf="run-editor">Back to the editor</button><button type="button" class="btn" data-vf="run-close">Close</button></div>`}`;
  }
  async function sendPack(s) {
    const f = window.SGXboxFlow;
    if (!window.confirm((f?.uploadWarning || 'Sending closes the game on your console.') + '\n\n' + `${R.tests.length} save slot${R.tests.length > 1 ? 's' : ''} will be replaced by tests.`)) return;
    const tests = R.tests.map(t => ({name: t.name, container: t.container, edits: t.edits}));
    const titles = R.tests.map((t, i) => `T${i + 1} ${t.name}`);
    R.run = {busy: true, text: 'Making the tests…'}; box();
    try {
      await job('/api/extras/pack', {slot: s.file, selectionId: H().S.state.selectionId, tests});
    } catch (e) { R.run = {text: say(e), detail: e.detail || ''}; box(); return; }
    await upload(titles);
  }
  async function upload(titles) {
    R.run = {busy: true, text: 'Sending to Xbox… If the game is still open on the console, this waits for it to close.', titles}; box();
    try {
      await job('/api/xbox-cloud/upload', {confirmed: true});
      R.tests = []; R.ok = false; keep();
      R.run = {text: 'Sent and checked.', done: titles};
    } catch (e) { R.run = {text: say(e), detail: e.detail || '', sendAgain: true, titles}; }
    box(); H().redraw();
  }
  async function backToEditor() {
    const x = H().S.state?.xboxCloud || {};
    R.run = null; box();
    try {
      if (!x.editorActive && x.batch) await job('/api/xbox-cloud/editor', {fetchKeys: !x.keys});
      window.SGXboxFlow?.go('edit'); H().redraw();
    } catch (e) { H().toast(say(e), 'error'); }
  }

  // ------------------------------------------------------------------ Send to Xbox, in reach while editing
  function quick() {
    const real = document.querySelector('.sgxb-editor-send [data-xbox-action="send-edits"]');
    let q = document.getElementById('vf-send');
    if (!real || R.run || document.body.classList.contains('vvs-on')) { q?.remove(); return; }
    if (!q) {
      q = document.createElement('button'); q.type = 'button'; q.id = 'vf-send'; q.className = 'btn primary vf-send'; q.textContent = 'Send to Xbox';
      q.title = 'Saves your edits, then sends them. Same as Send to Xbox at the bottom of the editor.';
      q.addEventListener('click', () => document.querySelector('.sgxb-editor-send [data-xbox-action="send-edits"]')?.click());
      document.body.appendChild(q);
    }
    q.disabled = real.disabled;
    const r = real.getBoundingClientRect();
    q.hidden = r.top < innerHeight && r.bottom > 0;         // the real one is on screen
  }

  const card = (title, sub, body) => `<section class="panel rx-card"><div class="rx-h"><h3>${title}</h3></div>${sub ? `<p class="detail">${sub}</p>` : ''}${body}</section>`;
  const html = s => packHtml(s) + liveHtml();

  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-vf]');
    if (!b || b.disabled || !H()) return;
    const k = b.dataset.vf, s = H().slotOf?.(H().S.slot);
    if (k === 'setup') liveSetup();
    else if (k === 'form-on' || k === 'form-off') { R.form = k === 'form-on'; R.liveMsg = null; H().redraw(); }
    else if (k === 'check') liveCheck(false);
    else if (k === 'apply') liveApply();
    else if (k === 'forget') H().api('/api/extras/live', {action: 'forget'}).then(r => { R.live = r; R.liveMsg = null; pill(); H().redraw(); }, () => {});
    else if (k === 't-add' && s) addTest(s, false);
    else if (k === 't-ctl' && s) addTest(s, true);
    else if (k === 't-del') { R.tests.splice(Number(b.dataset.k), 1); keep(); H().redraw(); }
    else if (k === 't-clear') { R.tests = []; R.ok = false; keep(); H().redraw(); }
    else if (k === 't-send' && s) sendPack(s);
    else if (k === 't-resend') upload(R.run?.titles || []);
    else if (k === 'run-editor') backToEditor();
    else if (k === 'run-close') { R.run = null; box(); }
  });
  document.addEventListener('input', e => { if (e.target.id === 'vf-name') R.name = e.target.value; });
  document.addEventListener('change', e => {
    if (e.target.id === 'vf-target') R.target = e.target.value;
    if (e.target.id === 'vf-ok') { R.ok = e.target.checked; H()?.redraw(); }
  });
  setInterval(() => {
    if (!H()) return;
    quick();
    if (!R.live) { liveLoad(); return; }
    if (R.live.configured && !document.hidden && Date.now() - R.checked > 60000) liveCheck(true);
  }, 1000);
  const start = () => { if (H()) reconnect(); else setTimeout(start, 300); };
  start();

  // a test made by another Extras card (its edits as the draft list), into the next free manual save; false when none is left
  function addAuto(s, name, e) {
    const used = new Set(R.tests.map(t => t.container)), open = manual(s).filter(x => !used.has(x.xboxContainer));
    if (!open.length || R.tests.length >= 14) return false;
    R.tests.push({name, container: open[0].xboxContainer, edits: JSON.parse(JSON.stringify(e)), count: editCount(e), base: s.file});
    keep(); return true;
  }
  window.SGExtrasFast = {html, addAuto};
})();
