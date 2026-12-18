// EXTRAS: the "Extras" section of this unofficial version of Save Garage (not in official Save Garage). It draws inside
// the main app's Edit step with the main app's own styles, and every edit goes into the main app's draft, so the main
// pending bar, Save edits and Send work as for any other section.
// Hooks in ui/app.js are marked EXTRAS: SECTIONS/TASKS entry 'extras', panel(), seedDraft(), draftList(), the
// empty-save check, renderCounts() and window.SGExtrasHost at the end. Draft keys of ours: d.extrasGameSlots and
// d.extras (engine: extras_gameslots.py and extras_layer.py, hooks marked EXTRAS in app.py and savedit.py).
(() => {
  'use strict';
  const H = () => window.SGExtrasHost;
  const nf = new Intl.NumberFormat('en-US');
  const R = {sub: 'looks', file: null, data: {}, gsOk: false, gw: 'lucia', gsrc: '', cdOk: false, cdTimed: false, vault: null, vPick: [], recap: null, scout: null, scoutMsg: '', clock: null, clockMsg: '', recipe: '', recipeMsg: '', deep: null, deepMsg: ''};
  const SUBS = [['looks', 'Forced looks', 'hanger'], ['encounters', 'Encounters and waits', 'refresh'], ['check', 'Check my save', 'check-circle'], ['vault', 'Compare, Vault and Scout', 'data'], ['tint', 'Pickup tail lights', 'car'], ['clock', 'Clock lab', 'time'], ['tough', 'Tough lab', 'health'], ['standouts', 'Standout spawns', 'car']];
  const UNDO = 'extras-gameslots-undo-v1', LOG = 'extras-sent-v1';
  const NIGHT = /pyjama|pajama|sleep|night|robe|slipper|lounge|bunny/i;
  const MONEY = {bank: 'Bank (BuckMe)', savings: 'Family Savings', stash: 'Bed stash', cash: 'Cash'};
  const LEVEL = {muscle: 'Strength', cardio: 'Cardio', focus: 'Focus'};
  const CHAR = {0: 'Lucia', 1: 'Jason'};
  const esc = v => H().esc(v), ic = (n, f) => H().ic(n, f);
  const badge = k => ({ok: `<span class="risk tested">${H().sign('tested')}Tested on Xbox</span>`,
    exp: `<span class="risk caution">${H().sign('caution')}Experimental, not tested on an Xbox</span>`,
    read: `<span class="risk tested">${H().sign('tested')}Read only, changes nothing</span>`})[k] || '';
  const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || '{}') || {}; localStorage.setItem(k, JSON.stringify(v)); } catch { return {}; } };
  const card = (title, bdg, sub, body) => `<section class="panel rx-card"><div class="rx-h"><h3>${title}</h3>${bdg || ''}</div>
    ${sub ? `<p class="detail">${sub}</p>` : ''}${body}</section>`;
  const toggle = (id, on, text, dis) => `<label class="toggle"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} ${dis ? 'disabled' : ''}><span class="track" aria-hidden="true"></span> ${text}</label>`;
  const note = (kind, html) => `<div class="callout ${kind || ''}">${html}</div>`;

  // ---- data this section reads, per save (asked for when the section opens; a redraw when it arrives)
  async function get(path) {
    const r = await fetch(path); let d = null;
    try { d = JSON.parse(await r.text()); } catch { /* empty */ }
    if (!r.ok) throw new Error((d && d.error) || 'request_failed');
    return d;
  }
  function need(key, path) {
    const D = R.data;
    if (key in D) return D[key];
    D[key] = undefined;
    get(path).then(v => { if (R.data === D) { D[key] = v; H().redraw(); } }, e => { if (R.data === D) { D[key] = {problem: e.message}; H().redraw(); } });
    return undefined;
  }
  const f = () => encodeURIComponent(R.file);
  const world = () => need('world', '/api/world?file=' + f());
  const loading = () => `<p class="detail">${ic('spinner')} Reading this save…</p>`;

  // ---- the main draft: our keys, merged so a second pick keeps the first
  const draft = () => H().draftOf(R.file);
  function seed(d, a) {
    if (a.extrasGameSlots && typeof a.extrasGameSlots === 'object') d.extrasGameSlots = JSON.parse(JSON.stringify(a.extrasGameSlots));
    if (a.extras && typeof a.extras === 'object') d.extras = JSON.parse(JSON.stringify(a.extras));
  }
  const gsCount = g => g ? ['lucia', 'jason'].reduce((n, w) => n + ((g[w] || []).length), 0) : 0;
  const soCount = so => so ? ['hideout', 'justParked', 'owned'].reduce((n, k) => n + ((so[k] || []).length), 0) : 0;
  const rlKeys = d => ['cooldowns', 'clock', 'tough', 'spec', 'standouts'].filter(k => d.extras && d.extras[k] && (k !== 'standouts' || soCount(d.extras[k])));
  const count = d => gsCount(d.extrasGameSlots) + rlKeys(d).length;
  const list = d => ({...(gsCount(d.extrasGameSlots) ? {extrasGameSlots: {...JSON.parse(JSON.stringify(d.extrasGameSlots)), experimental: true}} : {}),
    ...(rlKeys(d).length ? {extras: JSON.parse(JSON.stringify(Object.fromEntries(rlKeys(d).map(k => [k, d.extras[k]]))))} : {})});
  const changed = msg => { H().redraw(); H().toast(msg + ' Press Save edits to this save when you’re ready.', 'ok'); };

  // ---- Forced looks: the game's own outfit slots (extras_gameslots.py). The nightwear override was tested on an Xbox (Lucia).
  function looksHtml(s) {
    const G = need('gs', '/api/extras/gameslots?file=' + f());
    if (G === undefined) return loading();
    if (!G || G.problem || !G.who) return note('', `Can’t read the game’s outfit slots in this save${G && G.problem ? ` (${esc(G.problem)})` : ''}.`);
    const auto = H().isAuto(s), who = R.gw, c = G.who[who], locked = !R.gsOk || auto;
    const pend = ((draft().extrasGameSlots || {})[who] || []).map(x => x.slot);
    const src = R.gsrc || (c.saved[0] ? 'from:' + c.saved[0].slot : 'outfit:' + (c.outfits[0] || {}).id);
    const pieces = k => k.length ? k.slice(0, 5).map(x => esc(x.n || x.id)).join(', ') + (k.length > 5 ? `, +${k.length - 5} more` : '') : '<i>empty</i>';
    const undos = Object.keys((store(UNDO)[R.file]) || {}).filter(k => k.startsWith(who + ':'));
    return card('Forced looks', badge('ok'), 'The game puts its own looks on you at times (nightwear when you sleep, the dive kit). This puts your outfit into one of those slots instead. Overriding Lucia’s nightwear was tested on an Xbox. The other slots are untested.',
      `${toggle('rx-gs-ok', R.gsOk, 'This is a spare copy, and I have a backup', auto)}
      ${auto ? note('', '<strong>This is the Autosave.</strong> Pick a manual save.') : ''}
      <div class="row rx-pick"><label>Character <select id="rx-gw">${['lucia', 'jason'].map(w => `<option value="${w}" ${w === who ? 'selected' : ''}>${w === 'jason' ? 'Jason' : 'Lucia'}</option>`).join('')}</select></label>
      <label>Put in this outfit <select id="rx-gsrc">
        ${c.saved.length ? `<optgroup label="Your saved outfits">${c.saved.map(o => `<option value="from:${o.slot}" ${src === 'from:' + o.slot ? 'selected' : ''}>${esc(o.name || 'Outfit')} (slot ${o.number}, ${o.kits.length} pieces)</option>`).join('')}</optgroup>` : ''}
        <optgroup label="Ready-made and story outfits">${c.outfits.map(o => `<option value="outfit:${esc(o.id)}" ${src === 'outfit:' + o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</optgroup></select></label></div>
      <ul class="rx-list" role="list">${c.game.map(x => { const night = x.kits.some(k => NIGHT.test(k.n || ''));
        return `<li><div><b>Game slot ${x.number}</b>${x.worn ? ' <span class="rx-tag rx-ok">Worn now</span>' : ''}${night ? ' <span class="rx-tag rx-warn">Looks like nightwear</span>' : ''}${pend.includes(x.slot) ? ' <span class="rx-tag rx-ok">Changed, not saved</span>' : ''}
          <small>${x.kits.length} pieces: ${pieces(x.kits)}</small></div>
          <button type="button" class="btn small" data-ra="gs" data-slot="${x.slot}" ${locked ? 'disabled' : ''}>Use this slot</button></li>`; }).join('')}</ul>
      ${undos.length ? `<h4>Put back</h4><div class="row">${undos.map(k => `<button type="button" class="btn small quiet" data-ra="gs-undo" data-k="${esc(k)}" ${locked ? 'disabled' : ''}>${ic('restore')}Game slot ${esc((c.game.find(x => x.slot === k.split(':')[1]) || {}).number || '?')}</button>`).join('')}</div>` : ''}`);
  }
  function gsPut(slotHex, kits) {
    const G = R.data.gs, who = R.gw, c = G.who[who];
    const d = draft(), g = d.extrasGameSlots || (d.extrasGameSlots = {});
    let e;
    if (kits) e = {slot: slotHex, kits};
    else {
      const src = R.gsrc || (c.saved[0] ? 'from:' + c.saved[0].slot : 'outfit:' + (c.outfits[0] || {}).id), i = src.indexOf(':');
      e = {slot: slotHex, [src.slice(0, i)]: src.slice(i + 1)};
      const all = store(UNDO), mine = all[R.file] = all[R.file] || {}, k = who + ':' + slotHex;
      if (!(k in mine)) { mine[k] = c.game.find(x => x.slot === slotHex).kits.map(x => [x.id, x.state]); store(UNDO, all); }   // the game's own first
    }
    g[who] = [...(g[who] || []).filter(x => x.slot !== slotHex), e];
    changed(kits ? `Game slot put back for ${who === 'jason' ? 'Jason' : 'Lucia'}.` : `Game slot changed for ${who === 'jason' ? 'Jason' : 'Lucia'}.`);
  }

  // ---- Encounters and place waits (extras_cooldowns.py, experimental)
  function encountersHtml() {
    const c = need('cd', '/api/extras/read?what=cooldowns&file=' + f());
    if (c === undefined) return loading();
    if (!c || c.problem) return note('', `Can’t read them in this save${c && c.problem ? ` (${esc(c.problem)})` : ''}.`);
    const fams = c.families || [], stuck = fams.reduce((n, x) => n + x.never, 0), timed = fams.reduce((n, x) => n + x.timed, 0);
    const places = (c.places || []).filter(p => p.state !== 'free'), cd = (draft().extras || {}).cooldowns || {};
    return card('Encounters and re-rob waits', badge('exp'), 'Street encounters that are done for good, and gang or robbery spots on a wait. Setting them back lets the game start them again. Save Garage’s own Dumpster Lawyer reset is the only part tried on an Xbox.',
      `<ul class="rx-list" role="list">${fams.map(x => `<li><div><b>${esc(x.name || 'Unnamed encounter ' + x.id)}</b><small>${x.records} records · ${x.never} done for good · ${x.timed} waiting</small></div></li>`).join('') || '<li><p class="detail">No encounter records in this save.</p></li>'}</ul>
      <p class="detail">Places waiting: <b>${places.length}</b>${places.length ? ` (${places.slice(0, 10).map(p => esc(p.name || p.id)).join(', ')}${places.length > 10 ? '…' : ''})` : ''}</p>
      ${toggle('rx-cd-ok', R.cdOk, 'I made a copy first (this is untested)')}
      ${toggle('rx-cd-timed', R.cdTimed, 'Also end encounters that are only waiting')}
      <div class="row"><button type="button" class="btn small${cd.families ? '' : ' primary'}" data-ra="cd-fam" ${R.cdOk && (stuck || (R.cdTimed && timed)) ? '' : 'disabled'}>${cd.families ? `${ic('check')}Encounters re-armed` : `Re-arm all encounters (${stuck + (R.cdTimed ? timed : 0)})`}</button>
        <button type="button" class="btn small${cd.groups ? '' : ' primary'}" data-ra="cd-place" ${R.cdOk && places.length ? '' : 'disabled'}>${cd.groups ? `${ic('check')}Waits ended` : `End all place waits (${places.length})`}</button>
        ${cd.families || cd.groups ? `<button type="button" class="btn small quiet" data-ra="cd-undo">${ic('x')}Take these off</button>` : ''}</div>`);
  }

  // ---- Check my save: the Xbox safety scan (fixes go into the main draft) and Did it stick?
  function scan(s, W, detail) {
    const out = [];
    for (const x of (s.items || []).filter(i => i.kind === 'bank')) {
      const to = Math.min(x.value, x.max);
      if (x.stuck > 0) out.push({bad: true, text: `$${nf.format(x.stuck)} of your bank can’t be spent (an older editor put it in the wrong boxes).`,
        money: {inv: x.inv, idx: x.idx, value: x.value, newValue: to, stacks: false, ...(x.foreignBoxes > 0 ? {repair: true} : {})}, fixText: `Move it into spendable boxes ($${nf.format(to)})`});
      else if (x.value > x.max) out.push({bad: true, text: `Your bank has $${nf.format(x.value - x.max)} in extra stacks. Players couldn’t spend it, and many stacks can freeze the game when it pays.`,
        money: {inv: x.inv, idx: x.idx, value: x.value, newValue: x.max, stacks: false}, fixText: `Set the bank to $${nf.format(x.max)}`});
      else if (x.extraRows > 0 || x.foreignBoxes > 0) out.push({bad: false, text: 'BuckMe shows a bigger limit than the game really gives (left by another editor).',
        money: {inv: x.inv, idx: x.idx, value: x.value, newValue: x.value, stacks: false, repair: true}, fixText: 'Fix the BuckMe limit'});
    }
    const lv = W && W.levels;
    if (lv && !lv.problem && lv.repair) out.push({bad: true, text: 'A strength, cardio or focus level is past what the game allows (Jason at strength 5 was reported stuck).', world: {levels: lv.repair}, fixText: 'Put the levels back in range'});
    const gd = detail && detail.guns, max = (gd && gd.itemMax) || 5492;
    for (const c of (gd && gd.characters) || []) if ((c.items || 0) > max) out.push({bad: false, text: `${c.name || c.key} has ${nf.format(c.items)} items, more than any save known to load (${nf.format(max)}). Don’t add more.`});
    if (s.sizeLimit && s.size > s.sizeLimit * 0.95) out.push({bad: false, text: 'This Autosave is nearly full. Big edits may be refused. Use a manual save.'});
    return out;
  }
  function fix(x) {
    const d = draft();
    if (x.money) { d.money[`${x.money.inv}:${x.money.idx}`] = x.money; if (x.money.repair) (d.repairOn ||= {})[`${x.money.inv}:${x.money.idx}`] = true; if (d.stacksOn) delete d.stacksOn[`${x.money.inv}:${x.money.idx}`]; }
    if (x.world) { d.world ||= {}; for (const [k, v] of Object.entries(x.world)) d.world[k] = {...(d.world[k] || {}), ...v}; }
  }
  const nowVals = (s, W) => {
    const o = {};
    for (const x of s.items || []) if (MONEY[x.kind]) o[`m:${x.kind}:${x.inv}`] = x.value;
    for (const c of (W && W.levels && W.levels.characters) || []) for (const [k, v] of Object.entries(c.levels || {})) if (LEVEL[k]) o[`l:${c.key}:${k}`] = v.value;
    const r = W && W.player && W.player.relationship; if (r) o.rel = r.value;
    return o;
  };
  function remember(s) {                    // what was last saved to this save, for Did it stick? (this browser only)
    const a = s.applied; if (!a || !s.modified) return;
    const picks = [];
    for (const m of a.money || []) { const it = (s.items || []).find(x => x.inv === m.inv && x.idx === m.idx); if (it && MONEY[it.kind]) picks.push({key: `m:${it.kind}:${it.inv}`, label: it.kind === 'cash' ? `Cash, ${CHAR[it.inv] || ''}` : MONEY[it.kind], money: true, before: m.value, want: m.newValue}); }
    for (const [who, v] of Object.entries((a.world || {}).levels || {})) for (const [k, n] of Object.entries(v || {})) if (LEVEL[k]) picks.push({key: `l:${who}:${k}`, label: `${LEVEL[k]}, ${who === 'jason' ? 'Jason' : 'Lucia'}`, level: true, want: n});
    if (typeof (a.world || {}).relationship === 'number') picks.push({key: 'rel', label: 'Jason and Lucia relationship', want: a.world.relationship});
    if (!picks.length) return;
    const all = store(LOG), sig = JSON.stringify(picks);
    if (all[s.file] && all[s.file].sig === sig) return;
    all[s.file] = {at: new Date().toISOString(), title: s.subtitle || s.file, picks, sig}; store(LOG, all);
  }
  function checkHtml(s) {
    const W = world(), detail = need('detail', '/api/slot?file=' + f());
    if (W === undefined || detail === undefined) return loading();
    const list = scan(s, W && !W.problem ? W : null, detail && !detail.problem ? detail : null), fixes = list.filter(x => x.money || x.world);
    R.scan = list;
    const sc = card('Xbox safety scan', badge('read'), 'Looks for things known to freeze, break or be lost on a console. A fix goes into your edits like any other change.',
      `${list.length ? list.map((x, i) => note(x.bad ? 'danger' : '', `${esc(x.text)}${x.money || x.world ? ` <button type="button" class="btn small" data-ra="fix" data-i="${i}">${esc(x.fixText)}</button>` : ''}`)).join('')
        : note('info', 'Nothing risky found in this save.')}
      ${fixes.length > 1 ? `<div class="row"><button type="button" class="btn small primary" data-ra="fixall">Fix everything</button></div>` : ''}
      <p class="detail">Not checked: police cars in a garage and called aircraft (a called LAZER crashed an Xbox). Don’t store or call those.</p>`);
    remember(s);
    const rec = store(LOG)[s.file];
    let stick;
    if (!rec) stick = card('Did it stick?', badge('read'), '', `<p class="detail">After you save edits, send them, play, save in the game and download again, this shows what the game kept.</p>`);
    else {
      const now = nowVals(s, W && !W.problem ? W : null);
      const show = (p, n) => n === undefined ? '?' : p.level ? `Level ${n + 1}` : p.money ? '$' + nf.format(n) : nf.format(n);
      stick = card('Did it stick?', badge('read'), `Last saved ${esc(new Date(rec.at).toLocaleString())}. Only means something after you’ve played, saved in the game and downloaded again.`,
        `<ul class="rx-list" role="list">${rec.picks.map(p => { const v = now[p.key];
          const st = v === undefined ? ['rx-warn', 'Can’t read it now'] : v === p.want ? ['rx-ok', 'Kept'] : p.level && v > p.want ? ['rx-ok', 'Kept, and levelled up since']
            : p.money && v === p.before ? ['rx-bad', 'Dropped, or spent back to the old amount'] : p.money ? ['rx-warn', 'Changed since: earned or spent'] : ['rx-bad', 'Dropped: the game put it back'];
          return `<li><div><b>${esc(p.label)}</b><small>You set ${esc(show(p, p.want))} · now ${esc(show(p, v))}</small></div><span class="rx-tag ${st[0]}">${esc(st[1])}</span></li>`; }).join('')}</ul>
        <div class="row"><button type="button" class="btn small quiet" data-ra="forget">Clear this record</button></div>`);
    }
    return sc + stick;
  }

  // ---- Vault (every Xbox download kept on this PC) and Scout (read-only report)
  // ---- Compare two saves (extras_compare.py, read only): every value that differs, to find where the game keeps a
  // state nobody has named yet (a standout car taken or sold, a hideout item). Save before, do the thing, save after.
  function cmpHtml() {
    const slots = (H().S.state?.slots || []).filter(x => x.file), C = R.cmp;
    R.cmpA ||= (slots[1] || slots[0] || {}).file || ''; R.cmpB ||= (slots[0] || {}).file || '';
    const pick = (id, v) => `<select id="${id}" class="rx-cmp-sel">${slots.map(x => `<option value="${esc(x.file)}"${x.file === v ? ' selected' : ''}>${esc((x.subtitle || x.file) + ' · ' + x.file)}</option>`).join('')}</select>`;
    const q = (R.cmpQ || '').toLowerCase();
    let body = `<ol class="rx-steps"><li>In the game, make a manual save in one slot (before).</li><li>Do the thing (take a standout car to a garage, sell it, lose it).</li><li>Make a manual save in another slot (after), then download your saves again.</li><li>Pick before and after here and compare.</li></ol>
      <div class="rx-cmp-row"><label>Before ${pick('rx-cmp-a', R.cmpA)}</label><label>After ${pick('rx-cmp-b', R.cmpB)}</label></div>
      <div class="row"><button type="button" class="btn small primary" data-ra="cmp" ${slots.length > 1 && R.cmpA !== R.cmpB ? '' : 'disabled'}>${ic('eye')}Compare</button></div>`;
    if (slots.length < 2) body += '<p class="detail">Download at least two saves first.</p>';
    if (R.cmpMsg) body += `<p class="detail">${esc(R.cmpMsg)}</p>`;
    if (C && C.problem) body += note('danger', `Couldn’t compare: ${esc(C.problem)}`);
    else if (C) {
      const hit = r => !q || (r.path + ' ' + r.a + ' ' + r.b).toLowerCase().includes(q);
      body += `<p class="detail">${nf.format(C.total)} values differ in ${C.sections.length} parts of the save. Parts with the fewest changes are first: a flag hides there, not in the noise.${C.cut ? ' Long lists are cut; the file has the same cut.' : ''}</p>
        <input id="rx-cmp-q" class="rx-cmp-q" type="search" placeholder="Filter: a car name, a word, a number" value="${esc(R.cmpQ || '')}" aria-label="Filter the changes">
        ${C.sections.map(x => { const rows = x.rows.filter(hit); return rows.length ? `<details class="rx-scout"${q ? ' open' : ''}><summary><b>${esc(x.name || x.section)}</b> <small>${nf.format(x.changes)} changed</small></summary>
          ${rows.slice(0, 200).map(r => `<div class="rx-leaf">${esc(r.path)}: ${esc(r.a)} → <b>${esc(r.b)}</b></div>`).join('')}</details>` : ''; }).join('')}
        <div class="row"><button type="button" class="btn small" data-ra="cmp-file">${ic('copy')}Save the report as a file</button></div>`;
    }
    return card('Compare two saves', badge('read'), 'Shows every value that is different between two of your saves. Use it to find where the game remembers something, like a standout car you already took.', body);
  }
  function vaultHtml() {
    const V = R.vault, Rc = R.recap;
    const money = (n, m) => n == null ? '?' : (m ? '$' : '') + nf.format(Math.round(n));
    let body = `<div class="row"><button type="button" class="btn small" data-ra="vault">${ic('list')}Show my timeline</button></div>`;
    if (V && V.error) body = `<p class="detail">Can’t list kept saves (${esc(V.error)}).</p>`;
    else if (V) {
      const all = V.backups.flatMap(b => b.saves.map(x => ({...x, b: b.id, kind: b.kind, at: b.createdAt})));
      body = all.length ? `<p class="detail">Pick two to compare, or one to compare with the save open now. Newest first.</p>
        <ul class="rx-list" role="list">${all.slice(0, 60).map(x => { const id = x.b + '|' + x.container, on = R.vPick.includes(id);
          return `<li><div><b>${esc(x.title || x.slot)}${x.percent != null ? ` · ${esc(x.percent)}%` : ''}</b><small>${esc(x.slot)} · saved ${esc(x.savedAt ? new Date(x.savedAt).toLocaleString() : '?')} · ${x.kind === 'download' ? 'downloaded' : 'before a send'}</small></div>
          <button type="button" class="btn small${on ? ' primary' : ''}" data-ra="vpick" data-k="${esc(id)}">${on ? 'Picked' : 'Pick'}</button></li>`; }).join('')}</ul>
        <div class="row"><button type="button" class="btn small primary" data-ra="recap" ${R.vPick.length ? '' : 'disabled'}>${R.vPick.length === 2 ? 'Compare these two' : 'Compare with the save open now'}</button></div>`
        : '<p class="detail">No kept saves yet. Every Xbox download is kept on this PC.</p>';
    }
    if (Rc && Rc.error) body += note('danger', `Couldn’t compare: ${esc(Rc.error)}`);
    else if (Rc) body += `<h4>What changed</h4>${Rc.rows.length ? `<ul class="rx-list" role="list">${Rc.rows.map(r => `<li><div><b>${esc(r.label)}</b><small>${esc(money(r.from, r.kind === 'money'))} → ${esc(money(r.to, r.kind === 'money'))}</small></div>
      <span class="rx-tag ${r.change > 0 ? 'rx-ok' : 'rx-warn'}">${r.change > 0 ? '+' : '−'}${esc(money(Math.abs(r.change), r.kind === 'money'))}</span></li>`).join('')}</ul>` : '<p class="detail">Nothing changed.</p>'}`;
    const sc = R.scout;
    let sbody = `<div class="row"><button type="button" class="btn small" data-ra="scout">${ic('eye')}Scout this save</button></div>`;
    if (sc && sc.problem) sbody = `<p class="detail">Couldn’t scout (${esc(sc.problem)}).</p>`;
    else if (sc) sbody = `${sc.sections.map(x => `<details class="rx-scout"><summary><b>${esc(x.name)}</b> <small>${x.missing ? 'not in this save' : x.problem ? 'can’t read: ' + esc(x.problem) : x.leaves.length + ' values'}</small></summary>
        ${(x.leaves || []).slice(0, 120).map(l => `<div class="rx-leaf">${esc(l.label)} = ${esc(l.raw ?? ('[' + l.count + '] ' + (l.first || []).join(', ')))}${l.means ? ' (' + esc(typeof l.means === 'string' ? l.means : JSON.stringify(l.means)) + ')' : ''}</div>`).join('')}</details>`).join('')}
      <div class="row"><button type="button" class="btn small" data-ra="scout-copy">${ic('copy')}Copy the report</button></div>${R.scoutMsg ? `<p class="detail">${esc(R.scoutMsg)}</p>` : ''}`;
    return cmpHtml() + card('Save Vault', badge('read'), 'Every save you’ve downloaded is kept on this PC. Compare two to see money earned, cars gained and stats.', body)
      + card('Scout', badge('read'), 'Looks inside parts of the save no editor changes yet: heat, fences, shops, timers, weather and story outfits. Copy the report to share what’s in it.', sbody);
  }
  function diffSum(a, b) {
    const rows = [], head = ['Time played', 'Total play time', '100% completion', 'Missions passed', 'Story missions passed', 'Vehicles stolen', 'Cars stolen', 'People killed', 'Kills', 'Times wanted', 'Distance traveled'];
    if (a.total !== b.total) rows.push({kind: 'money', label: 'All money', from: a.total, to: b.total, change: (b.total || 0) - (a.total || 0)});
    for (const k of new Set([...Object.keys(a.money || {}), ...Object.keys(b.money || {})])) { const x = (a.money || {})[k] || 0, y = (b.money || {})[k] || 0; if (x !== y) rows.push({kind: 'money', label: k, from: x, to: y, change: y - x}); }
    if (a.cars != null && b.cars != null && a.cars !== b.cars) rows.push({kind: 'cars', label: 'Cars kept', from: a.cars, to: b.cars, change: b.cars - a.cars});
    const st = [];
    for (const k of new Set([...Object.keys(a.stats || {}), ...Object.keys(b.stats || {})])) { const x = (a.stats || {})[k] || 0, y = (b.stats || {})[k] || 0; if (x !== y) st.push({kind: 'stat', label: k, from: x, to: y, change: y - x}); }
    st.sort((p, q) => (!head.includes(p.label)) - (!head.includes(q.label)) || Math.abs(q.change) - Math.abs(p.change));
    return rows.concat(st.slice(0, 40));
  }
  async function recap() {
    const sum = id => { const [b, c] = id.split('|'); return get(`/api/extras/vault/summary?backup=${encodeURIComponent(b)}&container=${encodeURIComponent(c)}`); };
    try {
      const a = await sum(R.vPick[0]), b = R.vPick[1] ? await sum(R.vPick[1]) : await get('/api/extras/read?what=summary&file=' + f());
      const when = id => { const [bk, c] = id.split('|'), B = ((R.vault || {}).backups || []).find(z => z.id === bk), sv = B && B.saves.find(z => z.container === c); return (sv && sv.savedAt) || ''; };
      const [x, y] = R.vPick[1] && when(R.vPick[1]) < when(R.vPick[0]) ? [b, a] : [a, b];
      R.recap = {rows: diffSum(x, y)};
    } catch (e) { R.recap = {error: e.message}; }
    H().redraw();
  }

  // ---- Bulletproof cars (EXPERIMENTAL): two part words the game's own bulletproof standouts carry, put on a parked car
  // through the Garage's own part swap (garage.py PART SWAP, "mmSwaps"). 0xb8f23806 (bulletproof glass) is only on the
  // Devil's Rope Gauntlet, Bourbon Windsor and Emancipator Stallion; 0x814a5969 (run-flat tyres) only on the Tsunami
  // Zorrusso, Bourbon Windsor, Emancipator Stallion and Beast Chino. Both tested on other models on an Xbox and a PS5
  // (Save Garage issue #370, 12 Dec 2026). No armoured body part was found: none is offered.
  const ARMOR = [
    {id: 'glass', name: 'Bulletproof windows', why: 'Part 0xB8F23806. Bullets don’t break the glass. A window you lower can’t be raised again, as on the game’s own bulletproof cars.', w: ['b8f23806']},
    {id: 'tyres', name: 'Run-flat tires', why: 'Part 0x814A5969. Shot tires smoke but don’t go flat. Also raises the car’s Strength rating. Like the game’s own bulletproof cars, spike strips (police and military) and police gunfire can still pop them (player report).', w: ['814a5969']},
    {id: 'body', name: 'Bulletproof body', why: 'Part 0xF9951EE2 (game name cmn_body_armour_statmod_bulletproof_03). Worked on Xbox: the body stops bullets. Explosions can still destroy the car. Don’t add the body test levels below on the same car.', w: ['f9951ee2']},
    // TEST (12 Dec 2026): AlcastHQ (11 Dec) says the Emancipator Stallion's body stops bullets too (claimed). It has the
    // two parts above; these 25 are on no other standout or variant in Save Garage's data, so if it has an armoured
    // body, its part is likely among them. Off unless ticked; may also add parts you can see.
    {id: 'stallion', test: true, name: 'Test: Stallion-only parts (body armour hunt)', why: 'The 25 parts only the Emancipator Stallion has (it already shares the window and tire parts above). One guide claims its body stops bullets; if so, the part is probably here. A test: they may add visible parts or change nothing. Back up first.', w: ['1caf5f06', '270e4388', '2a22af5e', '3a5b8a74', '43e54c9b', '4739b4f0', '50f2a24c', '5acc8309', '80441f8c', '85658fbe', '8a7ea842', '922088ce', '98499a00', '9ec9d94e', 'a6ef4390', 'abc58d2a', 'bdc69bcc', 'c0ad5bb4', 'cdc3d1fe', 'cf302e6a', 'e0ce7beb', 'e0df69e6', 'ec664350', 'f07d6f7b', 'fcc656ff']},
    {id: 'tank', test: true, name: 'Test: Rhino Tank parts', why: 'The 24 parts only the Rhino Tank record has (no car or standout has them). If the tank\'s armour lives in its parts, it is here. A test: this may add odd visible parts or do nothing. Back up first.', w: ['05aad0d5', '08f13ade', '1cbe2760', '2457cc45', '315d3d76', '471dec8e', '70e70600', '7ae119c2', '7b0d3ed8', 'a933cdad', 'b6d241f0', 'bd80aa31', 'c1320e5e', 'c4432696', 'c94ce5e2', 'd1e27c1b', 'd4dc001a', 'daf2e6fb', 'db966df9', 'e4e3b01a', 'f281a5d0', 'f672466b', 'fa1bd766', 'fca5d8b6']},
    {id: 'stockade', test: true, name: 'Test: \'99 Stockade parts', why: 'The 13 parts only the armored \'99 Stockade truck has. A test: may add visible parts or do nothing. Back up first.', w: ['01c23826', '09f5dea3', '14212860', '190ee4e1', '2a662887', '5752c4f4', '730ceb83', '7456f6dd', '85423329', 'c48f90bc', 'd4f4f125', 'd541118d', 'f7d5f187']},
    {id: 'patriot', test: true, name: 'Test: \'92 Patriot parts', why: 'The 8 parts only the military \'92 Patriot has (it already has the window and tire parts above). A test: may add visible parts or do nothing. Back up first.', w: ['102c686b', '2f0a4d3b', '5f5efe78', '8ebc0cec', '9d4708d8', 'afe03950', 'cb8a9ec9', 'f1ff640c']},
    {id: 'military', test: true, name: 'Test: Brigade, Marshall and Ridgway parts', why: 'The 27 parts only these three military trucks have. A test: may add visible parts or do nothing. Back up first.', w: ['1eb7deb8', '1fba8aba', '3c0b8bc1', '47202894', '49f20aac', 'a28fc36b', 'b1fcd15f', 'cc607c55', 'fa728998', 'ff264962', '1bca6488', 'd505ecfb', '12a8124e', '16d9617d', '1ea04717', '284de88d', '2bfc9974', '2ce8712d', '35d2a0e0', '3c0fa1c2', '43e06da2', '6403b828', '76d0dfde', '7ccaf49c', 'b6db33f3', 'df4d406f', 'ea20c5fc']},
    {id: 'body1', test: true, name: 'Test: Body armour level 1', why: 'Game part name cmn_body_armour_statmod_bulletproof_01 (on the Bourbon Windsor). Turn on only ONE body armour level, on a car that never had another body test. Check the Strength rating and how many shots it takes. Back up first.', w: ['cdfb47ab']},
    {id: 'body2', test: true, name: 'Test: Body armour level 2', why: 'Game part name cmn_body_armour_statmod_bulletproof_02 (on the Emancipator Stallion). Turn on only ONE body armour level, on a car that never had another body test. Check the Strength rating and how many shots it takes. Back up first.', w: ['db37e224']}];
  // the bulletproof parts a parked car's record already has (the Garage's own read: vehicles[].mods.words), so a car
  // armoured before isn't offered again (the save would change nothing and say "Nothing to save yet")
  const armorHas = v => { const ws = new Set((v?.mods?.words || []).map(w => String(w).toLowerCase())); return ARMOR.flatMap(g => g.w).filter(w => ws.has(w)); };
  const armorWords = () => [...new Set(ARMOR.filter(g => (R.arG || ['glass', 'tyres', 'body']).includes(g.id)).flatMap(g => g.w))];
  const ARMOR_KEY = 'extrasArmor';
  function armorHtml(s) {
    const h = H(), G = h.S.garage[s.file];
    if (!G) { h.api('/api/garage?file=' + encodeURIComponent(s.file)).then(r => { h.S.garage[s.file] = r; h.redraw(); }, e => { h.S.garage[s.file] = {failed: e.code || 'request_failed'}; h.redraw(); });
      return card('Bulletproof cars', '', '', loading()); }
    if (G.failed) return card('Bulletproof cars', '', '', `<p class="detail">Couldn’t read the garage (${esc(G.failed)}).</p>`);
    const g = h.gaDraft(s.file), cars = (G.vehicles || []).filter(v => v.key && v.where === 'garage' && v.record);
    R.arG ||= ['glass', 'tyres', 'body'];
    const picked = Object.entries(g.mm || {}).filter(([, m]) => m && m[ARMOR_KEY]).map(([k]) => k);
    const row = v => { const on = picked.includes(v.key), name = v.standoutName || v.label || v.model;
      const has = armorHas(v), done = !on && armorWords().every(w => has.includes(w));
      if (done) return `<li><div><b>${esc(name)}</b><p class="detail">Plate ${esc(v.plate || '?')}</p></div>
        <span class="risk tested">${H().sign('tested')}Already bulletproof in this save</span></li>`;
      return `<li><div><b>${esc(name)}</b><p class="detail">Plate ${esc(v.plate || '?')}${(gs => gs.length ? ` · already has ${gs.join(' and ')}` : '')(ARMOR.filter(g => g.w.every(w => has.includes(w))).map(g => g.test ? 'the Stallion test parts' : g.id === 'glass' ? 'bulletproof windows' : 'run-flat tires'))}</p></div>
        <button type="button" class="btn small${on ? '' : ' primary'}" data-ra="${on ? 'ar-off' : 'ar-on'}" data-k="${esc(v.key)}" ${R.arOk ? '' : 'disabled'}>${on ? `${ic('check')}Added (undo)` : `${ic('lock')}Make bulletproof`}</button></li>`; };
    const list = cars.length ? `<ul class="rx-list" role="list">${cars.map(row).join('')}</ul>`
      : '<p class="detail">No car parked in a garage in this save. Park the car in one of your garages, save in the game, and get the save again.</p>';
    return card('Bulletproof cars', `<span class="risk caution">${H().sign('caution')}Experimental, tested on Xbox and PS5</span>`,
      'Gives a car parked in a garage bulletproof windows, run-flat tires and a bulletproof body. Explosions can still destroy it, and spike strips still pop the tires. The new way: Garage, Customize a car, Bulletproof (it also handles factory armour and cars being added). For the 25-car test, use that one.',
      `${note('danger', '<strong>Back up your save first.</strong> This adds parts by their code. It isn’t an official Save Garage option, and a wrong part can stop a car from loading. If a car looks or drives wrong, load your backup.')}
      ${toggle('rx-ar-ok', R.arOk, 'I have a backup of this save')}
      <ul class="rx-list" role="list">${ARMOR.map(g => `<li><label class="toggle"><input type="checkbox" id="rx-arg-${g.id}" ${R.arG.includes(g.id) ? 'checked' : ''}><span class="track" aria-hidden="true"></span> <b>${esc(g.name)}</b></label><p class="detail">${esc(g.why)}</p></li>`).join('')}</ul>
      ${list}
      <ol class="rx-steps"><li>Pick a car, then press Save edits to this save and send it as usual.</li><li>Load the save and take the car out of the garage.</li></ol>`);
  }

  // ---- Clock lab (EXPERIMENTAL): the Pause time of day effect without the cheat. Using a cheat turns saving off for
  // the session inside the game, so the hunt is for a clock speed or a held clock the save itself carries
  // (engine/extras_clock.py). A test is an ordinary Save data edit in the main draft; a recipe is a list of them.
  const CLOCK_SPEEDS = [[2, 'Half speed'], [10, 'Real time (1 game minute = 1 minute)'], [600, 'Almost frozen (1 game minute = 1 hour)']];
  const clockRaw = () => H().draftOf(R.file).raw;
  function clockPut(c, v, label) { clockRaw()[H().rawKey(c.section, c.path)] = {section: c.section, path: c.path, value: c.raw, newValue: v, label}; }
  const PAUSE_ID = 'd5998d92', FLAG_ID = 'ca39875f';
  const ON_TESTS = [[255, 'Test A: every bit on (255)'], [15, 'Test B: the “got it” value (15)'], [30, 'Test C: value 30'], [18, 'Test D: value 18'], [6, 'Test E: value 6']];
  const onDraft = () => ((draft().extras || {}).clock || {}).cheatStates || {};
  function onHtml() {
    const cur = onDraft()[PAUSE_ID];
    return `<ol class="rx-steps"><li>Use a spare save. Pick ONE test, then Save edits to this save and Send to Xbox.</li><li>Load it. Do not type any cheat. Watch the phone clock for 2 minutes.</li><li>Try a manual save. Then look in Progress, Cheats to see how Pause time of day is shown.</li><li>Note: clock stopped or not, save worked or not. If Test A does nothing, the others won’t either.</li></ol>
      <div class="row">${ON_TESTS.map(([v, t]) => `<button type="button" class="btn small${cur === v ? ' primary' : ''}" data-ra="on-set" data-k="${v}">${cur === v ? ic('check') : ''}${esc(t)}</button>`).join(' ')}</div>
      ${cur != null ? `<div class="row"><button type="button" class="btn small quiet" data-ra="on-undo">Take the test off</button></div><p class="detail">Added: Pause time of day state ${cur}, and cheats allowed before the ending.</p>` : ''}`;
  }
  function deepHtml() {
    const D = R.deep;
    let h = `<div class="row"><button type="button" class="btn small" data-ra="deep">${ic('eye')}Deep scan this save</button></div>`;
    if (D && D.problem) h += `<p class="detail">Couldn’t scan (${esc(D.problem)}).</p>`;
    else if (D) h += `<p class="detail">${D.sections.length} sections read. Tap Save the report as a file to keep it.</p>
      <div class="row"><button type="button" class="btn small primary" data-ra="deep-file">${ic('copy')}Save the report as a file</button> <button type="button" class="btn small" data-ra="deep-copy">${ic('copy')}Copy it instead</button></div>`;
    return h + (R.deepMsg ? `<p class="detail">${esc(R.deepMsg)}</p>` : '');
  }
  function clockHtml() {
    const C = R.clock, d = clockRaw();
    const steps = `<ol class="rx-steps"><li>Use a spare save (a fresh manual save in an empty slot).</li><li>Tap Scan the clock, then Copy the report and keep it with your test notes.</li><li>If a test shows up below, add one test only, then Save edits to this save and Send to Xbox.</li><li>Load it, open the phone clock and count: normal is 10 game minutes per real minute. Make a manual save to check saving still works.</li></ol>`;
    let body = `${steps}<div class="row"><button type="button" class="btn small primary" data-ra="clock">${ic('eye')}Scan the clock</button></div>`;
    if (C && C.problem) body += `<p class="detail">Couldn’t scan (${esc(C.problem)}).</p>`;
    else if (C) {
      const k = C.clock, M = C.cheatMarks || {}, pad = n => String(n).padStart(2, '0');
      const marks = [['Clock in this save', k ? `${pad(k.hour)}:${pad(k.minute)} · ${k.year}-${pad(k.month)}-${pad(k.day)}` : 'not read'],
        ['Money cheat mark (moneyCheated)', M.moneyCheated ?? 'not found'],
        ['Cheat lock stat (cheatsactive) listed', M.cheatsActiveStat == null ? 'not read' : M.cheatsActiveStat ? 'yes' : 'no'],
        ...(M.stats || []).map(x => [`Stat ${x.stat}${x.owner ? ' · ' + x.owner : ''}`, String(x.value)]),
        ...(M.unlocks || []).map(x => [`Cheat: ${x.name}`, x.unlocked ? 'unlocked' : 'locked']),
        ['Cheats before the ending', M.storyFlag ? (M.storyFlag.set ? 'on' : 'off') : 'not read']];
      body += `<h4>What this save says</h4><ul class="rx-list" role="list">${marks.map(m => `<li><div><b>${esc(m[0])}</b></div><span class="rx-tag">${esc(m[1])}</span></li>`).join('')}</ul>`;
      const cs = C.candidates || [];
      body += `<h4>Tests found (${cs.length})</h4>` + (cs.length ? `<ul class="rx-list" role="list">${cs.map((c, i) => {
        const on = d[H().rawKey(c.section, c.path)], num = c.kind !== 'bool' ? parseFloat(c.raw) : 0;
        const btns = on ? `<button type="button" class="btn small" data-ra="ck-off" data-i="${i}">${ic('check')}Test added: ${esc(String(on.newValue))} (undo)</button>`
          : c.kind === 'bool' ? `<button type="button" class="btn small" data-ra="ck-flip" data-i="${i}">Flip to ${c.raw === 'true' ? 'false' : 'true'}</button>`
          : c.lead === 'rate' && num > 0 ? CLOCK_SPEEDS.map(([m, t]) => `<button type="button" class="btn small" data-ra="ck-rate" data-i="${i}" data-k="${m}">${esc(t)}</button>`).join(' ') : '';
        return `<li><div><b>${esc(c.label)}</b><small>now ${esc(c.raw)} · ${esc(c.why)}</small><div class="row">${btns}</div></div>
          <span class="rx-tag ${c.lead === 'rate' ? 'rx-ok' : 'rx-warn'}">${c.lead === 'rate' ? 'Clock speed lead' : c.lead === 'hold' ? 'Held clock lead' : 'Cheat mark'}</span></li>`; }).join('')}</ul>`
        : '<p class="detail">No named lead in this save. Copy the report anyway: the full list of values is what helps find the next one.</p>');
      body += C.sections.map(x => `<details class="rx-scout"><summary><b>${esc(x.name)}</b> <small>${x.missing ? 'not in this save' : x.problem ? 'can’t read: ' + esc(x.problem) : x.leaves.length + ' values'}</small></summary>
        ${(x.leaves || []).slice(0, 160).map(l => `<div class="rx-leaf">${esc(l.label)} = ${esc(l.raw ?? ('[' + l.count + '] ' + (l.first || []).join(', ')))}</div>`).join('')}</details>`).join('');
      body += `<div class="row"><button type="button" class="btn small" data-ra="clock-copy">${ic('copy')}Copy the report</button></div>${R.clockMsg ? `<p class="detail">${esc(R.clockMsg)}</p>` : ''}`;
    }
    const rec = `<p class="detail">Paste a test recipe here. It adds the edits to this save’s draft, and the app refuses any that don’t match the save.</p>
      <textarea id="rx-recipe" rows="4" spellcheck="false" placeholder='[{"section":"765fb4e3","path":[...],"value":"6000","newValue":60000}]' style="width:100%">${esc(R.recipe)}</textarea>
      <div class="row"><button type="button" class="btn small" data-ra="recipe">${ic('plus')}Add the recipe</button></div>${R.recipeMsg ? `<p class="detail">${esc(R.recipeMsg)}</p>` : ''}`;
    return card('Clock lab', '<span class="rx-tag rx-warn">Experimental test</span>',
      'The goal: a slow or stopped clock with saving still on. The Pause time of day cheat turns saving off inside the game, so this looks for the clock’s speed or hold in the save itself. Nothing is proven yet: the scan is what tells us.', body)
      + card('Cheat already on', '<span class="rx-tag rx-warn">Experimental test</span>',
        'Typing a cheat is what turns saving off. This marks Pause time of day as already on inside the save, so the game may start with a stopped clock and never raise the flag. No save has ever shown a cheat that is on, so nobody knows what the game does with it.', onHtml())
      + card('Deep scan', badge('read'), 'Reads the shape of the whole save: every section, every key and the small tables. It helps hunt for a clock hold the six clock sections don’t show.', deepHtml())
      + card('Test recipe', badge('exp'), '', rec);
  }

  // ---- Tough lab (EXPERIMENTAL): health, health bar and vest armour past Save Garage's limits (engine/extras_tough.py).
  // God mode is in the game's code; this tests how far the saved values go. One step at a time, on a spare save.
  const BOTH = v => ({lucia: v, jason: v});
  const TOUGH = [
    {g: 'Armor', list: [
      {id: 'W', name: 'Load with the vest on', why: 'The game takes the vest off in most of its own saves, so a reload comes back without it (the armor number is kept). This puts it on in the save. It stays added with whichever step you pick (every A step adds it too).', e: {}},
      {id: 'A1', name: 'A1: vest 300', why: 'Double the normal 150. Bullets and explosions hit armor before health, until it breaks.', e: {vest: BOTH(300)}, vest: true},
      {id: 'A2', name: 'A2: vest 5,000', why: 'Only if A1 stayed at 300 after a game save.', e: {vest: BOTH(5000)}, vest: true},
      {id: 'A3', name: 'A3: vest 100,000', why: 'Only if A2 stayed.', e: {vest: BOTH(100000)}, vest: true},
      {id: 'A4', name: 'A4: armor on all 6 body parts, 5,000 each', why: 'The save keeps armor for 6 body parts, the game only uses 1. This fills all 6 (head, arms, legs too).', e: {allParts: BOTH(5000)}}]},
    {g: 'Health', list: [
      {id: 'B1', name: 'B1: bar 130, the game’s way', why: 'The UFO, Satan and Experimental Drug rewards raise the bar past 100 like this. Safest health step.', e: {bar: BOTH(130)}},
      {id: 'B2', name: 'B2: bar 250, the game’s way', why: 'Only if B1 stayed.', e: {bar: BOTH(250)}},
      {id: 'B3', name: 'B3: bar 1,000, the game’s way', why: 'Only if B2 stayed.', e: {bar: BOTH(1000)}},
      {id: 'B4', name: 'B4: health 200, max 200', why: 'The character you saved as. Bar left alone.', e: {health: 200, maxHealth: 200}},
      {id: 'B5', name: 'B5: health 1,000, max 1,000', why: 'Only if B4 stayed.', e: {health: 1000, maxHealth: 1000}},
      {id: 'B6', name: 'B6: health 100,000, max 100,000', why: 'Only if B5 stayed.', e: {health: 100000, maxHealth: 100000}}]},
    {g: 'Health combo: bar and health together (idea: full health = bar x 2, max left at 100)', list: [
      {id: 'C1', name: 'C1: bar 125 + health 250', why: 'The game itself writes health up to 250 with max 100. If full health is the bar times two, this makes 250 the normal full bar. Stats rows stay at 100.', e: {bar: BOTH(125), health: 250}},
      {id: 'C2', name: 'C2: bar 250 + health 500', why: 'Only if C1 stayed.', e: {bar: BOTH(250), health: 500}},
      {id: 'C3', name: 'C3: bar 500 + health 1,000', why: 'Only if C2 stayed.', e: {bar: BOTH(500), health: 1000}},
      {id: 'C4', name: 'C4: bar 1,000 + health 2,000', why: 'Only if C3 stayed.', e: {bar: BOTH(1000), health: 2000}}]},
    {g: 'Health component: a switch in the save next to your health. I recovered its real name: bHasHealthComponent. It is on in every save. Never tested. Spare save only, it could fail to load', list: [
      {id: 'Z1', name: 'Z1: health component off', why: 'If the game obeys it, your character has no health to lose. It could also do nothing, or the game could refuse the save.', e: {healthComponent: false}},
      {id: 'Z3', name: 'Z3: health component off + health 173', why: 'Tells us what the switch does. If you load in at 173 the game still reads health; if you load in full, the switch made it skip the saved health.', e: {healthComponent: false, health: 173}},
      {id: 'Z2', name: 'Z2: health component off + health 250', why: 'Same switch with buffed health, in case the game reads health first.', e: {healthComponent: false, health: 250}}]},
    {g: 'Hidden numbers: the game has stats named DamageTaken, WellFed and HealthReserves, and three saved numbers nobody has named (1, 2 and 0 in your save). Guesses, spare save only', list: [
      {id: 'X1', name: 'X1: the hidden 2 set to 6', why: 'Full health is the bar times 2, and this number is 2 for both characters. If it is that multiplier, health would be 3 times bigger.', e: {attrs: BOTH({34: 6})}},
      {id: 'X2', name: 'X2: the hidden 2 set to 50', why: 'Only if X1 gave more health.', e: {attrs: BOTH({34: 50})}},
      {id: 'Y1', name: 'Y1: the hidden 2 set to 1', why: 'The same idea backwards. If your health is cut in half, that number is the multiplier, even if the game limits how high it can go.', e: {attrs: BOTH({34: 1})}},
      {id: 'Y2', name: 'Y2: the hidden 0 set to 1, nothing else', why: 'The well fed mark on its own, to tell it apart from the heal limit.', e: {attrs: BOTH({36: 1})}},
      {id: 'X3', name: 'X3: the hidden 1 set to 0', why: 'If it is the damage you take (1 = normal), 0 could mean none. Long shot: a PS5 tester changed this slot and the game wrote it back.', e: {attrs: BOTH({28: 0})}},
      {id: 'X4', name: 'X4: the hidden 0 set to 1, heal limit 100', why: 'If the 0 is the well fed mark, this may bring back the food buff: health refills all the way, not just to the white line.', e: {attrs: BOTH({36: 1, 24: 100})}},
      {id: 'X5', name: 'X5: X4 plus health 250', why: 'The whole buffed state as I think the game saves it.', e: {attrs: BOTH({36: 1, 24: 100}), health: 250}}]},
    {g: 'Buffed health: the game itself saves health above the bar (food with an orange heart does it). Max health and the bar stay as they are. Not proven', list: [
      {id: 'H0', name: 'H0: health 173', why: 'An odd number on purpose. If you load in at full health, the game rebuilds health on load and no health edit can work.', e: {health: 173}},
      {id: 'H4', name: 'H4: health 240', why: 'The exact number the game itself saved after an apple (full 190 + 50). 250 was cut back to normal, maybe because it is over this limit. Is the bar longer after loading?', e: {health: 240}},
      {id: 'H5', name: 'H5: health 230', why: 'Just under the food buff limit, in case 240 itself is refused.', e: {health: 230}},
      {id: 'H1', name: 'H1: health 250', why: 'The most the game has written in a real save. Look at the health bar right after loading: is it longer or a different color?', e: {health: 250}},
      {id: 'H2', name: 'H2: health 1,000', why: 'Only matters if H1 showed extra health.', e: {health: 1000}},
      {id: 'H3', name: 'H3: health 100,000', why: 'If the game does not cut it, you would be very hard to kill until you die or reload.', e: {health: 100000}}]},
    {g: 'Edge numbers: values the game never writes, to see how it handles them. May kill you on load or fail to load. Spare saves only. Not proven', list: [
      {id: 'N1', name: 'N1: health 0', why: 'Do you load in dead, at full health, or alive with an empty bar? If alive, see if damage still kills you.', e: {health: 0}},
      {id: 'N2', name: 'N2: health -1', why: 'Below zero. Some games only check for exactly zero.', e: {health: -1}},
      {id: 'N3', name: 'N3: health -100,000', why: 'Far below zero, in case the game wraps the number around.', e: {health: -100000}},
      {id: 'N4', name: 'N4: health too big to hold', why: 'A number bigger than the game can store, which can turn into endless health in some games. 250 was cut to full, this may be too.', e: {health: 1e39}},
      {id: 'N5', name: 'N5: max health 0', why: 'The other health number, never changed until now. Health itself is left alone.', e: {maxHealth: 0}}]},
    {g: 'Player switches: a number in the save called PlayerFlags that is always 0. In older games of this series it held switches like never tired, fast reload and fireproof. Not proven here. Spare saves only', list: [
      {id: 'P1', name: 'P1: player switches 1 to 3 on', why: 'The three switches older games kept there. Check: can you sprint without tiring, and does fire hurt you?', e: {simple: {PlayerFlags: 7}}},
      {id: 'P2', name: 'P2: first 8 switches on', why: 'Wider net. Look for anything different: stamina, reload speed, fire, damage.', e: {simple: {PlayerFlags: 255}}},
      {id: 'P3', name: 'P3: every switch on', why: 'All 31 at once. If anything at all changes, we then find which one. Most likely to misbehave.', e: {simple: {PlayerFlags: 2147483647}}},
      {id: 'P4', name: 'P4: the unnamed number set to 1', why: 'A second number next to it that is always 0 and has no known name.', e: {simple: {unknown_ab38329c: 1}}}]},
    {g: 'Armor stacking: the save keeps 6 armor slots and the game uses 1. Each stays at or under the normal 150. Put the vest on in the game before you make the save. Not proven', list: [
      {id: 'S1', name: 'S1: all 6 armor slots at 150', why: 'The game cut one vest from 300 to 150. This keeps every slot at 150, six of them. Count the hits you take before health drops.', e: {allParts: BOTH(150)}},
      {id: 'S2', name: 'S2: all 6 armor slots at 100', why: 'Same idea, under the limit.', e: {allParts: BOTH(100)}},
      {id: 'S3', name: 'S3: normal vest, unknown switch on', why: 'Each armor slot has a switch that is always off in real saves. Nobody knows what it does. Spare save only.', e: {partFlag: BOTH([1])}},
      {id: 'S4', name: 'S4: all 6 at 150, all switches on', why: 'S1 and S3 together. Spare save only.', e: {allParts: BOTH(150), partFlag: BOTH([0, 1, 2, 3, 4, 5])}}]},
    {g: 'Regeneration: slot 24, which another project names health regeneration (Save Garage calls it the Special meter). Not proven', list: [
      {id: 'R1', name: 'R1: heal limit 100', why: 'Normal is 50: health refills on its own only to the white line. 100 is what the game writes while a food buff is on. On Xbox the game set it back to 50. Same edit as World > Special meter > Fill.', e: {attrs: BOTH({24: 100})}},
      {id: 'R2', name: 'R2: regeneration 0', why: 'The proof test. If health stops coming back at all, this number really is regeneration.', e: {attrs: BOTH({24: 0})}},
      {id: 'R3', name: 'R3: regeneration 250', why: 'Only if R1 or R2 changed something. Tests faster healing.', e: {attrs: BOTH({24: 250})}},
      {id: 'R4', name: 'R4: regeneration 1,000', why: 'Only if R3 stayed.', e: {attrs: BOTH({24: 1000})}},
      {id: 'R5', name: 'R5: hunger, tiredness, overfed, sickness at 0', why: 'Slots 9, 10, 15, 16, if those names are right. Normal is 50, 50, 50, 0, so 0 may not be better. A guess.', e: {attrs: BOTH({9: 0, 10: 0, 15: 0, 16: 0})}},
      {id: 'R6', name: 'R6: R1 and R5 together', why: 'Compare with R5 alone.', e: {attrs: BOTH({9: 0, 10: 0, 15: 0, 16: 0, 24: 100})}}]}];
  const TOUGH_ALL = TOUGH.flatMap(x => x.list);
  const PACK_ORDER = ['H4', 'H5', 'P1', 'P3', 'N1', 'N2', 'N4', 'P2', 'P4', 'N3', 'N5', 'S1', 'X1', 'Z2', 'Y2'];   // the first five with the control answer the health component question    // with the control: 14, the most a pack holds
  const tDraft = () => (draft().extras || {}).tough;
  function toughHtml() {
    const T = need('tough', '/api/extras/read?what=tough&file=' + f());
    if (T === undefined) return card('Tough lab', '', '', loading());
    if (!T || T.problem) return card('Tough lab', '', '', note('', `Can’t read health in this save${T && T.problem ? ` (${esc(T.problem)})` : ''}.`));
    const d = tDraft() || {}, n = v => v == null ? '?' : nf.format(Math.round(v)), W = w => w === 'jason' ? 'Jason' : 'Lucia';
    const cap = w => (T.capacity || {})[w], vest = w => (T.vest || {})[w], parts = w => (T.parts || {})[w] || [];
    const E = T.effects, eff = !E ? 'not in this save' : E.count == null ? 'can’t read the list (Copy the report and send it)' : E.count ? `${E.count} running. Copy the report and send it!` : 'none running';
    const rows = [['Health now (the character you saved as)', `${n(T.health)} of max ${n(T.maxHealth)}`],
      ...['lucia', 'jason'].map(w => [`${W(w)}’s health bar`, cap(w) ? `${n(cap(w).value)}${new Set(cap(w).copies).size > 1 ? ` (copies: ${cap(w).copies.join(', ')})` : ''}` : 'not read']),
      ...['lucia', 'jason'].map(w => [`${W(w)}’s armor`, vest(w) ? `vest ${vest(w).max > 0 ? `${n(vest(w).armour)} of ${n(vest(w).max)}` : 'not owned yet'} · ${parts(w).filter(x => x.max > 0).length} of ${parts(w).length || 6} body parts have armor` : 'not read']),
      ...['lucia', 'jason'].filter(w => (T.wear || {})[w]).map(w => [`${W(w)}’s vest right now`, {worn: 'worn', stored: 'owned, taken off', can_add: 'owned, not on', no_vest: 'not owned', bare: 'not owned', unknown: 'can’t tell'}[T.wear[w].state] || T.wear[w].state]),
      ['Running effects (Adrenaline, food buffs)', eff]];
    const cur = JSON.stringify(Object.fromEntries(Object.entries(d).filter(([k]) => k !== 'experimental' && k !== 'wearVest')));
    // a step's edit as the Add button writes it: a vest step only names the characters who own a vest
    const asPut = x => { const e = JSON.parse(JSON.stringify(x.e)); if (e.vest) for (const w of Object.keys(e.vest)) if (!(((T.vest || {})[w] || {}).max > 0)) delete e.vest[w]; return JSON.stringify(e); };
    const picked = tDraft() && cur !== '{}' ? TOUGH_ALL.find(x => x.id !== 'W' && (JSON.stringify(x.e) === cur || asPut(x) === cur)) : null;
    const stable = o => JSON.stringify(o, (key, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(q => [q, v[q]])) : v);
    const kept = stable(tDraft() || null) === stable(((H().slotOf(R.file) || {}).applied || {}).extras?.tough || null);   // already saved on this computer
    const canWear = ['lucia', 'jason'].some(w => ((T.wear || {})[w] || {}).canWear && T.wear[w].state !== 'worn');
    const anyVest = ['lucia', 'jason'].some(w => vest(w) && vest(w).max > 0);
    const body = `${note('danger', '<strong>Use a spare manual save, one step per save.</strong> Nobody has tried these yet. The game may set a value back, or a bad value could stop the save loading. Keep your backup.')}
      <ul class="rx-list" role="list">${rows.map(([a, b]) => `<li><div><b>${esc(a)}</b><p class="detail">${esc(b)}</p></div></li>`).join('')}</ul>
      ${(T.problems || []).length ? note('', esc(T.problems.join('; '))) : ''}
      ${TOUGH.map(grp => `<h4>${esc(grp.g)}</h4><ul class="rx-list" role="list">${grp.list.map(x => { const on = x.id === 'W' ? !!d.wearVest : picked && picked.id === x.id, dis = (x.vest && !anyVest) || (x.id === 'W' && !canWear);
        return `<li><div><b>${esc(x.name)}</b>${on ? ` <span class="rx-tag rx-ok">${kept ? 'Saved on this computer. Ready to send to Xbox' : 'Added, not saved yet'}</span>` : ''}<p class="detail">${esc(dis ? (x.id === 'W' ? 'The vest is already on, or not in your wardrobe.' : 'Buy the Body Armor vest in the game first.') : x.why)}</p></div>
        <button type="button" class="btn small${on ? '' : ' primary'}" data-ra="${on ? 'tg-off' : 'tg-on'}" data-k="${x.id}" ${dis ? 'disabled' : ''}>${on ? `${ic('check')}Added (undo)` : 'Add'}</button></li>`; }).join('')}</ul>`).join('')}
      ${window.SGExtrasFast ? `<h4>All the open tests as one pack</h4>` : ''}
      ${window.SGExtrasFast ? `<p class="detail">Adds a control and then ${PACK_ORDER.join(', ')} to the test pack in Fast tests, each as its own clean test, into as many spare manual saves as you have. Put the vest on in the game before you make the save you test from.</p>` : ''}
      ${window.SGExtrasFast ? `<div class="row"><button type="button" class="btn primary" data-ra="tg-pack">Build the test pack (${PACK_ORDER.length + 1} tests)</button></div>` : ''}
      <h4>Adrenaline check (no edit)</h4>
      <p class="detail">Adrenaline cuts all damage, but only for a short time. If the save keeps its timer, it could be made to last. In free roam, take Adrenaline, then make a manual save in the next 10 seconds while the screen is yellow. Get your saves and open this tab: look at Running effects, and Copy the report.</p>
      <ol class="rx-steps"><li>Add one step. Don’t change health or armor on the World tab in the same save. Save edits to this save, then Send to Xbox.</li>
        <li>Load the save. Play 2 minutes: get 1 star and let a cop shoot you. Count the shots it takes to go down, and compare with your normal save.</li>
        <li>Heal fully, make a manual save, get your saves again and open this tab. The numbers here are the real result: did they stay?</li></ol>
      <div class="row"><button type="button" class="btn small" data-ra="tg-copy">${ic('copy')}Copy the report</button></div>${R.tMsg ? `<p class="detail">${esc(R.tMsg)}</p>` : ''}`;
    return card('Tough lab', badge('exp'), 'The goal: Jason and Lucia almost impossible to kill. Real god mode is in the game’s code, so this tests armor, health and Adrenaline numbers the save does keep.', body);
  }
  // ---- Pickup tail light tint (EXPERIMENTAL TEST): the game's tail light tint slot (light_tint_rear) has 14 words, the
  // same on every model (garagemods LISTS). Save Garage offers it only on models its data or a save showed one on, and
  // no pickup was among them, but a player found a Caracara 4x4 with tinted tail lights in Port Gellhorn (13 Dec 2026).
  // This puts one tint word on a pickup parked in a garage, through the Garage's own part swap (as Bulletproof cars),
  // and takes out any other rear tint word the car has, so it holds one, as every game-written car does.
  const TINTS = [['46439b70', 'Black 10%'], ['24de9186', 'Black 30%'], ['174ff8a9', 'Black 50%'], ['758f0146', 'Black 70%'], ['ee04746f', 'Black 90%'],
    ['6d956233', 'Red'], ['33003d0a', 'Blue'], ['9ee476b4', 'Green'], ['c92ebbd3', 'Yellow'], ['3da95474', 'Orange'], ['85d43c26', 'Pink'],
    ['50bee929', 'Purple'], ['aced1616', 'Cyan'], ['ef849027', 'None']];
  const TINT_W = TINTS.map(t => t[0]);
  // the pickups (class Pickups in Save Garage's model table)
  const PICKUPS = new Set(['fefd644f', '17b17bf8', '50a8bee2', 'ab092c04', '3fc5d440', 'f3a5f200', '28b67aca', '4e393796', '39dd8bb8', 'a4a4e453', 'ddc0337e', '8ef5e388']);
  // pickups the game's data shows no rear tint slot on ('86 Rancher, '84 Rebel, '70 Reclaimer, Sandking XT, '81 Walton). A
  // tail tint word did nothing on a Sandking XT (Xbox, 13 Dec 2026). They do have the rear indicator tint slot
  // (indicator_tint_rear, d3e631b2, 14 options), so on these the card puts that slot's word for the same colour. The
  // rear tint words are the hashes of light_tint_rear_<colour>_01, _black_<n> and _none; the indicator words below are
  // the same names with indicator_tint_rear: worked out, never seen in a save.
  const PICKUPS_NOSLOT = new Set(['52db01e0', 'b802dd46', 'b9ab1496', '5255a737', '62d848c4']);
  const IND_W = ['6f0c1df1', '5bac716a', '68260ba5', 'abef5466', 'd191a1ee', 'c3b5e57d', '9eb4c60d', '4d64a41c', '9ece0de0', 'ad04da35', '990dafd3', '0efa82fc', '59803541', '6ddd22dd'];
  // indicator_tint_front_<same names>; black_70 of both families is seen on a real game build, the rest follow the name
  const IND_F = ['8e58abd0', '7231f5b3', '4da807bc', '7023e483', '8e3122cd', 'a541695b', '6b67bfce', '587d2bd8', '8e3a7586', 'fd418471', '619d791b', '6ca41845', '9be0fd10', '606434c7'];
  // the other truck beds of the '70 Reclaimer (its truckbed options less the stock bed; the Sandking XT has only the stock bed): their lamps may take a tint the stock bed's don't
  const BEDS = {b9ab1496: ['2d6401b4', '88e8935b', 'ae5f85c2', 'f1717a7c'],            // '70 Reclaimer: its other truck beds
    '5255a737': ['9ddf1f73', 'b2494847', 'c81273d9']};                                    // Sandking XT: its three off-road rear bumpers (they may carry lamps of their own)
  const HUNT_NAME = {b9ab1496: 'Bed', '5255a737': 'Bumper'};
  const ALL_BEDS = new Set(['6194aa05', '324ec854', '47b8f328', '7f2b92ac', 'a695e79f', ...Object.values(BEDS).flat()]);
  // light_tint_front_<same names> (13 of them are Save Garage's own headlight tint words)
  const FRONT_W = ['60c13f50', '808b0177', '4c177b88', 'b576d0dd', '094b7189', '701cdf46', '7cbe8f76', 'cdd1ee8d', '87781935', 'bc710f8a', '8019a39f', 'f1a7326b', '1696f267', '23ec9125'];
  // spec test (engine/extras_spec.py): the sister model whose base spec has a tail light tint slot
  const SPEC_OF = {'5255a737': 'sandking_4dr'};
  const specDraft = k => ((draft().extras || {}).spec || {}).cars?.[k];
  const noSlot = v => PICKUPS_NOSLOT.has(String(v?.model || '').toLowerCase());
  const wordFor = (v, w) => noSlot(v) ? IND_W[TINT_W.indexOf(w)] : w;
  const TINT_KEY = 'extrasTint';
  const tintHas = v => (v?.mods?.words || []).map(w => String(w).toLowerCase()).filter(w => TINT_W.includes(w) || IND_W.includes(w) || IND_F.includes(w));
  const frontHas = v => noSlot(v) ? (v?.mods?.words || []).map(w => String(w).toLowerCase()).filter(w => FRONT_W.includes(w)) : [];
  const tintName = w => FRONT_W.includes(w) ? TINTS[FRONT_W.indexOf(w)][1] + ' (headlights)' : IND_F.includes(w) ? TINTS[IND_F.indexOf(w)][1] + ' (front indicator)' : IND_W.includes(w) ? TINTS[IND_W.indexOf(w)][1] + ' (rear indicator)' : (TINTS.find(t => t[0] === w) || [, w])[1];
  function tintHtml(s) {
    const h = H(), G = h.S.garage[s.file];
    if (!G) { h.api('/api/garage?file=' + encodeURIComponent(s.file)).then(r => { h.S.garage[s.file] = r; h.redraw(); }, e => { h.S.garage[s.file] = {failed: e.code || 'request_failed'}; h.redraw(); });
      return card('Pickup tail lights', '', '', loading()); }
    if (G.failed) return card('Pickup tail lights', '', '', `<p class="detail">Couldn’t read the garage (${esc(G.failed)}).</p>`);
    const g = h.gaDraft(s.file), cars = (G.vehicles || []).filter(v => v.key && v.where === 'garage' && v.record && (PICKUPS.has(String(v.model || '').toLowerCase()) || PICKUPS_NOSLOT.has(String(v.model || '').toLowerCase())));
    R.tw ||= 'aced1616';
    const row = v => { const m = (g.mm || {})[v.key]?.[TINT_KEY], name = v.standoutName || v.label || v.model, has = tintHas(v);
      return `<li><div><b>${esc(name)}</b>${noSlot(v) ? ' <span class="risk caution">No tail tint part on this truck: puts the tint on every lamp, front and back (test)</span>' : ''}<p class="detail">Plate ${esc(v.plate || '?')} · tail lights now: ${esc(has.length ? has.map(tintName).join(', ') : 'no tint')}${m ? ` · will be ${esc(m.put.map(tintName).join(', '))}` : ''}</p>${SPEC_OF[String(v.model || '').toLowerCase()] ? `<p><button type="button" class="btn small" data-ra="tn-spec" data-k="${esc(v.key)}" data-v="own" ${R.tnOk ? '' : 'disabled'}>Undo the spec test (it crashed the game on Xbox)</button></p>` : ''}${window.SGExtrasFast && BEDS[String(v.model || '').toLowerCase()] ? `<p><button type="button" class="btn small primary" data-ra="tn-hunt" data-k="${esc(v.key)}" ${R.tnOk ? '' : 'disabled'}>${HUNT_NAME[String(v.model).toLowerCase()]} test pack (${BEDS[String(v.model).toLowerCase()].length} tests)</button></p>` : ''}</div>
        <button type="button" class="btn small${m ? '' : ' primary'}" data-ra="${m ? 'tn-off' : 'tn-on'}" data-k="${esc(v.key)}" ${R.tnOk ? '' : 'disabled'}>${m ? `${ic('check')}Added (undo)` : `${ic('car')}Tint tail lights`}</button></li>`; };
    const list = cars.length ? `<ul class="rx-list" role="list">${cars.map(row).join('')}</ul>`
      : '<p class="detail">No pickup parked in a garage in this save. Park one (a Caracara 4x4, Bison, Sandking and so on) in one of your garages, save in the game, and get the save again.</p>';
    return card('Pickup tail lights', `<span class="risk tested">${H().sign('tested')}Worked on Xbox: Caracara 4x4, Cyan</span>`,
      'Puts a tail light tint on a pickup. The game uses the same 14 tints on every car, and a Caracara 4x4 with tinted tail lights was found in Port Gellhorn, but the Garage page doesn’t offer it on pickups yet. This is a test: the lights may change, or nothing may happen.',
      `${note('danger', '<strong>Back up your save first.</strong> This adds a part by its code. If the car looks wrong or won’t load, load your backup.')}
      ${toggle('rx-tn-ok', R.tnOk, 'I have a backup of this save')}
      <label class="detail" for="rx-tn-w">Tint</label> <select id="rx-tn-w">${TINTS.map(([w, n]) => `<option value="${w}" ${R.tw === w ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
      ${list}
      <ol class="rx-steps"><li>Pick a bright tint (Cyan is easiest to see) and a pickup.</li><li>Press Save edits to this save and send it as usual.</li><li>Load the save, take the pickup out and look at the tail lights with the lights on, at night.</li><li>Make a manual save, get your saves again and open this card. If “tail lights now” lost the tint, the game took it off.</li><li>Check the result: tinted, no change, or the car won’t load.</li></ol>`);
  }
  // ---- Standout spawns (extras_standouts.py, EXPERIMENTAL, not tested on a console). Save Garage 1.62.0 adds standouts
  // only as owned cars and hasn't found where the game marks one taken. Hideout cars: the gang hideout item slot's
  // taken flag back to false. Just parked: VehicleBitSets 32 -> 0x2000, the way the game parks a car it doesn't own.
  const soDraft = () => { const d = draft(); return ((d.extras ||= {}).standouts ||= {experimental: true}); };
  const soHas = (k, v) => ((((draft().extras || {}).standouts || {})[k]) || []).some(x => JSON.stringify(x) === JSON.stringify(v));
  function standoutsHtml() {
    const c = need('so', '/api/extras/read?what=standouts&file=' + f());
    if (c === undefined) return loading();
    if (!c || c.problem) return note('', `Can’t read this save${c && c.problem ? ` (${esc(c.problem)})` : ''}.`);
    const hide = (c.hideout || {}).cars || [], cars = c.cars || [];
    const hrow = x => { const v = {owner: x.owner, slot: x.slot}, on = soHas('hideout', v);
      return `<li><div><b>${esc(x.place)}</b><small>${esc(x.item)}${x.gang ? ' · ' + esc(x.gang) : ''} · ${x.taken ? 'taken' : 'still there'}${x.cleared ? ' · hideout cleared' : ''}${x.recovering ? ' · restocking' : ''}</small></div>
        ${x.taken ? `<button type="button" class="btn small${on ? '' : ' primary'}" data-ra="${on ? 'so-hide-off' : 'so-hide'}" data-k="${esc(JSON.stringify(v))}" ${R.soOk || on ? '' : 'disabled'}>${on ? `${ic('check')}Put back (undo)` : 'Put it back'}</button>` : '<span class="rx-tag rx-ok">Waiting there</span>'}</li>`; };
    const crow = x => { const jp = soHas('justParked', x.key), ow = soHas('owned', x.key);
      const btn = x.justParked ? `<button type="button" class="btn small${ow ? '' : ' primary'}" data-ra="${ow ? 'so-own-off' : 'so-own'}" data-k="${esc(x.key)}" ${R.soOk || ow ? '' : 'disabled'}>${ow ? `${ic('check')}Owned again (undo)` : 'Make it owned again'}</button>`
        : x.canJustPark ? `<button type="button" class="btn small${jp ? '' : ' primary'}" data-ra="${jp ? 'so-park-off' : 'so-park'}" data-k="${esc(x.key)}" ${R.soOk || jp ? '' : 'disabled'}>${jp ? `${ic('check')}Just parked (undo)` : 'Make it just parked'}</button>`
        : `<span class="rx-tag rx-warn">${x.parked ? 'Can’t change this one' : 'Not in a garage spot'}</span>`;
      return `<li><div><b>${esc(x.standout || x.model)}</b><small>${x.justParked ? 'Just parked, not owned' : 'Owned'}${x.parked ? ' · garage spot ' + x.spot : ''} · ${esc(x.owner)}</small></div>${btn}</li>`; };
    return card('Before you test', '', '', `${toggle('rx-so-ok', R.soOk, 'I made a copy first (this is untested)')}
        <ol class="rx-steps"><li>Use a fresh manual save, not your main one.</li><li>Tick the box, pick one change below, then Save edits to this save and Send to Xbox.</li><li>Load it. For a hideout car, wait for the hideout to restock and go look. For just parked, take the car out and try to sell it.</li><li>Tell me what happened.</li></ol>`)
      + card('Hideout cars', badge('exp'), 'Gang hideout cars you took. Put it back clears the “taken” mark so the hideout may give the car again when it restocks. Your money, stats and hideout progress stay.',
        `${(c.hideout || {}).problem ? note('', `Can’t read the hideouts (${esc(c.hideout.problem)}).`) : ''}
        <ul class="rx-list" role="list">${hide.map(hrow).join('') || '<li><p class="detail">No hideout cars seen in this save yet.</p></li>'}</ul>`)
      + card('Just parked (not owned)', badge('exp'), 'Standouts in your garages. Just parked stores the car the way the game keeps a car you parked without registering it. The idea: take it out and sell it again.',
        `${c.carsProblem ? note('', `Can’t read the garage (${esc(c.carsProblem)}).`) : ''}
        <ul class="rx-list" role="list">${cars.map(crow).join('') || '<li><p class="detail">No standout in a garage in this save. Add one in Garage, Standout vehicles first.</p></li>'}</ul>`)
      + card('Street standouts', '', 'Where the game marks a street standout as taken isn’t known yet. Use Compare two saves (Compare, Vault and Scout) with a save from before and after you take one, and send the file.', `<div class="row"><button type="button" class="btn small" data-ra="sub" data-k="vault">${ic('data')}Open Compare two saves</button></div>`);
  }

  function panel(s) {
    if (R.file !== s.file) { R.file = s.file; R.data = {}; R.gsOk = false; R.cdOk = false; R.recap = null; R.scout = null; R.clock = null; R.clockMsg = ''; R.recipeMsg = ''; R.deep = null; R.deepMsg = ''; R.vPick = []; R.arOk = false; R.tMsg = ''; R.tnOk = false; R.soOk = false; }
    const body = {looks: () => looksHtml(s), encounters: encountersHtml, check: () => checkHtml(s), vault: vaultHtml, armor: () => armorHtml(s), tint: () => tintHtml(s), clock: () => clockHtml(s), tough: toughHtml, standouts: standoutsHtml}[R.sub] || (() => '');
    return `<div class="rx"><div class="section-head"><h2>Extras</h2></div>
      <p class="detail">Extra tools in this unofficial version. Changes here join your other edits: press Save edits to this save, then send as usual.</p>
      <div class="row rx-subs" role="group" aria-label="Extras">${SUBS.map(([id, name, icon]) => `<button type="button" class="chip-btn" data-ra="sub" data-k="${id}" aria-pressed="${R.sub === id}">${ic(icon)}<span>${name}</span></button>`).join('')}</div>
      ${body()}</div>`;
  }

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-ra]');
    if (!b || !H()) return;
    const a = b.dataset.ra, k = b.dataset.k;
    if (a === 'sub') { R.sub = k; H().redraw(); return; }
    if (a === 'ar-on' || a === 'ar-off') { if (a === 'ar-on' && !R.arOk) return; const g = H().gaDraft(R.file); const m = (g.mm[k] ||= {});
      if (a === 'ar-on') { const v = (H().S.garage[R.file]?.vehicles || []).find(x => x.key === k), has = armorHas(v), w = armorWords().filter(x => !has.includes(x));
        if (!w.length) { if (!Object.keys(m).length) delete g.mm[k]; H().toast('That car already has these parts.'); H().redraw(); return; } m[ARMOR_KEY] = {put: w}; } else { delete m[ARMOR_KEY]; if (!Object.keys(m).length) delete g.mm[k]; }
      changed(a === 'ar-on' ? 'Bulletproof parts added.' : 'Bulletproof parts taken off.'); return; }
    if (a === 'tn-spec') { if (!R.tnOk) return;
      const d = draft(), v = (H().S.garage[R.file]?.vehicles || []).find(x => x.key === k), to = b.dataset.v;
      const sp = ((d.extras ||= {}).spec ||= {experimental: true, cars: {}});
      if (to !== 'own') return; sp.cars[k] = '';
      if (!Object.keys(sp.cars).length) delete d.extras.spec;
      changed(to === 'on' ? 'Spec test added. Also add the tint, then send.' : to === 'own' ? 'Its own list will be put back.' : 'Spec test taken off.'); return; }
    if (a === 'tn-hunt') { if (!R.tnOk || !window.SGExtrasFast?.addAuto) return;
      // one test per other truck bed, each with the chosen tint on the tail, rear indicator and front indicator lamps
      const s = H().slotOf(R.file), g = H().gaDraft(R.file), v = (H().S.garage[R.file]?.vehicles || []).find(x => x.key === k), beds = BEDS[String(v?.model || '').toLowerCase()];
      if (!s || !beds) return;
      const i = TINT_W.indexOf(R.tw), words = (v.mods?.words || []).map(w => String(w).toLowerCase()), was = g.mm[k]?.[TINT_KEY];
      const tints = [R.tw, IND_W[i], IND_F[i]], m = (g.mm[k] ||= {}), hn = HUNT_NAME[String(v.model).toLowerCase()];
      let n = 0;
      for (const [j, bed] of beds.entries()) { const put = [...tints, bed];
        m[TINT_KEY] = {put: put.filter(x => !words.includes(x)), drop: [...tintHas(v), ...words.filter(w => ALL_BEDS.has(w))].filter(x => !put.includes(x))};
        if (!window.SGExtrasFast.addAuto(s, `${hn} ${j + 1} ${TINTS[i][1]}`, H().draftList(H().draftOf(R.file)))) break; n++; }
      if (was) m[TINT_KEY] = was; else { delete m[TINT_KEY]; if (!Object.keys(m).length) delete g.mm[k]; }
      H().toast(n === beds.length ? `${n} tests added. Open Fast tests to send the pack.` : `Only ${n} of ${beds.length} added: not enough spare manual saves.`, n ? 'info' : 'error'); H().redraw(); return; }
    if (a === 'tn-on' || a === 'tn-off') { if (a === 'tn-on' && !R.tnOk) return; const g = H().gaDraft(R.file); const m = (g.mm[k] ||= {});
      if (a === 'tn-on') { const v = (H().S.garage[R.file]?.vehicles || []).find(x => x.key === k), has = tintHas(v);
        const w = wordFor(v, R.tw), ti = TINT_W.indexOf(R.tw), put = noSlot(v) ? [w, IND_F[ti], R.tw, FRONT_W[ti]] : [w];
        const all = [...has, ...frontHas(v)];
        if (all.length === put.length && put.every(x => all.includes(x))) { if (!Object.keys(m).length) delete g.mm[k]; H().toast('That pickup already has this tint.'); H().redraw(); return; }
        m[TINT_KEY] = {put: put.filter(x => !all.includes(x)), drop: all.filter(x => !put.includes(x))}; } else { delete m[TINT_KEY]; if (!Object.keys(m).length) delete g.mm[k]; }
      changed(a === 'tn-on' ? 'Tail light tint added.' : 'Tail light tint taken off.'); return; }
    if (a === 'gs') { const s = H().slotOf(R.file); if (R.gsOk && s && !H().isAuto(s)) gsPut(b.dataset.slot); return; }
    if (a === 'gs-undo') { const mine = (store(UNDO)[R.file] || {}); if (R.gsOk && mine[k]) { R.gw = k.split(':')[0]; gsPut(k.split(':')[1], mine[k]); } return; }
    if (a === 'cd-fam' || a === 'cd-place') {
      if (!R.cdOk) return;
      const d = draft(), c = ((d.extras ||= {}).cooldowns ||= {experimental: true});
      if (a === 'cd-fam') { c.families = 'all'; if (R.cdTimed) c.timed = true; } else c.groups = 'all';
      changed(a === 'cd-fam' ? 'Encounters set to re-arm.' : 'Place waits set to end.'); return;
    }
    if (a.startsWith('so-')) {
      const [, kind, off] = a.split('-'), key = {hide: 'hideout', park: 'justParked', own: 'owned'}[kind], v = kind === 'hide' ? JSON.parse(k) : k;
      if (!key || (!off && !R.soOk)) return;
      const so = soDraft(), same = x => JSON.stringify(x) === JSON.stringify(v);
      so[key] = (so[key] || []).filter(x => !same(x));
      if (!off) so[key].push(v);
      if (!soCount(so)) delete draft().extras.standouts;
      if (off) { H().redraw(); return; }
      changed(kind === 'hide' ? 'Hideout car set to come back.' : kind === 'park' ? 'Set to just parked.' : 'Set to owned again.'); return;
    }
    if (a === 'cd-undo') { const d = draft(); if (d.extras) delete d.extras.cooldowns; H().redraw(); return; }
    if (a === 'fix') { const x = (R.scan || [])[+b.dataset.i]; if (x) { fix(x); changed('Fix added.'); } return; }
    if (a === 'fixall') { for (const x of R.scan || []) if (x.money || x.world) fix(x); changed('Every fix added.'); return; }
    if (a === 'forget') { const all = store(LOG); delete all[R.file]; store(LOG, all); H().redraw(); return; }
    if (a === 'cmp') { R.cmpMsg = 'Comparing the two saves…'; R.cmp = null; H().redraw();
      get(`/api/extras/read?what=compare&file=${encodeURIComponent(R.cmpA)}&other=${encodeURIComponent(R.cmpB)}`).then(v => { R.cmp = v; R.cmpMsg = ''; H().redraw(); }, e2 => { R.cmp = {problem: e2.message}; R.cmpMsg = ''; H().redraw(); }); return; }
    if (a === 'cmp-file') { const sl = f2 => (H().slotOf(f2) || {}).subtitle || f2, t = JSON.stringify({before: sl(R.cmpA), after: sl(R.cmpB), at: new Date().toISOString(), ...R.cmp});
      const u = URL.createObjectURL(new Blob([t], {type: 'application/json'})), l = document.createElement('a'); l.href = u; l.download = 'vice-versa-compare.json'; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); return; }
    if (a === 'vault') { get('/api/extras/vault').then(v => { R.vault = v; H().redraw(); }, e2 => { R.vault = {error: e2.message}; H().redraw(); }); return; }
    if (a === 'vpick') { R.vPick = R.vPick.includes(k) ? R.vPick.filter(x => x !== k) : [...R.vPick, k].slice(-2); R.recap = null; H().redraw(); return; }
    if (a === 'recap') { recap(); return; }
    if (a === 'on-set' || a === 'on-undo') {
      const d = draft(); d.extras ||= {};
      if (a === 'on-undo') delete d.extras.clock; else d.extras.clock = {experimental: true, cheatStates: {[PAUSE_ID]: +k, [FLAG_ID]: 2}};
      if (a === 'on-undo') { H().redraw(); return; }
      changed('Cheat test added.'); return; }
    if (a === 'deep') { R.deepMsg = 'Reading the whole save…'; H().redraw(); get('/api/extras/read?what=deep&file=' + f()).then(v => { R.deep = v; R.deepMsg = ''; H().redraw(); }, e2 => { R.deep = {problem: e2.message}; R.deepMsg = ''; H().redraw(); }); return; }
    if (a === 'deep-file' || a === 'deep-copy') {
      const t = JSON.stringify({save: (H().slotOf(R.file) || {}).subtitle, at: new Date().toISOString(), ...R.deep});
      if (a === 'deep-file') { const u = URL.createObjectURL(new Blob([t], {type: 'application/json'})), l = document.createElement('a'); l.href = u; l.download = 'vice-versa-deep-scan.json'; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); R.deepMsg = 'Saved as vice-versa-deep-scan.json in your Downloads.'; H().redraw(); return; }
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => { R.deepMsg = 'Copied. Paste it into your test notes.'; H().redraw(); }, () => { R.deepMsg = 'Couldn’t copy here. Use Save the report as a file.'; H().redraw(); });
      return; }
    if (a === 'clock') { get('/api/extras/read?what=clock&file=' + f()).then(v => { R.clock = v; R.clockMsg = ''; H().redraw(); }, e2 => { R.clock = {problem: e2.message}; H().redraw(); }); return; }
    if (a === 'clock-copy') {
      const t = JSON.stringify({save: (H().slotOf(R.file) || {}).subtitle, at: new Date().toISOString(), ...R.clock}, null, 1);
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => { R.clockMsg = 'Copied. Paste it into your test notes.'; H().redraw(); },
        () => { R.clockMsg = 'Couldn’t copy here. Open the lists above and select the text instead.'; H().redraw(); });
      return; }
    if (a === 'ck-rate' || a === 'ck-flip' || a === 'ck-off') {
      const c = ((R.clock || {}).candidates || [])[+b.dataset.i]; if (!c) return;
      if (a === 'ck-off') { delete clockRaw()[H().rawKey(c.section, c.path)]; H().redraw(); return; }
      if (a === 'ck-flip') clockPut(c, c.raw !== 'true', 'Clock lab: ' + c.label);
      else clockPut(c, Math.round(parseFloat(c.raw) * +k), 'Clock lab: clock speed');
      changed('Clock test added.'); return; }
    if (a === 'recipe') {
      const box = document.getElementById('rx-recipe'); R.recipe = box ? box.value : R.recipe;
      let list; try { list = JSON.parse(R.recipe); if (!Array.isArray(list) && list && Array.isArray(list.edits)) list = list.edits; } catch { list = null; }
      const ok = Array.isArray(list) && list.length && list.length <= 40 && list.every(x => x && /^[0-9a-f]{8}$/.test(x.section) && Array.isArray(x.path) && x.path.length && x.value != null && ['number', 'boolean'].includes(typeof x.newValue));
      if (!ok) { R.recipeMsg = 'That recipe can’t be read. Paste the whole block.'; H().redraw(); return; }
      for (const x of list) clockRaw()[H().rawKey(x.section, x.path)] = {section: x.section, path: x.path, value: String(x.value), newValue: x.newValue, label: x.label || 'Clock lab recipe'};
      R.recipeMsg = `${list.length} edit${list.length === 1 ? '' : 's'} added.`; changed('Recipe added.'); return; }
    if (a === 'tg-on' || a === 'tg-off') {
      const d = draft(); d.extras ||= {};
      const T = R.data.tough || {}, prev = d.extras.tough || {};
      const wear = ['lucia', 'jason'].filter(w => ((T.wear || {})[w] || {}).canWear && T.wear[w].state !== 'worn');
      const put = t => { if (Object.keys(t).length > 1) d.extras.tough = t; else delete d.extras.tough; };
      if (k === 'W') {                            // the vest toggle stays with whatever step is picked
        const t = {...prev, experimental: true};
        if (a === 'tg-off') delete t.wearVest; else if (wear.length) t.wearVest = wear;
        put(t); if (a === 'tg-off') { H().redraw(); return; } changed('Vest will be on when you load.'); return; }
      if (a === 'tg-off') { put(prev.wearVest ? {experimental: true, wearVest: prev.wearVest} : {}); H().redraw(); return; }
      const x = TOUGH_ALL.find(y => y.id === k); if (!x) return;
      const e = JSON.parse(JSON.stringify(x.e));
      if (e.vest) for (const w of Object.keys(e.vest)) if (!(((T.vest || {})[w] || {}).max > 0)) delete e.vest[w];
      const keepWear = 'AS'.includes(x.id[0]) ? prev.wearVest || (x.id[0] === 'A' && wear.length ? wear : null) : null;   // the vest mark stays with armor steps only
      put({experimental: true, ...e, ...(keepWear ? {wearVest: keepWear} : {})});
      changed('Tough lab step ' + x.id + ' added.'); return; }
    if (a === 'tg-pack') { if (!window.SGExtrasFast?.addAuto) return;
      // the open questions as one test pack, most telling first, each on a clean draft (no step carries into the next)
      const s = H().slotOf(R.file); if (!s) return;
      let n = 0;
      for (const id of [null, ...PACK_ORDER]) { const x = TOUGH_ALL.find(y => y.id === id);
        // only the step itself: nothing pending on other tabs goes into a test, and the control is the save as downloaded
        if (!window.SGExtrasFast.addAuto(s, x ? x.name.replace(/[^A-Za-z0-9 .,+_()#/-]/g, '').slice(0, 40) : 'Control', x ? {extras: {tough: {experimental: true, ...JSON.parse(JSON.stringify(x.e))}}} : {})) break; n++; }
      H().toast(n === PACK_ORDER.length + 1 ? `${n} tests added. Open Fast tests to send the pack.` : `${n} of ${PACK_ORDER.length + 1} added: that is all the spare manual saves there are.`, n ? 'info' : 'error'); H().redraw(); return; }
    if (a === 'tg-copy') {
      const t = JSON.stringify({save: (H().slotOf(R.file) || {}).subtitle, at: new Date().toISOString(), ...R.data.tough}, null, 1);
      const ok = () => { R.tMsg = 'Copied. Paste it into your test notes.'; H().redraw(); };
      const old = () => {   // a phone on http has no clipboard API: try the old copy, then hand the report over as a file
        let done = false; const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
        document.body.appendChild(ta); try { ta.focus(); ta.select(); ta.setSelectionRange(0, t.length); done = document.execCommand('copy'); } catch {} ta.remove();
        if (done) return ok();
        try { const u = URL.createObjectURL(new Blob([t], {type: 'text/plain'})); const l = document.createElement('a'); l.href = u; l.download = 'tough-report.txt'; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
          R.tMsg = 'Couldn’t copy here, so the report was saved as the file tough-report.txt instead.'; } catch { R.tMsg = 'Couldn’t copy here.'; }
        H().redraw(); };
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(t).then(ok, old); else old();
      return; }
    if (a === 'scout') { get('/api/extras/read?what=scout&file=' + f()).then(v => { R.scout = v; H().redraw(); }, e2 => { R.scout = {problem: e2.message}; H().redraw(); }); return; }
    if (a === 'scout-copy') {
      const t = JSON.stringify({save: (H().slotOf(R.file) || {}).subtitle, at: new Date().toISOString(), ...R.scout}, null, 1);
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => { R.scoutMsg = 'Copied.'; H().redraw(); },
        () => { R.scoutMsg = 'Couldn’t copy here. Select the text above instead.'; H().redraw(); });
    }
  });
  document.addEventListener('input', e => { const t = e.target; if (H() && t.id === 'rx-recipe') R.recipe = t.value;
    if (H() && t.id === 'rx-cmp-q') { R.cmpQ = t.value; clearTimeout(R.cmpT); R.cmpT = setTimeout(() => { H().redraw(); const i = document.getElementById('rx-cmp-q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 300); } });
  document.addEventListener('change', e => {
    const t = e.target; if (!H() || !t.id || !t.id.startsWith('rx-')) return;
    if (t.id === 'rx-gs-ok') R.gsOk = t.checked; else if (t.id === 'rx-gw') { R.gw = t.value; R.gsrc = ''; } else if (t.id === 'rx-gsrc') R.gsrc = t.value;
    else if (t.id === 'rx-ar-ok') R.arOk = t.checked;
    else if (t.id === 'rx-tn-ok') R.tnOk = t.checked; else if (t.id === 'rx-tn-w') R.tw = t.value;
    else if (t.id.startsWith('rx-arg-')) { const g = t.id.slice(7); R.arG = t.checked ? [...new Set([...(R.arG || []), g])] : (R.arG || []).filter(x => x !== g); }
    else if (t.id === 'rx-cmp-a' || t.id === 'rx-cmp-b') { R[t.id === 'rx-cmp-a' ? 'cmpA' : 'cmpB'] = t.value; R.cmp = null; }
    else if (t.id === 'rx-so-ok') R.soOk = t.checked;
    else if (t.id === 'rx-cd-ok') R.cdOk = t.checked; else if (t.id === 'rx-cd-timed') R.cdTimed = t.checked; else return;
    H().redraw();
  });
  // ---- NPC swap pictures (extras-tools/gen_npcpics.py): the main app draws a letter in each look's avatar (.pa-av);
  // where six.mics.dev (GTA VI Explorer) has a render of that look's model, the letter becomes that site's picture,
  // loaded from it when shown (none is bundled). Tap it to see it big.
  let NPC = null, NPCB = '';
  fetch('extras-npcpics.json').then(r => r.ok ? r.json() : null).then(j => { NPC = new Map(Object.entries((j && j.pics) || {})); NPCB = (j && j.base) || ''; paint(); }, () => { NPC = new Map(); });
  const npcSrc = hx => NPCB + NPC.get(hx);
  const joaat = t => { let h = 0; for (const ch of String(t).toLowerCase()) { h = (h + ch.charCodeAt(0)) >>> 0; h = (h + (h << 10)) >>> 0; h = (h ^ (h >>> 6)) >>> 0; }
    h = (h + (h << 3)) >>> 0; h = (h ^ (h >>> 11)) >>> 0; return (h + (h << 15)) >>> 0; };
  const mhex = m => (/^0x[0-9a-f]{1,8}$/i.test(m) ? parseInt(m, 16) >>> 0 : joaat(m)).toString(16).padStart(8, '0');
  function modelOf(id) {
    const h = H(); if (!h) return null;
    const P = h.S.items?.[h.S.slot]?.charLooks?.presets || {}, first = h.S.wd?.who === 'jason' ? ['jason', 'lucia'] : ['lucia', 'jason'];
    for (const w of first) { const p = (P[w] || []).find(x => x.id === id); if (p && p.model) return p; }
    return null;
  }
  function paint() {
    if (!NPC || !NPC.size) return;
    for (const el of document.querySelectorAll('.pa-av[data-pa-av]:not([data-rx])')) {
      el.dataset.rx = '1';
      const p = modelOf(el.dataset.paAv); if (!p) continue;
      const hx = mhex(p.model); if (!NPC.has(hx)) continue;
      el.classList.add('rx-npc');
      el.innerHTML = `<img src="${npcSrc(hx)}" alt="" loading="lazy" referrerpolicy="no-referrer" width="180" height="300">`;
      el.removeAttribute('aria-hidden');
      el.setAttribute('role', 'button'); el.tabIndex = 0;
      el.setAttribute('aria-label', 'See ' + p.name + ' bigger');
      el.dataset.rxBig = hx; el.dataset.rxName = p.name;
    }
  }
  new MutationObserver(() => paint()).observe(document.documentElement, {childList: true, subtree: true});
  function big(el) {
    const d = document.createElement('div');
    d.className = 'rx-big'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', el.dataset.rxName);
    d.innerHTML = `<figure><img src="${npcSrc(el.dataset.rxBig)}" alt="" referrerpolicy="no-referrer"><figcaption>${el.dataset.rxName.replace(/[<>&]/g, '')}<small>Picture from six.mics.dev. It shows the model, so hair can be missing. Tap to close.</small></figcaption></figure>`;
    d.addEventListener('click', () => d.remove());
    document.body.appendChild(d);
  }
  document.addEventListener('click', e => { const el = e.target.closest && e.target.closest('.rx-npc'); if (el) { e.preventDefault(); e.stopPropagation(); big(el); } }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelector('.rx-big')?.remove();
    const el = e.target.closest && e.target.closest('.rx-npc'); if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); big(el); } });

  window.SGExtras = {panel, seed, list, count, ready() {}, SUBS, sub: k => { if (k) R.sub = k; return R.sub; }};
})();
