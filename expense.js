// 経費アプリ 第4版（顧問先の画面）。入口は、質問アプリと同じ（同じURLの合言葉・同じ番号）。
// 決まり：入力された文字・サーバーから来た文字は、すべて textContent で入れる（innerHTML は使わない）。
// 顧問先に見せる案内の文は、このファイルに置かない（ログインのあとに、サーバーから届く）。
(function () {
  'use strict';
  var API = window.Q_API || '';
  var qs = new URLSearchParams(location.search);
  var CODE = /^\d{1,8}$/.test(qs.get('c') || '') ? qs.get('c') : '';
  var KEY = /^[0-9a-f]{32}$/.test(qs.get('k') || '') ? qs.get('k') : '';
  var sess = '', data = null, thumbs = {}, year = '';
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
  function show(kids, stay) {   // stay：いまの位置のまま描き直す（送っている・読んでいるあいだに、画面が上へ飛ばないように）
    var y = window.scrollY || 0;
    main.textContent = ''; kids.forEach(function (c) { if (c) main.appendChild(c); });
    window.scrollTo(0, stay ? y : 0);
  }
  function card(kids) { return el('div', { class: 'card' }, kids); }
  function yen(n) { return n == null || n === '' ? '' : Number(n).toLocaleString('ja-JP') + '円'; }
  function day(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? Number(m[2]) + '月' + Number(m[3]) + '日' : ''; }
  function msgBox() { return el('p', { class: 'warn', hidden: '' }); }
  function fail(box) { return function (e) { if (e.message !== 'sess') { box.textContent = e.shown || 'うまくいきませんでした。もう一度お試しください。'; box.hidden = false; } }; }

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
      .catch(function () { return { ok: false, err: '通信できませんでした。電波のよい所で、もう一度お試しください。', code: 'net' }; })
      .then(function (r) {
        if (!quiet) busy('');
        if (!r.ok && r.code === 'sess') { sess = ''; boot(r.err); throw new Error('sess'); }
        if (!r.ok) { var e = new Error(r.err); e.shown = r.err; e.code = r.code; throw e; }
        return r.r;
      });
  }
  // 文字盤で入力欄が隠れないようにする
  document.addEventListener('focusin', function (ev) {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(ev.target.tagName) && ev.target.type !== 'file')
      setTimeout(function () { ev.target.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 300);
  });

  // ───── 入口（質問アプリと同じ。番号を入れた端末は、30日間おぼえる） ─────
  function start() {
    if (!API) return show([card([el('p', { text: '準備中です。' })])]);
    if (!CODE || !KEY) return show([card([el('p', { text: 'このURLは使えません。事務所から届いたURLを、そのまま開いてください。' })])]);
    boot();
  }
  var DEVKEY = 'q_dev_' + CODE;
  function devGet() { try { return window.localStorage.getItem(DEVKEY) || ''; } catch (e) { return ''; } }
  function devSet(v) { try { v ? window.localStorage.setItem(DEVKEY, v) : window.localStorage.removeItem(DEVKEY); } catch (e) { /* 置けない端末では、毎回番号を入れる */ } }
  function enter(r) { if (r.first && r.first.x) { data = r.first.x; home(true); } else home(); }   // 第4.4版：ログインと同時に届いた一覧を、そのまま使う
  function boot(note) {
    api('hello', { code: CODE, key: KEY, dev: devGet(), app: 'expense' }).then(function (r) {
      if (r.state === 'in') { sess = r.sess; enter(r); return; }
      if (devGet()) devSet('');
      pinScreen(r.state, note || (r.forgot ? '番号の決め直しを、事務所に依頼しています。事務所から連絡があるまで、お待ちください。' : ''));
    }).catch(function (e) { if (e.message !== 'sess') show([card([el('p', { class: 'warn', text: e.shown || '開けませんでした。' })])]); });
  }
  function pinInput() { return el('input', { class: 'pin', type: 'password', inputmode: 'numeric', maxlength: '6', autocomplete: 'off', pattern: '\\d{6}' }); }
  function pinScreen(state, note) {
    var m = msgBox(), p1 = pinInput(), p2 = pinInput(), set = state === 'setpin';
    if (note) { m.textContent = note; m.hidden = false; }
    var keep = el('input', { type: 'checkbox' }); keep.checked = true;
    function go() {
      m.hidden = true;
      if (!/^\d{6}$/.test(p1.value)) { m.textContent = '数字6つを入れてください。'; m.hidden = false; return; }
      if (set && p1.value !== p2.value) { m.textContent = '2回の番号がちがいます。もう一度入れてください。'; m.hidden = false; return; }
      api(set ? 'setPin' : 'login', { code: CODE, key: KEY, pin: p1.value, remember: keep.checked, app: 'expense' }, '確かめています')
        .then(function (r) { sess = r.sess; devSet(r.dev || ''); enter(r); }).catch(function (e) { p1.value = ''; p2.value = ''; fail(m)(e); });
    }
    function forgot() {
      var fm = msgBox();
      show([card([el('h1', { text: '番号を忘れたとき' }),
        el('p', { class: 'sub', text: '事務所に、番号の決め直しを依頼します。事務所が受け付けたあと、もう一度このページを開くと、新しい番号を決められます。' }), fm,
        el('button', { text: '事務所に依頼する', on: { click: function () {
          api('forgot', { code: CODE, key: KEY }, '依頼しています').then(function () {
            show([card([el('h1', { text: '依頼しました' }), el('p', { text: '事務所が受け付けるまで、お待ちください。受け付けたあと、もう一度このページを開いてください。' })])]);
          }).catch(fail(fm));
        } } }),
        el('button', { class: 'soft', text: '戻る', on: { click: function () { pinScreen(state); } } })])]);
    }
    show([card([
      el('h1', { text: set ? 'はじめに、番号を決めてください' : '番号を入れてください' }),
      el('p', { class: 'sub', text: set ? 'ご自分で決める数字6つです。次からは、開くたびにこの番号を入れます。誕生日や電話番号は避けてください。' : 'はじめに決めた数字6つです。' }),
      m, el('label', { text: '番号（数字6つ）' }), p1, set ? el('label', { text: 'もう一度' }) : null, set ? p2 : null,
      el('label', { class: 'check' }, [keep, document.createTextNode(' この端末では、30日間、番号を省く（ご自分のスマホ・パソコンのときだけ）')]),
      el('button', { text: set ? 'この番号に決める' : '開く', on: { click: go } }),
      set ? null : el('button', { class: 'link', text: '番号を忘れたとき', on: { click: forgot } })])]);
  }

  // ───── 写真を小さくする（送る前に、長い辺を1568pxまで。AIが見る大きさと同じなので、読み取りは変わらず、送る量が減る。一覧用は320px） ─────
  function shrink(img, w, h, max, q) {
    var k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', q).split(',')[1];
  }
  function prep(file) {
    if (window.X_PREP) return window.X_PREP(file);   // 試験用
    function out(img, w, h) { return { data: shrink(img, w, h, 1568, 0.82), small: shrink(img, w, h, 320, 0.7) }; }
    if (window.createImageBitmap) {
      return window.createImageBitmap(file, { imageOrientation: 'from-image' }).then(function (b) {
        try { return out(b, b.width, b.height); } finally { if (b.close) b.close(); }
      }, function () { return viaImg(); });
    }
    function viaImg() {
      return new Promise(function (resolve, reject) {
        var url = URL.createObjectURL(file), img = new Image();
        img.onload = function () { try { resolve(out(img, img.naturalWidth, img.naturalHeight)); } catch (e) { reject(e); } URL.revokeObjectURL(url); };
        img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('img')); };
        img.src = url;
      });
    }
    return viaImg();
  }

  // ───── 送る・読む（画面は止めない。上の帯に、いま何をしているかを出す） ─────
  var work = { sending: 0, total: 0, reading: false, rest: false, note: '' }, afterRead = null;
  var tick = null, t0 = 0;
  function secs() { return t0 ? '　' + Math.max(1, Math.round((Date.now() - t0) / 1000)) + '秒' : ''; }
  function progText() {
    var waits = data ? data.items.filter(function (i) { return i.state === 'wait'; }).length : 0;
    if (work.sending && sendOne && work.total === 1) return '読み取っています（15秒ほど）' + secs();
    if (work.sending) return '写真を送っています（' + (work.total - work.sending + 1) + '／' + work.total + '枚目）　このまま、お待ちください';
    if (work.reading && waits) return '読み取っています（残り ' + waits + '枚）' + secs();
    return work.note;
  }
  function prog() {
    var p = document.getElementById('prog'), busy = work.sending > 0 || work.reading;
    if (busy && !tick) { t0 = Date.now(); tick = setInterval(prog, 1000); }
    if (!busy && tick) { clearInterval(tick); tick = null; t0 = 0; }
    if (p) { var t = progText(); p.textContent = t; p.hidden = !t; p.className = 'prog' + (busy ? ' busy' : ''); }
    var pn = document.getElementById('prognote');   // 第4.8版：ボタンはやめて、一言だけ知らせる
    if (pn) pn.hidden = !busy;
  }
  function put(item) {   // 一覧の中の1枚を差し替える（無ければ先頭に足す）
    var i = data.items.findIndex(function (x) { return x.id === item.id; });
    if (i >= 0) data.items[i] = item; else data.items.unshift(item);
  }
  function redraw() { if (document.getElementById('list')) home(true, true); else prog(); }
  var sendQ = [], sendBad = 0, sendLast = '', sendOne = false, sendItem = null;
  function sendFiles(files, single) {
    files = Array.prototype.slice.call(files || []).filter(function (f) { return /^image\//.test(f.type || 'image/'); });
    if (!files.length) return;
    var running = sendQ.length > 0 || work.sending > 0;
    sendQ = sendQ.concat(files); work.total += files.length; work.sending += files.length; work.note = '';
    sendOne = !running && single;   // 1枚だけ撮ったときは、読み取りの結果をすぐ見せる
    prog();
    if (!running) { sendBad = 0; sendLast = ''; return sendNext(); }
  }
  function sendNext() {
    var f = sendQ.shift();
    if (!f) {
      work.sending = 0; work.total = 0;
      if (sendBad) work.note = sendBad + '枚は、送れませんでした。お手数ですが、その分をもう一度えらんでください。' + (work.note ? '（' + work.note + '）' : '');
      afterRead = sendOne && sendLast && !sendBad ? sendLast : null;
      if (afterRead && sendItem && sendItem.id === afterRead && sendItem.state !== 'wait') {   // 第4版：送ると同時に読めている → すぐ結果の画面へ
        afterRead = null;
        if (document.getElementById('list')) {   // 一覧の描き直しが終わってから、結果の画面を出す
          var done = sendItem; prog();
          setTimeout(function () { if (document.getElementById('list')) checkScreen(done); pump(); }, 0);
          return Promise.resolve();
        }
      }
      redraw(); pump();
      return Promise.resolve();
    }
    return Promise.resolve().then(function () { return prep(f); }).then(function (img) {
      var one = sendOne && !sendQ.length;   // 第4.6版：1枚だけのときは、小さい写真をあとから裏で送る（読み取りを待たせない）
      return api('xUpload', { data: img.data, small: one ? '' : img.small, read: one }, '', true).then(function (r) { put(r.item); sendLast = r.item.id; sendItem = r.item; if (img.small) thumbs[r.item.id] = 'data:image/jpeg;base64,' + img.small; if (one && img.small) api('xSmall', { id: r.item.id, small: img.small }, '', true).then(function () { r.item.small = true; }, function () { }); });
    }).then(function () { work.sending--; redraw(); return sendNext(); }, function (e) {
      if (e.message === 'sess') { sendQ = []; work.sending = 0; work.total = 0; return; }   // 時間切れ：番号の画面へ戻っている
      sendBad++; work.note = e.shown || '写真を開けませんでした。';
      work.sending--; redraw(); return sendNext();
    });
  }
  function pump() {   // 読み取り待ちを、1枚ずつ読む
    if (work.reading || work.rest || !data) return;
    var next = data.items.filter(function (i) { return i.state === 'wait' && !i.skip; }).pop();
    if (!next) { prog(); return; }
    work.reading = true; prog();
    api('xRead', { id: next.id }, '', true).then(function (r) {
      work.reading = false; put(r.item);
      if (afterRead === r.item.id) { afterRead = null; if (document.getElementById('list')) { checkScreen(r.item); pump(); return; } }   // 一覧を見ているときだけ、結果の画面へ進む
      redraw(); pump();
    }).catch(function (e) {
      work.reading = false;
      if (e.message === 'sess') return;
      if (e.code === 'nokey' || e.code === 'ai_key' || e.code === 'ai_busy' || e.code === 'net') work.rest = true;   // 続けても同じなので、この画面では休む（あとで自動で読む）
      else next.skip = true;
      work.note = (e.shown || '読み取りを休んでいます。') + '　写真は保存してあります。';
      redraw(); pump();
    });
  }
  function loadThumbs() {
    var ids = data.items.filter(function (i) { return i.small && thumbs[i.id] === undefined; }).map(function (i) { return i.id; }).slice(0, 12);
    if (!ids.length) return;
    ids.forEach(function (id) { thumbs[id] = ''; });
    api('xThumbs', { ids: ids }, '', true).then(function (r) {
      ids.forEach(function (id) {
        if (!r.thumbs[id]) return;
        thumbs[id] = 'data:' + r.mime + ';base64,' + r.thumbs[id];
        var im = document.querySelector('img[data-id="' + id + '"]'); if (im) im.src = thumbs[id];
      });
      loadThumbs();
    }).catch(function () {});
  }

  // ───── 絵（言葉は入れない。言葉はサーバーから届く） ─────
  var ICON = {
    one: '<rect x="9" y="4" width="14" height="24" rx="2"/><path d="M13 10h6M13 15h6M13 20h4"/>',
    card: '<rect x="4" y="8" width="24" height="16" rx="2.5"/><path d="M4 13h24M8 19h6"/>',
    keep: '<path d="M5 12h22v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z"/><path d="M11 12V5h10v7M14 8h4M13 19h6"/>',
    wait: '<path d="M10 4h12M10 28h12M11 4c0 7 10 7 10 12s-10 5-10 12M21 4c0 7-10 7-10 12s10 5 10 12"/>',
    pen: '<path d="M6 26l2-7L21 6l5 5L13 24z"/><path d="M18 9l5 5"/>',
    eye: '<path d="M3 16s5-8 13-8 13 8 13 8-5 8-13 8S3 16 3 16z"/><circle cx="16" cy="16" r="3.5"/>',
    ok: '<circle cx="16" cy="16" r="12"/><path d="M10 16l4.5 4.5L22 12"/>'
  };
  function icon(name) {   // 決まった絵だけを入れる（サーバーから来た文字は入れない）
    var sp = el('span', { class: 'xico' });
    sp.innerHTML = '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICON[name] || '') + '</svg>';
    return sp;
  }
  function tipsRow(tips) {   // 撮り方の図：絵＋○×＋短い言葉（3つまで）
    if (!Array.isArray(tips) || !tips.length) return null;
    return el('div', { class: 'tips' }, tips.slice(0, 3).map(function (t) {
      var bad = t.mark === 'x';
      return el('div', { class: 'tip' + (bad ? ' ng' : '') }, [el('span', { class: 'tipico' }, [icon(ICON[t.icon] ? t.icon : 'one'), el('i', { text: bad ? '×' : '○' })]), el('span', { class: 'tiptext', text: String(t.text || '') })]);
    }));
  }
  function markCard(mk, g, old) {   // 経費になるかどうか：記号でひと目。くわしくは、質問アプリと同じ図解へ
    if (!mk || !mk.title) return old && old.title ? el('div', { class: 'note' }, [el('p', { text: old.title, style: 'font-weight:700' })]) : null;
    // 第4.7版：題だけを見せ、押すと開いて「経費の図解」「詳しく見る」が出る（記号の3つは、やめた）
    var kids = [el('summary', { class: 'mk-title', text: mk.title })];
    if (g && g.guide && window.QGuide) kids.push(el('div', { class: 'mk-btns' }, [
      el('button', { class: 'soft mk-more', type: 'button', text: mk.button || '経費の図解', on: { click: function () { window.QGuide.open(g); } } }),
      mk.more ? el('button', { class: 'soft mk-more', type: 'button', text: mk.more, on: { click: function () { window.QGuide.open(g, true); } } }) : null]));
    return el('details', { class: 'note mkcard' }, kids);
  }

  // ───── はじめの画面（撮る・経費帳） ─────
  // 決まり：ボタンと枠は、出たり消えたりさせない。いつも同じ場所に出し、何も無ければ「表示するものがありません」と知らせる
  var filter = '', seenSent = {}, pick = null;   // pick：まとめて取り消すために、えらんでいる番号（えらんでいないときは null）
  function picker(text, cls, multiple) {
    var input = el('input', { type: 'file', accept: 'image/*', capture: multiple ? null : 'environment', multiple: multiple ? '' : null });
    input.addEventListener('change', function () { var f = input.files; sendFiles(f, !multiple && f.length === 1); input.value = ''; });
    return el('label', { class: 'shoot' + (cls ? ' ' + cls : '') }, [document.createTextNode(text), input]);
  }
  function bucket(it) { return it.state === 'cancel' ? 'cancel' : it.state === 'wait' ? 'wait' : (it.state === 'fix' || it.need) ? 'ask' : it.state === 'done' ? 'done' : 'read'; }
  function tag(it) {
    if (it.state === 'wait') return ['読み取り中', 'gray'];
    if (it.state === 'fix') return ['入力をお願いします', 'ask'];
    if (it.state === 'cancel') return ['取り消し済み', 'gray'];
    if (it.state === 'done') return (data.off || []).indexOf(it.account) >= 0 ? ['経費に入れない', 'gray'] : [it.account || '確認済み', 'ok'];
    if (it.need) return ['お相手の名前をお願いします', 'ask'];
    return data.nocheck ? ['受付済み', 'ok'] : ['確認中', ''];
  }
  function row(it) {
    var t = tag(it), im = el('img', { class: 'pic', alt: '', 'data-id': it.id });
    if (thumbs[it.id]) im.src = thumbs[it.id];
    if (pick) {   // 第4.8版：まとめて取り消す。押すと、えらぶ・はずす（確かめ済み・取り消し済みは、えらべない）
      var can = it.state !== 'done' && it.state !== 'cancel' && !it.closed, on = !!pick[it.id];
      return el('button', { class: 'rcpt' + (on ? ' sel' : '') + (can ? '' : ' off'), type: 'button', disabled: can ? null : '', 'aria-pressed': on ? 'true' : 'false', on: { click: function () { if (on) delete pick[it.id]; else pick[it.id] = 1; home(true, true); } } }, [
        el('span', { class: 'chk', text: on ? '✓' : '' }), im, el('span', { class: 'body' }, [
          el('span', { class: 'name', text: it.payee || (it.state === 'wait' ? '（読み取り中）' : '（お店の名前が読めませんでした）') }),
          el('span', { text: [day(it.date), yen(it.amount)].filter(Boolean).join('　') })]),
        el('span', { class: 'tag ' + t[1], text: t[0] })]);
    }
    return el('button', { class: 'rcpt' + (bucket(it) === 'ask' || (it.dup.length && it.state !== 'done' && it.state !== 'cancel') ? ' todo' : '') + (it.state === 'cancel' ? ' off' : ''), type: 'button', on: { click: function () { detail(it.id); } } }, [
      im, el('span', { class: 'body' }, [
        el('span', { class: 'name', text: it.payee || (it.state === 'wait' ? '（読み取り中）' : '（お店の名前が読めませんでした）') }),
        el('span', { text: [day(it.date), yen(it.amount)].filter(Boolean).join('　') }),
        it.dup.length && it.state !== 'cancel' ? el('span', { class: 'sub', text: '同じ内容のレシートが、もう1枚あります' }) : null]),
      el('span', { class: 'tag ' + t[1], text: t[0] })]);
  }
  function bulkBar() {   // 第4.8版：まとめて取り消す。えらぶ → 「n枚を取り消す」→ はい・いいえ → 先に画面を直し、裏で1回だけ送る
    if (!pick) return el('button', { type: 'button', class: 'soft bulk', text: 'まとめて取り消す', on: { click: function () { pick = {}; filter = ''; home(true, true); } } });
    var ids = Object.keys(pick), n = ids.length;
    var ask = el('div', { class: 'ask2', hidden: '' }, [el('p', { text: n + '枚を取り消して良いですか？' }), el('div', { class: 'progbtn' }, [
      el('button', { type: 'button', class: 'soft', text: 'いいえ', on: { click: function () { ask.hidden = true; go.hidden = false; } } }),
      el('button', { type: 'button', text: 'はい', on: { click: function () {
        var keep = ids.map(find).filter(Boolean);
        keep.forEach(function (it) { put(Object.assign({}, it, { state: 'cancel' })); });
        pick = null; home(true, true);
        api('xCancel', { ids: ids }, '', true).then(function (r) { (r.items || []).forEach(put); redraw(); sync(); }, function (e) {
          if (e.message === 'sess') return;
          keep.forEach(put); work.note = '取り消せませんでした。' + (e.shown || '') + '　お手数ですが、もう一度お願いします。'; redraw();
        });
      } } })])]);
    var go = el('button', { type: 'button', text: n ? n + '枚を取り消す' : '取り消すレシートを押してください', disabled: n ? null : '', on: { click: function () { go.hidden = true; ask.hidden = false; } } });
    return el('div', { class: 'bulkbar' }, [go, ask, el('button', { type: 'button', class: 'soft', text: 'やめる', on: { click: function () { pick = null; home(true, true); } } })]);
  }
  function inSum(it) { return it.state !== 'cancel' && it.amount != null && !(it.state === 'done' && (data.off || []).indexOf(it.account) >= 0); }
  function monthName(ym) { return Number(ym.slice(0, 4)) + '年' + Number(ym.slice(5)) + '月'; }
  function deadline(ym) { return new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5)) + 1, 0)).toISOString().slice(0, 10); }   // 取引の月の翌月末日
  function fill(text, map) { return String(text || '').replace(/\{(月|日)\}/g, function (m, k) { return map[k] || ''; }); }
  function home(keep, stay) {   // keep：いまの一覧のまま描き直す（取りに行かない）。stay：画面の位置を動かさない
    ((keep && data) ? Promise.resolve(data) : api('xList', { year: year })).then(function (r) {
      data = r; year = r.year;
      var tx = r.texts || {};
      document.getElementById('who').textContent = r.name + ' 様';
      var live = r.items.filter(function (i) { return i.state !== 'cancel'; }), ym = r.today.slice(0, 7);
      var thisMonth = live.filter(function (i) { return i.date.slice(0, 7) === ym; });
      var count = { wait: 0, ask: 0, read: 0, done: 0, cancel: 0 };
      r.items.forEach(function (i) { count[bucket(i)]++; });
      // 月次の完了報告：まだ画面に出していない報告を、上に出す。出したことを、サーバーに残す
      var news = Object.keys(r.reports || {}).sort().filter(function (k) { var x = r.reports[k]; return !x.seenAt || x.seenAt < x.at; });
      var newsCards = news.map(function (k) {
        var key = k + r.reports[k].at;
        if (!seenSent[key]) { seenSent[key] = 1; api('xSeen', { ym: k }, '', true).catch(function () { delete seenSent[key]; }); }
        return el('div', { class: 'done report' }, [el('p', { text: fill((tx.done || {}).text, { '月': monthName(k) }), style: 'font-weight:700' }), el('p', { text: (tx.done || {}).sub || '' })]);
      });
      var shown = r.items.filter(function (i) { return filter ? bucket(i) === filter : i.state !== 'cancel'; });   // 第4.2版：取り消したものは、一覧に出さない（下の「取り消したもの」にたたむ）
      var gone = filter ? [] : r.items.filter(function (i) { return i.state === 'cancel'; });
      var months = {}, order = [];
      shown.forEach(function (i) { var k = i.date ? i.date.slice(0, 7) : (i.state === 'wait' ? 'w' : 'x'); if (!months[k]) { months[k] = []; order.push(k); } months[k].push(i); });
      order.sort(function (a, b) { return a === 'w' ? -1 : b === 'w' ? 1 : a === 'x' ? -1 : b === 'x' ? 1 : a < b ? 1 : -1; });
      var list = el('div', { id: 'list' }, order.reduce(function (kids, k) {
        var items = months[k], sum = items.filter(inSum).reduce(function (s, i) { return s + i.amount; }, 0), n = items.filter(function (i) { return i.state !== 'cancel'; }).length;
        kids.push(el('h2', { class: 'month' }, [document.createTextNode(k === 'w' ? '読み取り中' : k === 'x' ? '日付が読めなかったもの' : monthName(k)),
          el('span', { text: n + '枚' + (k === 'w' ? '' : '　' + yen(sum)) })]));
        if (k.length === 7) {
          var rep = (r.reports || {})[k], dl = deadline(k);
          if (rep) kids.push(el('p', { class: 'msub', text: (data.nocheck ? '処理が済みました（' : '確認が終わりました（') + day(rep.at) + '）。原本は、捨てずに保管してください。' }));
          else if (r.today <= dl) kids.push(el('p', { class: 'msub', text: fill(tx.deadline, { '月': Number(k.slice(5)) + '月', '日': day(dl) }) }));
        }
        return kids.concat(items.map(row));
      }, []));
      if (gone.length) list.appendChild(el('details', { class: 'gone' }, [el('summary', { text: '取り消したもの（' + gone.length + '枚）' })].concat(gone.map(row))));
      if (!shown.length && !gone.length) list.appendChild(el('p', { class: 'sub', text: r.items.length ? '表示するものがありません。' : 'まだ、レシートがありません。上の「レシートを撮る」から始めてください。' }));
      function tile(key, label, ic) {   // 第4版：説明の文は置かない。絵と言葉で分かるようにし、えらんでいる枠には「× 解除」を出す
        var on = filter === key;
        return el('button', { type: 'button', class: 'tile' + (on ? ' on' : '') + (filter && !on ? ' dim' : '') + (key === 'ask' && count.ask ? ' hot' : ''), 'aria-pressed': on ? 'true' : 'false', on: { click: function () { filter = on ? '' : key; home(true, true); } } },
          [icon(ic), el('b', { text: String(count[key]) }), el('span', { text: on ? '× 解除' : label })]);
      }
      var n = r.notice;
      var yearSel = el('select', { on: { change: function () { year = yearSel.value; thumbs = {}; filter = ''; home(); } } }, r.years.map(function (y) { return el('option', { value: y, text: y + '年のレシート' }); }));
      yearSel.value = r.year;
      show(newsCards.concat([
        el('div', { class: 'sum' }, [
          el('div', {}, [el('b', { text: thisMonth.length + '枚' }), el('span', { text: Number(ym.slice(5)) + '月のレシート' })]),
          el('div', {}, [el('b', { text: yen(thisMonth.filter(inSum).reduce(function (s, i) { return s + i.amount; }, 0)) || '0円' }), el('span', { text: Number(ym.slice(5)) + '月の合計' })])]),
        el('div', { class: 'tiles' }, r.nocheck ? [tile('wait', '読み取り中', 'wait'), tile('ask', '入力が必要', 'pen'), tile('read', '受付済み', 'ok')]
          : [tile('wait', '読み取り中', 'wait'), tile('ask', '入力が必要', 'pen'), tile('read', '確認中', 'eye'), tile('done', '確認済み', 'ok')]),
        card([tipsRow(r.tips), picker('レシートを撮る', 'big'), picker('写真をまとめて選ぶ', 'soft big', true)]),   // 第4.7版：並びは 状況 → 注意 → 撮る（大きいボタン2つ）
        el('p', { class: 'prog', id: 'prog', hidden: '' }),
        el('p', { class: 'prognote', id: 'prognote', hidden: '', text: '※取り込み中も別のレシートを撮れます' }),
        markCard(r.mark, r.guide, n),
        yearSel, bulkBar(), list]), stay);
      prog(); loadThumbs(); pump();
    }).catch(function (e) { if (e.message !== 'sess') show([card([el('p', { class: 'warn', text: e.shown || '開けませんでした。' }), el('button', { text: 'もう一度', on: { click: function () { home(); } } })])]); });
  }

  // ───── 1枚の画面（見る・読みまちがいを直す・お相手の名前を書く・取り消す） ─────
  function photo(id) {
    var im = el('img', { class: 'photo', alt: 'レシートの写真', on: { click: function () { im.classList.toggle('zoom'); } } });
    if (thumbs[id]) im.src = thumbs[id];
    api('xImage', { id: id }, '', true).then(function (r) { im.src = 'data:' + r.mime + ';base64,' + r.data; }).catch(function () {});
    return im;
  }
  function find(id) { return data.items.filter(function (x) { return x.id === id; })[0]; }
  function dateSel(value, max) {   // 第4.8版：日付は、年・月・日をそれぞれ選ぶ（スマホではドラムになる）。今日より先と、無い日は、えらべない
    var y1 = Number(max.slice(0, 4)), v = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
    function sel(unit, from, to, cur) {
      var s = el('select', { class: 'dsel', 'aria-label': unit }, [el('option', { value: '', text: unit })]);
      for (var i = from; from <= to ? i <= to : i >= to; i += from <= to ? 1 : -1) s.appendChild(el('option', { value: String(i), text: i + unit }));
      s.value = cur ? String(Number(cur)) : ''; return s;
    }
    var y0 = Math.min(y1 - 7, v ? Number(v.slice(0, 4)) : y1);
    var y = sel('年', y1, y0, v.slice(0, 4)), m = sel('月', 1, 12, v.slice(5, 7)), d = sel('日', 1, 31, v.slice(8, 10));
    function days() {   // その月に無い日は、えらべなくする
      var n = y.value && m.value ? new Date(Date.UTC(Number(y.value), Number(m.value), 0)).getUTCDate() : 31;
      Array.prototype.forEach.call(d.options, function (o) { if (o.value) o.disabled = Number(o.value) > n; });
      if (Number(d.value) > n) d.value = '';
    }
    y.addEventListener('change', days); m.addEventListener('change', days); days();
    var o = { box: el('div', { class: 'drow' }, [y, m, d]) };
    Object.defineProperty(o, 'value', { get: function () {
      if (!y.value || !m.value || !d.value) return '';
      var t = y.value + '-' + ('0' + m.value).slice(-2) + '-' + ('0' + d.value).slice(-2);
      return t > max ? '' : t;
    } });
    return o;
  }
  function fields(it, m) {
    var d = dateSel(it.date || '', data.today), p = el('input', { type: 'text', maxlength: '60', autocomplete: 'off' }), a = el('input', { type: 'text', inputmode: 'numeric', maxlength: '9', autocomplete: 'off' });
    var w = el('textarea', { maxlength: '100', rows: '2', class: 'who' });
    p.value = it.payee || ''; a.value = it.amount == null ? '' : String(it.amount); w.value = it.who || '';
    function mark(k) { return it.miss.indexOf(k) >= 0 ? '（読めませんでした）' : it.unsure.indexOf(k) >= 0 ? '（自信がありません。確かめてください）' : ''; }
    return { kids: [el('label', { text: '日付' + mark('date') }), d.box, el('label', { text: 'お店の名前' + mark('payee') }), p, el('label', { text: '金額（税込の合計）' + mark('amount') }), a,
                    el('label', { class: it.need ? 'asklabel' : null, text: it.need ? ((data.texts || {}).who || 'お相手のお名前と、目的を書いてください。') : 'メモ（お相手・目的など。書かなくても大丈夫です）' }), w],
      save: function (done) {
        var amount = a.value.replace(/[,，円\s]/g, '').replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 65248); });
        if (!d.value) { m.textContent = '日付を、年・月・日ともえらんでください（今日より先の日付は入れられません）。'; m.hidden = false; return; }
        if (!p.value.trim()) { m.textContent = 'お店の名前を入れてください。'; m.hidden = false; return; }
        if (!/^\d+$/.test(amount) || Number(amount) <= 0) { m.textContent = '金額を、数字で入れてください。'; m.hidden = false; return; }
        if (it.need && !w.value.trim()) { m.textContent = 'お相手のお名前と、目的を書いてください。'; m.hidden = false; return; }
        // 第4.3版：先に画面を直して、保存は裏で送る。保存できなかったときは、元に戻して知らせる
        var keep = it, next = Object.assign({}, it, { date: d.value, payee: p.value.trim(), amount: Number(amount), who: w.value, miss: [], unsure: [], need: false, fixed: true, state: it.state === 'fix' ? 'read' : it.state });
        put(next); done(next);
        api('xFix', { id: it.id, date: d.value, payee: p.value, amount: Number(amount), who: w.value }, '', true).then(function (r) {
          put(r.item); (r.dups || []).forEach(put); redraw();
        }).catch(function (e) {
          if (e.message === 'sess') return;
          put(keep); work.note = '保存できませんでした。' + (e.shown || '') + '　お手数ですが、もう一度お願いします。'; redraw();
        });
      } };
  }
  function cancelBtn(it, m, text) {
    // 第4.7版：まちがって押したときのために、いちど確かめる。「はい」のあとは、先に画面を直し、取り消しは裏で送る
    var ask = el('div', { class: 'ask2', hidden: '' }, [el('p', { text: '取り消して良いですか？' }),
      el('div', { class: 'progbtn' }, [
        el('button', { type: 'button', class: 'soft', text: 'いいえ', on: { click: function () { ask.hidden = true; btn.hidden = false; } } }),
        el('button', { type: 'button', text: 'はい', on: { click: function () {
          var keep = it; put(Object.assign({}, it, { state: 'cancel' })); home(true);
          api('xCancel', { id: it.id }, '', true).then(function (r) { put(r.item); redraw(); sync(); }, function (e) {
            if (e.message === 'sess') return;
            if (/見つかりません/.test(e.shown || '')) return home();   // 記録に無い1枚は、一覧を取り直す
            put(keep); work.note = '取り消せませんでした。' + (e.shown || '') + '　お手数ですが、もう一度お願いします。'; redraw();
          });
        } } })])]);
    var btn = el('button', { class: 'soft', text: text || '取り消す（撮りまちがい・同じものを2回撮った）', on: { click: function () { btn.hidden = true; ask.hidden = false; } } });
    return el('div', {}, [btn, ask]);
  }
  function sync() {   // 裏で一覧を取り直す（二重の印など、ほかの1枚に関わる所を合わせる）
    api('xList', { year: year }, '', true).then(function (r) { if (work.sending || work.reading) return; data = r; if (document.getElementById('list')) home(true, true); }).catch(function () { });
  }
  function backBtn() { return el('button', { class: 'soft back', text: '一覧へ戻る', on: { click: function () { home(true); } } }); }
  function detail(id) {
    var it = find(id), m = msgBox(), tx = data.texts || {};
    if (!it) return home();
    var kids = [photo(id), m];
    if (it.state === 'wait') kids.push(el('p', { text: '読み取り中です。少しお待ちください。' }), cancelBtn(it, m), backBtn());
    else if (it.state === 'cancel') kids.push(el('p', { class: 'sub', text: '取り消したレシートです（経費帳には入りません）。' }),
      it.byOffice ? el('p', { class: 'sub', text: '事務所が取り消しました' + (it.reason ? '（' + it.reason + '）' : '') + '。戻すときは、事務所へご連絡ください。' })
        : el('button', { text: '取り消しを戻す', on: { click: function () { api('xCancel', { id: id, on: false }, '戻しています').then(function (r) { put(r.item); home(true); sync(); }).catch(fail(m)); } } }), backBtn());
    else if (it.state === 'done') {
      var off = (data.off || []).indexOf(it.account) >= 0;
      kids.push(el('p', { class: 'big', text: it.payee }), el('p', { text: day(it.date) + '　' + yen(it.amount) }),
        it.who ? el('p', { class: 'sub', text: 'メモ：' + it.who }) : null,
        el('p', { class: 'done', text: off ? '担当者が確かめました。このレシートは、経費に入れていません。' : '担当者が確かめました。科目：' + it.account }),
        el('p', { class: 'sub', text: tx.after || '直したいとき・分からないときは、事務所へご連絡ください。' }), backBtn());
    } else if (it.closed) {   // 第5版：完了を報告した月の分は、直せない
      kids.push(el('p', { class: 'big', text: it.payee }), el('p', { text: day(it.date) + '　' + yen(it.amount) }),
        el('p', { class: 'done', text: '処理が済みました。' }),
        el('p', { class: 'sub', text: '直したいとき・分からないときは、事務所へご連絡ください。' }), backBtn());
    } else {
      var f = fields(it, m);
      if (it.dup.length) kids.push(el('p', { class: 'warn', text: '同じ日付・同じお店・同じ金額のレシートが、もう1枚あります。同じものを2回撮っていたら、片方を取り消してください。別の買い物なら、そのままで大丈夫です。' }));
      if (it.due) kids.push(el('p', { class: 'warn', text: fill(tx.due, { '日': day(it.due) }) }));
      kids.push(el('p', { class: 'sub', text: it.state === 'fix' ? '読めなかった所を入れてください。写真が読みにくいときは、取り消して、撮り直してください。' : '読み取りがまちがっていたら、直してください。合っていれば、何もしなくて大丈夫です。' }));
      kids = kids.concat(f.kids);
      kids.push(el('button', { text: 'この内容で保存する', on: { click: function () { f.save(function () { home(true); }); } } }), cancelBtn(it, m), backBtn());
    }
    show([card(kids)]);
  }
  // 1枚撮ったあと：読み取りの結果を見せる。合っていれば、次を撮る
  function checkScreen(it) {
    var m = msgBox();
    if (it.state === 'fix' || it.need) return detail(it.id);
    var f = null, box = el('div', {}, [el('p', { class: 'big', text: it.payee }), el('p', { class: 'big', text: day(it.date) + '　' + yen(it.amount) })]);
    var fixBtn = el('button', { class: 'soft', text: 'ちがう所を直す', on: { click: function () {
      f = fields(it, m); box.textContent = ''; f.kids.forEach(function (k) { box.appendChild(k); });
      fixBtn.hidden = true; okBtn.textContent = 'この内容で保存する';
    } } });
    var okBtn = el('button', { text: '合っている（一覧へ）', on: { click: function () { f ? f.save(function () { home(true); }) : home(true); } } });
    show([card([el('h1', { text: '読み取りました。合っていますか' }), photo(it.id), m,
      it.dup.length ? el('p', { class: 'warn', text: '同じ内容のレシートが、もう1枚あります。2回撮っていたら、下の「取り消す」を押してください。' }) : null,
      it.unsure.length ? el('p', { class: 'warn', text: '読み取りに自信がない所があります。写真と見くらべてください。' }) : null,
      box, okBtn, fixBtn, cancelBtn(it, m, '取り消す（撮り直す・2回撮った）')])]);
  }

  // 第4.1版：読み取り待ちが残っているあいだは、20秒ごとに一覧を取り直す（あとから読めた分を出す。休んでいた読み取りも再開する）
  setInterval(function () {
    if (!data || work.sending || work.reading || document.hidden) return;
    if (!data.items.some(function (i) { return i.state === 'wait'; })) return;
    api('xList', { year: year }, '', true).then(function (r) {
      if (work.sending || work.reading) return;
      data = r; work.rest = false; work.note = '';
      if (document.getElementById('list')) home(true, true);
      pump();
    }).catch(function () { });
  }, 20000);
  window.addEventListener('beforeunload', function (e) { if (work.sending) { e.preventDefault(); e.returnValue = ''; } });
  start();
})();
