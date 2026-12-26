// Works out what's worth selling from the wear log. Plain rules, no guessing: a piece is only suggested after it has had a
// fair chance to be worn, in its own season, and was clearly passed over for others like it.
{
  const DAYS = 20;   // logged days a piece could have been worn on
  const WEEKS = 8;   // how long the log, and the piece's time in the closet, must stretch
  const RESTED = 28; // days since it was last worn
  const SHARE = .25; // worn less than a quarter as often as an even split with similar pieces
  const LEAVE = 2;   // always leave at least this many others of the same type

  const day = s => Date.UTC(+s.slice(0, 4), s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5;
  const isShorts = i => /\bshorts\b/i.test(i.name), SPORTS = ['gym', 'golf', 'sport'];
  // Clothes only for sport are judged on days of that sport, against others for the same. '' means everyday clothes.
  const sportOf = i => i.occasions.length && i.occasions.every(o => SPORTS.includes(o)) ? [...i.occasions].sort().join() : '';
  // Coats and thick knits get their chance in the colder months or on days logged as cold; shorts in the warmer ones.
  // A football shirt isn't worn under anything, so a day with a jumper on was never a chance to wear it.
  function inSeason(i, d) {
    if (/\b(football|jersey)\b/i.test(i.name) && d.covered) return false;
    const month = +d.date.slice(5, 7);
    if (isShorts(i)) return d.weather.size ? d.weather.has('warm') : month >= 5 && month <= 9;
    if (i.warmth === 'warm') return d.weather.size ? d.weather.has('cold') : month >= 10 || month <= 3;
    return !((i.type === 'jumper' || i.type === 'layer') && (d.weather.size ? d.weather.has('warm') : month >= 6 && month <= 8));
  }

  // items and wears as the app holds them; today as YYYY-MM-DD.
  // Gives {ready, days, weeks, list: [{id, worn, chances, last}]}, least worn first. ready is false until the log is long enough.
  window.whatToSell = (items, wears, today) => {
    const byId = new Map(items.map(i => [i.id, i])), logs = { usual: new Map() };
    for (const s of SPORTS) logs[s] = new Map();
    for (const w of wears) {
      if (w.date > today) continue;
      const got = w.itemIds.map(id => byId.get(id)).filter(Boolean), played = SPORTS.includes(w.occasion) ? w.occasion : got.map(sportOf).find(Boolean);
      for (const k of played ? played.split(',') : ['usual']) {
        const log = logs[k];
        if (!log.has(w.date)) log.set(w.date, { date: w.date, weather: new Set(), ids: new Set(), covered: false });
        const d = log.get(w.date);
        for (const x of w.weather) if (x !== 'wet') d.weather.add(x);
        for (const i of got) { d.ids.add(i.id); if (i.type === 'jumper') d.covered = true; }
      }
    }
    const usual = [...logs.usual.values()], first = usual.map(d => d.date).sort()[0];
    const weeks = first ? Math.floor((day(today) - day(first)) / 7) : 0, ready = usual.length >= DAYS && weeks >= WEEKS;
    const worn = new Map();
    for (const w of wears) if (w.date <= today) for (const id of w.itemIds) { if (!worn.has(id)) worn.set(id, new Set()); worn.get(id).add(w.date); }
    const list = [];
    for (const i of items) {
      // Accessories often go unlogged, and smart clothes are meant to come out rarely.
      if (i.keep || i.type === 'accessory' || (i.occasions.includes('interview') && !i.occasions.includes('everyday'))) continue;
      const added = i.addedAt.slice(0, 10), sport = sportOf(i), last = [...worn.get(i.id) || []].sort().pop() || '';
      if (!added || day(today) - day(added) < WEEKS * 7 || (last && day(today) - day(last) < RESTED)) continue;
      const days = (sport ? sport.split(',') : ['usual']).flatMap(k => [...logs[k].values()]).filter(d => d.date >= added && inSeason(i, d));
      if (days.length < DAYS || day(today) - day(days.map(d => d.date).sort()[0]) < WEEKS * 7) continue;
      const alike = items.filter(o => o.type === i.type && sportOf(o) === sport && isShorts(o) === isShorts(i)), ids = alike.map(o => o.id);
      if (alike.length <= LEAVE) continue;
      const n = days.filter(d => d.ids.has(i.id)).length, fair = days.filter(d => ids.some(id => d.ids.has(id))).length / alike.length;
      if (n < fair * SHARE) list.push({ id: i.id, worn: n, chances: days.length, last, group: ids.sort().join() });
    }
    list.sort((a, b) => a.worn / a.chances - b.worn / b.chances || a.last.localeCompare(b.last) || a.id.localeCompare(b.id));
    // However many are barely worn, enough of each type stay behind.
    const room = new Map();
    return { ready, days: usual.length, weeks, need: { days: DAYS, weeks: WEEKS }, list: !ready ? [] : list.filter(s => {
      const left = room.get(s.group) ?? s.group.split(',').length - LEAVE;
      room.set(s.group, left - 1);
      return left > 0;
    }).map(({ group, ...s }) => s) };
  };
}
