// 顧問先への質問アプリ 第14版（顧問先の画面）
// 決まり：入力された文字・サーバーから来た文字は、すべて textContent で入れる（innerHTML は使わない）。
(function () {
  'use strict';
  var API = window.Q_API || '';
  var qs = new URLSearchParams(location.search);
  var CODE = /^\d{1,8}$/.test(qs.get('c') || '') ? qs.get('c') : '';
  var KEY = /^[0-9a-f]{32}$/.test(qs.get('k') || '') ? qs.get('k') : '';
  var sess = '', data = null, images = {};
  var texts = {};   // 図解・説明文（ログインのあとに届く）
  var main = document.getElementById('main');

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
  function show(kids) {
    main.textContent = '';
    kids.forEach(function (c) { if (c) main.appendChild(c); });
    window.scrollTo(0, 0);
  }
  function card(kids) { return el('div', { class: 'card' }, kids); }
  function yen(n) { return n == null || n === '' ? '' : Number(n).toLocaleString('ja-JP') + '円'; }
  function day(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? Number(m[2]) + '月' + Number(m[3]) + '日' : ''; }

  var busyTimer = null;
  function busy(text) {
    var b = document.getElementById('busy'), t = document.getElementById('busytext'), t0 = Date.now();
    clearInterval(busyTimer);
    if (!text) { b.hidden = true; return; }
    b.hidden = false; t.textContent = text;
    busyTimer = setInterval(function () { t.textContent = text + '（' + Math.round((Date.now() - t0) / 1000) + '秒）'; }, 1000);
  }
  function api(fn, args, text, quiet) {   // quiet：画面を止めずに、裏で送る
    if (!quiet) busy(text || '読み込んでいます');
    return fetch(API, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain' },
                        body: JSON.stringify({ fn: fn, args: args || {}, sess: sess }) })
      .then(function (r) { return r.json(); })
      .catch(function () { return { ok: false, err: '通信できませんでした。電波のよい所で、もう一度お試しください。' }; })
      .then(function (r) {
        if (!quiet) busy('');
        if (!r.ok && r.code === 'sess') { sess = ''; boot(r.err); throw new Error('sess'); }
        if (!r.ok) { var e = new Error(r.err); e.shown = r.err; e.code = r.code; throw e; }
        return r.r;
      });
  }
  // 第19版：保存は裏でためて、まとめて1回で送る（1回の通信に数秒かかるため）。画面は先に進める。
  // 送信も同じ1回に入れる。保存に失敗したら、そこで止めて、画面を読み直して知らせる
  var queue = [], sending = null, waiting = 0;
  function chip() { var c = document.getElementById('saving'); if (c) c.hidden = waiting === 0; }
  function pump() {   // ためた分を、まとめて送る。送っている間にたまった分は、次の1回で送る
    if (sending || !queue.length) return sending || Promise.resolve();
    var batch = queue; queue = [];
    sending = api('batch', { calls: batch.map(function (q) { return { fn: q.fn, args: q.args }; }) }, '', true).then(function (r) {
      var bad = null;
      batch.forEach(function (q, i) {
        var x = r.results[i] || { ok: false, skipped: true };
        waiting--;
        if (x.ok) { if (q.done) q.done(x.r); } else { if (!bad && !x.skipped) bad = x; if (q.fail) q.fail(x); }
      });
      if (bad) { var e = new Error(bad.err); e.shown = bad.err; e.code = bad.code; throw e; }
    }, function (e) { waiting -= batch.length; batch.forEach(function (q) { if (q.fail) q.fail({ ok: false, err: e.shown }); }); throw e; });
    sending = sending.then(function () { sending = null; chip(); return pump(); },
                           function (e) { sending = null; queue = []; waiting = 0; chip(); throw e; });
    return sending;
  }
  function lost(e) { if (e.message !== 'sess') home((e.shown || '保存できませんでした。') + '　画面を読み直しました。お手数ですが、もう一度お願いします。', true); }
  function later(fn, args, done) {
    queue.push({ fn: fn, args: args, done: done }); waiting++; chip();
    setTimeout(function () { pump().catch(lost); }, window.Q_DELAY == null ? 600 : window.Q_DELAY);   // 続けて押した分を、1回にまとめる
  }
  // 送信：たまっている保存と一緒に、1回で送る。結果を待つ
  function sendWith(fn, args, text) {
    busy(text);
    return new Promise(function (resolve, reject) {
      queue.push({ fn: fn, args: args, done: resolve, fail: function (x) { var e = new Error(x.err || ''); e.shown = x.err || '保存できなかったものがあるため、送信していません。もう一度お試しください。'; reject(e); } });
      waiting++; chip();
      pump().catch(function (e) { reject(e); });
    }).then(function (r) { busy(''); return r; }, function (e) { busy(''); throw e; });
  }
  window.addEventListener('beforeunload', function (e) { if (waiting) { e.preventDefault(); e.returnValue = ''; } });
  function fail(box) { return function (e) { if (e.message !== 'sess') box.textContent = e.shown || 'うまくいきませんでした。もう一度お試しください。'; box.hidden = false; }; }
  function msgBox() { return el('p', { class: 'warn', hidden: '' }); }

  // 文字盤で入力欄が隠れないようにする
  document.addEventListener('focusin', function (ev) {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(ev.target.tagName))
      setTimeout(function () { ev.target.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 300);
  });

  // ───── 入口 ─────
  function start() {
    if (!API) return show([card([el('p', { text: '準備中です。' })])]);
    if (!CODE || !KEY) return show([card([el('p', { text: 'このURLは使えません。事務所から届いたURLを、そのまま開いてください。' })])]);
    boot();
  }
  // 第20版：番号を入れた端末は、30日間おぼえる（端末の中に合言葉を置く。URLの合言葉と両方そろって、はじめて入れる）
  var DEVKEY = 'q_dev_' + CODE;
  function devGet() { try { return window.localStorage.getItem(DEVKEY) || ''; } catch (e) { return ''; } }
  function devSet(v) { try { v ? window.localStorage.setItem(DEVKEY, v) : window.localStorage.removeItem(DEVKEY); } catch (e) { /* 置けない端末では、毎回番号を入れる */ } }
  function boot(note) {
    api('hello', { code: CODE, key: KEY, dev: devGet() }).then(function (r) {
      if (r.state === 'in') { sess = r.sess; home(null, false, r.first); return; }
      if (devGet()) devSet('');                                 // 期限が切れた・外された
      pinScreen(r.state, note || (r.forgot ? '番号の決め直しを、事務所に依頼しています。事務所から連絡があるまで、お待ちください。' : ''));
    }).catch(function (e) { if (e.message !== 'sess') show([card([el('p', { class: 'warn', text: e.shown || '開けませんでした。' })])]); });
  }
  function pinInput() { return el('input', { class: 'pin', type: 'password', inputmode: 'numeric', maxlength: '6', autocomplete: 'off', pattern: '\\d{6}' }); }
  function pinScreen(state, note) {
    var m = msgBox(), p1 = pinInput(), p2 = pinInput(), set = state === 'setpin';
    if (note) { m.textContent = note; m.hidden = false; }
    function go() {
      m.hidden = true;
      if (!/^\d{6}$/.test(p1.value)) { m.textContent = '数字6つを入れてください。'; m.hidden = false; return; }
      if (set && p1.value !== p2.value) { m.textContent = '2回の番号がちがいます。もう一度入れてください。'; m.hidden = false; return; }
      api(set ? 'setPin' : 'login', { code: CODE, key: KEY, pin: p1.value, remember: keep.checked }, '確かめています')
        .then(function (r) { sess = r.sess; devSet(r.dev || ''); home(null, false, r.first); }).catch(function (e) { p1.value = ''; p2.value = ''; fail(m)(e); });
    }
    var keep = el('input', { type: 'checkbox' }); keep.checked = true;
    function forgot() {
      var fm = msgBox();
      show([card([
        el('h1', { text: '番号を忘れたとき' }),
        el('p', { class: 'sub', text: '事務所に、番号の決め直しを依頼します。事務所が受け付けたあと、もう一度このページを開くと、新しい番号を決められます。' }),
        fm,
        el('button', { text: '事務所に依頼する', on: { click: function () {
          api('forgot', { code: CODE, key: KEY }, '依頼しています').then(function () {
            show([card([el('h1', { text: '依頼しました' }), el('p', { text: '事務所が受け付けるまで、お待ちください。受け付けたあと、もう一度このページを開いてください。' })])]);
          }).catch(fail(fm));
        } } }),
        el('button', { class: 'soft', text: '戻る', on: { click: function () { pinScreen(state); } } })])]);
    }
    show([card([
      el('h1', { text: set ? 'はじめに、番号を決めてください' : '番号を入れてください' }),
      el('p', { class: 'sub', text: set ? 'ご自分で決める数字6つです。次からは、開くたびにこの番号を入れます。誕生日や電話番号は避けてください。'
                                        : 'はじめに決めた数字6つです。' }),
      m, el('label', { text: '番号（数字6つ）' }), p1,
      set ? el('label', { text: 'もう一度' }) : null, set ? p2 : null,
      el('label', { class: 'check' }, [keep, document.createTextNode(' この端末では、30日間、番号を省く（ご自分のスマホ・パソコンのときだけ）')]),
      el('button', { text: set ? 'この番号に決める' : '開く', on: { click: go } }),
      set ? null : el('button', { class: 'link', text: '番号を忘れたとき', on: { click: forgot } })
    ])]);
  }

  // ───── はじめの画面 ─────
  function home(note, bad, first) {   // first：ログインの返事に入っていた一覧（あれば、取りに行かない）
    (first ? Promise.resolve(first) : api('list')).then(function (r) {
      data = r;
      texts = r.texts || {};
      var gb = document.getElementById('guidebtn'); if (gb) gb.hidden = !texts.guide;   // 図解は、ログインのあとにだけ出す
      document.getElementById('who').textContent = r.name + ' 様';
      var kids = [note ? el('p', { class: bad ? 'warn' : 'done', text: note }) : null];
      var open = r.works.filter(function (w) { return !w.submitted; });
      if (!open.length && (r.corp || r.ratio.submitted)) kids.push(card([el('p', { text: 'いま、お答えいただくものはありません。ありがとうございました。' })]));
      r.works.forEach(function (w) {
        var left = w.items.filter(function (i) { return !i.answer; }).length;
        kids.push(card([
          el('h2', { text: '領収書の確認　' + w.items.length + '件' }),
          el('p', { class: 'sub', text: w.submitted ? '送信済みです（' + day(w.submitted) + '）。' : 'お答えの期限：' + day(w.limit) + '　残り ' + left + '件' }),
          el('button', { class: w.submitted ? 'soft' : '', text: w.submitted ? '回答を見る' : left === w.items.length ? '答える' : '続きから答える', on: { click: function () { list(w); } } })
        ]));
      });
      if (!r.corp) kids.push(card([   // 第21版：法人には、事業で使う割合を聞かない
        el('h2', { text: r.ratio.year + '年分　事業で使っている割合' }),
        el('p', { class: 'sub', text: r.ratio.submitted ? '送信済みです（' + day(r.ratio.submitted) + '）。' : '家賃や電気代などのうち、事業で使っている割合をおたずねします。年に1回です。' }),
        r.ratio.submitted
          ? el('button', { class: 'link', text: '使い方が変わったので、送り直す', on: { click: function () { api('ratioReopen').then(ratioStart).catch(function () {}); } } })
          : el('button', { class: 'soft', text: '割合を決める', on: { click: function () { ratioStart(); } } })
      ]));
      if (r.notice && r.notice.text) {   // 第23版：原本を捨てないための案内。文はサーバーから届く。出したことを、裏で記録する
        kids.push(el('div', { class: 'keep' }, [el('p', { class: 'keeph', text: 'レシートの原本について' }), el('p', { text: r.notice.text })]));
        if (seenNotice !== r.notice.month + r.notice.kind) { seenNotice = r.notice.month + r.notice.kind; api('noticeSeen', {}).catch(function () { seenNotice = ''; }); }
      }
      show(kids);
      var d = !note && draftGet();   // 第26版：別のアプリから戻って読み直したときは、開いていた1枚へ
      if (d) r.works.forEach(function (w) {
        var i = w.submitted ? -1 : w.items.findIndex(function (x) { return x.seq === d.seq; });
        if (w.workdate === d.wd && i >= 0) receipt(w, i);
      });
    }).catch(function (e) { if (e.message !== 'sess') show([card([el('p', { class: 'warn', text: e.shown || '読み込めませんでした。' })])]); });
  }
  var seenNotice = '';

  // ───── 選ぶボタン（どれか1つ） ─────
  function picker(options, current, onPick) {
    var box = el('div'), value = current || '';
    options.forEach(function (o) {
      var b = el('button', { class: 'pick' + (o[0] === value ? ' on' : ''), type: 'button', text: o[1], on: { click: function () {
        value = o[0];
        Array.prototype.forEach.call(box.children, function (c) { c.classList.toggle('on', c === b); });
        onPick(value);
      } } });
      box.appendChild(b);
    });
    box.value_ = function () { return value; };
    if (!('value' in box)) box.value = box.value_;
    return box;
  }
  function percentSelect(current) {
    var s = el('select');
    s.appendChild(el('option', { value: '', text: 'えらんでください' }));
    for (var p = 5; p <= 95; p += 5) { var o = el('option', { value: String(p), text: p + '％' }); if (p === current) o.selected = true; s.appendChild(o); }
    return s;
  }

  // ───── 領収書1枚ずつ（スマホの1画面に収める。画像は押すと大きく出る） ─────
  function zoom(src, bigger) {   // まず手元の小さい版を出し、大きい版が届いたら差し替える
    var img = el('img', { src: src, alt: '領収書の画像' });
    var box = el('div', { class: 'pop' }, [img, el('p', { text: '画面を押すと閉じます' })]);
    if (bigger) bigger.then(function (big) { img.src = big; }, function () {});
    box.addEventListener('click', function () { box.remove(); });
    document.body.appendChild(box);
  }
  function pctLabel(v) { v = Number(v); return v + '％' + (v === 100 ? '（全部が事業用）' : v === 0 ? '（私用・経費にしません）' : '（一部が事業用）'); }
  function answerText(a) { return [a.what, (a.memo || '').replace(/^'/, '')].filter(Boolean).join('　'); }
  // 第26版（2026-12-07 三浦の直し）：顧問先の目線で作る。並びは
  //   日付・店名・金額（太く大きく：これを見て思い出して判断してもらう）→ 質問 → 答え方（自分で回答／任せたい）
  //   → よくある考え方A／B → 任せたい・回答期限切れのときの処理（小さく1行）
  // 別のアプリ（カレンダーなど）を開いて戻っても続きから：開いている1枚と書きかけを端末に置く（DRAFT）
  var DRAFT = 'q_draft_' + CODE;
  function draftGet() { try { var d = JSON.parse(window.localStorage.getItem(DRAFT) || 'null'); return d && Date.now() - d.t < 6 * 3600000 ? d : null; } catch (e) { return null; } }
  function draftSet(d) { try { d ? window.localStorage.setItem(DRAFT, JSON.stringify(Object.assign(d, { t: Date.now() }))) : window.localStorage.removeItem(DRAFT); } catch (e) { /* 置けない端末では、続きは一覧から */ } }
  document.addEventListener('visibilitychange', function () { if (document.hidden && waiting) pump().catch(lost); });   // 別のアプリへ移る前に、ためた保存を送る
  function rinfo(it) { return el('p', { class: 'rinfo', text: [day(it.date) || '日付なし', it.payee || '（店名は読めていません）', yen(it.amount)].filter(Boolean).join('　') }); }
  function exBox(it) {
    return it.ex && it.ex.length ? el('div', { class: 'ex' }, it.ex.map(function (x, k) {
      return el('div', {}, [el('span', { class: 'exh', text: 'よくある考え方 ' + (k ? 'B' : 'A') }), el('p', { text: x.case }), el('p', { class: 'exa', text: '→ ' + x.answer })]);
    })) : null;
  }
  // 任せたい・期限切れのときの内訳（事業経費とプライベートの金額）
  function fbSplit(it) {
    if (it.fbPct == null || it.amount == null || isNaN(Number(it.amount))) return null;
    var amt = Number(it.amount), biz = Math.round(amt * it.fbPct / 100), yen = function (n) { return n.toLocaleString('ja-JP') + '円'; };
    return el('div', { class: 'split' }, [
      el('span', { text: it.fbPct + '％' }), el('span', { class: 'yen', text: yen(biz) }), el('span', { text: '事業経費' }),
      el('span', { text: (100 - it.fbPct) + '％' }), el('span', { class: 'yen', text: yen(amt - biz) }), el('span', { text: 'プライベート' })]);
  }
  function fbLine(w, it) { return it.fbText ? el('div', { class: 'fbbox' }, [el('p', { class: 'fbt', text: '任せたい・回答期限切れ（' + day(w.limit) + '）：' + it.fbText }), fbSplit(it)]) : null; }
  function receipt(w, i) {
    var it = w.items[i], a = it.answer || {}, m = msgBox(), editing = !!it.answer;
    var d = draftGet(); d = d && d.wd === w.workdate && d.seq === it.seq ? d : null;   // 書きかけ（別のアプリから戻ったとき）
    var thumb = el('button', { class: 'thumb', type: 'button', text: it.hasImage ? '読み込み中' : '画像なし' });
    if (it.hasImage) {
      var put = function (src) {
        thumb.textContent = '';
        thumb.appendChild(el('img', { src: src, alt: '領収書の画像' }));
        thumb.appendChild(el('span', { text: '押すと拡大' }));
        thumb.addEventListener('click', function () { zoom(src, loadImage(w, it, false)); });
      };
      loadImage(w, it, true).then(put, function () { thumb.textContent = '画像なし'; });
    }
    // 自分で回答の欄（個人：割合・答え・メモ／法人：お相手の名前と目的）
    var pct = null, pctText = null, kind = null, memo, own;
    if (w.corp) {
      memo = el('input', { type: 'text', maxlength: '300', placeholder: '例：〇〇商事 山田様　新商品の打合せ' });
      memo.value = d ? d.memo : (a.delegated ? '' : (a.memo || '').replace(/^'/, ''));
      own = el('div', {}, [el('label', { text: 'お相手のお名前（会社名）と、目的' }), memo, el('p', { class: 'small', text: '税務調査のときに、支出の内容を説明するための記録です。' })]);
    } else {
      pct = el('input', { type: 'range', min: '0', max: '100', step: '5' });
      pct.value = d ? d.pct : a.percent == null || a.delegated ? 100 : a.percent;   // はじめは100％。減らすのは本人
      pctText = el('b', { class: 'pct', text: pctLabel(pct.value) });
      pct.addEventListener('input', function () { pctText.textContent = pctLabel(pct.value); keep(); });
      var choices = it.choices || [];
      memo = el('input', { type: 'text', maxlength: '300', placeholder: choices.length ? '「その他」の内容を書いてください' : 'ここに書いてください' });
      memo.value = d ? d.memo : (a.delegated ? '' : (a.memo || '').replace(/^'/, ''));
      var pctBox = el('div', { class: 'ans' }, [el('p', { class: 'ansh' }, [el('span', { class: 'no', text: '2' }), document.createTextNode('事業で使った割合　'), pctText]), pct,
        el('div', { class: 'scale' }, [el('span', { text: '0％' }), el('span', { text: '50％' }), el('span', { text: '100％' })])]);
      var ansBox;
      if (choices.length) {
        // 答えは、押して選ぶボタン（その他のときだけ、書く欄が出る）
        var picked = d ? d.what : a.delegated ? '' : (a.what || '');
        kind = picker(choices.concat(['その他']).map(function (n) { return [n, n]; }), picked, function (v) {
          if (/私用/.test(v)) { pct.value = 0; pctText.textContent = pctLabel(0); }   // 私用を選んだら0％（あとで動かせる）
          memo.hidden = v !== 'その他';
          keep();
        });
        kind.classList.add('choices');
        Object.defineProperty(kind, 'value', { get: function () { return kind.value_ ? kind.value_() : ''; } });
        memo.hidden = picked !== 'その他';
        ansBox = el('div', { class: 'ans' }, [el('p', { class: 'ansh' }, [el('span', { class: 'no', text: '1' }), document.createTextNode('あてはまるものを押してください')]), kind, memo]);
      } else {
        ansBox = el('div', { class: 'ans' }, [el('p', { class: 'ansh' }, [el('span', { class: 'no', text: '1' }), document.createTextNode('お答えを書いてください')]), memo]);
      }
      own = el('div', {}, [ansBox, pctBox]);
    }
    memo.addEventListener('input', keep);
    var mode = d ? d.mode : a.delegated ? 'delegate' : 'own';
    var modeBox = picker([['own', '自分で回答'], ['delegate', '任せたい']], mode, function (v) { mode = v; own.hidden = v !== 'own'; keep(); });
    modeBox.classList.add('mode');
    own.hidden = mode !== 'own';
    function keep() { draftSet({ wd: w.workdate, seq: it.seq, mode: mode, what: kind ? kind.value : '', pct: pct ? Number(pct.value) : null, memo: memo.value }); }
    keep();   // いま開いている1枚を覚える（戻ったとき、ここから）
    function save() {
      m.hidden = true;
      var mine;
      if (mode === 'delegate') {
        mine = { what: '任せたい', memo: '', percent: null, delegated: true };
        it.answer = mine;
        later('answer', { wd: w.workdate, seq: it.seq, delegate: true }, function (r) { if (it.answer === mine) it.answer = r.answer; });
      } else if (w.corp) {
        if (!memo.value.trim()) { m.textContent = 'お相手のお名前を書いてください（担当者に任せるときは「任せたい」）。'; m.hidden = false; return; }
        mine = { what: '', percent: null, memo: memo.value };
        it.answer = mine;
        later('answer', { wd: w.workdate, seq: it.seq, memo: mine.memo }, function (r) { if (it.answer === mine) it.answer = r.answer; });
      } else {
        if (kind && !kind.value) { m.textContent = 'お答えをえらんでください（担当者に任せるときは「任せたい」）。'; m.hidden = false; return; }
        if (kind && kind.value === 'その他' && !memo.value.trim()) { m.textContent = '「その他」のときは、メモに内容を書いてください。'; m.hidden = false; return; }
        if (!kind && !memo.value.trim()) { m.textContent = 'お答えを書いてください（担当者に任せるときは「任せたい」）。'; m.hidden = false; return; }
        mine = { what: kind ? kind.value : '', percent: Number(pct.value), memo: memo.value };
        it.answer = mine;                                         // 画面は先に進める。保存は裏で
        later('answer', { wd: w.workdate, seq: it.seq, what: mine.what, percent: mine.percent, memo: mine.memo }, function (r) { if (it.answer === mine) it.answer = r.answer; });
      }
      draftSet(null);
      var next = w.items.findIndex(function (x, j) { return j > i && !x.answer; });
      editing || next < 0 ? list(w) : receipt(w, next);   // 直したときは一覧へ戻る。はじめてのときは、次のまだのものへ
    }
    show([card([
      el('p', { class: 'step', text: (i + 1) + ' / ' + w.items.length + ' 件目　お答えの期限 ' + day(w.limit) }),
      el('div', { class: 'top' }, [thumb, el('div', {}, [rinfo(it), el('p', { class: 'q', text: it.question })])]),
      m,
      modeBox, own,
      exBox(it),
      fbLine(w, it),
      chieLink(it, m),
      el('div', { class: 'row' }, [
        el('button', { class: 'soft back', text: '一覧へ', on: { click: function () { draftSet(null); list(w); } } }),
        el('button', { text: editing ? '保存する' : '保存して次へ', on: { click: save } })])
    ])]);
  }
  // 画像は、裏で取りに行く。同じものは二度取らない。small：一覧用の小さい版（拡大のときは大きい版を取り直す）
  var imageJobs = {};
  function loadImage(w, it, small) {
    var k = w.workdate + '/' + it.seq + (small ? '/s' : '');
    if (images[k]) return Promise.resolve(images[k]);
    if (!imageJobs[k]) {
      imageJobs[k] = fetch(API, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain' },
                                  body: JSON.stringify({ fn: 'image', args: { wd: w.workdate, seq: it.seq, small: !!small }, sess: sess }) })
        .then(function (r) { return r.json(); })
        .then(function (r) { delete imageJobs[k]; if (!r.ok) throw new Error('none'); images[k] = 'data:image/jpeg;base64,' + r.r.data; return images[k]; },
              function (e) { delete imageJobs[k]; throw e; });
    }
    return imageJobs[k];
  }
  function warmImages(w) {   // まだ答えていない紙の画像を、1枚ずつ先に取っておく（開いたときに待たせない）
    var todo = w.items.filter(function (it) { return it.hasImage && !it.answer; }).slice(0, 12), i = 0;
    (function next() { if (i < todo.length) loadImage(w, todo[i++], true).then(next, next); })();
  }
  // ───── 「ちえに聞く」：LINE を別の画面で開く（このアプリの画面は閉じない）。質問の書き出しを写しておく ─────
  function chieLink(it, m) {
    var url = String(window.Q_CHIE || '');
    if (!/^https:\/\/line\.me\//.test(url)) return null;   // LINE の住所だけを受け付ける
    var a = el('a', { class: 'chie', text: '分からないときは、ちえに聞く（LINEが開きます）' });
    a.setAttribute('href', url); a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener');
    a.addEventListener('click', function () {
      var line = 'レシート' + it.seq + '（' + [day(it.date), it.payee, yen(it.amount)].filter(Boolean).join(' ') + '）について質問です。';
      try {
        navigator.clipboard.writeText(line).then(function () {
          m.textContent = '質問の書き出しを写しました。LINEの入力欄に貼り付けて、続きを書いてください。'; m.hidden = false;
        }, function () {});
      } catch (e) { /* 写せなくても、LINEは開く */ }
    });
    return a;
  }
  // ───── 一覧の部品：1行目に名前と今の状態、2行目にボタンを並べる（文字の長さで折り返さない） ─────
  function entry(cls, title, state, buttons, extra) {
    return el('div', { class: 'entry ' + cls }, [
      el('div', { class: 'head' }, [el('span', { class: 'name' }, [].concat(title).map(function (t) { return el('span', { text: t }); })), el('span', { class: 'state', text: state })]),
      buttons.length ? el('div', { class: 'tri' }, buttons.map(function (b) {
        return el('button', { type: 'button', class: b.on ? 'on' : '', text: b.text, on: { click: b.click } });
      })) : null].concat(extra || []));
  }
  // ───── 領収書の一覧（種類ごとにまとめて決められる。1枚ずつも決められる） ─────
  function list(w) {
    var m = msgBox(), left = w.items.filter(function (i) { return !i.answer; }).length, locked = !!w.submitted;
    w.open = w.open || {};
    function quick(it, percent) {
      return function () {
        var old = it.answer, mine = old ? Object.assign({}, old, { percent: percent, bulk: false }) : { what: '', memo: '', percent: percent, skipped: true };
        it.answer = mine;
        later('answer', { wd: w.workdate, seq: it.seq, quick: true, percent: percent }, function (r) { if (it.answer === mine) it.answer = r.answer; });
        list(w);
      };
    }
    function bulk(kind, percent) {
      var mine = {};
      w.items.forEach(function (it) {   // 1枚ずつ決めたものは変えない（サーバーと同じ決まり）
        if (it.kind === kind && (!it.answer || it.answer.bulk)) { it.answer = mine[it.seq] = { what: '', memo: '', percent: percent, skipped: true, bulk: true }; }
      });
      if (!Object.keys(mine).length) { m.textContent = 'まとめて決められるレシートがありません（1枚ずつ決めてあります）。'; m.hidden = false; return; }
      later('bulk', { wd: w.workdate, kind: kind, percent: percent }, function (r) {
        w.items.forEach(function (it) { if (r.answers[String(it.seq)] && it.answer === mine[it.seq]) it.answer = r.answers[String(it.seq)]; });
      });
      list(w);
    }
    function row(it) {
      var a = it.answer, i = w.items.indexOf(it);
      // 日付・取引先・金額は、1行ずつ出す（1行に詰めると、長い店名で切れて読めない）
      var title = [(i + 1) + '．' + (day(it.date) || '日付なし'), it.payee || '（取引先は読めていません）', yen(it.amount)].filter(Boolean);
      if (w.corp) return entry('rc' + (a ? '' : ' todo'), title, a ? (a.delegated ? '任せた' : '記入済み') : 'まだ', locked ? [] : [
        { text: a ? 'お名前を直す' : 'お相手の名前を書く', on: !!a, click: function () { receipt(w, i); } }]);
      return entry('rc' + (a ? '' : ' todo'), title, a ? (a.delegated ? '任せた' : a.auto ? '期限切れ' : a.percent + '％') : 'まだ', locked ? [] : [
        { text: '0％', on: a && a.percent === 0, click: quick(it, 0) },
        { text: '割合設定', on: a && a.percent > 0 && a.percent < 100, click: function () { receipt(w, i); } },
        { text: '100％', on: a && a.percent === 100, click: quick(it, 100) }]);
    }
    // 第19版：1枚ずつ決めるのが基本。同じ種類が2枚以上あるときだけ、「まとめて決める」を開ける。
    // 担当者が聞いた質問（asked）は、まとめられない。レシートは、はじめから並べて見せる
    var noBulk = data.noBulk || [], byKind = {}, kinds = [], rest = [];
    w.bulkOpen = w.bulkOpen || {};
    w.items.forEach(function (it) { if (!w.corp && it.kind && noBulk.indexOf(it.kind) < 0 && !it.asked) (byKind[it.kind] = byKind[it.kind] || []).push(it); });
    w.items.forEach(function (it) {
      var g = it.kind && byKind[it.kind];
      if (!g || g.indexOf(it) < 0 || g.length < 2) rest.push(it); else if (kinds.indexOf(it.kind) < 0) kinds.push(it.kind);
    });
    var blocks = kinds.map(function (kind) {
      var its = byKind[kind];
      var done = its.filter(function (it) { return it.answer; }), ps = done.map(function (it) { return it.answer.percent; });
      var same = done.length === its.length && ps.every(function (p) { return p === ps[0]; });
      var state = done.length === its.length ? '決まりました' : 'まだ ' + (its.length - done.length) + '枚';
      var open = !!w.bulkOpen[kind];
      var toggle = locked ? null : el('button', { class: 'fold', type: 'button', text: open ? '▲ まとめて決めるのを、やめる' : '▼ この' + its.length + '枚を、まとめて決める',
        on: { click: function () { w.bulkOpen[kind] = !open; list(w); } } });
      return entry('grp' + (done.length === its.length ? '' : ' todo'), kind + '　' + its.length + '枚', state, locked || !open ? [] : [
        { text: '0％', on: same && ps[0] === 0, click: function () { bulk(kind, 0); } },
        { text: '割合設定', on: same && ps[0] > 0 && ps[0] < 100, click: function () { bulkSet(w, kind, bulk); } },
        { text: '100％', on: same && ps[0] === 100, click: function () { bulk(kind, 100); } }],
        [toggle, el('div', { class: 'inner' }, its.map(row))]);
    });
    warmImages(w);
    var skippedN = w.items.filter(function (x) { return x.answer && x.answer.skipped && x.answer.percent > 0; }).length;
    function doSend(confirmed) {
      sendWith('submit', { wd: w.workdate, confirmSkipped: confirmed }, '送信しています').then(function () { home('送信しました。ありがとうございました。'); }).catch(fail(m));
    }
    var send = el('button', { text: 'この内容で送信する', on: { click: function () { skippedN ? confirmSkipped(w, skippedN, doSend) : doSend(false); } } });
    send.disabled = left > 0;
    show([card([
      el('h1', { text: '領収書の確認　' + w.items.length + '件' }),
      el('p', { class: 'sub', text: locked ? '送信済みです。直すときは、事務所へご連絡ください。' : 'お答えの期限 ' + day(w.limit) }),
      locked ? null : w.corp ? el('p', { class: 'sub', text: '飲食と贈り物について、お相手のお名前（会社名）と目的を書いてください。' }) : el('div', { class: 'legend' }, [
        el('span', { text: '0％：経費にしない' }), el('span', { text: '割合設定：質問に答えて、割合を決める（1枚ずつ）' }), el('span', { text: '100％：全額を経費にする' })]),
      m].concat(rest.map(row))
      .concat(blocks.length ? [el('h2', { class: 'sec', text: '同じ種類のレシート' })] : []).concat(blocks).concat(locked ? [] : [send,
      left ? el('p', { class: 'sub', text: 'まだのものが ' + left + '件 あります。全部が決まると、送信できます。' }) : null]).concat([
      el('button', { class: 'soft', text: 'はじめの画面へ', on: { click: function () { home(); } } })]))]);
  }
  // 種類ごとに、まとめて割合を決める
  function bulkSet(w, kind, bulk) {
    var m = msgBox(), box = slider(null);
    show([card([el('h1', { text: kind + '　まとめて割合を決める' }),
      el('p', { class: 'sub', text: 'この種類のレシート全部に、同じ割合を入れます。1枚ずつ決めたレシートは変わりません。' }), m, box,
      el('div', { class: 'row' }, [
        el('button', { class: 'soft back', text: '戻る', on: { click: function () { list(w); } } }),
        el('button', { text: 'この割合にする', on: { click: function () {
          if (box.value() == null) { m.textContent = '目盛りを押すか、動かして決めてください。'; m.hidden = false; return; }
          bulk(kind, box.value());
        } } })])])]);
  }

  // お答えなし（100％経費とだけ意思表示）があるとき、送信の前に確かめる
  function confirmSkipped(w, n, doSend) {
    show([card([
      el('h1', { text: 'お答えのない領収書が ' + n + '件 あります' }),
      el('p', { text: '質問にお答えがないまま、全額を経費にする内容です。' }),
      el('p', { class: 'warn', text: '税務調査で内容を聞かれたとき、説明の材料がありません。説明できない場合は、経費と認められず、追加の税金がかかることがあります。' }),
      el('button', { text: '戻って質問に答える', on: { click: function () { list(w); } } }),
      el('button', { class: 'soft', text: 'このまま経費として送信する', on: { click: function () { doSend(true); } } })
    ])]);
  }

  // ───── 事業で使っている割合（まとまりごとに1つ決める。項目ごとに変えるときは理由を書く） ─────
  var ratio = null;
  function ratioStart() {
    api('ratioGet').then(function (r) {
      ratio = r;
      ratioReview();   // いつも一覧から始める
    }).catch(function (e) { if (e.message !== 'sess') home(); });
  }
  // 目盛り。はじめの値は入れず、本人が押すか動かして決める。決まるまでは薄い色で「まだ」と分かるようにする
  function slider(value, onChange) {
    var input = el('input', { type: 'range', min: '0', max: '100', step: '5' }), touched = value != null;
    input.value = touched ? value : 50;
    if (!touched) input.classList.add('unset');
    var text = el('b', { class: 'pct', text: touched ? value + '％' : 'まだ決まっていません' });
    function touch() { touched = true; input.classList.remove('unset'); text.textContent = input.value + '％'; if (onChange) onChange(); }
    // 動かさずに押しただけ（まん中の50％のまま）でも「決めた」とする
    ['input', 'change', 'pointerdown', 'touchstart', 'mousedown', 'keydown'].forEach(function (ev) { input.addEventListener(ev, function () { setTimeout(touch, 0); }); });
    var box = el('div', {}, [el('label', {}, [document.createTextNode('事業で使っている割合　'), text]), input,
      el('div', { class: 'scale' }, [el('span', { text: '0％' }), el('span', { text: '50％' }), el('span', { text: '100％' })])]);
    box.value = function () { return touched ? Number(input.value) : null; };
    return box;
  }
  // まとまり1つを、1画面1問で進める：①種類 → ②住宅ローン控除（持ち家だけ）→ ③説明（「はい」だけ）→ ④割合
  function ratioGroup(i, preset) {
    var def = ratio.groups[i], a = ratio.saved[def.name] || {}, NONE = ratio.none;
    var kinds = def.kinds ? Object.keys(def.kinds).map(function (k) { return [k, k]; }) : [['あり', '事業で使っている']];
    var st = { kind: a.kind || '', loan: a.loan || '' };
    var main = slider(preset != null ? preset : a.kind && a.kind !== NONE ? a.percent : null);
    var basis = el('select');
    basis.appendChild(el('option', { value: '', text: 'えらんでください' }));
    def.bases.forEach(function (b) { var o = el('option', { value: b, text: b }); if (b === a.basis) o.selected = true; basis.appendChild(o); });
    if (preset === 100 || a.basis === ratio.full) { var fo = el('option', { value: ratio.full, text: ratio.full }); fo.selected = true; basis.appendChild(fo); }
    var over = {}, itemsFor = '', more = el('details', { class: 'more' });
    function asksLoan(kind) { return (def.loanKinds || []).indexOf(kind) >= 0; }
    function head() { return [el('p', { class: 'step', text: ratio.year + '年分　' + (i + 1) + ' / ' + ratio.groups.length }), el('h1', { text: def.name })]; }
    function toList() { return el('button', { class: 'link', text: '一覧へ', on: { click: function () { ratioReview(); } } }); }
    function send(g, m) {
      var groups = {}; groups[def.name] = g;
      ratio.saved[def.name] = g;                                // 画面は先に進める。保存は裏で
      later('ratioSave', { groups: groups }, function (r) { if (ratio.saved[def.name] === g) ratio.saved[def.name] = r.saved[def.name]; });
      i + 1 < ratio.groups.length && !ratio.saved[ratio.groups[i + 1].name] ? ratioGroup(i + 1) : ratioReview();
    }
    function stepKind() {
      var m = msgBox();
      show([card(head().concat([m, el('label', { text: 'どれに当たりますか' }),
        picker(kinds.concat([[NONE, NONE]]), st.kind, function (v) {
          st.kind = v;
          if (v === NONE) send({ kind: NONE }, m); else if (asksLoan(v)) stepLoan(); else stepRatio();
        }), toList()]))]);
    }
    function stepLoan() {
      show([card(head().concat([el('label', { text: '住宅ローン控除を受けていますか' }),
        picker([['はい', 'はい'], ['いいえ', 'いいえ']], st.loan, function (v) { st.loan = v; v === 'はい' ? stepNote() : stepRatio(); }),
        el('button', { class: 'link', text: '前へ', on: { click: stepKind } })]))]);
    }
    function stepNote() {   // 文面は、ログインのあとにサーバーから届く（設定.json の「案内の文」）
      var t = texts.loan || {};
      show([card([
        el('h1', { text: t.title || '住宅ローン控除を受けている方へ' }),
        el('p', { text: t.lead || '' }),
        el('div', { class: 'note' }, (t.lines || []).map(function (x) { return el('p', { text: x }); })),
        el('b', { text: t.cautionTitle || '' })]
        .concat((t.cautions || []).map(function (x) { return el('p', { class: 'small', text: x }); }))
        .concat([el('button', { text: '読みました。割合を決める', on: { click: stepRatio } })]))]);
    }
    function drawItems() {   // 項目ごとの変更は、たたんでおく（開くのは変えたい人だけ）
      if (itemsFor === st.kind) return;
      itemsFor = st.kind; over = {}; more.textContent = '';
      var items = def.kinds ? def.kinds[st.kind] : def.items, any = false;
      var sum = el('summary', {}, [el('b', { text: '項目ごとに変える' }), el('span', { class: 'openmark' })]);
      more.appendChild(sum);
      more.appendChild(el('p', { class: 'sub', text: '何もしなければ、どの項目も上の割合と同じです。' }));
      items.forEach(function (name) {
        var saved = a.kind === st.kind && a.overrides && a.overrides[name], row = el('div', { class: 'ov' });
        function same() {
          delete over[name]; row.textContent = '';
          row.appendChild(el('span', { text: name }));
          row.appendChild(el('button', { class: 'link', type: 'button', text: 'この項目だけ変える', on: { click: function () { differ(null); } } }));
        }
        function differ(o) {
          var box = slider(o ? o.percent : null), reason = el('input', { type: 'text', maxlength: '200', placeholder: '理由（例：仕事専用の回線）' });
          reason.value = o ? o.reason.replace(/^'/, '') : '';
          over[name] = { box: box, reason: reason };
          row.textContent = '';
          row.appendChild(el('div', { class: 'ovbox' }, [el('b', { text: name + '（この項目だけ変える）' }), box, reason,
            el('button', { class: 'link', type: 'button', text: '上の割合と同じに戻す', on: { click: same } })]));
        }
        if (saved) { any = true; differ(saved); } else same();
        more.appendChild(row);
      });
      more.open = any;
    }
    function stepRatio() {
      var m = msgBox();
      drawItems();
      function stop(t) { m.textContent = t; m.hidden = false; m.scrollIntoView({ block: 'center' }); }
      function save() {
        m.hidden = true;
        var g = { kind: st.kind, overrides: {} };
        if (asksLoan(st.kind)) g.loan = st.loan;
        if (main.value() == null) return stop('いちばん上の「事業で使っている割合」が、まだ決まっていません。目盛りを押すか、動かして決めてください。');
        if (!basis.value) return stop('「割合の決め方」をえらんでください。');
        g.percent = main.value(); g.basis = basis.value;
        for (var name in over) {
          more.open = true;
          if (over[name].box.value() == null) return stop('「' + name + '」の割合が、まだ決まっていません。「' + name + '」の目盛りを押すか、動かして決めてください。');
          if (!over[name].reason.value.trim()) return stop('「' + name + '」だけ割合を変える理由を書いてください。');
          g.overrides[name] = { percent: over[name].box.value(), reason: over[name].reason.value };
        }
        send(g, m);
      }
      show([card(head().concat([
        el('p', { class: 'chosen' }, [document.createTextNode((def.kinds ? st.kind : '事業で使っている') + '　'),
          el('button', { class: 'link', type: 'button', text: 'えらび直す', on: { click: stepKind } })]),
        asksLoan(st.kind) && st.loan === 'はい' ? el('button', { class: 'link', type: 'button', text: '住宅ローン控除の説明をもう一度見る', on: { click: stepNote } }) : null,
        m, main, el('label', { text: '割合の決め方' }), basis, more,
        el('div', { class: 'row' }, [
          el('button', { class: 'soft back', text: '一覧へ', on: { click: function () { ratioReview(); } } }),
          el('button', { text: '保存して次へ', on: { click: save } })])]))]);
    }
    !st.kind || st.kind === NONE || (preset != null && def.kinds) ? stepKind() : stepRatio();
  }
  function ratioReview() {
    var m = msgBox(), left = ratio.groups.filter(function (g) { return !ratio.saved[g.name]; }).length;
    function doSend(from) {
      sendWith('ratioSave', { groups: {}, submit: true, from: from }, '送信しています').then(function () { home('送信しました。ありがとうございました。'); }).catch(fail(m));
    }
    var send = el('button', { text: 'この内容で送信する', on: { click: function () { ratio.resend ? askFrom(doSend) : doSend(''); } } });
    var rows = ratio.groups.map(function (def, i) {
      var a = ratio.saved[def.name], none = a && a.kind === ratio.none;
      var detail = !a || none ? null : el('p', { class: 'sub', text: [def.kinds ? a.kind : '', a.basis].filter(Boolean).join('・')
        + Object.keys(a.overrides || {}).map(function (k) { return '　' + k + 'だけ ' + a.overrides[k].percent + '％'; }).join('') });
      function put(g) {
        var groups = {}; groups[def.name] = g;
        ratio.saved[def.name] = g;
        later('ratioSave', { groups: groups }, function (r) { if (ratio.saved[def.name] === g) ratio.saved[def.name] = r.saved[def.name]; });
        ratioReview();
      }
      return entry('rg' + (a ? '' : ' todo'), def.short || def.name, !a ? 'まだ' : none ? '0％' : a.percent + '％', [
        { text: '0％', on: none, click: function () { put({ kind: ratio.none }); } },
        { text: '割合設定', on: a && !none && a.percent < 100, click: function () { ratioGroup(i); } },
        // 100％：種類（賃貸・持ち家）を聞くまとまりは、聞いてから保存する。聞かないまとまりは、その場で保存する
        { text: '100％', on: a && !none && a.percent === 100, click: function () { def.kinds ? ratioGroup(i, 100) : put({ kind: 'あり', percent: 100, basis: ratio.full }); } }], [detail]);
    });
    show([card([el('h1', { text: ratio.year + '年分　事業で使っている割合' }),
      el('div', { class: 'legend' }, [el('span', { text: '0％：事業では使っていない' }), el('span', { text: '割合設定：割合を決める' }), el('span', { text: '100％：全部を事業で使っている' })]), m]
      .concat(rows).concat([left ? null : send, left ? el('p', { class: 'sub', text: '全部が決まると、送信できます。' }) : null,
      el('button', { class: 'soft', text: 'はじめの画面へ', on: { click: function () { home(); } } })]))]);
  }
  // 送り直しのとき：使い方が変わったのは何月からかを聞く
  function askFrom(doSend) {
    var sel = el('select'), m = msgBox();
    sel.appendChild(el('option', { value: '', text: 'えらんでください' }));
    sel.appendChild(el('option', { value: 'start', text: '前の年から（年度のはじめから変わっていた）' }));
    for (var mo = 1; mo <= 12; mo++) sel.appendChild(el('option', { value: ratio.year + '-' + ('0' + mo).slice(-2), text: ratio.year + '年' + mo + '月から' }));
    show([card([el('h1', { text: '使い方が変わったのは、いつからですか' }),
      el('p', { class: 'sub', text: '前に送っていただいた割合は、その前の月までの分として残します。' }), m, sel,
      el('button', { text: '送信する', on: { click: function () {
        if (!sel.value) { m.textContent = 'いつからかを、えらんでください。'; m.hidden = false; return; }
        doSend(sel.value);
      } } }),
      el('button', { class: 'soft', text: '戻る', on: { click: function () { ratioReview(); } } })])]);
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
    var back = el('button', { class: 'soft', type: 'button', text: '図解へ戻る' });
    var idx = el('div', { class: 'fq-idx' }, secs.map(function (c) {
      return el('button', { type: 'button', on: { click: function () { c.box.open = true; c.box.scrollIntoView({ block: 'start' }); } } }, [icon(SEC_ICON[c.box.id.slice(3)] || 'receipt'), el('span', { text: c.name.replace(/（.*$/, '') })]);
    }));
    var box = el('div', { class: 'guide faq' }, [el('div', { class: 'row' }, [back]), el('div', { class: 'fq' }, [faqTop(), el('h3', { text: '項目から探す' }), idx].concat(secs.map(function (c) { return c.box; })))]);
    if (secs[0]) secs[0].box.open = true;
    back.addEventListener('click', function () { box.remove(); });
    document.body.appendChild(box);
    box.scrollTop = 0;
  }
  var gb = document.getElementById('guidebtn');
  if (gb) gb.addEventListener('click', guide);

  start();
})();
