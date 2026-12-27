{
  const TYPES = { top: ['Tops', 'Top'], jumper: ['Jumpers & overshirts', 'Jumper'], bottoms: ['Bottoms', 'Bottoms'], shoes: ['Shoes', 'Shoes'], accessory: ['Accessories', 'Accessory'], layer: ['Coats & jackets', 'Jacket'] };
  const COLOURS = { black: '#1b1b1b', grey: '#8c8f93', white: '#fff', 'off-white': '#f3f1ea', cream: '#efe6d3', beige: '#d8c4a0', tan: '#b88550', brown: '#6d472c', navy: '#26324a', blue: '#2f62b5', 'light blue': '#b4cde8', green: '#1f6a4a', olive: '#6a6b42', yellow: '#e8c33a', orange: '#d9772b', red: '#b5302a', burgundy: '#6a1f2d', pink: '#e4a5b4', purple: '#6b4a8c' };
  const OCCASIONS = { everyday: 'Everyday', night: 'Night out or date', interview: 'Interview or networking', gym: 'Gym', golf: 'Golf', sport: 'General sport' };
  const SPORTS = ['gym', 'golf', 'sport'];  // the occasions with their own rows and outfit, kept apart from everyday clothes
  const WARMTH = { light: 'Light', medium: 'Medium', warm: 'Warm' };
  // Where an accessory is worn, which is where the outfit shows it. Without a label it's read from the name.
  const PLACES = { head: 'Head', face: 'Face', neck: 'Neck', wrist: 'Wrist', hand: 'Hand', waist: 'Waist', carried: 'Carried' };
  const PLACE_WORDS = { wrist: /\b(watch|bracelet|bangle|wristband|cuff)/i, head: /\b(hat|beanie|cap|headband|balaclava)s?\b/i, face: /glasses|\bshades\b|goggles/i, neck: /scarf|snood|\b(tie|necklace|chain|pendant)s?\b/i, hand: /\b(ring|glove|mitten)s?\b/i, waist: /\bbelts?\b/i, carried: /bag\b|backpack|rucksack|\btote|holdall|umbrella|wallet/i };
  const placeOf = i => i.wornOn || Object.keys(PLACE_WORDS).find(k => PLACE_WORDS[k].test(i.name || '')) || '';
  const HOME = ['top', 'jumper', 'bottoms', 'shoes', 'accessory', 'layer']; // the rows, in order
  const WEATHER = { cold: 'Cold', mild: 'Mild', warm: 'Warm', wet: 'Wet' };

  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const clone = o => JSON.parse(JSON.stringify(o));
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  const store = { get: k => { try { return JSON.parse(localStorage.getItem('wardrobe.' + k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('wardrobe.' + k, JSON.stringify(v)); } catch {} } };

  const { db, assets, sync, backup } = window.wardrobe;
  let items = [], real = false;          // real: the store has answered and holds at least one item
  let answered = false;                  // the store has confirmed what it holds
  const saved = store.get('outfit') || {};
  // Everyday and each sport keep their own picks and locks. The app always opens on everyday.
  const outfits = Object.fromEntries(SPORTS.map(k => [k, { picks: {}, locks: {}, off: { jumper: true, layer: true }, ...saved[k] }]));
  // Rows whose piece is taken off. "No jumper" used to be a pick of its own, and jackets a row to be added.
  const offOf = o => ({ ...(o.off || { layer: true }), ...(o.picks?.jumper === 'none' ? { jumper: true } : {}), ...('layerOn' in o ? { layer: !o.layerOn } : {}) });
  let sport = '', picks = { ...saved.picks }, locks = { ...saved.locks }, off = offOf(saved);
  const idList = v => [].concat(v || []).filter(x => typeof x === 'string');
  let extras = idList(saved.extras), jacketOn = saved.jacketOn === true, active = 'top';
  // Which pairings Shuffle and the suggestions avoid. Everyone can switch them off in Settings.
  const RULES = { football: 'Keep football shirts away from jumpers, overshirts and smart clothes', heavy: 'No heavy coat over just a light top, and no shorts with thick knits or coats', patterns: 'Go easy on two patterns together' };
  let rules = {};
  const rule = k => rules[k] !== false;
  let orders = {};                       // the hand-made order of each category, as lists of ids
  let rowFilter = {};                    // what each row is narrowed to, until the page reloads
  const filter = { type: '', colour: '', occasion: '', warmth: '', brand: '' };
  let wears = [], wearsReady = false, stats = new Map(); // the log, and what it adds up to
  let month = null, day = null, logging = null;
  const now = {};                        // what each row shows this moment, also mid-slide
  let drafts = [], editing = null, busy = false;

  const keep = () => {
    outfits[sport || 'everyday'] = { picks, locks, off, extras, jacketOn };
    if (real) { const { everyday, ...rest } = outfits; store.set('outfit', { ...everyday, ...rest }); }
  };
  const byId = id => items.find(i => i.id === id);
  const nameOf = i => i.name || TYPES[i.type][1];
  const ofType = t => items.filter(i => i.type === t);
  const sportOnly = i => i.occasions.length > 0 && i.occasions.every(o => SPORTS.includes(o));
  // A shirt with an open view is an overshirt. It sits in Jumpers and goes over the top, open or buttoned up.
  const isOpen = i => !!i.openImageId && !i.buttoned;
  const look = (i, open = isOpen(i)) => !i?.openImageId ? i : !open ? { ...i, over: true }
    : { ...i, over: true, open: true, imageId: i.openImageId, thumbId: i.openThumbId, useOriginal: false, neck: null };
  function setOpen(id, open) {
    const i = byId(id);
    if (!i || i.buttoned === !open) return;
    i.buttoned = !open;
    db.doc('items/' + id).update({ buttoned: !open }).catch(e => toast(dbMessage(e)));
  }
  const inRow = t => ofType(t).map(i => look(i)).filter(i => sport ? i.occasions.includes(sport) : !sportOnly(i)); // sport-only pieces stay out of everyday outfits
  const isOff = t => !!off[t];
  const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'; // until a picture has been downloaded
  const url = id => assets.url(id) || BLANK;
  const pic = (i, big) => i.image || (i.useOriginal && i.originalImageId ? url(i.originalImageId) : assets.url(big ? i.imageId : i.thumbId) || url(i.imageId));

  // Where the neckline sits in the picture, as left, right, top and bottom fractions: the opening of a jumper, the collar of a top.
  // Measured for one picture, so a replaced picture drops it.
  function neckOf({ neck: n, imageId }) {
    const v = n && n.of === imageId ? [n.l, n.r, n.t, n.b] : [];
    return v.length && v.every(x => typeof x === 'number' && x >= 0 && x <= 1) && n.r - n.l > .05 && n.b - n.t > .02 ? { of: n.of, l: n.l, r: n.r, t: n.t, b: n.b } : null;
  }
  const asWorn = d => ({ ...d, imageId: d.wornImageId, useOriginal: false }); // outlines traced on the outfit picture instead of the main one
  // The outline of what shows inside a jacket's collar: its back, lining and label. It only counts for the picture it was traced on.
  const openingOf = d => { const o = d.opening, ok = o && o.of === d.imageId && Array.isArray(o.points) && o.points.length > 2 && o.points.length < 200 && o.points.every(p => Array.isArray(p) && p.length === 2 && p.every(v => v >= 0 && v <= 1)); return ok && !d.useOriginal ? o.points : null; };
  // Data from the store is untrusted: keep only the shapes the page knows.
  function clean(id, d) {
    const s = v => typeof v === 'string' ? v : '', idOk = v => /^[\w-]{8,64}$/.test(v || '') ? v : '';
    return {
      id, type: !has(TYPES, d.type) ? 'top' : idOk(d.openImageId) && (d.type === 'top' || d.type === 'layer') ? 'jumper' : d.type, name: s(d.name), warmth: has(WARMTH, d.warmth) ? d.warmth : '',
      colours: [].concat(d.colours || []).filter(c => has(COLOURS, c)), occasions: [].concat(d.occasions || []).filter(o => has(OCCASIONS, o)),
      brand: s(d.brand), size: s(d.size), price: typeof d.price === 'number' ? d.price : null, fitNotes: s(d.fitNotes), boughtWhere: s(d.boughtWhere), boughtWhen: s(d.boughtWhen),
      imageId: idOk(d.imageId), thumbId: idOk(d.thumbId), originalImageId: idOk(d.originalImageId), backImageId: idOk(d.backImageId), openImageId: idOk(d.openImageId), openThumbId: idOk(d.openThumbId), insideId: idOk(d.insideId), frontId: idOk(d.frontId), wornImageId: idOk(d.wornImageId), wornThumbId: idOk(d.wornThumbId), useOriginal: !!d.useOriginal, buttoned: d.buttoned === true, pinned: d.pinned === true, keep: d.keep === true, gift: d.gift === true, wornOn: has(PLACES, d.wornOn) ? d.wornOn : '', owned: Number.isInteger(d.owned) && d.owned > 1 && d.owned < 100 ? d.owned : 1, addedAt: s(d.addedAt),
      neck: neckOf(d), opening: openingOf(d), neckWorn: neckOf(asWorn(d)), openingWorn: openingOf(asWorn(d)),
    };
  }

  /* ---------- dates, money and what the log adds up to ---------- */
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; // local date, never UTC
  const today = () => iso(new Date());
  const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const dateText = (s, short) => toDate(s).toLocaleDateString('en-GB', { ...(short ? {} : { weekday: 'long' }), day: 'numeric', month: short ? 'short' : 'long', ...(s.slice(0, 4) === today().slice(0, 4) ? {} : { year: 'numeric' }) });
  const money = n => '£' + (Number.isInteger(n) ? n : n.toFixed(2));
  const times = n => n === 0 ? 'Not worn yet' : n === 1 ? '1 wear' : n + ' wears';
  const priced = i => i.price != null && !i.gift; // a gift cost its owner nothing, so it has no price or cost per wear
  const costOf = i => { const n = stats.get(i.id)?.n; return priced(i) && n ? i.price * (i.owned || 1) / n : null; }; // price is for one
  const wornText = i => { const s = stats.get(i.id); return s ? `${s.n === 1 ? 'Once' : s.n === 2 ? 'Twice' : s.n + ' times'}, last on ${dateText(s.last, true)}` : 'Not worn yet'; };
  // An item counts once a day however many outfits it was in. Always worked out from the log, never stored.
  function addUp() {
    const days = new Map();
    for (const w of wears) for (const id of w.itemIds) { if (!days.has(id)) days.set(id, new Set()); days.get(id).add(w.date); }
    stats = new Map([...days].map(([id, d]) => [id, { n: d.size, last: [...d].sort().pop() }]));
  }
  function cleanWear(id, d) {
    const t = d.date, real = typeof t === 'string' && /^\d{4}-\d\d-\d\d$/.test(t) && iso(toDate(t)) === t;
    if (!real) return null;
    return { id, date: t, itemIds: [...new Set([].concat(d.itemIds || []).filter(x => typeof x === 'string'))], occasion: has(OCCASIONS, d.occasion) ? d.occasion : '', weather: [].concat(d.weather || []).filter(w => has(WEATHER, w)), note: typeof d.note === 'string' ? d.note : '', loggedAt: typeof d.loggedAt === 'string' ? d.loggedAt : '' };
  }

  /* ---------- toast ---------- */
  const toastEl = document.getElementById('toast');
  let toastTimer, toastEnd;
  // Repainting a sheet throws out the message sitting in it: put it back.
  const toastHome = new MutationObserver(() => { if (!toastEl.isConnected) (document.querySelector('dialog[open]') || document.body).append(toastEl); });
  for (const id of ['item', 'adder', 'entry', 'settings']) toastHome.observe($(id), { childList: true });
  function toast(text, undo, end, label = 'Undo') {
    clearTimeout(toastTimer); toastEnd?.(); toastEnd = end;
    const t = toastEl; t.textContent = ''; t.append(text); t.hidden = false;
    const close = () => { clearTimeout(toastTimer); t.hidden = true; const e = toastEnd; toastEnd = null; return e; };
    if (undo) {
      const b = document.createElement('button'); b.textContent = label;
      b.onclick = () => { close(); undo(); }; t.append(b);
    }
    // A modal dialog covers everything outside it, so the message goes inside the open one.
    (document.querySelector('dialog[open]') || document.body).append(t);
    toastTimer = setTimeout(() => close()?.(), undo ? (label === 'Undo' ? 10000 : 60000) : 5000);
  }
  function dbMessage(e) {
    if (e?.code === 'quota_exceeded' || e?.code === 'quota_or_state') return 'This device has no room left, so that wasn’t saved.';
    return 'That didn’t save. Close the app, open it again and retry.';
  }

  /* ---------- home rows ---------- */
  const rowEls = {};
  const lockIcon = on => `<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="7"/><path d="${on ? 'M5 7V5a3 3 0 016 0v2' : 'M5 7V4.5a3 3 0 015.8-1'}"/></svg>`;

  function buildRows() {
    $('rows').innerHTML = `<div class="slot"><label id="sports"><span id="sportname">Sport</span><svg viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4"/></svg><select id="sport" aria-label="Clothes to show"><option value="">Everyday clothes</option>${SPORTS.map(k => `<option value="${k}">${OCCASIONS[k]}</option>`).join('')}</select></label><div id="lists"><button class="link" data-list="buy">To buy<span class="num" data-count="buy"></span></button><button class="link" data-list="sell">To sell<span class="num" data-count="sell"></span></button></div></div>` + HOME.map(t => `
      <section class="row" data-row="${t}" aria-label="${TYPES[t][0]}">
        <div class="rowhead"><h2>${esc(TYPES[t][0])}&nbsp;<span class="num"></span></h2>
          <button class="step" data-step="-1" aria-label="Previous">‹</button><button class="step" data-step="1" aria-label="Next">›</button>
          ${t === 'jumper' ? '<button class="swap" hidden></button>' : ''}<button data-filter></button><button data-lock></button><button data-off></button></div>
        <ul class="track" tabindex="0" aria-label="${TYPES[t][0]}, use left and right arrow keys"></ul>
        <div class="slide" aria-hidden="true" hidden><i></i></div>
        <div class="blank" hidden></div>
      </section>`).join('');
    for (const el of $('rows').querySelectorAll('.row')) {
      const t = el.dataset.row, track = el.querySelector('.track');
      rowEls[t] = { el, track, ids: [], at: [0, 0], sig: '', shown: -1, timer: 0 };
      track.addEventListener('scroll', () => onSlide(t), { passive: true });
      el.addEventListener('pointerdown', () => select(t));
      // Only a finger or a wheel can change the pick by sliding. The row's own movement after a press or tap never does.
      for (const by of ['touchmove', 'wheel']) track.addEventListener(by, () => { if (!drag) rowEls[t].hand = true; }, { passive: true });
      track.addEventListener('touchstart', () => { rowEls[t].held = true; }, { passive: true });
      for (const end of ['touchend', 'touchcancel']) track.addEventListener(end, e => { rowEls[t].held = e.touches.length > 0; settle(t); }, { passive: true });
      el.addEventListener('focusin', () => select(t));
      new ResizeObserver(() => place(t)).observe(track);
      sliding(t);
    }
    paintControls();
  }
  function select(t) { active = t; }
  function paintControls() {
    for (const t in rowEls) {
      const b = rowEls[t].el.querySelector('[data-lock]');
      b.innerHTML = lockIcon(locks[t]);
      b.title = locks[t] ? 'Unlock' : t === 'accessory' ? 'Lock: keep these as they are' : 'Lock: keep this when shuffling';
      b.setAttribute('aria-pressed', !!locks[t]);
      b.setAttribute('aria-label', `Lock ${TYPES[t][0].toLowerCase()}`);
      rowEls[t].el.classList.toggle('locked', !!locks[t]);
      rowEls[t].el.classList.toggle('off', isOff(t));
      const o = rowEls[t].el.querySelector('[data-off]');
      o.innerHTML = isOff(t) ? '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>' : '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
      o.title = isOff(t) ? 'Put it back on' : 'Take it off';
      o.setAttribute('aria-label', (isOff(t) ? 'Put back on: ' : 'Take off: ') + TYPES[t][0].toLowerCase());
      paintRow(t);
    }
  }
  function paintRow(t) {
    const r = rowEls[t], n = r.ids.indexOf(now[t]);
    if (t === 'accessory') return paintExtras();
    r.el.querySelectorAll('.step').forEach(b => { b.disabled = !!locks[t] || !r.ids[n + +b.dataset.step]; });
    if (t !== 'jumper') return;
    const s = r.el.querySelector('.swap'), i = byId(now[t]);
    s.hidden = !i?.openImageId || isOff(t);
    if (!s.hidden) s.textContent = isOpen(i) ? 'Button up' : 'Wear open';
  }
  const pinIcon = i => i.pinned ? '<svg class="pin" viewBox="0 0 12 14" role="img" aria-label="Pinned"><path d="M3 1h6M4 1v4L2 8h8L8 5V1M6 8v5"/></svg>' : '';
  const many = i => i.owned > 1 ? ` ×${i.owned}` : '';
  const tile = (i, extra, row) => `<button class="piece" data-${row ? 'pick' : 'open'}="${esc(i.id)}"><span class="pic"><img class="cloth" src="${esc(pic(i))}" alt="" decoding="async" draggable="false"></span><span class="cap"><b title="${esc(nameOf(i))}">${pinIcon(i)}${esc(nameOf(i))}${many(i)}</b>${i.sample ? '<small>Sample</small>' : ''}${extra ? `<small>${esc(extra)}</small>` : ''}</span></button>`;

  const pickBox = (p, i, on) => `<label><input type="checkbox" id="${p}-i-${esc(i.id)}" data-k="itemIds" value="${esc(i.id)}" ${on ? 'checked' : ''}><span class="pic"><img class="cloth" src="${esc(pic(i))}" alt=""></span><span class="cap"><b>${esc(nameOf(i))}</b></span></label>`;

  // Any number of accessories can be on at once, so a tap adds one. A tap on one that's on, or in a locked row, opens it, and it's taken off from there. The arrows only move the row along.
  function paintExtras() {
    const r = rowEls.accessory, on = worn().map(i => i.id), over = reach(r) > 0;
    [...r.track.children].forEach((li, n) => { const is = on.includes(r.ids[n]); li.classList.toggle('on', is); if (is) li.firstElementChild.setAttribute('aria-current', 'true'); else li.firstElementChild.removeAttribute('aria-current'); });
    r.el.querySelectorAll('.step').forEach(b => { b.disabled = !over; });
    r.el.querySelector('[data-off]').disabled = !r.ids.some(id => extras.includes(id));
  }
  function wearExtra(id) {
    if (isOff('accessory')) { delete off.accessory; extras = [id]; }
    else extras = extras.includes(id) ? extras.filter(x => x !== id) : [...extras, id];
    paintControls(); keep(); drawLook();
  }
  // Everyday clothes, or one sport's. The device's own menu lies over the words, so it opens the way every other one does there.
  function paintSport() {
    $('sportname').textContent = sport ? `Sport: ${OCCASIONS[sport]}` : 'Sport';
    $('sport').value = sport;
  }
  // How many are on a list, on its tab and on the phone's shortcut to it.
  const listCount = (list, n) => document.querySelectorAll(`[data-count=${list}]`).forEach(el => { el.textContent = n ? ` (${n})` : ''; });
  function setSport(to) {
    if (sport === to) return;
    keep();
    sport = to;
    const o = outfits[to || 'everyday'];
    picks = { ...o.picks }; locks = { ...o.locks }; off = offOf(o); extras = idList(o.extras); jacketOn = o.jacketOn === true; rowFilter = {};
    for (const t in rowEls) { clearTimeout(rowEls[t].timer); rowEls[t].hand = false; }
    paintControls();
    renderRows();
    keep();
  }
  function renderRows() {
    const kind = sport ? (sport === 'sport' ? 'sport' : OCCASIONS[sport].toLowerCase()) + ' ' : '';
    paintSport();
    for (const t in rowEls) {
      const r = rowEls[t], all = inRow(t), on = filtering(t), list = all.filter(i => !on || matches(t, i) || (locks[t] && i.id === picks[t])), sig = answered + '' + sport + on + all.length + JSON.stringify(list.map(i => [i.id, nameOf(i), pic(i), i.pinned, i.owned]));
      if (sig === r.sig) { now[t] = picks[t]; paintRow(t); place(t); continue; }
      r.sig = sig;
      r.ids = list.map(i => i.id);
      r.track.innerHTML = list.map(i => `<li>${tile(i, '', true)}</li>`).join('');
      r.track.hidden = !list.length;
      // Every row has the same controls in the same places. One with nothing to do is greyed out.
      r.el.querySelector('[data-lock]').disabled = r.el.querySelector('[data-off]').disabled = !all.length;
      const f = r.el.querySelector('[data-filter]');
      r.el.querySelector('.num').textContent = on || !all.length ? '' : `(${all.length})`; // the filter shows its own count
      f.disabled = all.length < 2; f.classList.toggle('in', on);
      f.innerHTML = (on ? `<span>(${list.length}/${all.length})</span>` : '') + '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3h12L9.5 8.5V13l-3-1.5v-3z"/></svg>';
      f.setAttribute('aria-label', `Filter ${TYPES[t][0].toLowerCase()}${on ? `, showing ${list.length} of ${all.length}` : ''}`); f.title = 'Filter';
      const blank = r.el.querySelector('.blank');
      blank.hidden = !!list.length || !answered;
      blank.textContent = all.length ? 'Nothing matches this filter.' : `No ${kind}${TYPES[t][0].toLowerCase().replace(' & ', ' or ')} yet.` + (sport && t === 'top' ? ` To add some, edit a piece and tick ${OCCASIONS[sport]}.` : '');
      if (t !== 'accessory' && r.ids.length && !r.ids.includes(picks[t])) picks[t] = list[0].id;
      r.shown = -1;
      now[t] = picks[t];
      paintRow(t);
      place(t);
    }
    drawLook();
  }
  /* ---------- a filter for each row ---------- */
  const BY = { colour: ['Colour', i => i.colours], warmth: ['Warmth', i => [i.warmth]], occasion: ['Occasion', i => i.occasions], brand: ['Brand', i => [i.brand.trim().toLowerCase()]] };
  const filtering = t => Object.values(rowFilter[t] || {}).some(l => l.length);
  const matches = (t, i) => Object.entries(rowFilter[t] || {}).every(([k, l]) => !l.length || BY[k][1](i).some(v => l.includes(v)));
  function paintRowFilter(t) {
    const all = inRow(t), v = rowFilter[t] || {}, brands = Object.fromEntries(all.map(i => [i.brand.trim().toLowerCase(), i.brand.trim()]));
    const names = { colour: colourNames, warmth: WARMTH, occasion: OCCASIONS, brand: brands };
    const groups = Object.keys(BY).map(k => {
      const used = Object.entries(names[k]).filter(([x]) => x && all.some(i => BY[k][1](i).includes(x)));
      // One choice that every piece shares would filter nothing.
      return used.length > 1 || v[k]?.length ? `<fieldset class="f"><legend>${BY[k][0]}</legend><div class="chips">${chips('r', k, Object.fromEntries(used), v[k], true)}</div></fieldset>` : '';
    }).join('');
    const d = $('rowfilter');
    d.dataset.row = t;
    d.innerHTML = head('Filter ' + TYPES[t][0].toLowerCase(), 'Done') + `<div class="sheet"><div class="fields" style="display:grid;gap:18px">${groups || '<p>These pieces have nothing different to filter by yet. Add colours or brands to them first.</p>'}</div>
      <div class="acts" style="margin-top:18px"><span class="hint" id="rowcount" role="status" style="margin:0"></span><button class="link" id="rowclear">Clear</button></div></div>`;
    paintRowCount();
  }
  function paintRowCount() {
    const t = $('rowfilter').dataset.row, all = inRow(t), n = all.filter(i => matches(t, i)).length;
    $('rowcount').textContent = n ? `Showing ${n} of ${all.length}` : 'Nothing matches. Remove a choice or clear the filter.';
    $('rowclear').hidden = !filtering(t);
  }
  const mark = (r, n) => {
    if (r.shown === n) return;
    r.track.children[r.shown]?.classList.remove('on');
    r.track.children[r.shown]?.firstElementChild.removeAttribute('aria-current');
    r.track.children[n]?.classList.add('on');
    r.track.children[n]?.firstElementChild.setAttribute('aria-current', 'true');
    r.shown = n;
  };
  // A row that fits never moves. A longer one spreads its picks over the distance it can slide: the first pick is
  // at the start, the last at the end, so the pick is always fully in view and there's never a gap after the last item.
  const reach = r => { const m = r.track.scrollWidth - r.track.clientWidth; return m > 1 ? m : 0; };
  // The slim bar under a row that's too long to show at once, for a mouse. Dragging it slides the row, just as a finger would.
  function paintSlide(t) {
    const { el, track } = rowEls[t], bar = el.querySelector('.slide'), all = track.scrollWidth;
    bar.hidden = !!locks[t] || !reach(rowEls[t]);
    if (!bar.hidden) Object.assign(bar.firstChild.style, { width: track.clientWidth / all * 100 + '%', left: track.scrollLeft / all * 100 + '%' });
  }
  function sliding(t) {
    const r = rowEls[t], bar = r.el.querySelector('.slide'), thumb = bar.firstChild;
    let grip = null; // how far into the thumb it's being held
    const to = e => {
      const b = bar.getBoundingClientRect();
      r.hand = true;
      r.track.scrollLeft = (e.clientX - grip - b.left) / b.width * r.track.scrollWidth;
    };
    bar.addEventListener('pointerdown', e => {
      if (e.button) return;
      e.preventDefault();
      const h = thumb.getBoundingClientRect();
      grip = e.clientX >= h.left && e.clientX <= h.right ? e.clientX - h.left : h.width / 2; // a press beside the thumb brings it there
      r.held = true; bar.classList.add('held'); bar.setPointerCapture(e.pointerId);
      to(e);
    });
    bar.addEventListener('pointermove', e => { if (grip !== null) to(e); });
    bar.addEventListener('lostpointercapture', () => { grip = null; r.held = false; bar.classList.remove('held'); settle(t); });
  }
  function place(t, smooth) {
    paintSlide(t);
    const r = rowEls[t], n = r.ids.indexOf(picks[t]);
    if (t === 'accessory') return paintExtras();
    if (n < 0 || !r.track.clientWidth) return; // hidden rows have no width: they are placed when they appear
    mark(r, n);
    r.reach = reach(r);
    const last = r.ids.length - 1, li = r.track.children[0].getBoundingClientRect().width, room = r.track.clientWidth - parseFloat(getComputedStyle(r.track).paddingLeft);
    // In between, it rests where a piece starts, so none is cut off on the left.
    let x = last > 0 ? r.reach * n / last : 0;
    if (n > 0 && n < last) x = Math.min(r.reach, li * Math.max(Math.ceil(n + 1 - room / li - .01), Math.min(n, Math.round(x / li))));
    x = Math.round(x);
    r.at = [n, x];
    if (Math.abs(r.track.scrollLeft - x) <= 1) return;
    r.track.scrollTo({ left: x, behavior: smooth && !calm.matches ? 'smooth' : 'instant' });
  }
  // Once a slide stops and the finger is off, the row eases to where its pick is fully in view.
  function settle(t) {
    const r = rowEls[t];
    clearTimeout(r.timer);
    r.timer = setTimeout(() => {
      if (r.held || t === 'accessory') return;
      const slid = r.hand;
      r.hand = false;
      if (picks[t] !== now[t]) { picks[t] = now[t]; keep(); }
      if (slid) place(t, true);
    }, 140);
  }
  // How far along the picks a slide has got, counting from where the row was resting.
  function slidTo(r) {
    const s = r.track.scrollLeft, last = r.ids.length - 1, [n, x] = r.at;
    if (s < x) return n * s / x;
    return x < r.reach ? n + (last - n) * (s - x) / (r.reach - x) : n;
  }
  function onSlide(t) {
    const r = rowEls[t];
    paintSlide(t);
    if (t === 'accessory' || !r.track.clientWidth || r.ids.length < 2) return;
    settle(t);
    if (reach(r) !== r.reach) return place(t); // the window changed size, nobody slid
    if (!r.hand) return; // moving to a pick that's already made
    if (!r.reach) return;
    const n = Math.max(0, Math.min(r.ids.length - 1, Math.round(slidTo(r))));
    mark(r, n);
    if (now[t] !== r.ids[n]) { now[t] = r.ids[n]; paintRow(t); drawLook(); }
  }
  function setPick(t, id, smooth) {
    if (!rowEls[t].ids.includes(id) && inRow(t).some(i => i.id === id)) { delete rowFilter[t]; renderRows(); } // the filter was hiding it
    if (!rowEls[t].ids.includes(id)) return;
    clearTimeout(rowEls[t].timer);
    rowEls[t].hand = false;
    picks[t] = now[t] = id;
    if (isOff(t)) { delete off[t]; paintControls(); }
    keep(); paintRow(t); place(t, smooth); drawLook();
  }
  function move(t, by) {
    const r = rowEls[t], n = r.ids.indexOf(picks[t]) + by;
    if (t === 'accessory') { r.track.scrollBy({ left: by * (r.track.children[0]?.getBoundingClientRect().width || 0), behavior: calm.matches ? 'instant' : 'smooth' }); return; }
    if (!locks[t] && n >= 0 && n < r.ids.length) setPick(t, r.ids[n], true);
  }
  /* ---------- the order of each category ---------- */
  // Pinned first, then the hand-made order with anything newer at the end. A category nobody has arranged shows its newest first.
  function inOrder(list) {
    const kinds = Object.keys(TYPES), at = i => { const n = orders[i.type]?.indexOf(i.id) ?? 0; return n < 0 ? Infinity : n; };
    const place = new Map(list.map(i => [i.id, at(i)]));
    return [...list].sort((a, b) => kinds.indexOf(a.type) - kinds.indexOf(b.type) || b.pinned - a.pinned
      || (place.get(a.id) === place.get(b.id) ? 0 : place.get(a.id) - place.get(b.id))
      || (orders[a.type] ? a.addedAt.localeCompare(b.addedAt) : b.addedAt.localeCompare(a.addedAt)) || a.id.localeCompare(b.id));
  }
  // ids is the new order of what was on show. Pieces hidden by a filter or a sport keep their places around them.
  async function saveOrder(type, ids) {
    const shown = new Set(ids), before = orders[type];
    let n = 0;
    const list = orders[type] = ofType(type).map(i => shown.has(i.id) ? ids[n++] : i.id);
    items = inOrder(items); render();
    if (!real) return;
    try { await db.doc('orders/' + type).set({ ids: list }); }
    catch (e) {
      if (orders[type] !== list) return;
      if (before) orders[type] = before; else delete orders[type];
      items = inOrder(items); render(); toast(dbMessage(e));
    }
  }
  // The pieces an item can change places with: the ones in its row, pinned or not like itself.
  const peers = i => { const l = inRow(i.type); return (l.some(x => x.id === i.id) ? l : ofType(i.type)).filter(x => x.pinned === i.pinned).map(x => x.id); };
  function shift(id, by) {
    const i = byId(id), l = peers(i), n = l.indexOf(id), to = n + by;
    if (to < 0 || to >= l.length) return false;
    l.splice(n, 1); l.splice(to, 0, id);
    saveOrder(i.type, l);
    return true;
  }
  // Dragging: a mouse starts by moving, a finger by holding still first, so swipes still slide the row and taps still pick.
  let drag = null;
  function dragging(box) {
    let press = null;
    const end = keepIt => {
      clearTimeout(press?.timer); press = null;
      if (!drag) return;
      const { li, ul, ghost, id, stale } = drag;
      cancelAnimationFrame(drag.frame);
      ghost.remove(); li.classList.remove('lifted');
      const ids = [...ul.children].map(idIn), moved = drag.from !== ids.join();
      drag = null;
      addEventListener('click', noClick, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', noClick, { capture: true }), 60);
      if (moved) { for (const t in rowEls) rowEls[t].sig = ''; renderCloset.html = ''; }
      if (moved && keepIt) saveOrder(byId(id).type, ids); else if (moved || stale) render();
    };
    const noClick = e => { e.preventDefault(); e.stopPropagation(); };
    const idIn = li => { const b = li.querySelector('.piece'); return b.dataset.pick || b.dataset.open; };
    function start() {
      const { li, x, y } = press, ul = li.parentElement, r = li.querySelector('.pic').getBoundingClientRect(), id = idIn(li);
      clearTimeout(press.timer);
      if (!byId(id) || ul.children.length < 2) { press = null; return; }
      const ghost = li.querySelector('.pic').cloneNode(true);
      ghost.classList.add('ghost');
      Object.assign(ghost.style, { width: r.width + 'px', height: r.height + 'px' });
      document.body.append(ghost);
      li.classList.add('lifted');
      drag = { li, ul, ghost, id, x, y, dx: x - r.left, dy: y - r.top, from: [...ul.children].map(idIn).join(), scroller: ul.closest('.track') || ul.closest('.closet') };
      if (press.touch) navigator.vibrate?.(10);
      step();
    }
    // Runs each frame, so holding a piece at the edge keeps the row sliding under it.
    function step() {
      const { li, ul, ghost, x, y, dx, dy, scroller } = drag, b = scroller.getBoundingClientRect(), across = scroller.classList.contains('track');
      ghost.style.transform = `translate(${x - dx}px,${y - dy}px) scale(1.04)`;
      const near = (v, a, z) => v < a + 44 ? -9 : v > z - 44 ? 9 : 0;
      if (across) scroller.scrollLeft += near(x, b.left, b.right); else scroller.scrollTop += near(y, b.top, b.bottom);
      // The nearest piece it may change places with. Pinned pieces only swap with pinned ones.
      let over = null, least = Infinity;
      for (const o of ul.children) {
        if (byId(idIn(o))?.pinned !== byId(drag.id)?.pinned) continue;
        const r = o.getBoundingClientRect(), far = Math.hypot(Math.max(r.left - x, 0, x - r.right), across ? 0 : Math.max(r.top - y, 0, y - r.bottom));
        if (far < least) { least = far; over = o; }
      }
      if (over && over !== li) {
        const all = [...ul.children], later = all.indexOf(over) > all.indexOf(li), r = over.getBoundingClientRect(), mid = r.left + r.width / 2;
        // Swap once the pointer is past the middle, so two pieces don't flicker back and forth.
        if (later ? x > mid || !across : x < mid || !across) later ? over.after(li) : over.before(li);
      }
      drag.frame = requestAnimationFrame(step);
    }
    box.addEventListener('pointerdown', e => {
      const li = e.target.closest('.piece')?.closest('li');
      if (!li || e.button || drag || !e.isPrimary || (box.id === 'list' && $('sort').value !== 'type')) return;
      const touch = e.pointerType !== 'mouse';
      press = { li, x: e.clientX, y: e.clientY, touch, id: e.pointerId };
      if (touch) press.timer = setTimeout(() => press && start(), 380);
    });
    addEventListener('pointermove', e => {
      if (drag && press?.id === e.pointerId) { drag.x = e.clientX; drag.y = e.clientY; return; }
      if (!press || press.id !== e.pointerId || Math.hypot(e.clientX - press.x, e.clientY - press.y) < 7) return;
      if (press.touch) { clearTimeout(press.timer); press = null; } // it's a swipe
      else { start(); if (drag) { drag.x = e.clientX; drag.y = e.clientY; } }
    });
    addEventListener('pointerup', e => { if (press?.id === e.pointerId) end(true); });
    addEventListener('pointercancel', e => { if (press?.id === e.pointerId) end(false); });
    addEventListener('keydown', e => { if (e.key === 'Escape' && drag && press) { e.preventDefault(); end(false); } });
    box.addEventListener('touchmove', e => { if (drag) e.preventDefault(); }, { passive: false });
    box.addEventListener('contextmenu', e => { if (e.target.closest('.piece') && (drag || press?.touch)) e.preventDefault(); });
  }

  /* ---------- shuffle, and what goes with what ---------- */
  // Read from the name and tags, so new clothes are covered without any setting up.
  const isFootball = i => /\bfootball\b|\bjersey\b/i.test(nameOf(i));
  const isPatterned = i => isFootball(i) || /\b(check(ed|s)?|plaid|tartan|strip(e|es|ed|y)|pattern(ed)?|print(ed)?|floral|camo|paisley|argyle|fair isle)\b/i.test(nameOf(i));
  const isSmart = i => (i.occasions.includes('interview') && !i.occasions.includes('everyday')) || /\b(blazer|suit|waistcoat|tuxedo)\b/i.test(nameOf(i)); // interview or office wear
  const HEAT = { light: 0, medium: 1, warm: 2 };
  // How wrong an outfit is. The silly pairings cost most and are only ever used when locks force them.
  // The softer rules only make a pairing rarer: one shuffle in three ignores them, so it stays varied.
  function clashes(set, soft, playing = sport) {
    const of = t => set.find(i => i.type === t), top = of('top'), over = of('jumper'), layer = of('layer'), bottoms = of('bottoms'), heat = i => HEAT[i?.warmth];
    const uses = set.map(i => i.occasions.filter(o => playing ? o === playing : !SPORTS.includes(o))).filter(l => l.length);
    let bad = 0;
    if (rule('football') && top && over && isFootball(top)) bad += 8;
    if (rule('football') && set.some(isFootball) && set.some(i => i.type !== 'accessory' && isSmart(i))) bad += 8;
    if (rule('heavy') && heat(layer) === 2 && !over && heat(top) === 0) bad += 4;
    if (rule('heavy') && bottoms && /\bshorts\b/i.test(nameOf(bottoms)) && (heat(over) === 2 || heat(layer) === 2)) bad += 4;
    if (soft && uses.length > 1 && !uses[0].some(o => uses.every(l => l.includes(o)))) bad += 1;
    if (soft && rule('patterns') && set.filter(isPatterned).length > 1) bad += 1;
    return bad;
  }
  // Tries a lot of random outfits and keeps the best: first by the rules, then by what hasn't come up lately.
  // Locked pieces always stay, so when they clash it settles for the least bad outfit around them.
  const seenAt = new Map();
  let turn = 0;
  function shuffle() {
    // Now and then it leaves the jumper off, which is when football shirts get their turn. A jumper taken off by hand stays off.
    const bareable = !locks.jumper && off.jumper !== true && !isOff('top') && rowEls.jumper.ids.length > 0;
    const free = Object.keys(rowEls).filter(t => t !== 'accessory' && !locks[t] && rowEls[t].ids.length > 0 && (!isOff(t) || (t === 'jumper' && bareable))), pieces = new Map(items.map(i => [i.id, i]));
    if (!free.length) return;
    const fixed = outfit().filter(i => i.type !== 'accessory' && !free.includes(i.type));
    const now = free.map(t => isOff(t) ? null : picks[t]);
    for (const id of now) if (id) seenAt.set(id, turn);
    turn++;
    const soft = Math.random() < .67, bare = bareable && Math.random() < .3;
    let best = null, least = Infinity;
    for (let n = 0; n < 600; n++) {
      const ids = free.map(t => t === 'jumper' && bareable && Math.random() < .3 ? null : rowEls[t].ids[Math.floor(Math.random() * rowEls[t].ids.length)]), on = ids.filter(Boolean);
      const lately = on.reduce((sum, id) => sum + (seenAt.has(id) ? 1 / (turn - seenAt.get(id)) : 0), 0) / (on.length || 1);
      const score = clashes([...fixed, ...on.map(id => pieces.get(id))], soft) + (bareable && ids.includes(null) !== bare ? 1.5 : 0)
        + lately * .6 + Math.random() * .3 + (ids.every((id, k) => id === now[k]) ? 50 : 0);
      if (score < least) { least = score; best = ids; }
    }
    free.forEach((t, k) => {
      if (best[k] && (best[k] !== picks[t] || isOff(t))) setPick(t, best[k], true);
      else if (!best[k]) { off.jumper = 'shuffle'; paintControls(); keep(); drawLook(); }
    });
  }
  /* ---------- the outfit, laid out flat ---------- */
  const worn = () => isOff('accessory') ? [] : inRow('accessory').filter(i => extras.includes(i.id)); // the accessories in this outfit
  const outfit = () => ['top', 'jumper', 'layer', 'bottoms', 'shoes'].filter(t => !isOff(t)).map(t => inRow(t).find(i => i.id === now[t])).filter(Boolean).concat(worn());
  const shapes = new Map(); // picture address -> height over width, a neckline guess, and the shape of the hem
  const shapeOf = src => shapes.has(src) ? shapes.get(src) : new Promise(ok => {
    const im = new Image();
    im.onload = () => { const v = { k: im.naturalHeight / im.naturalWidth || 1, im, ...outline(im) }; shapes.set(src, v); ok(v); };
    im.onerror = () => ok({ k: 1 });
    im.src = src;
  });
  // The neck points are the two highest spots of the outline, either side of the middle. A hood peaks in the middle, so it gives none.
  function outline(im) {
    try {
      const w = 200, h = Math.round(w * im.naturalHeight / im.naturalWidth), c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(im, 0, 0, w, h);
      const d = x.getImageData(0, 0, w, h).data, topAt = x => { let y = 0; while (y < h && d[(y * w + x) * 4 + 3] < 128) y++; return y; };
      let l = 100, r = 100;
      for (let i = 1; i <= 50; i++) { if (topAt(100 - i) <= topAt(l)) l = 100 - i; if (topAt(99 + i) <= topAt(r)) r = 99 + i; }
      const wide = (r - l) / w, low = Math.round(h * .93), solid = x => x >= 0 && x < w && d[(low * w + x) * 4 + 3] >= 128;
      let hl = 100, hr = 100;
      while (solid(hl - 1)) hl--;
      while (solid(hr)) hr++;
      return { neck: wide > .1 && wide < .45 ? [l / w, r / w, Math.min(topAt(l), topAt(r)) / h, wide * w / h] : null, hem: hr - hl > 40 ? { l: hl / w, r: hr / w } : null, edge: edgeOf(im) };
    } catch { return {}; }
  }
  // The bottom edge of the body: where it starts and ends across the picture, and how far down it is along the way.
  // It's followed from the middle outwards and ends where the outline turns up, at a side seam, a ribbed hem that
  // draws in, a shirt tail or a sleeve. So whatever hangs from it can never stick out past the sides.
  const HEM = 48;
  function edgeOf(im) {
    const w = 600, h = Math.round(w * im.naturalHeight / im.naturalWidth), c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(im, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data, cols = Array.from({ length: w }, (_, i) => { let y = h - 1; while (y >= 0 && d[(y * w + i) * 4 + 3] < 128) y--; return y + 1; });
    const NEAR = 6, STEEP = .5, end = by => { let i = w / 2; while (cols[i + by * NEAR] > 0 && Math.abs(cols[i + by * NEAR] - cols[i]) <= NEAR * STEEP) i += by; return i - by * 3; };
    const l = end(-1), r = end(1);
    if (r - l < w * .15) return null;
    const raw = Array.from({ length: HEM + 1 }, (_, i) => cols[Math.round(l + (r - l) * i / HEM)] / h);
    return { l: l / w, r: r / w, low: raw.map((_, i) => { const near = raw.slice(Math.max(0, i - 3), i + 4); return near.reduce((a, b) => a + b) / near.length; }) };
  }
  // The opening of a jumper, or the whole collar of a top, in fractions of its picture. Falls back to typical proportions.
  function neckBox(p) {
    const n = p.i.neck;
    if (n && !p.i.useOriginal) return [n.l, n.r, n.t, n.b];
    if (!p.neck) return null;
    const [l, r, t, deep] = p.neck, out = p.i.type === 'top' ? (r - l) * .15 : 0;
    return [l - out, r + out, t, t + deep * (p.i.type === 'top' ? .85 : .4)];
  }
  // Typical laid-flat sizes in cm, so pieces are drawn in proportion to each other. The shape tells a coat from a jacket and shorts from trousers.
  const ACROSS = [[/watch|ring\b|bracelet/i, 14], [/glasses|shades/i, 16], [/bag|backpack|rucksack|tote|holdall/i, 44], [/scarf|tie\b/i, 40], [/belt/i, 28], [/glove|mitten/i, 24]];
  const BODY = 50;
  const LONG = { head: 24, face: 16, neck: 40, wrist: 14, hand: 14, waist: 28, carried: 44 };
  function sizeOf(type, k, name, hem, place) {
    if (type === 'shoes') return k > 1 ? { w: 34 / k, h: 34 } : { w: 36, h: 36 * k }; // a pair seen from above is as long as the shoe
    if (type === 'accessory') { // the longer side, by what the name says it is, or else where it's worn
      const long = ACROSS.find(([word]) => word.test(name))?.[1] || LONG[place] || 24;
      return k > 1 ? { w: long / k, h: long } : { w: long, h: long * k };
    }
    const h = type === 'bottoms' ? (k < 1.25 ? 54 : 114) : type === 'layer' ? (k > 1.2 ? 108 : 73) : type === 'jumper' ? 71 : 77;
    // A wide-cut top is drawn as wide as the others across the body, and at most a touch longer than its picture.
    const body = type === 'top' && hem ? (hem.r - hem.l) * h / k : 0;
    if (body > BODY) return { w: h / k * BODY / body, h: Math.min(h, h * BODY / body * 1.06) };
    return { w: h / k, h };
  }
  let lookRun = 0;
  async function drawLook() {
    const run = ++lookRun, set = outfit();
    paintWear();
    const pieces = await measure(set);
    if (run !== lookRun) return; // the row has moved on
    drawLook.pieces = pieces;
    layLook();
  }
  // An item can have a second picture just for the outfit, such as shoes from above. Until that's downloaded, the main one stands in.
  const dressed = i => i.wornImageId && !i.open && assets.url(i.wornImageId) ? { ...i, imageId: i.wornImageId, thumbId: i.wornThumbId, useOriginal: false, neck: i.neckWorn, opening: i.openingWorn } : i;
  const measure = set => Promise.all(set.map(dressed).map(async i => { const src = pic(i, true), front = i.open && i.frontId ? url(i.frontId) : ''; const { k, im, neck, hem, edge } = await shapeOf(src); const inside = i.open && i.insideId ? (await shapeOf(url(i.insideId))).im : null; if (front) await shapeOf(front); return { i, src, front, im, neck, edge, inside, ...sizeOf(i.over ? 'top' : i.type, k, nameOf(i), hem, placeOf(i)) }; }));
  function layLook() {
    const box = $('stage'), pieces = drawLook.pieces || [];
    if (pieces.length) { lay(box, pieces); lay($('mini'), pieces); }
    else { box.innerHTML = answered ? '<p>Pick something from the rows to see it here.</p>' : ''; $('mini').innerHTML = box.sig = $('mini').sig = ''; }
  }
  const isLong = p => (p.full?.[1] ?? p.h) > 60; // trousers, not shorts
  const LOOK = { trousers: .9, shoes: 1.2, tuck: .45, tall: .93 }; // the last two: the part of a shoe behind the hem, and how much of the panel an outfit fills
  const WEAR = 22; // cm kept free under a jacket for its button
  function lay(box, pieces) {
    const cw = box.clientWidth, ch = box.clientHeight;
    if (!cw || !ch) return;
    // As worn, in one column. Under a jumper, a top shows only as a strip of hem and as a collar drawn inside the neckline.
    // Bottoms tuck under the hem. A closed jacket would hide everything, so it goes beside until it's put on.
    const of = t => pieces.find(p => p.i.type === t), top = of('top'), jumper = of('jumper'), bottoms = of('bottoms'), shoes = of('shoes');
    let layer = of('layer');
    // In the Outfit panel, trousers are drawn a little smaller than life and shoes a little bigger, which looks right on a flat outfit.
    const mini = box.id === 'mini', home = mini || box.id === 'stage', // the phone's miniature is drawn just like the panel
      tag = mini ? 'span' : 'button', scale = (p, by) => { p.full ??= [p.w, p.h]; p.w = p.full[0] * by; p.h = p.full[1] * by; };
    if (bottoms) scale(bottoms, home && isLong(bottoms) ? LOOK.trousers : 1);
    if (shoes) scale(shoes, home && bottoms && isLong(bottoms) ? LOOK.shoes : 1); // with shorts the whole shoe shows, so it stays as it is
    const upper = top || jumper, column = [top, jumper, bottoms, shoes].filter(Boolean), jacketInside = !!layer && (!upper || (home && jacketOn));
    if (jacketInside) column.push(layer);
    const mid = Math.max(0, ...column.map(p => p.w)) / 2;
    // Where the body ends, which is above the end of the picture when the sleeves hang lower.
    const body = p => p.edge ? Math.max(...p.edge.low) * p.h : p.h;
    const isCoat = p => p.i.type === 'layer' && p.h > 90; // long enough to hang well below the hips
    let y = 0;
    for (const p of pieces) { p.z = 1; p.hang = null; p.collar = ''; p.turned = ''; p.x = mid - p.w / 2; }
    if (top) { top.y = 0; top.z = 3; y = body(top); }
    if (jumper) {
      jumper.y = 0; jumper.z = 4; y = body(jumper);
      const through = top && jumper.inside && showIn(jumper, top);
      if (through) { top.hang = through; top.z = 5; }
      else if (top) {
        y += SHOWS;
        top.hang = hangIn(jumper, top);
        if (!jumper.i.over) jumper.collar = collarIn(jumper, top);
      }
    }
    if (jacketInside) {
      // A jacket that's on covers what's under it, which then shows only inside its collar. A long coat hangs over the trousers.
      layer.y = 0; layer.z = 5; y = isCoat(layer) ? 71 : body(layer);
      for (const p of [top, jumper]) if (p) { p.collar = ''; p.hang = { src: BLANK, x: mid, y: 0, w: .01, h: .01, front: '' }; }
      if (upper) layer.hang = overWhat(layer, jumper, top);
    }
    if (bottoms) { bottoms.y = y ? y - 7 : 0; bottoms.z = 2; y = bottoms.y + bottoms.h; }
    if (shoes) { shoes.y = y ? y + (bottoms && isLong(bottoms) ? (shoes.h > shoes.w ? (home ? -LOOK.tuck * shoes.h : -5) : -2) : 2) : 0; }
    if (shoes) shoes.pair = home && bottoms ? pairUnder(bottoms, shoes) : null;
    const on = jacketInside && layer;
    if (on) layer = null;
    // Every accessory goes where it's worn: hats and glasses above the collar, a scarf over it, a belt on the waistband, watches
    // at the cuff and a bag in the hand. Only one with no known place goes beside, under the jacket if that's there.
    const small = pieces.filter(p => p.i.type === 'accessory'), tall = Math.max(150, y), GAP = 6, at = (...where) => small.filter(p => where.includes(placeOf(p.i)));
    const outer = on || jumper || top, cuffs = outer && outer.im && cuffsOf(outer), set = new Set(), put = (p, x, y) => { p.x = x; p.y = y; p.z = 7; set.add(p); };
    let up = -3;
    if (column.length) for (const p of [...at('face'), ...at('head')]) { put(p, mid - p.w / 2, up - p.h); up = p.y - 3; }
    if (outer) at('neck').forEach((p, n) => put(p, mid - p.w / 2, 1 + n * 4));
    if (bottoms) for (const p of at('waist')) {
      const [w, h] = p.full ??= [p.w, p.h];
      if (w > h * 2.5) { const [l, r] = bottoms.im ? spanOf(bottoms, 7 / bottoms.h, 11 / bottoms.h) : [.1, .9]; p.w = bottoms.w * (r - l) + 1; p.h = h * p.w / w; } // a belt laid out straight spans the waistband
      put(p, mid - p.w / 2, bottoms.y + 9 - p.h / 2);
    }
    if (cuffs) {
      const down = [0, 0], clear = 2, bodyOf = (q, from, to) => {
        if (q === outer && !isCoat(q) && q.edge) return [q.x + q.edge.l * q.w, q.x + q.edge.r * q.w];
        const [a, b] = (q === bottoms || q === outer && isCoat(q)) && q.im ? spanOf(q, (from - q.y) / q.h, (to - q.y) / q.h) : [0, 1]; // trousers are narrower at the waist than at the hem, and a coat below its sleeves
        return [q.x + a * q.w, q.x + b * q.w];
      };
      // A watch or bracelet goes across the arm, square to the sleeve and about as wide as its cuff. One pictured upright, with
      // the strap running up and down, gets a quarter turn, which puts the top of the dial on the outside. It hangs clear of the
      // cuff, further along the arm, and always at a slight angle, as an arm does even when the sleeve is pictured straight.
      const APART = 3, tilt = lean => Math.max(14, Math.min(26, lean));
      const turn = (p, side, lean, across) => {
        const [w, h] = p.full ??= [p.w, p.h], upright = h > w * 1.15, by = Math.min(1, Math.max(9.5, Math.min(12, across * 1.05)) / Math.max(w, h));
        const deg = (side ? -lean : lean) + (upright ? (side ? 90 : -90) : 0), a = deg * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), iw = w * by, ih = h * by, pc = v => (v * 100).toFixed(2) + '%';
        p.w = iw * c + ih * s; p.h = iw * s + ih * c;
        p.turned = `<img class="cloth" src="${esc(p.src)}" alt="" draggable="false" style="position:absolute;left:${pc((1 - iw / p.w) / 2)};top:${pc((1 - ih / p.h) / 2)};width:${pc(iw / p.w)};height:${pc(ih / p.h)};transform:rotate(${deg.toFixed(1)}deg)">`;
      };
      // A watch is always on the wearer's left wrist, which is the right of the screen. Everything else takes the other hand first,
      // and stays there when a jacket, or the button to take it off, is on the right.
      const hold = (p, side, wraps) => {
        const [fx, fy, sleeve, across] = cuffs[side], lean = tilt(sleeve), room = wraps && !isCoat(outer) ? 4 : clear, short = fy * outer.h < (isCoat(outer) ? 71 : body(outer)) * .75; // bare arms: a bag hangs level with the hem, and a watch stays up by the sleeve so it doesn't look adrift
        if (wraps) turn(p, side, short ? 14 : lean, short ? 9 : across * outer.w);
        const top = (short && !wraps ? body(outer) - p.h * (p.h > 20 ? .2 : .6) : outer.y + fy * outer.h + (wraps ? APART : 1)) + down[side];
        const by = column.filter(q => q === outer ? short || isCoat(q) : q === bottoms || q === shoes).filter(q => q.y < top + p.h && q.y + (q === outer ? body(q) : q.h) > top).map(q => bodyOf(q, top, top + p.h)), out = wraps && !short ? Math.tan(lean * Math.PI / 180) * (APART + down[side] + p.h / 2) : 0, cx = outer.x + fx * outer.w + (side ? out : -out);
        put(p, (side ? Math.max(cx, ...by.map(b => b[1] + room + p.w / 2)) : Math.min(cx, ...by.map(b => b[0] - room - p.w / 2))) - p.w / 2, top);
        down[side] += p.h + 2;
      };
      const isWatch = p => placeOf(p.i) === 'wrist' && /watch/i.test(nameOf(p.i)), watches = small.filter(isWatch), full = layer || on;
      watches.forEach(p => hold(p, 1, true));
      [...at('wrist'), ...at('hand')].filter(p => !isWatch(p)).forEach((p, n) => hold(p, full ? 0 : n % 2, placeOf(p.i) === 'wrist'));
      at('carried').forEach((p, n) => hold(p, full ? 0 : (n + (watches.length ? 0 : 1)) % 2));
    }
    const edgeAt = (from, to) => Math.max(0, ...column.filter(p => p.y < to && p.y + p.h > from).map(p => p.x + p.w)); // how far right the outfit reaches there
    // Lines of the rest, longer ones only when they would otherwise run past the shoes.
    const rest = small.filter(p => !set.has(p)), lines = most => rest.reduce((all, p) => { const l = all.at(-1); if (l && l.w + GAP + p.w <= most) { l.w += GAP + p.w; l.h = Math.max(l.h, p.h); l.set.push(p); } else all.push({ w: p.w, h: p.h, set: [p] }); return all; }, []);
    const high = l => l.reduce((n, r) => n + r.h + GAP, 0);
    let most = layer ? layer.w * .8 : 30, under;
    do { under = lines(most); most *= 1.3; } while (high(under) + (layer ? layer.h + WEAR : 0) > tall && most < 400);
    const place = (x, y) => { for (const r of under) { let l = x - r.w / 2; for (const p of r.set) { p.x = l; p.y = y + (r.h - p.h) / 2; l += p.w + GAP; } y += r.h + GAP; } };
    if (layer) {
      layer.y = Math.max(0, (tall - layer.h - WEAR - high(under)) / 2);
      layer.x = Math.max(edgeAt(layer.y, layer.y + layer.h), ...[...set].filter(p => p.y < layer.y + layer.h && p.y + p.h > layer.y).map(p => p.x + p.w)) + 3; // clear of a watch too
      place(layer.x + layer.w / 2, layer.y + layer.h + WEAR);
    } else if (under.length) {
      const y = Math.max(4, Math.min(upper ? body(upper) + GAP : 4, tall - high(under)));
      place((column.length ? edgeAt(y, y + high(under)) + GAP : 0) + Math.max(...under.map(r => r.w)) / 2, y);
    }
    const shown = pieces.map(p => ({ ...p, ...p.hang })); // under a jumper, a top takes up only its strip of hem
    const left = Math.min(...pieces.map(p => p.x)), above = Math.min(...shown.map(p => p.y));
    for (const p of shown) { p.x -= left; p.y -= above; } // a hat or a watch can reach past the clothes
    const W = Math.max(...pieces.map(p => p.x + p.w)) - left, H = Math.max(...shown.map(p => p.y + p.h)), k = Math.min((cw - (mini ? 0 : 8)) / W, (home ? ch * LOOK.tall : ch - 8) / H), ox = (cw - W * k) / 2, oy = (ch - H * k) / 2;
    // The whole of an open overshirt lies behind everything, and its front panels go on again over the top and the bottoms.
    let html = shown.map(p => (p.front ? `<img class="cloth back" src="${esc(p.src)}" alt="" draggable="false" style="left:${(ox + p.x * k).toFixed(1)}px;top:${(oy + p.y * k).toFixed(1)}px;width:${(p.w * k).toFixed(1)}px;height:${(p.h * k).toFixed(1)}px">` : '') + `<${tag} ${mini ? '' : `data-open="${esc(p.i.id)}" aria-label="${esc(nameOf(p.i))}" `}style="left:${(ox + p.x * k).toFixed(1)}px;top:${(oy + p.y * k).toFixed(1)}px;width:${(p.w * k).toFixed(1)}px;height:${(p.h * k).toFixed(1)}px;z-index:${p.z}"${p.turned ? ' class="turned"' : ''}>${p.pair || p.turned || `<img class="cloth" src="${esc(p.front || p.src)}" alt="" draggable="false">`}${p.collar || ''}</${tag}>`).join('');
    // The button that puts the jacket on or takes it off: under it while it's beside, and next to the trousers once it's on.
    const coat = box.id === 'stage' && upper && shown.find(p => p.i.type === 'layer'), wide = on ? 100 : 92;
    const low = coat && Math.max(coat.y + coat.h, ...(on ? shown.filter(p => p.turned && p.x > coat.x + coat.w / 2).map(p => p.y + p.h) : [])); // below a watch on that side
    if (coat) html += `<button class="wearit" data-jacket aria-label="${on ? 'Take off' : 'Wear'} ${esc(nameOf(coat.i))}" style="left:${Math.min(cw - wide, on ? ox + (bottoms ? bottoms.x - left + bottoms.w : coat.x + coat.w * .6) * k + 12 : ox + (coat.x + coat.w / 2) * k - wide / 2).toFixed(1)}px;top:${Math.min(ch - 44, oy + low * k + 10).toFixed(1)}px;width:${wide}px"><span><svg viewBox="0 0 24 18" aria-hidden="true"><path d="M9.8 4.2a2.2 2.2 0 1 1 3 2c-.6.3-.8.7-.8 1.3v.5M12 8 2.6 14.2c-1 .7-.6 2.3.7 2.3h17.4c1.3 0 1.7-1.6.7-2.3z"/></svg>${on ? 'Take off' : 'Wear'}</span></button>`;
    if (box.sig !== html) { box.innerHTML = html; box.sig = html; }
  }
  // A jacket as it looks when it's on: the inside of its back is cut away, and what's worn under it shows there instead,
  // with its collar just inside the top of the opening. Null when nothing inside shows, or it hasn't been traced.
  const overs = new Map();
  function overWhat(jacket, jumper, top) {
    const under = jumper || top, points = jacket.i.opening;
    if (!points || !jacket.im || !under.im) return null;
    const key = [jacket.src, jumper?.src, top?.src].join(' ');
    if (!overs.has(key)) {
      let src = '';
      try {
        const { naturalWidth: w, naturalHeight: h } = jacket.im, k = w / jacket.w, sheet = () => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }); return [c, c.getContext('2d')]; }, [c, x] = sheet();
        const xs = points.map(p => p[0] * w), ys = points.map(p => p[1] * h), mid = (Math.min(...xs) + Math.max(...xs)) / 2, high = Math.min(...ys), deep = Math.max(...ys) - high;
        const trace = () => { x.beginPath(); points.forEach(([a, b]) => x.lineTo(a * w, b * h)); x.closePath(); };
        const n = neckBox(under), uw = under.w * k, uh = under.h * k, ux = mid - uw * (n ? (n[0] + n[1]) / 2 : .5), uy = high + deep * .1 - uh * (n ? n[2] : 0);
        x.drawImage(jacket.im, 0, 0);
        x.globalCompositeOperation = 'destination-out'; trace(); x.fill();
        x.globalCompositeOperation = 'destination-over'; // from here on, only behind the jacket, front to back
        trace(); x.clip();
        if (jumper && top?.im) {
          const gap = jumper.inside && showIn(jumper, top) && gaps.get(jumper.src + ' ' + top.src), o = neckBox(jumper), t = neckBox(top);
          if (gap) x.drawImage(gap.c, ux + gap.l * uw, uy + gap.t * uh, gap.w * uw, gap.h * uh);
          else if (o && t) {
            const [l, r, a, b] = o, sx = (r - l) / (t[1] - t[0]), sy = (b - a) / (t[3] - t[2]), [collar, y] = sheet();
            y.beginPath(); y.ellipse(ux + (l + r) / 2 * uw, uy + a * uh, (r - l) / 2 * uw, (b - a) * uh, 0, 0, Math.PI); y.clip();
            y.drawImage(top.im, ux + (l - t[0] * sx) * uw, uy + (a - t[2] * sy) * uh, sx * uw, sy * uh);
            x.drawImage(collar, 0, 0);
          }
        }
        x.drawImage(under.im, ux, uy, uw, uh);
        src = c.toDataURL('image/png');
      } catch {}
      overs.set(key, src);
    }
    return overs.get(key) ? { src: overs.get(key) } : null;
  }
  // The end of each sleeve, as fractions of the picture: followed in from each side until the outline turns up into the armpit or drops to the body's hem.
  const sleeves = new Map();
  function cuffsOf(p) {
    if (!sleeves.has(p.src)) {
      let got = null;
      try {
        const w = 200, h = Math.round(w * p.im.naturalHeight / p.im.naturalWidth), c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(p.im, 0, 0, w, h);
        const d = x.getImageData(0, 0, w, h).data, low = i => { let y = h - 1; while (y >= 0 && d[(y * w + i) * 4 + 3] < 128) y--; return y + 1; };
        const end = (from, by) => {
          const seen = [];
          let most = 0;
          for (let n = 0; n < w * .45; n++) { const i = from + by * n, y = low(i); if (y < most - h * .04 || (n > w * .04 && y > most + h * .08)) break; most = Math.max(most, y); seen.push([i, y]); }
          const tip = seen.filter(([, y]) => y > most - h * .04);
          // How far the arm leans out from straight down, in degrees, by the outside edge of the sleeve above the cuff.
          const edge = y => { let n = 0; while (n < w / 2 && d[(Math.round(y) * w + from + by * n) * 4 + 3] < 128) n++; return n; }, lower = most - h * .06, upper = most - h * .3;
          const lean = Math.max(0, Math.min(35, Math.atan2(edge(upper) - edge(lower), lower - upper) * 180 / Math.PI));
          return [(tip[0][0] + tip.at(-1)[0] + 1) / 2 / w, tip.reduce((n, t) => n + t[1], 0) / tip.length / h, lean, tip.length / w];
        };
        got = [end(0, 1), end(w - 1, -1)];
      } catch {}
      sleeves.set(p.src, got);
    }
    return sleeves.get(p.src);
  }
  // Which columns of a stretch of the picture hold anything, as runs [from, to] in fractions of its width.
  function runsOf(im, top, bottom) {
    const w = 400, h = Math.max(1, Math.round(w * im.naturalHeight / im.naturalWidth)), c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(im, 0, 0, w, h);
    const y = Math.min(h - 1, Math.floor(top * h)), tall = Math.max(1, Math.round((bottom - top) * h)), d = x.getImageData(0, y, w, tall).data, runs = [];
    for (let i = 0, on = false; i < w; i++) {
      let full = false;
      for (let j = 0; j < tall && !full; j++) full = d[(j * w + i) * 4 + 3] > 60;
      if (full && !on) runs.push([i / w, 1]);
      if (!full && on) runs.at(-1)[1] = i / w;
      on = full;
    }
    return runs.filter(([a, b]) => b - a > .02);
  }
  // How far across a picture reaches between two heights, all as fractions of it.
  const spans = new Map();
  function spanOf(p, from, to) {
    const a = Math.max(0, Math.min(.98, from)).toFixed(2), b = Math.max(+a + .02, Math.min(1, to)).toFixed(2), key = [p.src, a, b].join(' ');
    if (!spans.has(key)) {
      let got = [0, 1];
      try { const r = runsOf(p.im, +a, +b); if (r.length) got = [r[0][0], r.at(-1)[1]]; } catch {}
      spans.set(key, got);
    }
    return spans.get(key);
  }
  // The middle of each trouser leg across the picture, read as low as the hems are at full width, as a hem can slope. Legs that touch there count as half the hem each.
  const legs = new Map();
  function legsOf(p) {
    if (!legs.has(p.src)) {
      let got = null;
      try {
        let most = 0;
        for (let y = .98; y > .84; y -= .02) {
          const r = runsOf(p.im, y, y + .004), wide = r.reduce((n, [a, b]) => n + b - a, 0);
          if (r.length === 2 && wide > most * 1.04) { most = wide; got = r.map(([a, b]) => (a + b) / 2); }
        }
        if (!got) { const r = runsOf(p.im, .96, .964), l = r[0][0], w = r.at(-1)[1] - l; got = [l + w / 4, l + w * 3 / 4]; }
      } catch {}
      legs.set(p.src, got);
    }
    return legs.get(p.src);
  }
  // A picture of a pair, cut at the clear gap between the two shoes. Null when they touch or overlap.
  const pairs = new Map();
  function halvesOf(p) {
    if (!pairs.has(p.src)) {
      let got = null;
      try {
        const r = runsOf(p.im, 0, 1), { naturalWidth: iw, naturalHeight: ih } = p.im;
        if (r.length === 2 && Math.min(...r.map(([a, b]) => b - a)) > .25) {
          const cut = (r[0][1] + r[1][0]) / 2, front = runsOf(p.im, LOOK.tuck, 1), seen = front.length === 2 ? front : r; // the middle of the part that shows below a hem
          got = [[0, cut], [cut, 1]].map(([a, b], n) => {
            const from = Math.round(a * iw), c = Object.assign(document.createElement('canvas'), { width: Math.round(b * iw) - from, height: ih }), x = c.getContext('2d', { willReadFrequently: true });
            x.drawImage(p.im, -from, 0);
            const d = x.getImageData(0, 0, c.width, ih).data;
            let low = d.length - 1;
            while (low > 0 && d[low] < 128) low -= 4;
            return { src: c.toDataURL('image/png'), w: c.width / iw, mid: ((seen[n][0] + seen[n][1]) / 2 * iw - from) / c.width, low: (Math.floor(low / 4 / c.width) + 1) / ih, wide: r[n][1] - r[n][0] };
          });
        }
      } catch {}
      pairs.set(p.src, got);
    }
    return pairs.get(p.src);
  }
  // Each shoe centred under its own leg, toes level. The two never overlap, however narrow the legs are.
  function pairUnder(bottoms, shoes) {
    const at = bottoms.im && legsOf(bottoms), two = shoes.im && halvesOf(shoes);
    if (!at || !two) return null;
    const cm = at.map(f => bottoms.x + f * bottoms.w), least = (two[0].wide + two[1].wide) / 2 * shoes.w + 1, more = Math.max(0, least - (cm[1] - cm[0])) / 2;
    cm[0] -= more; cm[1] += more;
    const low = Math.max(two[0].low, two[1].low), x = two.map((s, n) => cm[n] - s.mid * s.w * shoes.w), l = Math.min(...x), r = Math.max(...x.map((v, n) => v + two[n].w * shoes.w)), pc = v => (v * 100).toFixed(2) + '%';
    const html = two.map((s, n) => `<img class="cloth" src="${s.src}" alt="" draggable="false" style="position:absolute;left:${pc((x[n] - l) / (r - l))};top:${pc(low - s.low)};width:${pc(s.w * shoes.w / (r - l))};height:100%">`).join('');
    shoes.x = l; shoes.w = r - l;
    return html;
  }
  // The strip of a top that hangs out below a jumper. It's bent to run parallel to the jumper's hem, no wider
  // than it, and rounded up under it at both ends. The strip starts out of sight behind the jumper.
  const SHOWS = 1.75, BEHIND = 4, hangs = new Map(); // cm
  function hangIn(jumper, top) {
    const edge = jumper.edge, own = top.edge;
    if (!edge || !own) return { src: BLANK, x: jumper.x + jumper.w / 2, y: jumper.y, w: .01, h: .01 }; // no clear hem to follow: only the collar shows
    const at = (v, f) => { const i = Math.min(HEM - 1e-6, f * HEM), n = i | 0; return v[n] + (v[n + 1] - v[n]) * (i - n); };
    const w = (edge.r - edge.l) * jumper.w, from = Math.min(...edge.low) * jumper.h - BEHIND, h = jumper.h + SHOWS - from;
    const key = jumper.src + ' ' + top.src;
    if (!hangs.has(key) && top.im) {
      const px = 14, c = Object.assign(document.createElement('canvas'), { width: Math.round(w * px), height: Math.round(h * px) }), x = c.getContext('2d'), { naturalWidth: iw, naturalHeight: ih } = top.im;
      const scale = ih / top.h, round = 1.6;
      for (let i = 0; i < c.width; i++) {
        const f = (i + .5) / c.width, side = Math.min(f, 1 - f) * w, depth = SHOWS * (side < round ? Math.sqrt(1 - (1 - side / round) ** 2) : 1);
        const end = at(edge.low, f) * jumper.h + depth - from, tall = Math.min(end, BEHIND + SHOWS);
        x.drawImage(top.im, (own.l + (own.r - own.l) * f) * iw, at(own.low, f) * ih - tall * scale, 1, tall * scale, i, (end - tall) * px, 1, tall * px);
      }
      hangs.set(key, c.toDataURL('image/png'));
    }
    return { src: hangs.get(key) || top.src, x: jumper.x + edge.l * jumper.w, y: jumper.y + from, w, h };
  }
  // The top's collar, fitted to the jumper's neckline and cut to its shape, so no shoulder or sleeve can show.
  function collarIn(jumper, top) {
    const o = neckBox(jumper), c = neckBox(top);
    if (!o || !c) return '';
    const pc = v => (v * 100).toFixed(2) + '%', [l, r, t, b] = o, sx = (r - l) / (c[1] - c[0]), sy = (b - t) / (c[3] - c[2]);
    const curve = Array.from({ length: 25 }, (_, i) => { const a = Math.PI * i / 24; return pc((l + r) / 2 + (r - l) / 2 * Math.cos(a)) + ' ' + pc(t + (b - t) * Math.sin(a)); });
    return `<span class="collar" style="clip-path:polygon(${curve.join()})"><img src="${esc(top.src)}" alt="" draggable="false" style="left:${pc(l - c[0] * sx)};top:${pc(t - c[2] * sy)};width:${pc(sx)};height:${pc(sy)}"></span>`;
  }
  // Under an open overshirt, a top shows only between the button edges. insideId is a mask of that gap, the same shape as the open view.
  const gaps = new Map();
  function showIn(shirt, top) {
    const key = shirt.src + ' ' + top.src;
    if (!gaps.has(key)) {
      let got = null;
      try {
        const w = 700, k = w / shirt.w, h = Math.round(shirt.h * k), c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(shirt.inside, 0, 0, w, h);
        const d = x.getImageData(0, 0, w, h).data;
        let l = w, r = 0, t = h, b = 0;
        for (let i = 3, n = 0; i < d.length; i += 4, n++) if (d[i] > 40) { const px = n % w, py = n / w | 0; l = Math.min(l, px); r = Math.max(r, px); t = Math.min(t, py); b = Math.max(b, py); }
        if (r > l && b > t) {
          const mid = (l + r) / 2, neck = neckBox(top), middle = neck ? (neck[0] + neck[1]) / 2 : .5;
          x.globalCompositeOperation = 'source-in';
          x.drawImage(top.im, mid - top.w * k * middle, NAPE * k, top.w * k, top.h * k);
          const o = Object.assign(document.createElement('canvas'), { width: r - l + 1, height: b - t + 1 });
          o.getContext('2d').drawImage(c, -l, -t);
          got = { c: o, src: o.toDataURL('image/png'), l: l / w, t: t / h, w: o.width / w, h: o.height / h };
        }
      } catch {}
      gaps.set(key, got);
    }
    const g = gaps.get(key);
    return g && { src: g.src, x: shirt.x + g.l * shirt.w, y: shirt.y + g.t * shirt.h, w: g.w * shirt.w, h: g.h * shirt.h };
  }
  const NAPE = 4; // cm of the shirt's collar standing above the top's neckline
  const stageSize = new ResizeObserver(layLook);
  stageSize.observe($('stage'));
  stageSize.observe($('mini'));

  function useInOutfit(i, type = i.type) {
    delete rowFilter[type];
    if (sport ? !i.occasions.includes(sport) : sportOnly(i)) setSport(sportOnly(i) ? i.occasions[0] : '');
    renderRows();
    $('item').close();
    show('home');
    select(type);
    if (type !== 'accessory') setPick(type, i.id); else if (isOff(type) || !extras.includes(i.id)) wearExtra(i.id);
    rowEls[type].el.scrollIntoView({ block: 'nearest' });
  }

  /* ---------- closet ---------- */
  const opts = (map, all) => `<option value="">${all}</option>` + map.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
  function buildFilters() {
    const brands = [...new Map(items.filter(i => i.brand).map(i => [i.brand.trim().toLowerCase(), i.brand.trim()])).entries()].sort();
    const used = Object.keys(COLOURS).filter(c => items.some(i => i.colours.includes(c)));
    const defs = {
      type: ['Type', Object.entries(TYPES).map(([k, v]) => [k, v[0]])], colour: ['Colour', used.map(c => [c, c[0].toUpperCase() + c.slice(1)])],
      occasion: ['Occasion', Object.entries(OCCASIONS)], warmth: ['Warmth', Object.entries(WARMTH)], brand: ['Brand', brands],
    };
    const sig = JSON.stringify(defs);
    if (buildFilters.sig === sig) return;
    buildFilters.sig = sig;
    $('filters').innerHTML = Object.entries(defs).map(([k, [l, o]]) => `<label for="f-${k}">${l}<select id="f-${k}" data-filter="${k}">${opts(o, 'Any')}</select></label>`).join('');
    for (const k in filter) { const s = $('f-' + k); s.value = filter[k]; if (s.value !== filter[k]) { filter[k] = ''; s.value = ''; } }
  }
  function renderCloset() {
    paintPdf();
    buildFilters();
    const q = $('q').value.trim().toLowerCase(), sort = $('sort').value, on = Object.values(filter).filter(Boolean).length;
    $('filterbtn').textContent = on ? `Filter (${on})` : 'Filter';
    $('clear').hidden = !on && !q;
    // Sport-only clothes stay hidden until ticked, or until the occasion filter asks for them.
    const showSport = $('sportshow').checked || SPORTS.includes(filter.occasion);
    paintSell();
    $('sporttick').hidden = !items.some(sportOnly);
    let list = items.filter(i => (!q || (nameOf(i) + ' ' + (i.brand || '')).toLowerCase().includes(q))
      && (!filter.type || i.type === filter.type) && (!filter.colour || i.colours.includes(filter.colour))
      && (!filter.occasion || i.occasions.includes(filter.occasion)) && (!filter.warmth || i.warmth === filter.warmth)
      && (!filter.brand || (i.brand || '').trim().toLowerCase() === filter.brand));
    const found = list.length;
    if (!showSport) list = list.filter(i => !sportOnly(i));
    const keys = Object.keys(COLOURS), c = i => i.colours.length ? keys.indexOf(i.colours[0]) : 99;
    if (sort === 'newest') list = [...list].sort((a, b) => (b.addedAt || '').localeCompare(a.addedAt || ''));
    if (sort === 'colour') list = [...list].sort((a, b) => c(a) - c(b));
    const w = i => stats.get(i.id) || { n: 0, last: '' }, cost = i => costOf(i) ?? (priced(i) ? 1e9 : i.gift ? 2e9 : 3e9);
    if (sort === 'most') list = [...list].sort((a, b) => w(b).n - w(a).n || w(b).last.localeCompare(w(a).last));
    if (sort === 'least') list = [...list].sort((a, b) => w(a).n - w(b).n || w(a).last.localeCompare(w(b).last));
    if (sort === 'stale') list = [...list].sort((a, b) => w(a).last.localeCompare(w(b).last));
    if (sort === 'cost') list = [...list].sort((a, b) => cost(a) - cost(b));
    const sub = i => i.sample || !wearsReady ? '' : sort === 'most' || sort === 'least' ? times(w(i).n) : sort === 'stale' ? (w(i).last ? 'Last worn ' + dateText(w(i).last, true) : 'Not worn yet')
      : sort === 'cost' ? (i.gift ? 'Gift' : !priced(i) ? 'No price' : costOf(i) == null ? 'Not worn yet' : money(costOf(i)) + ' a wear') : '';
    const grid = l => `<ul class="grid">${l.map(i => `<li>${tile(i, sub(i))}</li>`).join('')}</ul>`;
    const html = !answered && !items.length ? '' : !list.length ? `<p class="empty">${found ? 'Only sport clothes match. Tick “Show sport clothes” to see them.' : 'Nothing matches. Clear the search or filters to see everything.'}</p>`
      : sort === 'type' ? Object.keys(TYPES).map(t => { const l = list.filter(i => i.type === t); return l.length ? `<h3>${TYPES[t][0]}<span>(${l.length})</span></h3>` + grid(l) : ''; }).join('')
      : `<h3>${list.length} ${list.length === 1 ? 'item' : 'items'}</h3>` + grid(list);
    if (renderCloset.html !== html) { $('list').innerHTML = html; renderCloset.html = html; }
  }

  /* ---------- the whole wardrobe as a PDF, to keep or print ---------- */
  let making = false;
  const paintPdf = () => { const b = $('pdf'); b.hidden = !real; b.disabled = making; b.textContent = making ? 'Making PDF…' : 'Save as PDF'; };
  function pdfLines(i) {
    const bought = [i.boughtWhere, i.boughtWhen].filter(Boolean).join(', '), cost = i.gift ? 'Gift' : !priced(i) ? '' : money(i.price) + (i.owned > 1 ? ' each' : '');
    return [[i.brand, i.size].filter(Boolean).join(', '), cost && bought ? `${cost}, ${bought}` : cost || bought, i.owned > 1 ? `You own ${i.owned}` : '', i.fitNotes, wearsReady && stats.get(i.id) ? 'Worn ' + wornText(i).replace(/^\w/, c => c.toLowerCase()) : ''].filter(Boolean);
  }
  // Hands over a finished file. An iPhone's Home Screen app has no downloads, so there it goes through the share sheet,
  // which only opens on a fresh tap.
  const touchApp = matchMedia('(pointer:coarse)').matches;
  async function giveFile(data, name, what) {
    const file = new File([data], name, { type: data.type });
    if (touchApp && navigator.canShare?.({ files: [file] })) {
      toast(`Your ${what} is ready.`, () => navigator.share({ files: [file] }).catch(e => { if (e?.name !== 'AbortError') toast(`The ${what} couldn’t be saved from here.`); }), null, 'Save or share');
      return;
    }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    toast(`${what[0].toUpperCase() + what.slice(1)} saved to your downloads.`);
  }
  async function savePdf() {
    if (making) return;
    making = true; paintPdf();
    try {
      if (!window.wardrobePdf) await new Promise((ok, no) => document.head.append(Object.assign(document.createElement('script'), { src: 'print/pdf.js', onload: ok, onerror: no })));
      const card = i => ({ name: nameOf(i), src: pic(i, true), lines: pdfLines(i) }), usual = t => ofType(t).filter(i => !sportOnly(i));
      const sections = [...Object.keys(TYPES).map(t => ({ title: TYPES[t][0], items: usual(t).map(card) })), { title: 'Sport clothes', items: items.filter(sportOnly).map(card) }].filter(s => s.items.length);
      const data = await window.wardrobePdf({ sections, count: items.length === 1 ? '1 item' : items.length + ' items', date: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) });
      await giveFile(data, `Wardrobe ${today()}.pdf`, 'PDF');
    } catch (e) {
      console.error(e); toast('The PDF couldn’t be made. Reload and try again.');
    }
    making = false; paintPdf();
  }

  /* ---------- fields, shared by edit and add ---------- */
  const chips = (p, key, map, picked, multi) => Object.entries(map).map(([v, l], n) =>
    `<label><input type="${multi ? 'checkbox' : 'radio'}" id="${p}-${key}-${n}" name="${p}-${key}" data-k="${key}" value="${esc(v)}" ${[].concat(picked || []).includes(v) ? 'checked' : ''}>${key === 'colours' ? `<i class="dot" style="background:${COLOURS[v]}"></i>` : ''}${esc(l)}</label>`).join('');
  const text = (p, key, label, v, x = '') => `<label class="f"><span>${label}</span><input id="${p}-${key}" data-k="${key}" value="${esc(v)}" autocomplete="off" ${x}></label>`;
  const typeNames = Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [k, v[1]]));
  typeNames.jumper = 'Jumper or overshirt';
  typeNames.layer = 'Coat or jacket';
  typeNames.accessory = 'Accessory (hat, scarf, belt, bag, watch)';
  const colourNames = Object.fromEntries(Object.keys(COLOURS).map(c => [c, c[0].toUpperCase() + c.slice(1)]));
  const mainFields = (p, v) => text(p, 'name', 'Name', v.name, 'maxlength="80"')
    + `<fieldset class="f"><legend>Type (needed)</legend><div class="chips">${chips(p, 'type', typeNames, v.type)}</div></fieldset>
      <fieldset class="f placed"><legend>Worn on</legend><div class="chips">${chips(p, 'wornOn', PLACES, placeOf(v))}</div></fieldset>
      <fieldset class="f"><legend>Colour</legend><div class="chips">${chips(p, 'colours', colourNames, v.colours, true)}</div></fieldset>
      <fieldset class="f"><legend>Occasion</legend><div class="chips">${chips(p, 'occasions', OCCASIONS, v.occasions, true)}</div></fieldset>
      <fieldset class="f"><legend>Warmth</legend><div class="chips">${chips(p, 'warmth', WARMTH, v.warmth)}</div></fieldset>`;
  const moreFields = (p, v) => `<div class="two">${text(p, 'brand', 'Brand', v.brand, 'maxlength="60"')}${text(p, 'size', 'Size', v.size, 'maxlength="30"')}</div>
      <label class="tick"><input type="checkbox" id="${p}-gift" data-k="gift" data-yes ${v.gift ? 'checked' : ''}>It was a gift</label>
      <div class="two">${text(p, 'price', 'Price for one (£)', v.price ?? '', 'inputmode="decimal"')}${text(p, 'boughtWhen', 'Bought when', v.boughtWhen, 'maxlength="40" placeholder="March 2025"')}</div>
      <div class="two">${text(p, 'boughtWhere', 'Bought where', v.boughtWhere, 'maxlength="80"')}${text(p, 'owned', 'How many you own', v.owned ?? 1, 'inputmode="numeric" maxlength="2"')}</div>
      <label class="f"><span>Fit notes</span><textarea id="${p}-fitNotes" data-k="fitNotes" maxlength="600">${esc(v.fitNotes)}</textarea></label>`;
  function read(e, v) {
    const el = e.target, k = el.dataset?.k;
    if (!k) return null;
    if ('yes' in el.dataset) v[k] = el.checked;
    else if (el.type === 'checkbox') v[k] = el.checked ? [...(v[k] || []), el.value] : (v[k] || []).filter(x => x !== el.value);
    else v[k] = el.value;
    return k;
  }
  // Values as typed, turned into what is stored. Returns {error} when something needs fixing.
  function toRecord(v) {
    if (!has(TYPES, v.type)) return { error: 'Choose a type first.' };
    const typed = String(v.price ?? '').replace(/[£,\s]/g, ''), fine = !typed || /^\d+(\.\d{1,2})?$/.test(typed), p = fine ? typed : '';
    if (!fine && !v.gift) return { error: 'The price should be a number, such as 45 or 45.99.' };
    const owned = String(v.owned ?? '').trim() || '1';
    if (!/^[1-9]\d?$/.test(owned)) return { error: 'How many you own should be a whole number from 1 to 99.' };
    const t = k => String(v[k] || '').trim();
    return { record: { ...(v.type === 'accessory' ? { wornOn: v.wornOn || '' } : {}), name: t('name') || (v.colours?.length ? colourNames[v.colours[0]] + ' ' + TYPES[v.type][1].toLowerCase() : TYPES[v.type][1]), type: v.type, colours: v.colours || [], occasions: v.occasions || [], warmth: v.warmth || '', brand: t('brand'), size: t('size'), price: p ? Number(p) : null, gift: !!v.gift, owned: Number(owned), fitNotes: t('fitNotes'), boughtWhere: t('boughtWhere'), boughtWhen: t('boughtWhen') } };
  }

  /* ---------- one item ---------- */
  const head = (title, close = 'Close') => `<div class="sheethead"><h2>${title}</h2><button class="link" data-close>${close}</button></div>`;
  function openItem(id) {
    const i = byId(id);
    if (!i) return;
    editing = null;
    const d = $('item'), row = (l, v) => v ? `<div><dt>${l}</dt><dd>${v}</dd></div>` : '';
    // Every picture of the item, one under the other.
    const views = [[pic(i, true), i.openImageId ? 'Buttoned' : i.wornImageId && !i.backImageId ? 'In the rows' : 'Front'], i.openImageId && [url(i.openImageId), 'Open'], i.backImageId && [url(i.backImageId), 'Back'], i.wornImageId && [url(i.wornImageId), 'In outfits']].filter(Boolean);
    d.dataset.id = id;
    d.innerHTML = head('') + `<div class="sheet split"><div class="big${views.length > 1 ? ' views' : ''}">${views.map(([src, label]) => `<figure><img class="cloth" src="${esc(src)}" alt="${esc(nameOf(i) + (views.length > 1 ? ', ' + label.toLowerCase() : ''))}">${views.length > 1 ? `<figcaption>${label}</figcaption>` : ''}</figure>`).join('')}</div><div>
      <h2 class="name">${esc(nameOf(i))}</h2><p class="kind">${i.openImageId ? 'Overshirt' : TYPES[i.type][1]}${i.sample ? ', sample' : ''}</p>
      <div class="acts">${i.openImageId ? '<button class="main" data-act="useopen">Wear open</button><button class="quiet" data-act="useshut">Wear buttoned</button>' : worn().some(x => x.id === id) ? '<button class="main" data-act="takeoff">Take off</button>' : '<button class="main" data-act="use">Use in outfit</button>'}${i.sample ? '' : `<button class="link" data-act="edit">Edit</button><button class="link" data-act="pin">${i.pinned ? 'Unpin' : 'Pin to start of row'}</button><button class="link" data-act="keep">${i.keep ? 'Allow selling suggestions' : 'Never suggest selling'}</button><button class="link" data-act="replace">Replace image</button><button class="link" data-act="delete">Delete</button>`}</div>
      <dl>${row('Colour', i.colours.map(c => `<i class="dot" style="background:${COLOURS[c]}"></i>${colourNames[c]}`).join(', '))}${row('Occasion', i.occasions.map(o => OCCASIONS[o]).join('<br>'))}${row('Warmth', WARMTH[i.warmth])}${i.type === 'accessory' ? row('Worn on', PLACES[placeOf(i)]) : ''}
      ${row('Brand', esc(i.brand))}${row('Size', esc(i.size))}${i.owned > 1 ? row('You own', i.owned) : ''}${i.gift ? row('Price', 'Gift') : priced(i) ? row('Price', money(i.price) + (i.owned > 1 ? ' each' : '')) : ''}${i.sample || !wearsReady ? '' : row('Worn', wornText(i)) + (priced(i) ? row('Cost per wear', costOf(i) == null ? 'Not worn yet' : money(costOf(i))) : '')}${i.sample || peers(i).length < 2 ? '' : row('Place in row', `${peers(i).indexOf(i.id) + 1} of ${peers(i).length}${i.pinned ? ' pinned' : ''}<span class="shift"><button class="link" data-act="earlier" ${peers(i)[0] === i.id ? 'disabled' : ''}>Earlier</button><button class="link" data-act="later" ${peers(i).at(-1) === i.id ? 'disabled' : ''}>Later</button></span>`)}${row('Fit notes', esc(i.fitNotes))}${row('Bought', [i.boughtWhere, i.boughtWhen].filter(Boolean).map(esc).join(', '))}</dl>
      ${i.sample ? '<p class="hint">This is a drawn sample. Add your own clothes to edit details.</p>' : ''}</div></div>`;
    if (!d.open) d.showModal();
    d.scrollTop = 0;
  }
  function editItem(id, values) {
    const i = byId(id);
    if (!i || i.sample) return;
    editing = { id, v: values || clone(i), img: null };
    paintEdit();
  }
  function paintEdit() {
    const d = $('item'), i = byId(editing.id), g = editing.img;
    d.dataset.id = editing.id;
    const src = g ? (editing.v.useOriginal && g.original ? g.originalUrl : g.fullUrl) : pic({ ...i, useOriginal: editing.v.useOriginal }, true);
    const swap = g ? g.original : i.originalImageId, b = editing.back;
    const back = b ? b.fullUrl : b === null || !i.backImageId ? '' : url(i.backImageId);
    const w = editing.worn, inOutfit = w ? w.fullUrl : w === null || !i.wornImageId ? '' : url(i.wornImageId);
    const o = editing.open, open = o ? o.fullUrl : o === null || !i.openImageId ? '' : url(i.openImageId);
    d.innerHTML = head('Edit', 'Cancel') + `<div class="sheet split"><div><div class="big"><img class="cloth" src="${esc(src)}" alt=""></div>
      <p class="hint">${g?.kind === 'other' ? 'This picture has a background, so it will show as a block. One with a transparent background looks better.' : ''}</p>
      <div class="acts"><button class="link" data-act="replace">Replace image</button>${swap ? `<button class="link" data-act="swap">${editing.v.useOriginal ? 'Remove the background' : 'Put the background back'}</button>` : ''}</div>
      ${back ? `<div class="backpic"><img class="cloth" src="${esc(back)}" alt="Back view"></div>` : ''}
      <div class="acts"><button class="link" data-act="addback">${back ? 'Replace back view' : 'Add back view'}</button>${back ? '<button class="link" data-act="dropback">Remove back view</button>' : ''}</div>
      ${inOutfit ? `<div class="backpic"><img class="cloth" src="${esc(inOutfit)}" alt="Picture for outfits"></div>` : ''}
      <div class="acts"><button class="link" data-act="addworn">${inOutfit ? 'Replace outfit picture' : 'Use another picture in outfits'}</button>${inOutfit ? '<button class="link" data-act="dropworn">Remove outfit picture</button>' : ''}</div>
      ${i.type === 'jumper' ? `${open ? `<div class="backpic"><img class="cloth" src="${esc(open)}" alt="Open view"></div>` : '<p class="hint">For an overshirt you also wear open over a tee, add a picture of it open.</p>'}
      <div class="acts"><button class="link" data-act="addopen">${open ? 'Replace open view' : 'Add open view'}</button>${open ? '<button class="link" data-act="dropopen">Remove open view</button>' : ''}</div>` : ''}</div>
      <form class="fields" id="editform">${mainFields('e', editing.v)}${moreFields('e', editing.v)}<p class="err" role="alert"></p><div class="acts"><button class="main">Save changes</button></div></form></div>`;
    if (!d.open) d.showModal();
  }
  async function saveEdit() {
    const { id, v, img, back, open, worn: dress } = editing, d = $('item'), err = d.querySelector('.err'), btn = d.querySelector('.main'), old = byId(id), { error, record } = toRecord(v);
    if (error) { err.textContent = error; return; }
    if (!old) { err.textContent = 'This item was deleted on another device.'; return; }
    if (busy) return;
    busy = true; btn.disabled = true; btn.textContent = 'Saving…'; err.textContent = '';
    try {
      if (img) Object.assign(record, await uploadAll(img));
      record.useOriginal = !!v.useOriginal && !!(img ? img.original : old.originalImageId);
      if (back) back.up ||= {};
      if (back !== undefined) record.backImageId = back ? back.up.back ||= (await assets.upload(back.full)).id : '';
      if (open !== undefined) {
        const up = open && await uploadAll({ full: open.full, thumb: open.thumb, up: open.up ||= {} });
        record.openImageId = up ? up.imageId : ''; record.openThumbId = up ? up.thumbId : ''; record.insideId = record.frontId = '';
      }
      if (dress !== undefined) {
        const up = dress && await uploadAll({ full: dress.full, thumb: dress.thumb, up: dress.up ||= {} });
        record.wornImageId = up ? up.imageId : ''; record.wornThumbId = up ? up.thumbId : '';
      }
      await db.doc('items/' + id).update(record);
      if (dress !== undefined) dropAssets([old.wornImageId, old.wornThumbId]);
      if (open !== undefined) dropAssets([old.openImageId, old.openThumbId, old.insideId, old.frontId]);
      if (img) dropAssets([old.imageId, old.thumbId, old.originalImageId]);
      if (back !== undefined) dropAssets([old.backImageId]);
      Object.assign(old, clean(id, { ...old, ...record }));
      render();
      openItem(id);
      toast('Saved.');
    } catch (e) { err.textContent = dbMessage(e); btn.disabled = false; btn.textContent = 'Save changes'; }
    busy = false;
  }
  const dropAssets = ids => { for (const a of ids) if (a) assets?.delete(a).catch(() => {}); };
  async function pinItem(id, b) {
    const pinned = !byId(id)?.pinned;
    b.disabled = true;
    try { await db.doc('items/' + id).update({ pinned }); toast(pinned ? 'Pinned to the start of its row.' : 'Unpinned.'); }
    catch (e) { b.disabled = false; toast(dbMessage(e)); }
  }
  async function removeItem(id) {
    const i = byId(id);
    if (!i) return;
    const { id: _, ...record } = clone(i);
    try { await db.doc('items/' + id).delete(); } catch (e) { toast(dbMessage(e)); return; }
    $('item').close();
    // The pictures go only once Undo has passed.
    toast(`${nameOf(i)} deleted.`, async () => {
      try { await db.doc('items/' + id).set(record); toast('Restored.'); } catch (e) { toast(dbMessage(e)); }
    }, () => dropAssets([i.imageId, i.thumbId, i.originalImageId, i.backImageId, i.openImageId, i.openThumbId, i.insideId, i.frontId, i.wornImageId, i.wornThumbId]));
  }

  /* ---------- adding ---------- */
  async function uploadAll(g) {
    // Remembers what has already gone up, so a retry doesn't send it twice.
    g.up ||= {};
    const put = async (k, b) => g.up[k] ||= (await assets.upload(b)).id;
    await put('imageId', g.full); await put('thumbId', g.thumb);
    if (g.original) await put('originalImageId', g.original);
    return { imageId: g.up.imageId, thumbId: g.up.thumbId, originalImageId: g.up.originalImageId || '' };
  }
  async function load(file) {
    const g = await prepareImage(file);
    g.fullUrl = URL.createObjectURL(g.full);
    if (g.original) g.originalUrl = URL.createObjectURL(g.original);
    return g;
  }
  let serial = 0;
  async function addFiles(files) {
    files = [...files];
    if (!files.length) return;
    const d = $('adder');
    if (!drafts.length) d.innerHTML = head('Add clothes', 'Cancel') + `<div class="sheet"><p class="hint">Preparing ${files.length === 1 ? 'your picture' : files.length + ' pictures'}…</p></div>`;
    if (!d.open) d.showModal();
    const problems = [];
    for (const f of files) {
      try { const img = await load(f); drafts.push({ key: 'd' + ++serial, img, v: { colours: await mainColours(img.full).catch(() => []), occasions: ['everyday'] }, touched: {}, error: '' }); } catch (e) { problems.push(e.message); }
    }
    if (d.open) paintAdder(problems);
  }
  function paintAdder(problems = []) {
    const d = $('adder'), at = d.scrollTop, n = drafts.length;
    d.innerHTML = head('Add clothes', 'Cancel') + `<div class="sheet">${problems.map(p => `<p class="err" role="alert">${esc(p)}</p>`).join('')}
      ${n ? `<div class="acts"><button class="link" data-more>Add more pictures</button></div>
        <p class="hint" style="margin-top:8px">Tap a type and save. The colour is read from the picture, and warmth and name are filled in for you. Change anything that’s wrong.</p>` : '<button class="quiet" data-more>Choose pictures</button>'}
      ${drafts.map(x => { const o = x.v.useOriginal && x.img.original, k = x.img.kind; return `<section class="draft" data-key="${x.key}"><div class="split"><div>
        <div class="big"><img class="cloth" src="${esc(o ? x.img.originalUrl : x.img.fullUrl)}" alt=""></div>
        <p class="hint">${x.img.original ? (o ? 'Showing the original with its background.' : 'Background removed. Check the edges, especially on white or pale grey clothes.') : k === 'other' ? 'This picture has a background, so it will show as a block. One with a transparent background looks better.' : ''}</p>
        <div class="acts">${x.img.original ? `<button class="link" data-swap>${o ? 'Remove the background' : 'Put it back'}</button>` : ''}<button class="link" data-drop>Don’t add this</button></div></div>
        <form class="fields">${mainFields(x.key, x.v)}<details ${x.more ? 'open' : ''}><summary>Brand, size, price and notes</summary><div class="fields" style="display:grid;gap:18px;padding-top:8px">${moreFields(x.key, x.v)}</div></details><p class="err" role="alert">${esc(x.error)}</p></form></div></section>`; }).join('')}
      ${n ? `<div class="acts" style="padding-top:20px"><button class="main" id="saveall">Save ${n === 1 ? 'item' : n + ' items'}</button></div>` : ''}</div>`;
    d.scrollTop = at;
  }
  // The one or two colours that cover most of the picture, matched to the list by eye rather than by exact shade.
  async function mainColours(blob) {
    const im = await createImageBitmap(blob), c = Object.assign(document.createElement('canvas'), { width: 60, height: 60 }), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(im, 0, 0, 60, 60);
    const lab = (r, g, b) => {
      const [R, G, B] = [r, g, b].map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), f = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
      const X = f((.4124 * R + .3576 * G + .1805 * B) / .9505), Y = f(.2126 * R + .7152 * G + .0722 * B), Z = f((.0193 * R + .1192 * G + .9505 * B) / 1.089);
      return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
    };
    const list = Object.entries(COLOURS).map(([k, h]) => { const v = h.length === 4 ? [...h.slice(1)].map(d => d + d) : h.slice(1).match(/../g); return [k, lab(...v.map(d => parseInt(d, 16)))]; });
    const d = x.getImageData(0, 0, 60, 60).data, count = {};
    let all = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 200) continue;
      const p = lab(d[i], d[i + 1], d[i + 2]);
      let best = '', least = Infinity;
      for (const [k, q] of list) { const far = ((p[0] - q[0]) * .6) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (far < least) { least = far; best = k; } } // light and shade count for less than hue
      count[best] = (count[best] || 0) + 1; all++;
    }
    const top = Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 2);
    return top.filter(([, n], i) => !i || n > all * .28).map(([k]) => k);
  }
  const USUAL = { top: 'light', jumper: 'warm', bottoms: 'medium', shoes: 'medium', layer: 'warm', accessory: '' }; // warmth, until it's changed
  // Choosing a type fills in the usual warmth, straight into the form so nothing jumps.
  function fillWarmth(x) {
    if (x.touched.warmth) return;
    x.v.warmth = USUAL[x.v.type] || '';
    for (const b of $('adder').querySelectorAll(`[data-key=${x.key}] [data-k=warmth]`)) b.checked = b.value === x.v.warmth;
  }
  async function saveAll() {
    if (busy) return;
    let bad = null;
    for (const x of drafts) { const r = toRecord(x.v); x.error = r.error || ''; x.record = r.record; if (r.error) { bad ||= x; if (/price|own/.test(r.error)) x.more = true; } }
    if (bad) { paintAdder(); $('adder').querySelector(`[data-key=${bad.key}] .err`).scrollIntoView({ block: 'center' }); return; }
    busy = true;
    const d = $('adder'), total = drafts.length;
    d.querySelectorAll('button,input,textarea').forEach(b => b.disabled = true);
    let done = 0;
    try {
      for (const x of [...drafts]) {
        $('saveall').textContent = total === 1 ? 'Saving…' : `Saving ${done + 1} of ${total}…`;
        const ids = await uploadAll(x.img);
        x.ref ||= db.collection('items').doc();
        await x.ref.set({ ...x.record, ...ids, useOriginal: !!(x.v.useOriginal && x.img.original), addedAt: new Date().toISOString() });
        drafts.splice(drafts.indexOf(x), 1); done++;
      }
      busy = false; d.close();
      toast(done === 1 ? 'Added to your closet.' : `${done} items added to your closet.`);
    } catch (e) {
      busy = false;
      paintAdder([(done ? `${done} saved. ` : '') + (e?.code === 'unsupported_type' || e?.code === 'too_large' ? e.message : dbMessage(e))]);
      d.scrollTop = 0;
    }
  }
  function endAdder() { for (const x of drafts) { URL.revokeObjectURL(x.img.fullUrl); URL.revokeObjectURL(x.img.originalUrl); } drafts = []; $('adder').innerHTML = ''; }

  /* ---------- wear tracking ---------- */
  const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  const loggedToday = ids => { const t = today(); return ids.length ? wears.find(w => w.date === t && sameSet(w.itemIds, ids)) : null; };
  const loggedNow = () => loggedToday(outfit().map(i => i.id));
  function paintWear() {
    const done = real && loggedNow();
    $('wear').textContent = done ? 'Logged today' : 'Wear today';
    $('wear').classList.toggle('done', !!done);
    $('unwear').hidden = !done;
  }
  async function wearToday() {
    const ids = outfit().map(i => i.id);
    await logToday(ids, { occasion: sport, weather: [], note: '' });
  }
  async function logToday(ids, about) {
    if (!real) { toast('Add your own clothes first. Samples can’t be logged.'); return; }
    if (!wearsReady) { toast('Your wear log is still loading. Try again in a moment.'); return; }
    const before = loggedToday(ids);
    if (!ids.length) { toast('Pick something to wear first.'); return; }
    if (before) { toast('Already logged today.', () => removeWear(before.id, true)); return; }
    if (logToday.busy) return;
    logToday.busy = true;
    const ref = db.collection('wears').doc();
    try {
      await ref.set({ date: today(), itemIds: ids, ...about, loggedAt: new Date().toISOString() });
      toast(`Logged for today: ${ids.length} ${ids.length === 1 ? 'piece' : 'pieces'}.`, () => removeWear(ref.id, true));
    } catch (e) { toast(dbMessage(e)); }
    logToday.busy = false;
  }
  async function removeWear(id, quiet) {
    const w = wears.find(x => x.id === id);
    try {
      await db.doc('wears/' + id).delete();
      if (quiet) toast('Removed from your log.');
      else if (w) { const { id: _, ...record } = clone(w); toast('Outfit deleted.', async () => { try { await db.doc('wears/' + id).set(record); toast('Restored.'); } catch (e) { toast(dbMessage(e)); } }); }
    } catch (e) { toast(dbMessage(e)); }
  }

  function renderDaily() {
    if (document.body.dataset.view !== 'daily') return;
    paintIdea();
    const t = today();
    day ||= t; month ||= day.slice(0, 7);
    const [y, m] = month.split('-').map(Number), first = new Date(y, m - 1, 1), blanks = (first.getDay() + 6) % 7, count = new Date(y, m, 0).getDate();
    const on = new Map();
    for (const w of wears) on.set(w.date, [...(on.get(w.date) || []), w]);
    const cell = n => {
      const d = `${month}-${pad(n)}`, l = on.get(d) || [], got = l[0]?.itemIds.map(byId).filter(Boolean) || [], of = (...ts) => ts.map(x => got.find(i => i.type === x)).find(Boolean);
      const show = [of('layer', 'jumper', 'top'), of('bottoms', 'shoes')].filter(Boolean);
      return `<li><button data-day="${d}" aria-pressed="${d === day}" ${d > t ? 'disabled' : ''} aria-label="${dateText(d)}, ${l.length ? l.length + (l.length === 1 ? ' outfit' : ' outfits') : 'nothing logged'}"><span${d === t ? ' class="now"' : ''}>${n}</span>
        <span class="mini">${show.map(i => `<img src="${esc(pic(i))}" alt="" loading="lazy">`).join('')}</span>${l.length > 1 ? `<span class="more">+${l.length - 1}</span>` : ''}</button></li>`;
    };
    const gap = n => '<li aria-hidden="true"></li>'.repeat(n), list = on.get(day) || [];
    const html = `<div><div class="month"><h2>${first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h2>${month === t.slice(0, 7) && day === t ? '' : '<button class="link" data-go="today">Today</button>'}<button data-go="-1" aria-label="Previous month">‹</button><button data-go="1" aria-label="Next month" ${month >= t.slice(0, 7) ? 'disabled' : ''}>›</button></div>
      <div class="wk" aria-hidden="true">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<span>${d}</span>`).join('')}</div><ul class="days">${gap(blanks)}${Array.from({ length: count }, (_, n) => cell(n + 1)).join('')}${gap((7 - (blanks + count) % 7) % 7)}</ul></div>
      <section class="day" aria-label="Selected day"><h2>${day === t ? 'Today' : dateText(day)}</h2>
      ${list.map(w => `<div class="worn"><ul>${w.itemIds.map(id => { const i = byId(id); return i ? `<li>${tile(i)}</li>` : '<li><span class="pic none" style="font-size:14px">Deleted item</span></li>'; }).join('')}</ul>
        ${w.occasion || w.weather.length ? `<p>${[OCCASIONS[w.occasion], w.weather.map(x => WEATHER[x]).join(' and ')].filter(Boolean).join(', ')}</p>` : ''}${w.note ? `<p>${esc(w.note)}</p>` : ''}
        <div class="acts"><button class="link" data-editwear="${esc(w.id)}">Edit</button><button class="link" data-delwear="${esc(w.id)}">Delete</button></div></div>`).join('') || `<p class="hint" style="margin-top:12px">${!wearsReady ? 'Opening your wear log…' : 'Nothing logged.'}</p>`}
      ${real && wearsReady ? `<button class="quiet" data-newwear style="margin-top:16px">${list.length ? 'Add another outfit' : 'Add what you wore'}</button>` : ''}</section>`;
    if (renderDaily.html !== html || !$('log').firstChild) { $('log').innerHTML = html; renderDaily.html = html; }
  }
  function openEntry(w) {
    logging = w;
    const d = $('entry'), v = w.v;
    d.innerHTML = head(w.id ? 'Edit outfit' : 'Add an outfit', 'Cancel') + `<div class="sheet"><form class="fields" id="entryform">
      <label class="f"><span>Date</span><input type="date" id="w-date" data-k="date" value="${esc(v.date)}" max="${today()}" required></label>
      <fieldset class="f pickgrid"><legend>What you wore</legend>${Object.keys(TYPES).map(t => { const l = ofType(t); return l.length ? `<h3>${TYPES[t][0]}</h3><div class="grid">${l.map(i => pickBox('w', i, v.itemIds.includes(i.id))).join('')}</div>` : ''; }).join('')}</fieldset>
      <fieldset class="f"><legend>Occasion</legend><div class="chips">${chips('w', 'occasion', OCCASIONS, v.occasion)}</div></fieldset>
      <fieldset class="f"><legend>Weather</legend><div class="chips">${chips('w', 'weather', WEATHER, v.weather, true)}</div></fieldset>
      ${text('w', 'note', 'Note', v.note, 'maxlength="200"')}<p class="err" role="alert"></p><div class="acts"><button class="main">Save</button></div></form></div>`;
    if (!d.open) d.showModal();
  }
  async function saveEntry() {
    const { id, v } = logging, d = $('entry'), err = d.querySelector('.err'), btn = d.querySelector('.main');
    const rec = cleanWear('x', v);
    if (!rec || rec.date > today()) { err.textContent = 'Choose a date that isn’t in the future.'; return; }
    if (!rec.itemIds.length) { err.textContent = 'Choose at least one piece.'; return; }
    if (busy) return;
    busy = true; btn.disabled = true; btn.textContent = 'Saving…';
    const { id: _, ...record } = { ...rec, note: rec.note.trim(), loggedAt: rec.loggedAt || new Date().toISOString() };
    try {
      if (id) await db.doc('wears/' + id).update(record); else await db.collection('wears').doc().set(record);
      day = rec.date; month = day.slice(0, 7);
      busy = false; d.close(); renderDaily(); toast('Saved.');
    } catch (e) { busy = false; btn.disabled = false; btn.textContent = 'Save'; err.textContent = e?.code === 'invalid_argument' ? 'This entry was deleted on another device.' : dbMessage(e); }
  }

  /* ---------- daily suggestions, picked by the pairing rules ---------- */
  const ask = { weather: [], occasion: '' }; // what the day is like
  const FOR = Object.fromEntries(Object.entries(OCCASIONS).filter(([k]) => !SPORTS.includes(k)));
  let idea = null, held = [], shownIdeas = [], askError = '';
  {
    const last = store.get('idea');
    if (last?.date === today() && last.idea && Array.isArray(last.idea.ids)) {
      const t = v => typeof v === 'string' ? v : '', w = last.ask || {};
      idea = { ids: idList(last.idea.ids), reason: t(last.idea.reason), missing: t(last.idea.missing), open: idList(last.idea.open) };
      Object.assign(ask, { weather: idList(w.weather).filter(x => has(WEATHER, x)), occasion: has(FOR, w.occasion) ? w.occasion : '' });
      idea.day = { occasion: ask.occasion, weather: [...ask.weather], note: '' };
      shownIdeas = [idea.ids];
    }
  }
  const ideaSet = () => idea.ids.map(byId).filter(Boolean).map(i => look(i, idea.open.includes(i.id)));
  const wearable = () => items.filter(i => !sportOnly(i)); // sport-only clothes are never suggested
  const core = ids => ids.filter(id => byId(id) && byId(id).type !== 'accessory'); // a different hat doesn't make a different outfit
  const RAIN = /\b(rain|water|shell|anorak|parka|mac|cagoule)/i;

  // How badly an outfit suits the day. 0 is fine; 8 or more is never shown.
  function misfit(set, day) {
    const of = t => set.find(i => i.type === t), top = of('top'), over = of('jumper'), layer = of('layer'), bottoms = of('bottoms'), heat = i => HEAT[i?.warmth] ?? 1;
    const cold = day.weather.includes('cold'), warm = day.weather.includes('warm'), wet = day.weather.includes('wet'), shorts = bottoms && /\bshorts\b/i.test(nameOf(bottoms));
    let bad = clashes(set, true, '');
    if (cold) bad += (over ? 1 - heat(over) / 2 : 3) + (layer ? 1 - heat(layer) / 2 : 2) + (shorts ? 8 : 0);
    else if (warm) bad += (over ? 4 : 0) + (layer ? (wet ? .5 : 4) + heat(layer) * 2 : 0) + heat(top) + (bottoms ? heat(bottoms) * .3 : 0);
    else bad += (over && layer ? .8 : 0) + (over || layer ? 0 : 1.2) + (heat(layer) === 2 && layer ? 2.5 : 0) + (heat(over) === 2 && over && layer ? 1 : 0) + (shorts ? 1.5 : 0);
    if (wet) bad += layer ? (RAIN.test(nameOf(layer)) ? 0 : .6) : 2.5;
    // Something not tagged for the occasion is a last resort, and never for an interview.
    for (const i of set) if (i.type !== 'accessory' && i.occasions.length && !i.occasions.includes(day.occasion)) bad += day.occasion === 'interview' ? 8 : 2;
    return bad;
  }
  function suggest() {
    askError = '';
    const list = wearable(), day = { occasion: ask.occasion, weather: [...ask.weather], note: '' };
    const suits = t => list.filter(i => i.type === t && (day.occasion !== 'interview' || i.occasions.includes('interview')));
    if (!real) askError = 'Add your own clothes first, so there’s something to choose from.';
    else if (!ask.weather.some(w => w !== 'wet')) askError = 'Choose cold, mild or warm.';
    else if (!ask.occasion) askError = 'Choose what the day is for.';
    else if (!wearsReady) askError = 'Your wear log is still loading. Try again in a moment.';
    else if (!ofType('top').some(i => !sportOnly(i)) || !ofType('bottoms').some(i => !sportOnly(i))) askError = 'Add at least one top and one pair of bottoms that aren’t only for sport.';
    if (askError) { paintIdea(); return; }
    held = held.filter(id => list.some(i => i.id === id));
    const lacking = ['top', 'bottoms'].filter(t => !suits(t).length && !held.some(id => byId(id).type === t));
    const show = got => { idea = { open: [], reason: '', missing: '', ...got, day }; store.set('idea', { date: today(), idea, ask: day }); paintIdea(); };
    if (lacking.length) { show({ ids: [], missing: `No ${lacking.map(t => TYPES[t][0].toLowerCase()).join(' or ')} are tagged for “${OCCASIONS[day.occasion]}”. If something you own would do, open it, choose Edit and add that occasion.` }); return; }

    const since = new Date(); since.setDate(since.getDate() - 7);
    const recent = [...shownIdeas, ...wears.filter(w => w.date >= iso(since)).map(w => w.itemIds)].map(core);
    const kept = t => list.find(i => i.type === t && held.includes(i.id)), any = l => l[Math.floor(Math.random() * l.length)];
    const pools = Object.fromEntries(['top', 'jumper', 'bottoms', 'shoes', 'layer'].map(t => [t, kept(t) ? [kept(t)] : suits(t)]));
    // The more it's been worn, and the more lately, the less it's picked. Having several of the same piece cancels that out.
    const most = Math.max(1, ...list.map(i => stats.get(i.id)?.n || 0));
    const tired = i => { const s = stats.get(i.id); return s && i.owned < 2 ? s.n / most * .4 + (s.last >= iso(since) ? .5 : 0) : 0; };
    let best = null, least = Infinity;
    for (let n = 0; n < 3000; n++) {
      const bare = t => !kept(t) && Math.random() < .4;
      const set = [any(pools.top), bare('jumper') ? null : any(pools.jumper), any(pools.bottoms), any(pools.shoes), bare('layer') ? null : any(pools.layer)].filter(Boolean);
      const ids = set.map(i => i.id), fit = misfit(set, day), forced = held.length ? 50 : 8; // pieces being held may force a clash
      if (fit >= forced || recent.some(x => sameSet(x, ids))) continue;
      const score = fit + set.reduce((a, i) => a + tired(i), 0) / set.length + Math.random() * .5;
      if (score < least) { least = score; best = set; }
    }
    if (!best) { askError = 'There’s no different outfit left that works for today. Hold fewer pieces, or change the weather or occasion.'; paintIdea(); return; }
    // Then up to two accessories: one that's always fine, such as a watch, and a warm one when it's cold.
    const extra = list.filter(i => i.type === 'accessory' && !held.includes(i.id) && i.occasions.includes(day.occasion)), cold = day.weather.includes('cold');
    const add = [any(extra.filter(i => i.warmth !== 'warm' && !/scarf|glove|beanie/i.test(nameOf(i)))), cold && any(extra.filter(i => i.warmth === 'warm'))].filter(Boolean);
    const all = [...best, ...list.filter(i => i.type === 'accessory' && held.includes(i.id)), ...add];
    const was = idea?.open || [], open = best.filter(i => i.openImageId && (held.includes(i.id) ? was.includes(i.id) : true)).map(i => i.id);
    shownIdeas.push(all.map(i => i.id));
    show({ ids: all.map(i => i.id), open, reason: reasonFor(best, day) });
    if (!wideScreen.matches) $('idea').scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' });
  }
  // One or two plain facts about the choice, taken from the tags and the log.
  function reasonFor(set, day) {
    const of = t => set.find(i => i.type === t), plainWord = /^(dark|light|pale|silver|gold|striped|check|plain)$/, the = i => { const [w, ...more] = nameOf(i).split(' '), l = w.toLowerCase(); return ['the', has(COLOURS, l) || plainWord.test(l) ? l : w, ...more].join(' '); } /* brands keep their capital */, cap = s => s[0].toUpperCase() + s.slice(1), say = [];
    const over = of('jumper'), layer = of('layer'), cold = day.weather.includes('cold'), warm = day.weather.includes('warm'), wet = day.weather.includes('wet');
    if (cold && (over || layer)) say.push(cap([over, layer].filter(Boolean).map(the).join(' and ')) + (over && layer ? ' do' : ' does') + ' the work of keeping you warm.');
    else if (warm && !over) say.push('Kept light for a warm day.');
    else if (!cold && !warm && (over || layer)) say.push('One layer over the top is enough for a mild day.'.replace('One layer', over && layer ? 'Two light layers' : 'One layer').replace('is enough', over && layer ? 'are plenty' : 'is enough'));
    if (wet) say.push(layer ? `Wear ${the(layer)} against the rain${RAIN.test(nameOf(layer)) ? '' : ', though it may not keep you fully dry'}.` : 'You’ll want an umbrella, as there’s no jacket in this one.');
    const off = set.filter(i => i.occasions.length && !i.occasions.includes(day.occasion));
    if (off.length) say.push(`${cap(off.map(the).join(' and '))} ${off.length > 1 || /^(shoes|bottoms)$/.test(off[0].type) ? 'aren’t' : 'isn’t'} tagged for this occasion, but nothing better matched.`);
    const rested = wears.length ? set.filter(i => i.owned < 2).sort((a, b) => (stats.get(a.id)?.last || '').localeCompare(stats.get(b.id)?.last || ''))[0] : null;
    if (rested) { const s = stats.get(rested.id); say.push(s ? `You last wore ${the(rested)} on ${dateText(s.last, true)}.` : `You haven’t logged ${the(rested)} yet.`); }
    return say.join(' ');
  }
  function buildAsk() {
    $('ask').innerHTML = `<h2>What should I wear?</h2><div class="fields">
      <fieldset class="f"><legend>Weather</legend><div class="chips">${chips('d', 'weather', WEATHER, ask.weather, true)}</div></fieldset>
      <fieldset class="f"><legend>Occasion</legend><div class="chips">${chips('d', 'occasion', FOR, ask.occasion)}</div></fieldset></div>
      <p class="err" id="askerr" role="alert"></p>
      <div class="acts"><button class="main" id="suggestbtn">Suggest an outfit</button></div>
      <p class="hint" id="askhint">Picks from your closet by weather, occasion and what goes together, and favours what you haven’t worn lately. Sport clothes are left out.</p>`;
  }
  let ideaRun = 0;
  function paintIdea() {
    if (idea?.ids.some(id => !byId(id)) && answered && real) { idea = null; held = []; }
    $('askerr').textContent = askError;
    const box = $('idea'), set = idea ? ideaSet() : [];
    box.hidden = !idea || (idea.ids.length > 0 && !set.length);
    if (box.hidden) { box.sig = ''; return; }
    const done = loggedToday(idea.ids), sig = JSON.stringify([idea, set.map(i => [i.id, nameOf(i), pic(i, true)])]);
    if (box.sig !== sig) {
      box.sig = sig;
      box.innerHTML = !set.length ? `<div class="words"><h2>Your closet can’t cover this yet</h2><p>${esc(idea.missing)}</p></div>` : `<div class="stage" id="ideastage"></div><div class="words"><h2>Today’s outfit</h2><p>${esc(idea.reason)}</p>
        <fieldset class="f"><legend>Hold what you like, then Another changes the rest</legend><div class="chips">${set.map(i => `<label><input type="checkbox" id="h-${esc(i.id)}" data-hold="${esc(i.id)}">${esc(nameOf(i))}</label>`).join('')}</div></fieldset>
        <div class="acts"><button class="main" id="ideawear"></button><button class="quiet" id="another">Another</button><button class="link" id="ideaedit">Edit in rows</button></div></div>`;
      if (set.length) {
        const stage = $('ideastage'), run = ++ideaRun;
        measure(set).then(pieces => { if (run !== ideaRun) return; paintIdea.size?.disconnect(); (paintIdea.size = new ResizeObserver(() => lay(stage, pieces))).observe(stage); });
      }
    }
    if (!set.length) return;
    box.querySelectorAll('[data-hold]').forEach(b => { b.checked = held.includes(b.dataset.hold); });
    $('another').disabled = held.length === set.length;
    $('ideawear').textContent = done ? 'Logged today' : 'Wear today';
    $('ideawear').classList.toggle('done', !!done);
  }
  function editIdea() {
    const set = ideaSet(), of = t => set.find(i => i.type === t);
    setSport('');
    locks = {}; rowFilter = {};
    off = Object.fromEntries(HOME.filter(t => t !== 'accessory' && !of(t)).map(t => [t, true]));
    for (const i of set) if (i.over) setOpen(i.id, !!i.open); extras = set.filter(i => i.type === 'accessory').map(i => i.id);
    for (const t of HOME) if (t !== 'accessory' && of(t)) picks[t] = of(t).id;
    show('home');
    paintControls(); renderRows(); keep();
  }

  /* ---------- settings: linking devices, style rules, backup ---------- */
  let syncState = { status: 'idle', error: '', last: 0, waiting: 0, linked: false }, step = '', stepError = '', linking = false, camera = null;
  const standalone = matchMedia('(display-mode:standalone)').matches || navigator.standalone === true;
  const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const KEYPAGE = 'https://github.com/settings/personal-access-tokens/new?name=Wardrobe+sync&description=Lets+the+Wardrobe+app+save+to+my+private+wardrobe+repo.&expires_in=none&contents=write';
  function ago(t) {
    const m = Math.round((Date.now() - t) / 60000), d = new Date(t);
    return m < 1 ? 'just now' : m < 60 ? `${m} ${m === 1 ? 'minute' : 'minutes'} ago` : `${iso(d) === today() ? 'today' : 'on ' + dateText(iso(d), true)} at ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  function syncLines() {
    const s = syncState, wait = s.waiting ? `${s.waiting} ${s.waiting === 1 ? 'change' : 'changes'} waiting to sync.` : '';
    const now = s.pictures ? `Downloading pictures, ${s.pictures[0]} of ${s.pictures[1]}…` : s.status === 'syncing' ? 'Syncing…' : s.last ? `Last synced ${ago(s.last)}.` : 'Not synced yet.';
    return [s.error, now, wait].filter(Boolean);
  }
  const syncBox = () => syncState.linked ? `<p>This device is linked to <b>${esc(syncState.owner)}/${esc(syncState.repo)}</b>.</p><div id="syncnow" role="status"></div>
      <div class="acts"><button class="main" data-set="show">Link another device</button><button class="quiet" data-set="now">Sync now</button><button class="link" data-set="off">Unlink this device</button></div>`
    : `<p>Your closet is saved on this device only. Link your devices to see the same clothes, pictures, order and wear log on all of them.</p>
      <div class="acts"><button class="main" data-set="join">Link to a device that’s set up</button><button class="quiet" data-set="first">Set up syncing</button></div>`;
  const STEPS = {
    // The first device: a private repo and a key that opens only that repo.
    first: () => `<p>Syncing keeps your closet in a private GitHub repo that only you can open. You do this once. Other devices then link by scanning a code.</p>
      <ol class="steps"><li><a href="https://github.com/new?name=wardrobe-data&visibility=private" target="_blank" rel="noopener noreferrer">Create a private repo</a> if you don’t have one for this yet.</li>
      <li><a href="${KEYPAGE}" target="_blank" rel="noopener noreferrer">Make a key on GitHub</a>. Under “Repository access” choose “Only select repositories” and pick that repo. The rest is filled in. Generate it and copy it.</li><li>Fill these in:</li></ol>
      <form class="fields" id="keyform"><label class="f"><span>Repo, as owner/name</span><input id="s-repo" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="your-name/wardrobe-data" value="${esc(syncState.owner ? syncState.owner + '/' + syncState.repo : '')}"></label>
      <label class="f"><span>Key</span><input id="s-key" type="password" autocomplete="off" spellcheck="false" placeholder="github_pat_…"></label>
      <p class="err" role="alert">${esc(stepError)}</p><div class="acts"><button class="main" ${linking ? 'disabled' : ''}>${linking ? 'Checking…' : 'Start syncing'}</button><button type="button" class="link" data-set="">Back</button></div></form>`,
    join: () => `<p>On the device that’s already set up, open Settings and choose “Link another device”. Then scan the code it shows, or paste it here.</p>
      <div class="scan" id="scan" hidden><video id="cam" playsinline muted></video></div>
      <div class="acts" style="margin-bottom:18px"><button class="main" data-set="scan">Scan the code</button><button class="quiet" data-set="photo">Take a photo of it</button></div>
      <form class="fields" id="codeform"><label class="f"><span>Or paste the code</span><input id="s-code" type="password" autocomplete="off" spellcheck="false"></label>
      <p class="err" role="alert">${esc(stepError)}</p><div class="acts"><button class="main" ${linking ? 'disabled' : ''}>${linking ? 'Linking…' : 'Link this device'}</button><button type="button" class="link" data-set="">Back</button></div></form>`,
    show: () => `<p>On the other device, open Wardrobe, go to Settings, choose “Link to a device that’s set up”, and scan this.</p>
      <div class="qr" id="qr"></div><p class="hint"><b>Treat this code like a password.</b> Anyone who has it can see and change your closet. Don’t send it to other people or leave a screenshot of it lying around.</p>
      <div class="acts"><button class="quiet" data-set="copy">Copy the code instead</button><button class="link" data-set="">Done</button></div>`,
  };
  function paintSettings() {
    const d = $('settings');
    stopCamera();
    if (step === 'show' && !syncState.linked) step = '';
    d.innerHTML = head(step ? { first: 'Set up syncing', join: 'Link this device', show: 'Link another device' }[step] : 'Settings', step ? 'Close' : 'Done') + `<div class="sheet set">${step ? STEPS[step]() : `
      <section><h3>Your devices</h3>${syncBox()}</section>
      ${standalone ? '' : `<section><h3>Install</h3><p>${isApple ? 'In Safari, tap Share, then “Add to Home Screen”. Open Wardrobe from there and link it in its own Settings, as it keeps its clothes separately from Safari.' : installer ? 'Puts Wardrobe in its own window with its own icon. It works offline too.' : 'In Chrome or Edge, open the browser menu and choose to install this site as an app.'}</p>${installer ? '<div class="acts"><button class="quiet" data-set="install">Install Wardrobe</button></div>' : ''}</section>`}
      <section><h3>Style rules</h3><p>What Shuffle and the daily suggestions avoid. You can still pair anything by hand.</p>${Object.entries(RULES).map(([k, l]) => `<label class="tick"><input type="checkbox" data-rule="${k}" ${rule(k) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</section>
      <section><h3>Backup</h3><p>One file with every item, picture and logged outfit. Keep one somewhere safe${syncState.linked ? '' : ', as clearing your browser’s data would erase this closet'}. Restoring adds what’s missing and changes nothing you already have.</p>
        <div class="acts"><button class="quiet" data-set="backup" ${real ? '' : 'disabled'}>Save a backup</button><button class="link" data-set="restore">Restore from a file</button></div></section>`}</div>`;
    if (step === 'show') drawCode();
    paintSync();
  }
  function paintSync() {
    const s = syncState, bad = s.linked && s.status === 'error', el = $('syncnow');
    if (el) el.innerHTML = syncLines().map((l, n) => `<p class="${!n && s.error ? 'err' : 'hint'}">${esc(l)}</p>`).join('');
    $('gear').classList.toggle('bad', bad);
    $('gear').setAttribute('aria-label', bad ? 'Settings. Syncing has a problem' : 'Settings');
    paintNote();
  }
  const script = src => script[src] ||= new Promise((ok, no) => document.head.append(Object.assign(document.createElement('script'), { src, onload: ok, onerror: () => { script[src] = null; no(new Error(src)); } })));
  async function drawCode() {
    try {
      await script('vendor/qrcode-2.0.4.js');
      const q = window.qrcode(0, 'M'); q.addData(sync.code()); q.make();
      const n = q.getModuleCount(), k = 6, c = Object.assign(document.createElement('canvas'), { width: (n + 8) * k, height: (n + 8) * k }), x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#000';
      for (let r = 0; r < n; r++) for (let i = 0; i < n; i++) if (q.isDark(r, i)) x.fillRect((i + 4) * k, (r + 4) * k, k, k);
      c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Link code to scan');
      $('qr')?.replaceChildren(c);
    } catch { if ($('qr')) $('qr').textContent = 'The code couldn’t be drawn. Copy it instead.'; }
  }
  async function linkWith(to, wrong) {
    if (linking) return;
    if (!to) { stepError = wrong; paintSettings(); return; }
    linking = true; stepError = ''; paintSettings();
    try { await sync.link(to); step = ''; toast(syncState.error || 'Linked. Your closet now syncs on this device.'); }
    catch (e) { stepError = e.message || 'That didn’t work. Try again.'; }
    linking = false; paintSettings();
  }
  function stopCamera() { camera?.stop(); camera = null; }
  const readCode = (x, w, h) => { const im = x.getImageData(0, 0, w, h), got = window.jsQR(im.data, w, h); return got?.data ? sync.parseCode(got.data) : null; };
  async function scan() {
    stopCamera();
    let stream, live = true;
    const me = camera = { stop() { live = false; stream?.getTracks().forEach(t => t.stop()); if ($('scan')) $('scan').hidden = true; } };
    try {
      [, stream] = await Promise.all([script('vendor/jsqr-1.4.0.js'), navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } })]);
      if (camera !== me) { stream.getTracks().forEach(t => t.stop()); return; }
      const v = $('cam'), c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
      $('scan').hidden = false; v.srcObject = stream; await v.play();
      const look = () => {
        if (!live) return;
        if (v.videoWidth) {
          const k = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
          c.width = v.videoWidth * k; c.height = v.videoHeight * k; x.drawImage(v, 0, 0, c.width, c.height);
          const got = readCode(x, c.width, c.height);
          if (got) { stopCamera(); linkWith(got); return; }
        }
        setTimeout(look, 150);
      };
      look();
    } catch { if (camera === me) { stopCamera(); stepError = 'The camera couldn’t be opened. Take a photo of the code, or paste it.'; paintSettings(); } }
  }
  async function readPhoto(file) {
    let got = null;
    try {
      await script('vendor/jsqr-1.4.0.js');
      const im = await createImageBitmap(file), c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
      for (const size of [1000, 1600, 600]) {
        const k = Math.min(1, size / Math.max(im.width, im.height));
        c.width = im.width * k; c.height = im.height * k; x.drawImage(im, 0, 0, c.width, c.height);
        if (got = readCode(x, c.width, c.height)) break;
      }
    } catch {}
    linkWith(got, 'No link code could be read in that photo. Get closer, so the code fills most of it.');
  }
  let installer = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; });
  addEventListener('appinstalled', () => { installer = null; });
  // Opening a link code as an address, for example from a phone's own camera. The key is taken out of the address at once.
  function openCode() {
    const got = sync.parseCode(location.href);
    if (!location.hash.startsWith('#link=')) return;
    history.replaceState(null, '', location.pathname + location.search + '#outfit');
    if (!got) return;
    openCode.got = got; step = 'join';
    const d = $('settings');
    d.innerHTML = head('Link this device') + `<div class="sheet set"><p>This links ${standalone ? 'this app' : 'this browser'} to the closet in <b>${esc(got.owner)}/${esc(got.repo)}</b>. ${isApple && !standalone ? 'To use Wardrobe from your Home Screen, link it there instead: add it to your Home Screen, open it, and scan the code from its own Settings.' : ''}</p>
      <p>Only continue if the code came from your own device.${real ? ' Clothes already saved here will be added to that closet.' : ''}</p><div class="acts"><button class="main" data-set="accept">Link</button><button class="link" data-close>Not now</button></div></div>`;
    if (!d.open) d.showModal();
  }
  function openSettings(at = '') { step = at; stepError = ''; paintSettings(); if (!$('settings').open) $('settings').showModal(); $('settings').scrollTop = 0; }
  $('gear').onclick = () => openSettings();
  $('settings').addEventListener('close', () => { stopCamera(); step = ''; if (!toastEl.hidden) document.body.append(toastEl); $('settings').innerHTML = ''; });
  $('settings').addEventListener('submit', e => {
    e.preventDefault();
    if (e.target.id === 'codeform') linkWith(sync.parseCode($('s-code').value), 'That isn’t a link code. Copy it again from your other device.');
    if (e.target.id !== 'keyform') return;
    const [, owner, repo] = /^(?:https:\/\/github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec($('s-repo').value.trim()) || [], token = $('s-key').value.trim();
    if (owner) Object.assign(syncState, { owner, repo });
    linkWith(owner && sync.isKey(token) ? { owner, repo, token } : null, owner ? 'That doesn’t look like a GitHub key. It should start with github_pat_.' : 'Write the repo as owner/name, such as your-name/wardrobe-data.');
  });
  $('settings').addEventListener('change', e => {
    const k = e.target.dataset.rule;
    if (!k) return;
    rules = { ...rules, [k]: e.target.checked };
    db.doc('settings/rules').set(rules).catch(x => toast(dbMessage(x)));
  });
  $('settings').addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('close' in b.dataset) { $('settings').close(); return; }
    const act = b.dataset.set;
    if (act === undefined) return;
    if (['', 'first', 'join', 'show'].includes(act)) { if (!linking) openSettings(act); }
    if (act === 'now') sync.now();
    if (act === 'scan') scan();
    if (act === 'photo') $('codephoto').click();
    if (act === 'accept') linkWith(openCode.got);
    if (act === 'install') { await installer?.prompt(); installer = null; paintSettings(); }
    if (act === 'copy') navigator.clipboard.writeText(sync.code()).then(() => toast('Copied. Paste it on your other device, then copy something else.'), () => toast('This browser wouldn’t copy it. Scan the code instead.'));
    if (act === 'off') {
      if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = syncState.waiting ? 'Unlink with changes still waiting?' : 'Unlink? Clothes stay on this device'; return; }
      await sync.unlink(); paintSettings(); toast('Unlinked. Your clothes are still on this device.');
    }
    if (act === 'backup') { b.disabled = true; b.textContent = 'Making it…'; try { await giveFile(await backup.make(), `wardrobe-backup-${today()}.json`, 'backup'); } catch { toast('The backup couldn’t be made. Try again.'); } b.disabled = false; b.textContent = 'Save a backup'; }
    if (act === 'restore') $('backupfile').click();
  });
  $('codephoto').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) readPhoto(f); };
  $('backupfile').onchange = async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { const n = await backup.restore(f); paintSettings(); toast(n ? `${n} ${n === 1 ? 'item' : 'items'} restored.` : 'Everything in that file is already here.'); }
    catch (x) { toast(x?.message || dbMessage(x)); }
  };

  /* ---------- worth selling ---------- */
  const keepItem = (id, keep) => db.doc('items/' + id).update({ keep }).then(() => true, e => { toast(dbMessage(e)); return false; });
  const toSell = () => real && wearsReady ? window.whatToSell(items, wears, today()) : null;
  function paintSell() {
    const s = toSell();
    listCount('sell', s?.list.length);
    if ($('sell').hidden) return;
    if (!s) { $('sell').innerHTML = `<p class="empty">${real ? 'Opening your wear log…' : 'Once your own clothes are in, the ones you hardly wear show up here.'}</p>`; return; }
    const at = $('sell').scrollTop, more = $('sell').querySelector('details')?.open, plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const why = x => `${x.worn ? `Worn ${x.worn === 1 ? 'once' : x.worn === 2 ? 'twice' : x.worn + ' times'} in` : 'Not worn in'} ${plural(x.chances, 'logged day')} when it could have been.${x.last ? ` Last worn on ${dateText(x.last, true)}.` : ''}`;
    const row = x => { const i = byId(x.id); return `<li><span class="pic"><img class="cloth" src="${esc(pic(i))}" alt=""></span><div><h3>${esc(nameOf(i))}</h3><p>${why(x)}</p>${i.gift || priced(i) || i.fitNotes ? `<p><small>${esc([i.gift ? 'It was a gift.' : priced(i) ? 'You paid ' + money(i.price) + '.' : '', i.fitNotes ? 'Your note: ' + i.fitNotes : ''].filter(Boolean).join(' '))}</small></p>` : ''}
      <div class="acts"><button class="link" data-see="${esc(i.id)}">Look at it</button><button class="link" data-keep="${esc(i.id)}">Keep it, don’t suggest again</button></div></div></li>`; };
    const kept = items.filter(i => i.keep).length, choices = items.filter(i => i.type !== 'accessory');
    $('sell').innerHTML = `${s.list.length ? `<p>You’ve had the chance to wear these and keep picking others like them.</p><ul class="sells">${s.list.map(row).join('')}</ul>`
      : s.ready ? '<p>Nothing right now. Everything that’s in season is getting its share of wear.</p>'
      : `<p>This needs at least ${s.need.days} logged days over ${s.need.weeks} weeks before it’s fair to judge. So far you have ${plural(s.days, 'day')} over ${plural(s.weeks, 'week')}. Tap “Wear today” each day and suggestions will appear here.</p>`}
      <p class="hint">Winter pieces are only judged on cold days, shorts on warm ones, and football shirts on days without a jumper. Smart clothes and accessories are never suggested, and there are always at least two others of the same kind left.</p>
      <details ${more ? 'open' : ''}><summary>Never suggest these${kept ? ` (${kept})` : ''}</summary><div class="pickgrid"><div class="grid">${choices.map(i => pickBox('k', i, i.keep)).join('')}</div></div></details>`;
    $('sell').scrollTop = at;
  }
  $('sell').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.see) openItem(b.dataset.see);
    if (b.dataset.keep) { const id = b.dataset.keep; keepItem(id, true).then(ok => ok && toast(`${nameOf(byId(id))} won’t be suggested again.`, () => keepItem(id, false))); }
  });
  $('sell').addEventListener('change', async e => {
    const { id, value, checked } = e.target;
    await keepItem(value, checked);
    $(id)?.focus({ preventScroll: true }); // the list was redrawn under it
  });

  /* ---------- things to buy ---------- */
  let wants = [], wantOpen = '';
  const cleanWant = (id, d) => { const s = v => typeof v === 'string' ? v : ''; return { id, name: s(d.name), note: s(d.note), price: typeof d.price === 'number' ? d.price : null, bought: d.bought === true, addedAt: s(d.addedAt) }; };
  const wantRef = id => db.doc('wants/' + id), failed = e => toast(dbMessage(e));
  function renderWants() {
    const left = wants.filter(w => !w.bought), got = wants.filter(w => w.bought);
    listCount('buy', left.length);
    if (wantOpen && !wants.some(w => w.id === wantOpen)) wantOpen = '';
    if (wantOpen && $('wantform')?.dataset.id === wantOpen) return; // don't wipe what's being typed
    const row = w => `<li>${w.id === wantOpen ? `<form class="fields" id="wantform" data-id="${esc(w.id)}">${text('b', 'name', 'What', w.name, 'maxlength="80"')}${text('b', 'price', 'Budget (£)', w.price ?? '', 'inputmode="decimal"')}
        <label class="f"><span>Notes, such as shop, size or link</span><textarea id="b-note" maxlength="600">${esc(w.note)}</textarea></label>
        <p class="err" role="alert"></p><div class="acts"><button class="main">Save</button><button type="button" class="link" data-want="cancel">Cancel</button><button type="button" class="link" data-want="delete">Delete</button></div></form>`
      : `<div class="want"><label><input type="checkbox" data-got="${esc(w.id)}" aria-label="Bought: ${esc(w.name)}" ${w.bought ? 'checked' : ''}></label><button data-edit="${esc(w.id)}">${esc(w.name)}${w.price != null || w.note ? `<small>${esc([w.price != null ? 'Up to ' + money(w.price) : '', w.note].filter(Boolean).join(', '))}</small>` : ''}</button></div>`}</li>`;
    $('buylist').innerHTML = (left.length ? `<ul class="wants">${left.map(row).join('')}</ul>` : `<p class="empty">Nothing to buy.</p>`)
      + (got.length ? `<h3>Bought<span>(${got.length})</span></h3><ul class="wants got">${got.map(row).join('')}</ul><button class="link" data-want="clear">Clear bought</button>` : '');
  }
  async function dropWants(list) {
    const back = list.map(({ id, ...w }) => [id, w]);
    try {
      for (const [id] of back) await wantRef(id).delete();
      toast(back.length === 1 ? `${list[0].name} deleted.` : `${back.length} cleared.`, () => { for (const [id, w] of back) wantRef(id).set(w).catch(failed); });
    } catch (e) { failed(e); }
  }
  $('buyadd').addEventListener('submit', e => {
    e.preventDefault();
    const name = $('buyname').value.trim();
    if (!name) return;
    $('buyname').value = '';
    db.collection('wants').doc().set({ name, note: '', price: null, bought: false, addedAt: new Date().toISOString() }).catch(x => { $('buyname').value = name; failed(x); });
  });
  $('buylist').addEventListener('change', e => { const id = e.target.dataset.got; if (id) wantRef(id).update({ bought: e.target.checked }).catch(failed); });
  $('buylist').addEventListener('click', e => {
    const b = e.target.closest('button'), act = b?.dataset.want;
    if (!b) return;
    if (b.dataset.edit) { wantOpen = b.dataset.edit; renderWants(); $('b-name').focus(); }
    if (act === 'cancel') { wantOpen = ''; renderWants(); }
    if (act === 'delete') { const w = wants.find(x => x.id === wantOpen); wantOpen = ''; renderWants(); if (w) dropWants([w]); }
    if (act === 'clear') dropWants(wants.filter(w => w.bought));
  });
  $('buylist').addEventListener('submit', async e => {
    e.preventDefault();
    const id = wantOpen, name = $('b-name').value.trim(), p = $('b-price').value.replace(/[£,\s]/g, ''), say = t => { $('wantform').querySelector('.err').textContent = t; };
    if (!name) return say('Say what it is.');
    if (p && !/^\d+(\.\d{1,2})?$/.test(p)) return say('The budget should be a number, such as 45.');
    try { await wantRef(id).update({ name, price: p ? Number(p) : null, note: $('b-note').value.trim() }); wantOpen = ''; renderWants(); } catch (x) { say(dbMessage(x)); }
  });

  /* ---------- views and events ---------- */
  // home: the rows. look, closet, buy and sell: the panel's tabs (on a laptop it sits beside the rows). daily: the calendar.
  const HASH = { home: '#outfit', look: '#look', closet: '#closet', buy: '#buy', sell: '#sell', daily: '#daily' };
  const wideScreen = matchMedia('(min-width:900px)');
  function paintView() {
    const v = Object.keys(HASH).find(k => HASH[k] === location.hash) || 'home', side = ['closet', 'buy', 'sell'].includes(v) ? v : 'look';
    document.body.dataset.view = v;
    for (const [id, tab] of [['look', 'p-look'], ['closet', 'p-all'], ['buy', 'p-buy'], ['sell', 'p-sell']]) { $(id).hidden = id !== side; $(tab).setAttribute('aria-pressed', id === side); }
    paintSell();
    for (const [id, on] of [['tab-home', v !== 'daily'], ['tab-daily', v === 'daily']]) { if (on) $(id).setAttribute('aria-current', 'page'); else $(id).removeAttribute('aria-current'); }
    renderDaily();
  }
  function show(view) { if (location.hash !== HASH[view]) location.hash = HASH[view]; paintView(); }
  addEventListener('hashchange', paintView);

  buildRows();
  buildAsk();
  select('top');
  paintView();
  dragging($('rows')); dragging($('list'));
  $('rows').addEventListener('click', e => {
    const b = e.target.closest('button'), t = e.target.closest('.row')?.dataset.row;
    if (!b) return;
    if (b.dataset.list) show(b.dataset.list);
    else if (b.dataset.step) move(t, +b.dataset.step);
    else if ('lock' in b.dataset) { locks[t] = !locks[t]; place(t); paintControls(); keep(); }
    // A tap picks an item. A tap on the pick, or in a locked row, opens it.
    else if ('off' in b.dataset) {
      if (off[t]) delete off[t]; else off[t] = true;
      paintControls(); keep(); drawLook();
    }
    else if ('filter' in b.dataset) { paintRowFilter(t); $('rowfilter').showModal(); }
    else if (b.classList.contains('swap')) { setOpen(picks[t], !isOpen(byId(picks[t]))); renderRows(); paintRow(t); }
    else if (b.dataset.pick && t === 'accessory') { const id = b.dataset.pick; if (locks[t] || worn().some(i => i.id === id)) openItem(id); else wearExtra(id); }
    else if (b.dataset.pick) { const id = b.dataset.pick; if ((id !== picks[t] && !locks[t]) || (id === picks[t] && isOff(t))) setPick(t, id, true); else openItem(id); }
  });
  {
    // Picked with a mouse or finger, it lets go of the keyboard, so the arrow keys go back to moving the rows.
    const menu = $('sport');
    let by = '';
    menu.addEventListener('pointerdown', () => { by = 'pointer'; });
    menu.addEventListener('keydown', () => { by = 'keys'; });
    menu.addEventListener('change', () => { setSport(menu.value); if (by === 'pointer') menu.blur(); });
  }
  $('list').addEventListener('click', e => { const b = e.target.closest('[data-open]'); if (b) openItem(b.dataset.open); });
  $('shuffle').onclick = $('shuffle2').onclick = shuffle;
  $('seeall').onclick = () => { show(document.body.dataset.view === 'home' ? 'closet' : 'home'); };
  $('p-look').onclick = () => show(wideScreen.matches ? 'home' : 'look');
  $('p-all').onclick = () => show('closet');
  $('p-buy').onclick = () => show('buy');
  $('p-sell').onclick = () => show('sell');
  $('tab-home').onclick = () => show('home');
  $('tab-daily').onclick = () => { day = month = null; show('daily'); };
  $('wear').onclick = wearToday;
  $('view').onclick = () => show('look');
  $('unwear').onclick = () => { const w = loggedNow(); if (w) removeWear(w.id, true); };
  $('stage').addEventListener('click', e => { if (e.target.closest('[data-jacket]')) { jacketOn = !jacketOn; keep(); layLook(); $('stage').querySelector('[data-jacket]')?.focus({ preventScroll: true }); return; } const b = e.target.closest('[data-open]'); if (b) openItem(b.dataset.open); });
  $('daily').addEventListener('click', e => {
    const b = e.target.closest('button'), w = b && wears.find(x => x.id === (b.dataset.editwear || b.dataset.delwear));
    if (!b) return;
    if (b.id === 'suggestbtn') { held = []; suggest(); return; }
    if (b.id === 'another') { suggest(); return; }
    if (b.id === 'ideawear') { logToday(idea.ids, idea.day); return; }
    if (b.id === 'ideaedit') { editIdea(); return; }
    if (b.dataset.day) { day = b.dataset.day; renderDaily(); if (!wideScreen.matches) $('daily').querySelector('.day').scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'instant' : 'smooth' }); else $('daily').querySelector(`[data-day="${day}"]`)?.focus(); }
    if (b.dataset.go === 'today') { day = month = null; renderDaily(); }
    else if (b.dataset.go) { const [y, m] = month.split('-').map(Number); month = iso(new Date(y, m - 1 + +b.dataset.go, 1)).slice(0, 7); renderDaily(); }
    if (b.dataset.open) openItem(b.dataset.open);
    if (b.dataset.editwear && w) openEntry({ id: w.id, v: clone(w) });
    if (b.dataset.delwear && w) removeWear(w.id);
    if ('newwear' in b.dataset) openEntry({ id: null, v: { date: day, itemIds: [], occasion: '', weather: [], note: '' } });
  });
  $('daily').addEventListener('input', e => {
    if (e.target.dataset.hold) { const id = e.target.dataset.hold; held = e.target.checked ? [...held, id] : held.filter(x => x !== id); paintIdea(); return; }
    if (!$('ask').contains(e.target)) return;
    const k = read(e, ask), x = e.target.value;
    if (k === 'weather') { if (e.target.checked) oneWarmth(ask, x); $('ask').querySelectorAll('[data-k=weather]').forEach(b => b.checked = ask.weather.includes(b.value)); }
    if (askError) { askError = ''; paintIdea(); }
  });
  $('rowfilter').addEventListener('click', e => {
    if (e.target.closest('[data-close]')) $('rowfilter').close();
    if (e.target.id === 'rowclear') { const t = $('rowfilter').dataset.row; delete rowFilter[t]; paintRowFilter(t); renderRows(); keep(); }
  });
  $('rowfilter').addEventListener('input', e => {
    const t = $('rowfilter').dataset.row;
    if (read(e, rowFilter[t] ||= {})) { paintRowCount(); renderRows(); keep(); }
  });
  $('entry').addEventListener('click', e => { if (e.target.closest('[data-close]') && !busy) $('entry').close(); });
  $('entry').addEventListener('submit', e => { e.preventDefault(); saveEntry(); });
  // Cold, mild and warm rule each other out. Wet goes with any of them.
  const oneWarmth = (v, x) => { if (x !== 'wet') v.weather = v.weather.filter(y => y === x || y === 'wet'); };
  $('entry').addEventListener('input', e => {
    if (!logging) return;
    const k = read(e, logging.v), x = e.target.value;
    if (k === 'weather' && e.target.checked) {
      oneWarmth(logging.v, x);
      $('entry').querySelectorAll('[data-k=weather]').forEach(b => b.checked = logging.v.weather.includes(b.value));
    }
  });
  $('entry').addEventListener('cancel', e => { if (busy) e.preventDefault(); });
  $('entry').addEventListener('close', () => { logging = null; if (!toastEl.hidden) document.body.append(toastEl); $('entry').innerHTML = ''; });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { paintWear(); renderDaily(); } });
  $('add').onclick = () => $('files').click();
  $('files').onchange = e => { const f = [...e.target.files]; e.target.value = ''; addFiles(f); };
  $('q').oninput = $('sort').onchange = $('sportshow').onchange = renderCloset;
  $('filterbtn').onclick = () => { const f = $('filters'); f.hidden = !f.hidden; $('filterbtn').setAttribute('aria-expanded', !f.hidden); };
  $('filters').onchange = e => { filter[e.target.dataset.filter] = e.target.value; renderCloset(); };
  $('pdf').onclick = savePdf;
  $('clear').onclick = () => { $('q').value = ''; for (const k in filter) { filter[k] = ''; $('f-' + k).value = ''; } renderCloset(); };

  addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]') || e.target.closest?.('input,select,textarea,.closet,.ptabs') || document.body.dataset.view === 'daily') return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); if (e.repeat) return;
      if (e.shiftKey) { if (picks[active] && real) shift(picks[active], e.key === 'ArrowLeft' ? -1 : 1); return; } // Shift moves the piece itself
      rowEls[active].track.focus({ preventScroll: true }); move(active, e.key === 'ArrowLeft' ? -1 : 1); }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const seen = Object.keys(rowEls), n = seen.indexOf(active) + (e.key === 'ArrowUp' ? -1 : 1);
      if (seen[n]) { e.preventDefault(); rowEls[seen[n]].track.focus({ preventScroll: true }); select(seen[n]); rowEls[seen[n]].el.scrollIntoView({ block: 'nearest' }); }
    }
    if (e.key === 'Enter' && e.target.classList?.contains('track') && picks[active]) openItem(picks[active]);
  });

  let replaceId = null, side = 'front';
  $('item').addEventListener('click', e => {
    const b = e.target.closest('button'), id = $('item').dataset.id;
    if (!b || busy) return;
    if ('close' in b.dataset) { if (editing) openItem(editing.id); else $('item').close(); }
    const act = b.dataset.act;
    if (act === 'use') useInOutfit(byId(id));
    if (act === 'takeoff') { wearExtra(id); $('item').close(); }
    if ((act === 'earlier' || act === 'later') && shift(id, act === 'later' ? 1 : -1)) {
      const at = $('item').scrollTop;
      openItem(id); $('item').scrollTop = at;
      const same = $('item').querySelector(`[data-act=${act}]`);
      (same.disabled ? $('item').querySelector('.shift button:enabled') : same)?.focus({ preventScroll: true });
    }
    if (act === 'useopen' || act === 'useshut') { setOpen(id, act === 'useopen'); useInOutfit(byId(id)); }
    if (act === 'edit') editItem(id);
    if (act === 'delete') removeItem(id);
    if (act === 'pin') pinItem(id, b);
    if (act === 'keep') { const on = !byId(id).keep; keepItem(id, on).then(ok => ok && toast(on ? 'It won’t be suggested for selling.' : 'It can be suggested for selling again.')); }
    if (act === 'replace') { replaceId = id; side = 'front'; $('onefile').click(); }
    if (act === 'addback') { replaceId = id; side = 'back'; $('onefile').click(); }
    if (act === 'addopen') { replaceId = id; side = 'open'; $('onefile').click(); }
    if (act === 'dropopen') { editing.open = null; paintEdit(); }
    if (act === 'addworn') { replaceId = id; side = 'worn'; $('onefile').click(); }
    if (act === 'dropworn') { editing.worn = null; paintEdit(); }
    if (act === 'dropback') { editing.back = null; paintEdit(); }
    if (act === 'swap') { editing.v.useOriginal = !editing.v.useOriginal; paintEdit(); }
  });
  $('onefile').onchange = async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { const g = await load(f); if (editing?.id !== replaceId) editItem(replaceId); if (['back', 'open', 'worn'].includes(side)) editing[side] = g; else { editing.img = g; editing.v.useOriginal = false; } paintEdit(); } catch (x) { toast(x.message); }
  };
  $('item').addEventListener('input', e => { if (editing) read(e, editing.v); });
  $('item').addEventListener('submit', e => { e.preventDefault(); saveEdit(); });
  $('item').addEventListener('cancel', e => { if (busy || editing) { e.preventDefault(); if (!busy) openItem(editing.id); } });
  $('item').addEventListener('close', () => { editing = null; if (!toastEl.hidden) document.body.append(toastEl); $('item').innerHTML = ''; });

  const draftOf = e => drafts.find(x => x.key === e.target.closest('.draft')?.dataset.key);
  $('adder').addEventListener('click', e => {
    const b = e.target.closest('button'), x = draftOf(e);
    if (!b || busy) return;
    if ('close' in b.dataset) askClose();
    if ('more' in b.dataset) $('files').click();
    if (b.id === 'saveall') saveAll();
    if ('swap' in b.dataset) { x.v.useOriginal = !x.v.useOriginal; paintAdder(); }
    if ('drop' in b.dataset) { drafts.splice(drafts.indexOf(x), 1); paintAdder(); }
  });
  // Cancelling with unsaved pictures takes a second press.
  function askClose() {
    const b = $('adder').querySelector('[data-close]');
    if (!drafts.length || b.dataset.sure) $('adder').close();
    else { b.dataset.sure = 1; b.textContent = `Discard ${drafts.length === 1 ? 'this item' : drafts.length + ' items'}?`; }
  }
  $('adder').addEventListener('cancel', e => { e.preventDefault(); if (!busy) askClose(); });
  $('adder').addEventListener('input', e => { const x = draftOf(e), k = x && read(e, x.v); if (k) x.touched[k] = true; if (k === 'type') fillWarmth(x); });
  $('adder').addEventListener('submit', e => { e.preventDefault(); });
  $('adder').addEventListener('toggle', e => { const x = draftOf(e); if (x) x.more = e.target.open; }, true);
  $('adder').addEventListener('close', () => { if (!toastEl.hidden) document.body.append(toastEl); endAdder(); });

  addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); document.body.classList.add('drop'); } });
  addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
  addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('drop'); if (!busy && !$('item').open) addFiles(e.dataTransfer.files); });

  /* ---------- data ---------- */
  function render() {
    if (drag) { drag.stale = true; return; } // it waits until the piece is dropped
    renderRows(); renderCloset(); renderDaily();
    const d = $('item');
    if (d.open && !editing && !busy) { if (byId(d.dataset.id)) { const y = d.scrollTop; openItem(d.dataset.id); d.scrollTop = y; } else d.close(); }
  }
  // The line under the header: a sync problem first, then what's going on.
  let trouble = '';
  function paintNote() {
    const s = syncState, bad = s.linked && s.status === 'error';
    const text = trouble || (bad ? 'Syncing stopped: ' + s.error : s.pictures ? `Downloading pictures, ${s.pictures[0]} of ${s.pictures[1]}…` : !answered ? (s.error || 'Opening your closet…') : !real ? (s.linked ? 'That closet is empty, so these are sample clothes. They go when you add your first item.' : 'These are sample clothes. Add your own, or link a device that has them.') : '');
    const act = bad ? 'Fix it' : answered && !real && !s.linked ? 'Link a device' : '', sig = text + act;
    if (paintNote.sig === sig) return;
    paintNote.sig = sig;
    $('note').hidden = !text;
    $('note').innerHTML = esc(text) + (act ? ` <button class="link" id="noteact">${act}</button>` : '');
    if (act) $('noteact').onclick = () => openSettings(bad ? '' : 'join');
  }

  sync.watch(s => { syncState = s; paintSync(); });
  const lost = () => { trouble = 'This browser won’t let the app save here, so nothing can be kept. Private windows often do this.'; answered = true; items = SAMPLES; render(); paintNote(); };
  db.collection('wears').onSnapshot(snap => {
    wears = snap.docs.map(d => cleanWear(d.id, d.data())).filter(Boolean).sort((a, b) => a.loggedAt.localeCompare(b.loggedAt) || a.id.localeCompare(b.id));
    wearsReady = !snap.metadata.fromCache;
    addUp(); paintWear(); render();
  }, () => {});
  db.collection('orders').onSnapshot(snap => {
    orders = Object.fromEntries(snap.docs.filter(d => has(TYPES, d.id)).map(d => [d.id, idList(d.data().ids)]));
    if (real) { items = inOrder(items); render(); }
  }, () => {});
  db.collection('wants').onSnapshot(snap => {
    wants = snap.docs.map(d => cleanWant(d.id, d.data())).sort((a, b) => a.addedAt.localeCompare(b.addedAt) || a.id.localeCompare(b.id));
    renderWants();
  }, () => {});
  db.collection('settings').onSnapshot(snap => { rules = snap.docs.find(d => d.id === 'rules')?.data() || {}; }, () => {});
  db.collection('items').onSnapshot(snap => {
    const got = inOrder(snap.docs.map(d => clean(d.id, d.data())));
    if (got.length) {
      if (!real) { real = true; Object.assign(picks, saved.picks); }
      answered = true; items = got;
    } else if (!snap.metadata.fromCache) { answered = true; real = false; items = SAMPLES; }
    else { answered = real = false; items = []; }
    render(); paintNote();
    if (openCode.done) return;
    openCode.done = true; openCode();
  }, lost);
  addEventListener('hashchange', openCode);

  if ('serviceWorker' in navigator && !/[?&]nosw\b/.test(location.search)) navigator.serviceWorker.register('sw.js').then(r => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); }); // a Home Screen app can stay open for days
  }, () => {});
}
