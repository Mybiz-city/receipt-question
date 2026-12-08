// 経費の図解・よくある質問（質問アプリ app.js の同じ部分を、そのまま取り出したもの。経費アプリの画面から開く）。
// 文は、ログインのあとにサーバーから届く（このファイルには置かない）。直すときは、app.js の同じ所と合わせる。
(function () {
  'use strict';
  var texts = {};
  function el(tag, props, kids) {
    var e = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === 'text') e.textContent = props[k];
      else if (k === 'on') Object.keys(props.on).forEach(function (ev) { e.addEventListener(ev, props.on[ev]); });
      else if (props[k] != null) e.setAttribute(k, props[k]);
    });
    (kids || []).forEach(function (c) { if (c) e.appendChild(c); });
    return e;
  }
  // ───── 経費の図解（上の「経費の図解」で、いつでも開く）。A4の1枚の形のまま、画面の幅に合わせて縮めて出す ─────
  function guide() {
    var g = texts.guide;
    if (!g || document.querySelector('.guide')) return;
    function ul(items, cls) { return el('ul', { class: cls }, items.map(function (t) { return el('li', { text: t }); })); }
    function ps(items) { return items.map(function (t) { return el('p', { text: t }); }); }
    var sheet = el('div', { class: 'sheet' }, [
      el('div', { class: 's-top' }, [el('img', { src: window.Q_LOGO || 'logo.png', alt: g.firm || '' }), el('span', { text: g.label || '' })]),
      el('h1', { text: g.title }), el('p', { class: 's-lead', text: g.lead }),
      el('div', { class: 's-row s-head' }, [el('div'), el('div', { class: 's-ok', text: '○ 入れてよい経費' }), el('div', { class: 's-ng', text: '× 入れてはいけない経費' })])
    ].concat(g.rows.map(function (r) {
      return el('div', { class: 's-row' }, [el('div', { class: 's-name', text: r.name }), ul(r.ok, 's-ok'), ul(r.ng, 's-ng')]);
    })).concat([
      el('p', { class: 's-note', text: g.note }),
      el('div', { class: 's-two' }, [
        el('div', { class: 's-box never' }, [el('h2', { text: 'どんな場合でも入れてはいけないもの' }), ul(g.never, 's-ng')]),
        el('div', { class: 's-box' }, [el('h2', { text: '税務調査で聞かれやすいもの' }), ul(g.asked, '')])]),
      el('div', { class: 's-tip' }, [el('h2', { text: '節税のコツ！' }), el('div', {}, ps(g.tip))]),
      el('div', { class: 's-warn' }, ps(g.warn))]));
    var holder = el('div', { class: 'holder' }, [sheet]);
    var close = el('button', { class: 'soft', type: 'button', text: 'とじる' });
    var zoom = el('button', { class: 'soft', type: 'button', text: '大きくする' });
    var more = texts.faq && texts.faq.length ? el('button', { class: 'soft', type: 'button', text: 'もっと詳しく見る' }) : null;   // 第26版：よくある質問29
    var box = el('div', { class: 'guide' }, [el('div', { class: 'row' }, [close, zoom, more]), holder]);
    if (more) more.addEventListener('click', function () { faqView(box); });
    var k = 0;   // いまの倍率（1000pxの紙に対して）
    function base() { return (box.clientWidth - 16) / 1000; }   // 画面の幅にちょうど入る倍率
    function setScale(next, cx, cy) {   // cx, cy：画面の上で動かしたくない点（指のまん中）。その点の下の絵がずれないようにする
      var min = base(), old = k || min;
      k = Math.max(min, Math.min(min * 6, next));
      sheet.style.transform = 'scale(' + k + ')';
      holder.style.width = Math.ceil(1000 * k) + 'px';
      holder.style.height = Math.ceil(sheet.offsetHeight * k) + 'px';
      if (cx != null) {
        box.scrollLeft = (box.scrollLeft + cx) * (k / old) - cx;
        box.scrollTop = (box.scrollTop + cy) * (k / old) - cy;
      }
      zoom.textContent = k > min * 1.05 ? '全体を見る' : '大きくする';
    }
    // 指2本で、好きな大きさに合わせる
    var pinch = null;
    function gap(t) { return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY); }
    box.addEventListener('touchstart', function (ev) { if (ev.touches.length === 2) pinch = { d: gap(ev.touches) || 1, k: k }; }, { passive: true });
    box.addEventListener('touchmove', function (ev) {
      if (!pinch || ev.touches.length !== 2) return;
      ev.preventDefault();   // 画面全体が動かないように、ここで受ける
      var r = box.getBoundingClientRect();
      setScale(pinch.k * gap(ev.touches) / pinch.d,
        (ev.touches[0].clientX + ev.touches[1].clientX) / 2 - r.left, (ev.touches[0].clientY + ev.touches[1].clientY) / 2 - r.top);
    }, { passive: false });
    box.addEventListener('touchend', function (ev) { if (ev.touches.length < 2) pinch = null; });
    function fit() { setScale(k && k > base() * 1.05 ? k : base()); }
    zoom.addEventListener('click', function () { setScale(k > base() * 1.05 ? base() : base() * 2.2, 0, 0); });
    close.addEventListener('click', function () { window.removeEventListener('resize', fit); box.remove(); });
    window.addEventListener('resize', fit);
    document.body.appendChild(box);
    setScale(base());
  }
  // 第26版：経費のよくある質問（29）。図解の「もっと詳しく見る」から。文はサーバーから届く（textContent で入れる）
  // よくある質問：図解とアイコンで、ひと目で。くわしい文は「くわしく」を押したときだけ
  var ICON = {
    receipt: '<rect x="7" y="3" width="18" height="26" rx="2"/><path d="M11 10h10M11 15h10M11 20h6"/>',
    memo: '<rect x="6" y="4" width="20" height="24" rx="2"/><path d="M10 11h12M10 16h12M10 21h7"/><path d="M22 25l5-5 2 2-5 5h-2z" fill="currentColor"/>',
    ratio: '<circle cx="16" cy="16" r="11"/><path d="M16 5v11h11A11 11 0 0 0 16 5z" fill="currentColor"/>',
    nosend: '<circle cx="16" cy="16" r="11"/><path d="M8 24L24 8"/>',
    yen: '<circle cx="16" cy="16" r="12"/><path d="M11 9l5 7 5-7M16 16v9M12 18h8M12 22h8"/>',
    repeat: '<path d="M7 13a9 9 0 0 1 16-4M25 19a9 9 0 0 1-16 4"/><path d="M23 4v5h-5M9 28v-5h5"/>',
    cart: '<path d="M4 6h4l3 14h14l3-10H10"/><circle cx="13" cy="25" r="2"/><circle cx="23" cy="25" r="2"/>',
    house: '<path d="M4 15L16 5l12 10"/><path d="M8 13v14h16V13"/><rect x="13" y="19" width="6" height="8"/>',
    tool: '<path d="M6 26l11-11"/><path d="M17 15a6 6 0 1 0 6-8l-3 3-3-1-1-3 3-3"/>',
    pc: '<rect x="5" y="6" width="22" height="15" rx="1"/><path d="M3 26h26M13 21v5M19 21v5"/>',
    car: '<path d="M5 20l3-8h16l3 8v5H5z"/><circle cx="10" cy="25" r="2.5"/><circle cx="22" cy="25" r="2.5"/><path d="M5 20h22"/>',
    sell: '<path d="M5 20l3-8h12l3 8v5H5z"/><circle cx="9" cy="25" r="2"/><circle cx="19" cy="25" r="2"/><circle cx="26" cy="8" r="4"/><path d="M24 7l2 2 2-2M26 9v3"/>',
    office: '<rect x="7" y="4" width="18" height="24"/><path d="M11 9h3M18 9h3M11 14h3M18 14h3M11 19h3M18 19h3M14 28v-5h4v5"/>',
    big: '<path d="M4 26h24"/><rect x="6" y="16" width="5" height="10"/><rect x="14" y="10" width="5" height="16"/><rect x="22" y="5" width="5" height="21"/>'
  };
  function icon(name, cls) {
    var sp = el('span', { class: 'ico ' + (cls || '') });
    sp.innerHTML = '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICON[name] || '') + '</svg>';
    return sp;
  }
  var SEC_ICON = { A: 'receipt', B: 'house', C: 'tool', D: 'pc', E: 'car', F: 'sell', G: 'office', H: 'big' };
  var MARK = { 'なる': ['o', '○'], '条件つき': ['d', '△'], 'ならない': ['x', '×'] };
  function more(lines) {   // くわしく（押すと開く）
    if (!lines.length) return null;
    return el('details', { class: 'fq-more' }, [el('summary', { text: 'くわしく' })].concat(lines.map(function (t) { return el('p', { text: t }); })));
  }
  function faqTop() {
    function tile(ic, cls, h, t) { return el('div', { class: 'fq-tile ' + cls }, [icon(ic), el('b', { text: h }), el('span', { text: t })]); }
    return el('div', { class: 'fq-top' }, [
      el('h1', { text: '経費のよくある質問' }),
      el('p', { class: 'fq-lead', text: '目安です。最後は担当者が確かめます。' }),
      el('h3', { text: 'ものさしは1つ' }),
      el('div', { class: 'fq-flow' }, [
        el('div', { class: 'fq-node' }, [icon('receipt'), el('span', { text: 'レシート' })]),
        el('span', { class: 'fq-arrow', text: '→' }),
        el('div', { class: 'fq-node q' }, [el('span', { text: '「仕事に必要だった」と' }), el('span', { text: '説明できる？' })]),
        el('div', { class: 'fq-yn' }, [el('div', { class: 'y' }, [el('b', { text: '○ できる' }), el('span', { text: '経費' })]), el('div', { class: 'n' }, [el('b', { text: '× できない' }), el('span', { text: '入れない' })])])]),
      el('h3', { text: '説明しやすくするコツ' }),
      el('div', { class: 'fq-tiles' }, [tile('memo', 'g', 'メモ', 'だれと・何のため'), tile('ratio', 'g', '割合', '自宅・車・通信'), tile('nosend', 'r', '送らない', 'プライベートの分')]),
      el('h3', { text: '質問が届きやすいもの' }),
      el('div', { class: 'fq-tiles' }, [tile('yen', 'y', '1万円超', '1品・1人あたり'), tile('repeat', 'y', '何度も', '同じ店で'), tile('cart', 'y', '生活の買い物', 'に見えるもの')]),
      el('div', { class: 'fq-legend' }, ['なる', '条件つき', 'ならない'].map(function (v) { return el('span', {}, [el('i', { class: 'fq-m ' + MARK[v][0], text: MARK[v][1] }), document.createTextNode(v)]); }))]);
  }
  function faqView(under) {
    var secs = [], cur = null, table = null, pend = [];
    function flushP() {   // 節のはじめの文：1文目だけ見せ、残りは「くわしく」
      if (!pend.length || !cur) { pend = []; return; }
      var first = pend[0], dot = first.indexOf('。');
      var lead = dot > 0 ? first.slice(0, dot + 1) : first, rest = (dot > 0 ? [first.slice(dot + 1)] : []).concat(pend.slice(1)).filter(function (t) { return t.trim(); });
      cur.body.appendChild(el('div', { class: 'fq-point' }, [el('p', { text: lead }), more(rest)]));
      pend = [];
    }
    texts.faq.forEach(function (b) {
      if (b.k === 'h2') {
        flushP(); table = null;
        var m = /^([A-Z])\s*(.*)$/.exec(b.t) || [null, '', b.t];
        cur = { body: el('div', { class: 'fq-body' }) };
        cur.box = el('details', { class: 'fq-sec', id: 'fq-' + m[1] }, [el('summary', {}, [icon(SEC_ICON[m[1]] || 'receipt', 'sec'), el('span', { class: 'fq-st', text: m[2] })]), cur.body]);
        cur.name = m[2]; secs.push(cur); return;
      }
      if (!cur) return;   // 先頭の説明は、上の図解に置きかえた
      if (b.k === 'p') { if (/^土台と参考/.test(b.t)) return; pend.push(b.t); return; }
      flushP();
      if (b.k === 'tr') {
        if (!table) { table = el('table', { class: 'fq-t' }); cur.body.appendChild(el('div', { class: 'fq-scroll' }, [table])); table.head = true; }
        table.appendChild(el('tr', {}, b.c.map(function (c) { return el(table.head ? 'th' : 'td', { text: c }); })));
        table.head = false; return;
      }
      table = null;
      if (b.k === 'li') {
        var lines = String(b.t).split('\n'), mk = MARK[b.v];
        if (mk) cur.body.appendChild(el('div', { class: 'fq-item' }, [el('i', { class: 'fq-m ' + mk[0], text: mk[1] }),
          el('div', {}, [el('p', { class: 'fq-h', text: lines[0] }), lines[1] ? el('p', { class: 'fq-s', text: lines[1] }) : null, more(lines.slice(2))])]));
        else cur.body.appendChild(el('p', { class: 'fq-li', text: '・' + b.t }));
      } else if (b.k === 'b') cur.body.appendChild(el('p', { class: 'fq-b', text: b.t }));
      else cur.body.appendChild(el('p', { text: b.t }));
    });
    flushP();
    var back = el('button', { class: 'soft', type: 'button', text: under ? '図解へ戻る' : 'アプリに戻る' });   // 第4.8版：じかに開いたときは、アプリへ戻る
    var idx = el('div', { class: 'fq-idx' }, secs.map(function (c) {
      return el('button', { type: 'button', on: { click: function () { c.box.open = true; c.box.scrollIntoView({ block: 'start' }); } } }, [icon(SEC_ICON[c.box.id.slice(3)] || 'receipt'), el('span', { text: c.name.replace(/（.*$/, '') })]);
    }));
    var box = el('div', { class: 'guide faq' }, [el('div', { class: 'row' }, [back]), el('div', { class: 'fq' }, [faqTop(), el('h3', { text: '項目から探す' }), idx].concat(secs.map(function (c) { return c.box; })))]);
    if (secs[0]) secs[0].box.open = true;
    back.addEventListener('click', function () { box.remove(); });
    document.body.appendChild(box);
    box.scrollTop = 0;
  }
  window.QGuide = { open: function (t, faq) { texts = t || {}; if (faq) { if (!document.querySelector('.guide') && Array.isArray(texts.faq)) faqView(); } else guide(); } };
})();
