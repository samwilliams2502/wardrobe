// The wardrobe as an A4 PDF: a picture and details for each item, grouped by type. app.js loads this on the first use.
window.wardrobePdf = async ({ sections, count, date }) => {
  const HERE = 'print/';
  if (!window.jspdf) await new Promise((ok, no) => document.head.append(Object.assign(document.createElement('script'), { src: HERE + 'jspdf-4.2.1.umd.min.js', onload: ok, onerror: no })));
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true });
  await Promise.all([['newsreader', 'Serif'], ['figtree', 'Sans']].map(async ([file, name]) => {
    const got = await fetch(HERE + file + '.ttf');
    if (!got.ok) throw new Error('font');
    const bytes = new Uint8Array(await got.arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    doc.addFileToVFS(file + '.ttf', btoa(text));
    doc.addFont(file + '.ttf', name, 'normal');
  }));
  // The fonts cover Latin letters only, so anything else, such as an emoji, is left out.
  const plain = s => String(s).normalize('NFC').replace(/\s+/g, ' ').replace(/[^\x20-\x7e\xa0-\u017f\u2013\u2014\u2018-\u201d\u2022\u2026\u20ac]/g, '').trim();

  const PAGE = { w: 210, h: 297, side: 14, top: 14, bottom: 280 }, GAP = 8, COL = (PAGE.w - PAGE.side * 2 - GAP) / 2;
  const PIC = { w: 30, h: 34 }, TEXT = COL - PIC.w - 5, NAME = { size: 12, line: 4.9 }, INFO = { size: 8.5, line: 4 };
  const INK = 20, SOFT = 95;
  const font = (name, size, grey) => { doc.setFont(name, 'normal'); doc.setFontSize(size); doc.setTextColor(grey); };

  // Drawn on white with the app's soft shadow, so white clothes still show on paper.
  const picture = src => new Promise(ok => {
    const im = new Image();
    im.onload = () => {
      const px = 12, c = Object.assign(document.createElement('canvas'), { width: PIC.w * px, height: PIC.h * px }), x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      const k = Math.min((c.width - 16) / im.naturalWidth, (c.height - 16) / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k;
      x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 7; x.shadowOffsetY = 1.5;
      x.drawImage(im, (c.width - w) / 2, (c.height - h) / 2, w, h);
      ok(c.toDataURL('image/jpeg', .9));
    };
    im.onerror = () => ok(null);
    im.src = src;
  });

  const measure = async item => {
    font('Serif', NAME.size, INK);
    const name = doc.splitTextToSize(plain(item.name), TEXT);
    font('Sans', INFO.size, SOFT);
    const lines = item.lines.map(plain).filter(Boolean).flatMap(l => doc.splitTextToSize(l, TEXT));
    return { image: await picture(item.src), name, lines, h: Math.max(PIC.h, 3 + name.length * NAME.line + lines.length * INFO.line + 1) };
  };
  const draw = (item, x, y) => {
    if (item.image) doc.addImage(item.image, 'JPEG', x, y, PIC.w, PIC.h);
    let at = y + 5;
    font('Serif', NAME.size, INK);
    for (const l of item.name) { doc.text(l, x + PIC.w + 5, at); at += NAME.line; }
    at += .4;
    font('Sans', INFO.size, SOFT);
    for (const l of item.lines) { doc.text(l, x + PIC.w + 5, at); at += INFO.line; }
  };

  let y = PAGE.top + 8;
  font('Serif', 26, INK); doc.text('Wardrobe', PAGE.side, y);
  font('Sans', 9, SOFT); doc.text(`${count}, ${date}`, PAGE.w - PAGE.side, y, { align: 'right' });
  y += 12;
  for (const s of sections) {
    const items = [];
    for (const i of s.items) items.push(await measure(i));
    for (let n = 0; n < items.length; n += 2) {
      const row = items.slice(n, n + 2), h = Math.max(...row.map(i => i.h)), head = n ? 0 : 13;
      // A row is never split, and a heading never sits alone at the foot of a page.
      if (y + head + h > PAGE.bottom) { doc.addPage(); y = PAGE.top; }
      if (head) {
        doc.setDrawColor(INK); doc.setLineWidth(.2); doc.line(PAGE.side, y, PAGE.w - PAGE.side, y);
        font('Serif', 15, INK); doc.text(s.title, PAGE.side, y + 7);
        const after = PAGE.side + doc.getTextWidth(s.title) + 2;
        font('Sans', 10, SOFT); doc.text(`(${s.items.length})`, after, y + 7);
        y += head;
      }
      row.forEach((i, c) => draw(i, PAGE.side + c * (COL + GAP), y));
      y += h + 6;
    }
    y += 3;
  }
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) { doc.setPage(p); font('Sans', 8, SOFT); doc.text(`${p} of ${pages}`, PAGE.w - PAGE.side, 289, { align: 'right' }); }
  doc.setProperties({ title: 'Wardrobe' });
  return doc.output('blob');
};
