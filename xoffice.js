// 経費アプリ 第5版（事務所の画面）。ログインは、質問アプリの事務所と同じ（パスワード＋認証アプリの6桁）。
// 文字はすべて textContent で入れる。
(function () {
  'use strict';
  var API = window.Q_API || '', sess = '', main = document.getElementById('main');
  var TAX = [['amount_10', '10%'], ['amount_8', '8%軽減'], ['amount_free', '不課税']];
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
  function show(kids, stay) {   // stay：いまの位置のまま描き直す（1枚確かめるたびに、画面が上へ飛ばないように）
    var y = window.scrollY || 0;
    main.textContent = ''; kids.forEach(function (c) { if (c) main.appendChild(c); });
    if (stay && window.scrollTo) window.scrollTo(0, y);
  }
  var pics = {};   // 小さい写真の控え（確かめるたびに、取り直さない）
  var tick = null;
  function busy(on) {
    var t = document.getElementById('busytext'), t0 = Date.now();
    document.getElementById('busy').hidden = !on;
    if (tick) { clearInterval(tick); tick = null; }
    t.textContent = on ? '処理しています' : '';
    if (on) tick = setInterval(function () { t.textContent = '処理しています（' + Math.round((Date.now() - t0) / 1000) + '秒）'; }, 1000);
  }
  function api(fn, args, quiet) {
    if (!quiet) busy(true);
    return fetch(API, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ fn: fn, args: args || {}, sess: sess }) })
      .then(function (r) { return r.json(); })
      .catch(function () { return { ok: false, err: '通信できませんでした。' }; })
      .then(function (r) {
        if (!quiet) busy(false);
        var ms = document.getElementById('ms'); if (ms && r.ms != null && !quiet) ms.textContent = 'サーバーの処理 ' + (r.ms / 1000).toFixed(1) + '秒（' + fn + '）';
        if (!r.ok && r.code === 'sess') { sess = ''; login(r.err); throw new Error('sess'); }
        if (!r.ok) throw new Error(r.err);
        return r.r;
      });
  }
  function tbl(cls, heads, rows) {   // rows：td の並び。スマホでは見出しを各マスの前に出す
    rows.forEach(function (tr) { [].forEach.call(tr.children, function (td, i) { if (heads[i]) td.setAttribute('data-h', heads[i]); }); });
    return el('table', { class: 'cards' + (cls ? ' ' + cls : '') }, [el('tr', {}, heads.map(function (h) { return el('th', { text: h }); }))].concat(rows));
  }
  function yen(n) { return n == null || n === '' ? '' : Number(n).toLocaleString('ja-JP') + '円'; }

  function login(note) {
    var pw = el('input', { type: 'password', autocomplete: 'off' }), totp = el('input', { type: 'text', inputmode: 'numeric', maxlength: '10', autocomplete: 'off' });
    var m = el('p', { class: 'warn', text: note || '', hidden: note ? null : '' });
    show([el('div', { class: 'card' }, [el('h1', { text: '事務所のログイン' }), m,
      el('label', { text: 'パスワード（質問アプリと同じ）' }), pw, el('label', { text: '認証アプリの6桁（またはバックアップコード）' }), totp,
      el('button', { text: 'ログイン', on: { click: function () {
        api('oLogin', { pw: pw.value, totp: totp.value }).then(function (r) { sess = r.sess; clients(); })
          .catch(function (e) { if (e.message !== 'sess') { m.textContent = e.message; m.hidden = false; } pw.value = ''; totp.value = ''; });
      } } })])]);
  }

  // 決まり：ボタンは、出たり消えたりさせない。いつも同じ場所に出し、何も無ければ「表示するものがありません」と知らせる
  function clients() {
    api('xoClients').then(function (r) {
      var nc = !!r.nocheck;
      var rows = r.clients.map(function (c) {
        var n = c.count || {}, todo = nc ? (n.fix || 0) : (n.read || 0) + (n.fix || 0);
        return el('tr', {}, [el('td', { text: c.name }),
          el('td', { text: String(todo), class: todo ? 'flag' : null }), el('td', { text: String((n.done || 0) + (nc ? (n.read || 0) : 0)) }),
          el('td', { text: String(n.wait || 0) }), el('td', { text: (n.last || '').slice(0, 10) }),
          el('td', {}, [el('button', { class: 'small', text: '開く', on: { click: function () { items(c.code, r.year); } } })])]);
      });
      show([el('div', { class: 'card' }, [el('h1', { text: 'スマホで撮ったレシート' }),
        el('p', { class: 'sub', text: nc ? '科目と消費税は、AI補助簿と検算で決めます。ここでは、届いた写真と読み取りを見て、月の分がそろったら「完了を報告する」を押します。' : '科目と消費税を決めて「確かめた」を押すと、顧問先の経費帳に科目が出ます。月の分が全部済んだら「完了を報告する」を押します。' }),
        tbl('', nc ? ['顧問先', '入力待ち', '受付済み', '読み取り待ち', '最後に届いた日', ''] : ['顧問先', '確かめる前', '確かめた', '読み取り待ち', '最後に届いた日', ''], rows)])]);
    }).catch(function () {});
  }

  var bigs = {}, bigWait = {}, bigKeys = [];   // 大きい写真の控え（新しい20枚まで）
  function big(code, id) {
    var k = code + id;
    if (bigs[k]) return Promise.resolve(bigs[k]);
    if (!bigWait[k]) bigWait[k] = api('xoImage', { code: code, id: id }, true).then(function (r) {
      bigs[k] = 'data:' + r.mime + ';base64,' + r.data; bigKeys.push(k); delete bigWait[k];
      if (bigKeys.length > 20) delete bigs[bigKeys.shift()];
      return bigs[k];
    }, function (e) { delete bigWait[k]; throw e; });
    return bigWait[k];
  }
  function pop(code, id) {
    var k = code + id, im = el('img', { alt: '' }), note = el('p', { text: '押すと閉じます' });
    var box = el('div', { class: 'pop', on: { click: function () { box.remove(); } } }, [im, note]);
    if (bigs[k]) im.src = bigs[k];
    else {   // まず小さい写真を大きく出し、届いたら差し替える
      if (pics[k]) { im.src = pics[k]; im.className = 'soft'; }
      note.textContent = 'くっきりした写真を読み込んでいます…（押すと閉じます）';
      big(code, id).then(function (src) { im.src = src; im.className = ''; note.textContent = '押すと閉じます'; })
        .catch(function () { note.textContent = '大きい写真を読み込めませんでした（押すと閉じます）'; });
    }
    document.body.appendChild(box);
  }
  function csv(code, year, all, m) {
    api('xoRows', { code: code, year: year, all: all }).then(function (r) {
      if (!r.rows.length) { say(m, '表示するものがありません（' + (all ? 'レシートがありません' : '確かめたレシートがありません') + '）。', true); return; }
      var q = function (v) { v = String(v == null ? '' : v); return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
      var text = '﻿' + [r.heads].concat(r.rows).map(function (row) { return row.map(q).join(','); }).join('\r\n') + '\r\n';
      var a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/csv' })), download: '経費アプリ_' + r.name + '_' + r.year + (all ? '_確認前を含む' : '') + '.csv' });
      document.body.appendChild(a); a.click(); a.remove();
    }).catch(function (e) { if (e.message !== 'sess') say(m, e.message, true); });
  }
  function say(m, text, bad) { m.className = bad ? 'warn' : 'done'; m.textContent = text; m.hidden = false; }
  function md(s) { var x = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return x ? Number(x[2]) + '/' + Number(x[3]) : ''; }

  function items(code, year, onlyTodo, note, stay) {
    api('xoItems', { code: code, year: year }).then(function (r) {
      var todoN = r.items.filter(function (i) { return i.state === 'read' || i.state === 'fix'; }).length;
      var nc = !!r.nocheck;
      if (nc) todoN = r.items.filter(function (i) { return i.state === 'fix'; }).length;
      if (onlyTodo == null) onlyTodo = !nc && todoN > 0;
      var reload = function (n) { items(code, year, onlyTodo, n, true); };
      var shown = r.items.filter(function (i) { return onlyTodo ? (i.state === 'fix' || (!nc && i.state === 'read')) : true; });
      var m = el('p', { class: 'done', hidden: '' });
      if (note) say(m, note.text, note.bad);
      // 送る文面（LINE・メールに貼る）。アプリを開かない顧問先にも、完了と原本の案内が届くように
      var box = el('textarea', { rows: '7', readonly: '', class: 'sendtext', placeholder: 'ここに、送る文面が出ます。' });
      var code6 = el('input', { type: 'text', inputmode: 'numeric', maxlength: '10', autocomplete: 'off', class: 'w4', placeholder: '6桁（60分たったとき）' });
      function text(kind, ym) {
        api('xoText', { code: code, kind: kind, ym: ym, totp: code6.value }).then(function (x) {
          box.value = x.text; code6.value = '';
          var done = function () { say(m, '文面を写しました。LINE・メールに貼り付けて、送ってください。'); };
          try { navigator.clipboard.writeText(x.text).then(done, function () { say(m, '下の枠の文面を、コピーして送ってください。'); }); } catch (e) { say(m, '下の枠の文面を、コピーして送ってください。'); }
          box.scrollIntoView && box.scrollIntoView({ block: 'center' });
        }).catch(function (e) { if (e.message !== 'sess') say(m, e.message, true); });
      }
      var years = el('select', { class: 'w4', on: { change: function () { items(code, years.value); } } }, r.years.map(function (y) { return el('option', { value: y, text: y + '年のレシート' }); }));
      years.value = r.year;
      var monthRows = r.months.map(function (x) {
        var rep = x.report;
        return el('tr', {}, [el('td', { text: Number(x.ym.slice(5)) + '月' }), el('td', { text: md(x.deadline) }), el('td', { text: String(x.count) }),
          el('td', { text: String(x.todo), class: x.todo ? 'flag' : null }), el('td', { text: String(x.done) }), el('td', { text: String(x.late), class: x.late ? 'flag' : null }), el('td', { text: yen(x.total) }),
          el('td', { text: !rep ? 'まだ' : md(rep.at) + (rep.again ? '（そのあと追加あり。もう一度）' : ''), class: rep && rep.again ? 'flag' : null }),
          el('td', { text: !rep ? '' : rep.seenAt && rep.seenAt >= rep.at ? md(rep.seenAt) : 'まだ' }),
          el('td', {}, [
            el('button', { class: 'small', text: '完了を報告する', on: { click: function () { api('xoReport', { code: code, ym: x.ym }).then(function () { reload({ text: Number(x.ym.slice(5)) + '月分の完了を報告しました。顧問先の画面に、原本を捨てない案内が出ます。アプリを開かない方には、「完了の文面をコピー」で LINE・メールでも送ってください。' }); }).catch(function (e) { if (e.message !== 'sess') say(m, e.message, true); }); } } }),
            el('button', { class: 'small soft', text: '完了の文面をコピー', on: { click: function () { text('done', x.ym); } } })])]);
      });
      var need = [];
      shown.forEach(function (it) { if (it.small && !pics[code + it.id]) need.push(it.id); });
      show([el('button', { class: 'small soft', text: '顧問先の一覧へ', on: { click: clients } }),
        el('div', { class: 'card' }, [el('h1', { text: r.name + '（' + r.entity + '）' }), m,
          r.entityKnown ? null : el('p', { class: 'warn', text: '個人／法人の区分が、まだ決まっていません（個人として扱っています）。ReceiptScan の顧問先の名前の横で、区分を決めてください。私用の科目と、相手の名前を聞く決まりが変わります。' }),
          r.waits ? el('p', { class: 'warn', text: '読み取り待ちが ' + r.waits + '枚 あります。済むまで、完了の報告はできません（鍵・通信・時間のトリガーを確かめてください）。' }) : null,
          r.undated ? el('p', { class: 'warn', text: '日付が入っていないレシートが ' + r.undated + '枚 あります（どの月にも入っていません）。顧問先の入力を待つか、ここで日付を入れて確かめてください。' }) : null,
          el('div', { class: 'f' }, [years,
            el('button', { class: 'small soft', text: onlyTodo ? '全部を見る' : nc ? '入力待ちだけを見る' : '確かめる前だけを見る', on: { click: function () { items(code, year, !onlyTodo); } } }),
            el('button', { class: 'small', text: nc ? 'CSVを出す（受付済み）' : 'CSVを出す（確かめたもの）', on: { click: function () { csv(code, year, false, m); } } }),
            el('button', { class: 'small soft', text: nc ? 'CSVを出す（入力待ちも含む）' : 'CSVを出す（確かめる前も含む）', on: { click: function () { csv(code, year, true, m); } } })]),
          el('h2', { class: 'sec', text: '月別の集計と、完了の報告（金額は税込）' }),
          tbl('mon', ['月', '提出期限', '枚数', nc ? '入力待ち' : '確かめる前', nc ? '受付済み' : '確かめた', '期限後', '経費の合計', '完了の報告', '顧問先の画面に出た日', ''], monthRows),
          r.months.length ? null : el('p', { class: 'sub', text: '表示するものがありません。' }),
          el('h2', { class: 'sec', text: '顧問先へ送る文面（LINE・メールに貼る）' }),
          el('div', { class: 'f' }, [
            el('button', { class: 'small', text: '案内の文面をコピー（URLつき）', on: { click: function () { text('invite'); } } }), code6,
            el('button', { class: 'small soft', text: '入力のお願いの文面をコピー', on: { click: function () { text('ask'); } } })]),
          box,
          el('h2', { class: 'sec', text: 'レシート（' + (nc ? '入力待ち ' : '確かめる前 ') + todoN + '枚 ／ 全部 ' + r.items.length + '枚）' })].concat(
          shown.length ? shown.map(function (it) { return one(r, it, reload); }) : [el('p', { class: 'sub', text: '表示するものがありません。' })]))], stay);
      var early = shown.filter(function (i) { return i.state !== 'cancel'; }).slice(0, 8).map(function (i) { return i.id; });
      function ahead() {   // 大きい写真を、開く前に裏で取っておく（上から8枚）
        var id = early.shift();
        if (!id) return;
        big(code, id).then(ahead, function () {});
      }
      (function next() {   // 小さい写真を、順に取る
        var id = need.shift();
        if (!id) { ahead(); return; }
        api('xoImage', { code: code, id: id, small: true }, true).then(function (x) {
          pics[code + id] = 'data:' + x.mime + ';base64,' + x.data;
          var im = document.querySelector('img[data-id="' + id + '"]'); if (im) im.src = pics[code + id];
          next();
        }).catch(function () {});
      })();
    }).catch(function () {});
  }
  function qline(it, r) {   // 質問アプリでの様子
    var q = it.q, a = q && q.answer;
    if (!r.qapp) return '';
    if (!q) return it.need ? '質問アプリ：次に質問アプリの事務所の画面を開いたとき、質問に入ります' : '';
    var t = a ? [a.what, a.memo].filter(Boolean).join('／') || (a.delegated ? '任せたい' : 'お答えなし') : '';
    if (a) return '質問アプリ：顧問先の答え「' + t + '」' + (a.percent == null ? '' : '　事業 ' + a.percent + '％') + (q.final ? '' : '（まだ送信の前）');
    return q.status === 'sent' ? '質問アプリ：顧問先に聞いている（期限 ' + md(q.due) + '）' : q.status === 'skip' ? '質問アプリ：聞かないことにした' : '質問アプリ：質問の候補（まだ送っていない）';
  }
  function one(r, it, reload) {
    var read = it.read || {}, x = it.x || {}, m = el('p', { class: 'warn', hidden: '' });
    var pic = el('img', { class: 'pic', alt: '', 'data-id': it.id, on: { click: function () { pop(r.code, it.id); } } });
    if (pics[r.code + it.id]) pic.src = pics[r.code + it.id];
    var state = { wait: '読み取り待ち', fix: '顧問先の入力待ち（読めなかった）', read: r.nocheck ? '受付済み' : '確かめる前', done: '確かめた', cancel: '取り消し（' + (it.cancelBy || '顧問先') + '）' }[it.state];
    var info = ['受付 ' + it.at.slice(0, 16).replace('T', ' '), read.kind, read.content, read.invoice_no ? 'インボイス ' + read.invoice_no : 'インボイス番号なし',
      read.tax_basis ? '税の決め方：' + read.tax_basis + (read.tax_clear === false ? '（迷いあり）' : '') : '', read.persons ? read.persons + '名' : '', read.pay && read.pay !== '不明' ? read.pay : '', read.handwritten ? '手書き' : '', it.src === 'LINE' ? '公式LINEで届いた' : ''].filter(Boolean).join('　／　');
    var flags = [(it.dup || []).length ? '二重の疑い：' + it.dup.join('・') + ' と同じ日付・店・金額' : '',
      x.late ? '提出期限（取引の月の翌月末日）のあとに届いた' : '',
      read.memo ? '要確認：手書きメモ・出金伝票（領収書なし・インボイス登録なし）。経費にするか、消費税の扱いを確かめる' : '',
      x.card ? 'カード払いの表示あり（カードの明細と二重にならないように）' : '',
      it.ask && !it.need && !it.who ? '質問の候補：' + (it.ask === 'gift' ? '贈答品' : '飲食（1人あたり税込1万円を超える）') + '。相手の名前を聞くかどうかを決める' : '',
      it.need && !it.who && !r.qapp ? '顧問先に、相手の名前と目的を聞いている（期限 ' + md(x.due) + '）' : '',
      qline(it, r),
      x.overdue ? '回答の期限切れ：お答えがありません（経費に入れない処理ができます）' : '',
      it.lastErr ? '読み取りの失敗（' + (it.tries || 0) + '回目）：' + it.lastErr : '',
      read.note ? 'AIのメモ：' + read.note : '',
      (read.unsure || []).length ? 'AIが自信なし：' + read.unsure.join('・') : '', it.reason ? '取り消しの理由：' + it.reason : '']
      .concat((it.history || []).map(function (h) { return h.by + 'が直した（' + h.at.slice(5, 16).replace('T', ' ') + '）：' + Object.keys(h.after).map(function (k) { return (h.before[k] === '' ? '空' : h.before[k]) + ' → ' + h.after[k]; }).join('、'); })).filter(Boolean);
    var kids = [el('p', { class: 'xhead' }, [el('b', { text: it.id }), el('span', { class: 'st ' + it.state, text: state })]), el('p', { class: 'info', text: info })].concat(flags.map(function (t) { return el('p', { class: 'info flag', text: t }); }));
    var m0 = el('p', { class: 'warn', hidden: '' }), why = el('input', { class: 'w2', type: 'text', maxlength: '60', placeholder: '取り消す理由（例：レシートではない）' });
    function fail0(e) { if (e.message !== 'sess') { m0.textContent = e.message; m0.hidden = false; } }
    var cancelRow = it.state === 'cancel'
      ? [el('button', { class: 'small soft', text: '取り消しを戻す', on: { click: function () { api('xoCancel', { code: r.code, id: it.id, on: false }).then(function () { reload(); }).catch(fail0); } } })]
      : [why, el('button', { class: 'small soft', text: '取り消す（出力しない）', on: { click: function () { api('xoCancel', { code: r.code, id: it.id, reason: why.value }).then(function () { reload(); }).catch(fail0); } } })];
    if (it.state === 'wait' || it.state === 'cancel') return el('div', { class: 'xo' }, [pic, el('div', {}, kids.concat([m0, el('div', { class: 'f' }, cancelRow)]))]);
    if (r.nocheck && it.state !== 'done') {   // 第5版：担当者は確かめない。読み取りの中身を見るだけ（科目はAIの案。決めるのは検算）
      var sum = [it.date ? it.date.replace(/-/g, '/') : '日付なし', it.payee || '店名なし', it.amount == null ? '金額なし' : yen(it.amount), read.account ? '科目の案：' + read.account : '',
        TAX.map(function (t) { return read[t[0]] ? t[1] + ' ' + yen(read[t[0]]) : ''; }).filter(Boolean).join('・'), x.unreg ? 'インボイス未登録' + (x.unregNote ? '（' + x.unregNote + '）' : '') : '', it.who ? '顧問先のメモ：' + it.who : ''].filter(Boolean).join('　／　');
      kids.splice(1, 0, el('p', { class: 'xsum', text: sum }));
      var mq = el('p', { class: 'warn', hidden: '' });
      var askBtn = it.state === 'read' ? el('button', { class: 'small soft', text: it.need ? '質問アプリで聞く印を外す' : '質問アプリで聞く（印を付ける）', on: { click: function () { api('xoAsk', { code: r.code, id: it.id, on: !it.need }).then(function () { reload(); }).catch(function (e) { if (e.message !== 'sess') { mq.textContent = e.message; mq.hidden = false; } }); } } }) : null;
      return el('div', { class: 'xo' }, [pic, el('div', {}, kids.concat([mq, askBtn ? el('div', { class: 'f' }, [askBtn]) : null, m0, el('div', { class: 'f' }, cancelRow)]))]);
    }
    var d = el('input', { class: 'w1', type: 'date' }), p = el('input', { class: 'w2', type: 'text', maxlength: '60' }), a = el('input', { class: 'w3', type: 'text', inputmode: 'numeric' });
    d.value = it.date || ''; p.value = it.payee || ''; a.value = it.amount == null ? '' : it.amount;
    var acc = el('select', { class: 'w4' }, [el('option', { value: '', text: 'えらぶ' })].concat(r.accounts.map(function (n) { return el('option', { value: n, text: n }); })));
    acc.value = it.account || read.account || '';
    var src = it.tax || read, tax = TAX.map(function (t) { var i = el('input', { class: 'w3', type: 'text', inputmode: 'numeric' }); i.value = src[t[0]] || ''; return i; });
    a.addEventListener('input', function () {   // 区分が1つだけのときは、金額に合わせて動かす
      var used = tax.filter(function (i) { return i.value !== ''; });
      if (used.length === 1) used[0].value = a.value; else if (!used.length) tax[0].value = a.value;
    });
    var memo = el('input', { class: 'w2', type: 'text', maxlength: '100' }); memo.value = it.memo || '';
    var who = el('input', { class: 'w2', type: 'text', maxlength: '100' }); who.value = it.who || '';
    var unreg = el('input', { type: 'checkbox' }); unreg.checked = it.unregistered != null && it.state === 'done' ? !!it.unregistered : !!x.unreg;
    function cell(label, input) { return el('div', {}, [el('label', { text: label }), input]); }
    var locked = it.state === 'done';
    [d, p, a, acc, memo, who, unreg].concat(tax).forEach(function (i) { if (locked) i.setAttribute('disabled', ''); });
    function fail(e) { if (e.message !== 'sess') { m.textContent = e.message; m.hidden = false; } }
    kids.push(el('div', { class: 'f' }, [cell('日付', d), cell('取引相手', p), cell('金額（税込）', a), cell('科目' + (read.account && !it.account ? '（AIの案）' : ''), acc)]),
      el('div', { class: 'f' }, TAX.map(function (t, i) { return cell(t[1] + '（税込）', tax[i]); }).concat([
        el('label', { class: 'cb' }, [unreg, document.createTextNode('インボイス未登録' + (x.unregNote ? '（' + x.unregNote + '）' : ''))])])),
      el('div', { class: 'f' }, [cell('相手の名前・目的（顧問先のお答え）', who), cell('メモ（備考に出る）', memo)]), m);
    kids.push(el('div', { class: 'f' }, locked
      ? [el('button', { class: 'small soft', text: '確かめる前に戻す', on: { click: function () { api('xoUndo', { code: r.code, id: it.id }).then(function () { reload(); }).catch(fail); } } })]
      : [el('button', { class: 'small', text: '確かめた', on: { click: function () {
          var t = {}; TAX.forEach(function (k, i) { t[k[0]] = tax[i].value === '' ? null : Number(String(tax[i].value).replace(/,/g, '')); });
          api('xoConfirm', { code: r.code, id: it.id, date: d.value, payee: p.value, amount: Number(String(a.value).replace(/,/g, '')), account: acc.value, tax: t, memo: memo.value, who: who.value, unregistered: unreg.checked })
            .then(function () { reload(); }).catch(fail);
        } } }),
        el('button', { class: 'small soft', text: r.qapp ? (it.need ? '質問アプリで聞く印を外す' : '質問アプリで聞く（印を付ける）') : it.need ? '顧問先に聞くのをやめる' : '顧問先に聞く（相手の名前と目的）', on: { click: function () { api('xoAsk', { code: r.code, id: it.id, on: !it.need }).then(function () { reload(); }).catch(fail); } } })]));
    kids.push(m0, el('div', { class: 'f' }, cancelRow));
    return el('div', { class: 'xo' + (locked ? ' done' : '') }, [pic, el('div', {}, kids)]);
  }

  if (!API) show([el('div', { class: 'card' }, [el('p', { text: '準備中です（config.js に GAS のURLを入れてください）。' })])]);
  else login();
})();
