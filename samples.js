// Drawn placeholder clothes, shown only while the closet is empty. Never saved.
{
  let n = 0;
  const wrap = (w, h, body) => 'data:image/svg+xml,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 4}" height="${h * 4}">${body}</svg>`);
  // One light direction: from the left. Each garment gets a base, a clipped shade plane and a few folds.
  const cloth = (d, fill, inner = '', shade = 'M118 0H300V300H128C138 200 130 90 118 0Z') => {
    const id = 'c' + n++;
    return `<clipPath id="${id}"><path d="${d}"/></clipPath><path d="${d}" fill="${fill}"/>
      <g clip-path="url(#${id})">${inner}<path d="${shade}" fill="#000" opacity=".09"/></g>
      <path d="${d}" fill="none" stroke="#000" stroke-opacity=".22" stroke-width=".8" stroke-linejoin="round"/>`;
  };
  const line = (d, c = '#000', o = .25, w = 1, x = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-opacity="${o}" stroke-width="${w}" stroke-linecap="round" ${x}/>`;
  const folds = line('M58 150C66 140 64 118 60 104') + line('M142 158C134 142 136 122 141 106') + line('M92 172C96 160 95 150 91 140', '#000', .14);
  const stitch = 'stroke-dasharray="2.2 1.6"';

  const TEE = 'M72 20C84 33 116 33 128 20L150 27C162 36 178 52 190 70L166 90L151 76C153 110 153 150 154 180Q100 187 46 180C47 150 47 110 49 76L34 90L10 70C22 52 38 36 50 27Z';
  const LONG = 'M74 20C86 32 114 32 126 20L150 28C166 38 172 62 177 100L187 164L165 169L152 100C153 130 153 160 153 182Q100 188 47 182C47 160 47 130 48 100L35 169L13 164L23 100C28 62 34 38 50 28Z';
  const COAT = 'M74 20C86 30 114 30 126 20L150 28C166 38 172 62 177 100L188 172L165 177L152 104C154 160 158 210 160 250Q100 258 40 250C42 210 46 160 48 104L35 177L12 172L23 100C28 62 34 38 50 28Z';
  const collar = c => `<path d="M74 20C86 32 114 32 126 20L121 14C112 22 88 22 79 14Z" fill="${c}" stroke="#000" stroke-opacity=".25" stroke-width=".8"/>`;
  const rib = (o = .16) => {
    let s = '';
    for (let x = 46; x < 156; x += 4) s += `M${x} 171V188`;
    for (const [a, b] of [[13, 1], [165, -1]]) for (let i = 0; i < 6; i++) s += `M${a + i * 4} ${b > 0 ? 153 + i : 158 - i}l${b * -1.6} 16`;
    return line(s, '#000', o, 1) + line('M40 171Q100 177 160 171M16 150L38 155M162 155L184 150', '#000', .3);
  };
  const pointed = c => `<path d="M80 13C92 20 108 20 120 13L130 24L112 42L100 26L88 42L70 24Z" fill="${c}" stroke="#000" stroke-opacity=".3" stroke-width=".9" stroke-linejoin="round"/>`;
  const buttons = (y0, y1, step, c) => { let s = ''; for (let y = y0; y <= y1; y += step) s += `<circle cx="100" cy="${y}" r="2.1" fill="${c}" stroke="#000" stroke-opacity=".35" stroke-width=".5"/>`; return s; };
  const pocket = (x, y, w, h, c = '#000') => line(`M${x} ${y}h${w}v${h - 4}l-${w / 2} 4l-${w / 2} -4z`, c, .35);
  const plaid = (a, b) => {
    let s = '';
    for (let i = 4; i < 200; i += 22) s += `<path d="M${i} 0V200" stroke="${a}" stroke-width="8" opacity=".5"/><path d="M0 ${i}H200" stroke="${a}" stroke-width="8" opacity=".5"/><path d="M${i + 11} 0V200M0 ${i + 11}H200" stroke="${b}" stroke-width="1.2" opacity=".7"/>`;
    return s;
  };

  const LEGS = 'M30 10H110L126 248Q104 254 84 250L70 92L56 250Q36 254 14 248Z';
  const legs = (c, st, o = .5) => wrap(140, 262, cloth(LEGS, c,
    line('M28 22H112', st, o, 1.2) + line('M70 22V92M64 22C64 40 63 52 70 60', st, o) + line('M40 22C42 36 34 42 27 43M100 22C98 36 106 42 113 43', st, o, 1.1)
    + line('M36 60L33 236M104 60L107 236', '#000', .13) + line('M50 92C58 98 82 98 90 92M46 104C56 106 60 104 66 98', '#000', .16)
    + line('M14 242Q36 248 57 244M83 244Q104 248 126 242', st, o), 'M92 0H150V262H112C108 170 100 90 92 0ZM52 100L70 92L56 256H46Z'));

  const boot = (c, sole) => {
    const one = cloth('M38 8Q62 14 88 8L91 48C104 60 140 60 160 74C170 82 170 90 168 96H36C32 72 40 44 38 8Z', c,
      line('M91 48C84 56 76 60 66 62L62 96M118 60C112 72 112 84 116 96', '#000', .35) + line('M78 20l14 3M78 30l14 3M80 40l14 3M86 50l13 0', '#e9d9b8', .95, 2),
      'M30 78H180V100H30Z') + `<path d="M34 96H169V103Q169 107 164 107H78L74 104L70 109H38Q34 109 34 105Z" fill="${sole}"/>`;
    return wrap(222, 118, `<g transform="translate(46 -2)">${one}</g><g transform="translate(4 6)">${one}</g>`);
  };
  const trainer = (c, accent, sole) => {
    const one = cloth('M30 36Q42 44 76 28C92 48 128 54 154 62C172 68 176 78 174 86H28C24 68 26 52 30 36Z', c,
      `<path d="M28 34L48 38L46 88H24Z" fill="${accent}"/>` + line('M92 88C92 70 100 62 108 50M58 86L78 48M72 86L92 54', accent, 1, 4)
      + line('M78 36l12 -4M84 43l12 -4M92 48l11 -4', '#000', .4, 2) + line('M130 56C126 68 130 78 136 88', '#000', .3), 'M20 74H190V90H20Z')
      + `<path d="M25 85H175Q178 98 168 98H30Q23 98 25 85Z" fill="${sole}" stroke="#000" stroke-opacity=".22" stroke-width=".8"/>`;
    return wrap(222, 118, `<g transform="translate(42 4)">${one}</g><g transform="translate(2 14)">${one}</g>`);
  };

  const S = (id, type, name, colours, occasions, warmth, image) => ({ id: 'sample-' + id, sample: true, type, name, colours, occasions, warmth, image });
  window.SAMPLES = [
    S('tee-white', 'top', 'White tee', ['white'], ['everyday', 'night'], 'light', wrap(200, 200, cloth(TEE, '#fdfdfc', folds) + collar('#f1f0ee'))),
    S('flannel', 'top', 'Check flannel shirt', ['red', 'black'], ['everyday'], 'medium', wrap(200, 200,
      cloth(LONG, '#a5352c', plaid('#2a1f1f', '#e8d9bf') + line('M96 26V186M104 26V186', '#000', .3) + pocket(116, 62, 24, 28)) + pointed('#8f2d26') + buttons(48, 176, 21, '#eee'))),
    S('oxford', 'top', 'Blue oxford shirt', ['light blue'], ['everyday', 'night', 'interview'], 'light', wrap(200, 200,
      cloth(LONG, '#b9cfe6', folds + line('M96 26V186M104 26V186', '#000', .2) + pocket(116, 62, 24, 28)) + pointed('#c6d9ec') + buttons(48, 176, 21, '#fff'))),
    S('football', 'top', 'Retro football shirt', ['green', 'white'], ['everyday'], 'light', wrap(200, 200,
      cloth(TEE, '#1f6a4a', `<path d="M10 70L34 90L38 86L14 65ZM190 70L166 90L162 86L186 65Z" fill="#fff"/>` + folds) + collar('#fff') + `<path d="M124 62h14v10q-7 7-14 0z" fill="#fff"/>`)),

    S('fisherman', 'jumper', 'Cream fisherman jumper', ['cream'], ['everyday', 'night'], 'warm', wrap(200, 200,
      cloth(LONG, '#eee5d2', [64, 82, 118, 136].map(x => { let s = `M${x} 30`; for (let y = 30; y < 170; y += 14) s += `q7 3.5 0 7q-7 3.5 0 7`; return line(s, '#7a6847', .5, 2.2); }).join('') + line('M94 34V170M106 34V170M73 30V170M127 30V170', '#7a6847', .3) + rib()) + collar('#e2d7c0'))),
    S('navy-crew', 'jumper', 'Navy lambswool crew', ['navy'], ['everyday', 'night', 'interview'], 'medium', wrap(200, 200, cloth(LONG, '#26324a', folds + rib(.3)) + collar('#1e283c'))),
    S('hoodie', 'jumper', 'Grey hoodie', ['grey'], ['everyday'], 'medium', wrap(200, 200,
      `<path d="M66 28C60 4 82 1 100 1S140 4 134 28C124 44 76 44 66 28Z" fill="#a5a7aa" stroke="#000" stroke-opacity=".25" stroke-width=".8"/><path d="M78 26C76 11 90 8 100 8S124 11 122 26C114 35 86 35 78 26Z" fill="#7f8286"/>`
      + cloth(LONG, '#b4b6b9', folds + line('M64 168L72 128H128L136 168', '#000', .35, 1.2) + rib()) + line('M90 30V62M110 30V58', '#fff', 1, 2.2))),

    S('jeans', 'bottoms', 'Indigo straight jeans', ['navy'], ['everyday', 'night'], 'medium', legs('#2f4362', '#d7a25a', .9)),
    S('carpenter', 'bottoms', 'Brown carpenter trousers', ['brown'], ['everyday'], 'warm', legs('#8b6240', '#f1dcb9', .75)),
    S('charcoal', 'bottoms', 'Charcoal trousers', ['grey'], ['night', 'interview'], 'medium', legs('#43464b', '#000', .3)),
    S('shorts', 'bottoms', 'Black football shorts', ['black', 'white'], ['everyday'], 'light', wrap(160, 150,
      cloth('M34 10H126L148 128Q118 138 88 132L80 72L72 132Q42 138 12 128Z', '#25262a', `<path d="M34 10L12 128L20 131L41 10ZM126 10L148 128L140 131L119 10Z" fill="#fff"/>` + line('M30 22H130', '#fff', .3) + line('M80 22V72', '#fff', .25), 'M100 0H170V150H116Z') + line('M76 21C74 34 72 38 70 42M84 21C86 34 87 36 91 40', '#fff', .9, 1.6))),

    S('boots', 'shoes', 'Tan work boots', ['tan'], ['everyday', 'night'], 'warm', boot('#b27a43', '#3b2a1e')),
    S('trainers', 'shoes', 'White gum-sole trainers', ['white', 'green'], ['everyday'], 'light', trainer('#fbfbf9', '#1f6a4a', '#c89a63')),
    S('black-boots', 'shoes', 'Black leather boots', ['black'], ['night', 'interview'], 'medium', boot('#2a2826', '#141312')),

    S('chore', 'layer', 'Navy chore jacket', ['navy'], ['everyday'], 'medium', wrap(200, 200,
      cloth(LONG, '#34496b', folds + line('M100 26V188', '#000', .45) + [[56, 128, 34, 40], [110, 128, 34, 40], [58, 66, 28, 30]].map(p => pocket(...p) + pocket(p[0] + 2, p[1] + 2, p[2] - 4, p[3] - 4, '#fff')).join('') + line('M16 152L38 157M162 157L184 152', '#fff', .4, 1, stitch)) + pointed('#2c3f5e') + buttons(52, 172, 30, '#c9b48d'))),
    S('overshirt', 'layer', 'Olive overshirt', ['olive'], ['everyday', 'night'], 'medium', wrap(200, 200,
      cloth(LONG, '#6a6b42', folds + line('M96 26V188M104 26V188', '#000', .3) + pocket(58, 62, 28, 32) + pocket(114, 62, 28, 32) + line('M58 71h28M114 71h28', '#000', .35)) + pointed('#5f603a') + buttons(48, 176, 21, '#2f2f1c'))),
    S('overcoat', 'layer', 'Charcoal overcoat', ['grey'], ['night', 'interview'], 'warm', wrap(200, 264,
      cloth(COAT, '#4a4c51', line('M100 96V256', '#000', .5) + line('M54 160h30M116 160h30', '#000', .5, 3) + line('M58 200C64 180 62 150 60 130M142 214C136 190 138 160 141 140', '#000', .25))
      + `<path d="M78 14C90 22 110 22 122 14L134 26L128 60L100 98L72 60L66 26Z" fill="#3d3f44" stroke="#000" stroke-opacity=".35" stroke-width=".9"/><path d="M84 18Q100 26 116 18L100 90Z" fill="#26272a"/>`
      + buttons(112, 166, 27, '#1d1e20'))),
  ];
}
