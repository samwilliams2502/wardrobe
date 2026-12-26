// The selling rules against made-up wear logs. Run: node test/sell.test.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import vm from 'node:vm';
const window = {}; vm.runInNewContext(fs.readFileSync(new URL('../sell.js', import.meta.url), 'utf8'), { window });
const item = (id, type, more = {}) => ({ id, name: id, type, occasions: ['everyday'], warmth: 'medium', keep: false, addedAt: '2030-01-01T00:00:00.000Z', ...more });
const date = n => new Date(Date.UTC(2030, 0, 1 + n)).toISOString().slice(0, 10);
const log = (from, to, pick, more = {}) => { const out = []; for (let n = from; n < to; n++) out.push({ date: date(n), itemIds: [].concat(pick(n)), occasion: '', weather: [], ...more }); return out; };
const closet = () => [...['a', 'b', 'c', 'dud'].map(x => item(x, 'top', { warmth: 'light' })), item('j1', 'bottoms'), item('j2', 'bottoms')];
const turn = n => ['a', 'b', 'c'][n % 3], ids = (i, w, t) => window.whatToSell(i, w, t).list.map(x => x.id).join();
const tests = {
  'an unworn top is suggested, worn ones are not'() { assert.equal(ids(closet(), log(0, 60, turn), date(60)), 'dud'); },
  'nothing with an empty or short log'() { assert.equal(window.whatToSell(closet(), [], date(200)).ready, false); assert.equal(ids(closet(), log(0, 19, turn), date(90)), ''); assert.equal(ids(closet(), log(0, 40, turn), date(41)), ''); },
  'left out when marked keep'() { const c = closet(); c[3].keep = true; assert.equal(ids(c, log(0, 60, turn), date(60)), ''); },
  'a new arrival gets its eight weeks'() { const c = closet(); c[3].addedAt = date(30) + 'T00:00:00.000Z'; assert.equal(ids(c, log(0, 60, turn), date(60)), ''); assert.equal(ids(c, log(0, 90, turn), date(90)), 'dud'); },
  'worn recently is safe, worn once long ago is not'() { const w = log(0, 120, turn); w[3].itemIds = ['dud']; assert.equal(ids(closet(), w, date(120)), 'dud'); w[110].itemIds = ['dud']; assert.equal(ids(closet(), w, date(120)), ''); },
  'a winter coat is not judged on summer'() { const c = [...closet().slice(0, 3), ...['p', 'q', 'coat'].map(x => item(x, 'layer', { warmth: 'warm', addedAt: '2030-05-01T00:00:00.000Z' }))]; const w = log(130, 240, turn); assert.equal(ids(c, w, date(240)), ''); const winter = log(280, 350, n => [turn(n), n % 2 ? 'p' : 'q']); assert.equal(ids(c, [...w, ...winter], date(350)), 'coat'); },
  'logged weather beats the calendar'() { const c = [...closet().slice(0, 3), ...['p', 'q', 'coat'].map(x => item(x, 'layer', { warmth: 'warm' }))]; assert.equal(ids(c, log(0, 70, n => [turn(n), n % 2 ? 'p' : 'q'], { weather: ['warm'] }), date(70)), ''); },
  'shorts are not judged on winter'() { const c = [...closet().slice(0, 3), ...['x', 'y', 'z'].map(x => item(x, 'bottoms', { name: x + ' shorts' }))]; assert.equal(ids(c, log(0, 80, turn), date(80)), ''); },
  'the last two of a kind are never suggested'() { assert.equal(ids(closet(), log(0, 60, n => [turn(n), 'j1']), date(60)), 'dud'); const c = [...closet(), item('j3', 'bottoms'), item('j4', 'bottoms')]; const got = ids(c, log(0, 60, n => [turn(n), 'j1']), date(60)).split(','); assert.equal(got.filter(x => x[0] === 'j').length, 2); assert(!got.includes('j1')); },
  'accessories and smart clothes are never suggested'() { const c = [...closet().slice(0, 3), item('suit', 'top', { occasions: ['interview'] }), ...['h1', 'h2', 'h3'].map(x => item(x, 'accessory'))]; assert.equal(ids(c, log(0, 60, turn), date(60)), ''); },
  'football shirts are not judged on jumper days'() { const c = [...closet().slice(0, 3), item('kit', 'top', { name: 'Red football shirt' }), item('knit', 'jumper')]; assert.equal(ids(c, log(0, 60, n => [turn(n), 'knit']), date(60)), ''); assert.equal(ids(c, log(0, 60, turn), date(60)), 'kit'); },
  'gym clothes are judged on gym days only'() { const c = [...closet().slice(0, 3), ...['g1', 'g2', 'g3'].map(x => item(x, 'top', { occasions: ['gym'] }))]; assert.equal(ids(c, log(0, 60, turn), date(60)), ''); assert.equal(ids(c, [...log(0, 60, turn), ...log(0, 60, n => n % 2 ? 'g1' : 'g2', { occasion: 'gym' })], date(60)), 'g3'); },
  'each sport is judged on its own days'() { const c = [...closet().slice(0, 3), ...['g1', 'g2', 'g3'].map(x => item(x, 'top', { occasions: ['golf'] }))], w = log(0, 60, turn); assert.equal(ids(c, [...w, ...log(0, 60, () => 'c', { occasion: 'gym' })], date(60)), ''); assert.equal(ids(c, [...w, ...log(0, 60, n => n % 2 ? 'g1' : 'g2')], date(60)), 'g3'); },
};
let bad = 0;
for (const [n, f] of Object.entries(tests)) try { f(); console.log('ok   ', n); } catch (e) { bad++; console.log('FAIL ', n, '\n     ', e.message.replace(/\n/g, '\n      ')); }
process.exit(bad ? 1 : 0);
