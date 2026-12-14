// EXTRAS: the tool list of this unofficial version of Save Garage (not in official Save Garage). While a save is open,
// every Edit section and every tool inside it is listed down the left side (on a narrow screen, behind an "All tools"
// button), with a filter box at the top, so nothing sits hidden behind a card, a pill or a fold. It is built from the
// page's own Find a feature list (FIND in ui/app.js) and opens a tool the way Find a feature does (findGo), so a new
// tool in a Save Garage update shows up here by itself. Nothing in Save Garage's own screens changes.
(() => {
  'use strict';
  const H = () => window.SGExtrasHost;
  const WIDE = window.matchMedia('(min-width: 1180px)');
  let side = null, q = '', open = false, lastKey = '';

  // the groups, in the order of the Edit step's own task cards, then More tools
  function groups() {
    const h = H(), secName = Object.fromEntries(h.SECTIONS.map(s => [s[0], s[1]]));
    const secIcon = Object.fromEntries(h.SECTIONS.map(s => [s[0], s[2]]));
    const out = [], bySec = {};
    for (const t of h.TASKS) {
      const g = {id: t[0], name: t[1], icon: t[3], tab: t[4], sub: t[5], items: []};
      out.push(g); bySec[t[4]] ??= g;
      for (const s of t[6] || []) bySec[s] ??= g;
    }
    const more = {id: 'more', name: 'More tools', icon: 'grid', tab: '', items: []};
    for (const s of h.MORE_TOOLS) if (!bySec[s]) bySec[s] = more;
    for (const [sec] of h.SECTIONS) if (!bySec[sec]) bySec[sec] = more;
    out.push(more);
    // the sections themselves first (More tools: one line each), then each tool Find a feature knows in that section
    for (const s of h.MORE_TOOLS) more.items.push({title: secName[s], go: {tab: s}, icon: secIcon[s], top: true});
    for (const e of h.find) {
      const go = e[3];
      if (!go || !go.tab || !bySec[go.tab]) continue;
      const g = bySec[go.tab];
      if (g === more && !go.find && !go.open && h.MORE_TOOLS.includes(go.tab)) continue;   // the section's own line is already there
      g.items.push({title: e[0], where: (e[1] || []).filter(w => w !== 'Edit').join(' › '), words: e[2] || '', go});
    }
    // Extras' own tabs (Find a feature has only the section)
    const x = out.find(g => g.id === 'extras'), xs = window.SGExtras?.SUBS || [];
    if (x) { x.items = x.items.filter(i => i.go.find || i.go.open); for (const [k, name] of xs) x.items.push({title: name, where: 'Extras', words: XWORDS[k] || '', go: {tab: 'extras'}, xsub: k}); }
    return out;
  }

  const XWORDS = {looks: 'forced look nightwear pyjamas sleep outfit game slot', encounters: 'encounter cooldown waits reset re-rob robbery',
    check: 'safety scan did it stick check problems', vault: 'vault backup scout recap report compare two saves difference diff standout respawn flag', armor: 'bulletproof armor armour windows glass tires tyres run-flat car',
    clock: 'clock time of day pause slow freeze cheat test recipe deep scan'};
  const fold = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
  function draw() {
    const h = H();
    if (!h || !side) return;
    const esc = h.esc, ic = h.ic, S = h.S, want = fold(q).split(/\s+/).filter(Boolean);
    const hit = i => !want.length || want.every(w => fold(i.title + ' ' + i.where + ' ' + i.words).includes(w));
    const cur = S.tab, curX = window.SGExtras?.sub?.();
    const isOn = i => i.xsub ? cur === 'extras' && curX === i.xsub
      : i.go.tab === cur && !i.go.find && !i.go.open && (!i.go.wd || i.go.wd === S.wd?.sub) && (!i.go.ga || i.go.ga === S.ga?.sub);
    const gs = groups().map(g => {
      const items = g.items.filter(hit);
      const head = !g.tab ? `<p class="vvn-gh">${ic(g.icon)}<span>${esc(g.name)}</span></p>`
        : `<button type="button" class="vvn-gh vvn-go${cur === g.tab ? ' is-on' : ''}" data-vvn="g" data-g="${esc(g.id)}">${ic(g.icon)}<span>${esc(g.name)}</span></button>`;
      if (want.length && !items.length && !fold(g.name).includes(want.join(' '))) return '';
      return `<section class="vvn-g">${head}<ul>${items.map((i, n) => `<li><button type="button" class="vvn-i${isOn(i) ? ' is-on' : ''}" data-vvn="i" data-g="${esc(g.id)}" data-n="${g.items.indexOf(i)}"${i.where ? ` title="${esc(i.where)}"` : ''}>${esc(i.title)}</button></li>`).join('')}</ul></section>`;
    }).join('');
    side.querySelector('.vvn-list').innerHTML = gs || '<p class="vvn-none">Nothing matches. Try another word.</p>';
  }

  function go(g, n) {
    const h = H(), grp = groups().find(x => x.id === g);
    if (!grp) return;
    if (n == null) { h.findGo(grp.sub ? {tab: grp.tab, wd: grp.tab === 'wardrobe' ? grp.sub : undefined, ga: grp.tab === 'garage' ? grp.sub : undefined} : {tab: grp.tab}); }
    else {
      const i = grp.items[n];
      if (!i) return;
      if (i.xsub) window.SGExtras?.sub?.(i.xsub);
      h.findGo(i.go);
      if (!i.go.find) window.scrollTo(0, 0);
    }
    if (!WIDE.matches) setOpen(false);
    setTimeout(draw, 60);
  }

  function setOpen(v) {
    open = v;
    document.body.classList.toggle('vvn-open', v);
    side?.querySelector('.vvn-x')?.toggleAttribute('hidden', WIDE.matches);
    if (v) side?.querySelector('.vvn-q')?.focus({preventScroll: true});
  }

  function build() {
    side = document.createElement('aside');
    side.className = 'vvn';
    side.id = 'vv-tools';
    side.setAttribute('aria-label', 'All tools');
    side.innerHTML = `<div class="vvn-top"><p class="vvn-title">All tools</p><button type="button" class="link vvn-x" data-vvn="x" hidden>Close</button>
      <input class="vvn-q" type="search" placeholder="Filter tools" aria-label="Filter tools" autocomplete="off"></div><nav class="vvn-list"></nav>`;
    document.body.appendChild(side);
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'vvn-open-btn'; btn.dataset.vvn = 'open';
    btn.innerHTML = `${H().ic('grid')}<span>All tools</span>`;
    const m = document.getElementById('main');   // in the page flow, above the page, so it never covers a control
    if (m) m.before(btn); else document.body.appendChild(btn);
    document.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('[data-vvn]');
      if (!b) return;
      const k = b.dataset.vvn;
      if (k === 'open') setOpen(true);
      else if (k === 'x') setOpen(false);
      else if (k === 'g') go(b.dataset.g);
      else if (k === 'i') go(b.dataset.g, +b.dataset.n);
    });
    side.querySelector('.vvn-q').addEventListener('input', e => { q = e.target.value; draw(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && open && !WIDE.matches) setOpen(false); });
    WIDE.addEventListener('change', () => setOpen(false));
  }

  // shown while the Edit step is open; redrawn when the section or sub-tab changes
  function tick() {
    const h = H();
    if (!h) return;
    if (!side) build();
    const on = h.view() === 'edit' && !!h.slotOf(h.S.slot);
    document.body.classList.toggle('vvn-on', on);
    const key = [on, h.S.tab, h.S.wd?.sub, h.S.ga?.sub, window.SGExtras?.sub?.(), document.documentElement.lang].join('|');
    if (key !== lastKey) { lastKey = key; draw(); }
  }
  setInterval(tick, 400);
})();
