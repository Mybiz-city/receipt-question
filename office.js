// 顧問先への質問アプリ 第1版（事務所の画面）。文字はすべて textContent で入れる。
// 第26版：作業日ごとに「お答えがないときの処理」と期限をセット → プレビュー → 送る。最後の知らせの文を一覧に出す
(function () {
  'use strict';
  var API = window.Q_API || '', sess = '', main = document.getElementById('main');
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
  function show(kids) { main.textContent = ''; kids.forEach(function (c) { if (c) main.appendChild(c); }); }
  var tick = null, lastList = null;   // lastList：顧問先の一覧の控え（「一覧へ戻る」をすぐ出すため）
  function busy(on) {   // 待つあいだ、経過の秒を出す（止まっているのか、動いているのかが分かるように）
    var t = document.getElementById('busytext'), t0 = Date.now();
    document.getElementById('busy').hidden = !on;
    if (tick) { clearInterval(tick); tick = null; }
    t.textContent = on ? '処理しています' : '';
    if (on) tick = setInterval(function () { t.textContent = '処理しています（' + Math.round((Date.now() - t0) / 1000) + '秒）'; }, 1000);
  }
  function api(fn, args) {
    busy(true);
    return fetch(API, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain' },
                        body: JSON.stringify({ fn: fn, args: args || {}, sess: sess }) })
      .then(function (r) { return r.json(); })
      .catch(function () { return { ok: false, err: '通信できませんでした。' }; })
      .then(function (r) {
        busy(false);
        var ms = document.getElementById('ms'); if (ms && r.ms != null) ms.textContent = 'サーバーの処理 ' + (r.ms / 1000).toFixed(1) + '秒（' + fn + '）';   // 速さの物差し
        if (!r.ok && r.code === 'sess') { sess = ''; login(r.err); throw new Error('sess'); }
        if (!r.ok) throw new Error(r.err);
        return r.r;
      });
  }
  function day(s) { return (s || '').slice(0, 10); }
  function ymd(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? m[1] + '年' + Number(m[2]) + '月' + Number(m[3]) + '日' : ''; }
  function jday(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? Number(m[2]) + '月' + Number(m[3]) + '日' : ''; }   // 顧問先の画面と同じ形

  function login(note) {
    var pw = el('input', { type: 'password', autocomplete: 'off' }), totp = el('input', { type: 'text', inputmode: 'numeric', maxlength: '10', autocomplete: 'off' });
    var m = el('p', { class: 'warn', text: note || '', hidden: note ? null : '' });
    show([el('div', { class: 'card' }, [el('h1', { text: '事務所のログイン' }), m,
      el('label', { text: 'パスワード' }), pw, el('label', { text: '認証アプリの6桁（またはバックアップコード）' }), totp,
      el('button', { text: 'ログイン', on: { click: function () {
        api('oLogin', { pw: pw.value, totp: totp.value }).then(function (r) { sess = r.sess; list(); })
          .catch(function (e) { if (e.message !== 'sess') { m.textContent = e.message; m.hidden = false; } pw.value = ''; totp.value = ''; });
      } } })])]);
  }

  function copy(text, btn, label) {   // 押したら、その場でコピーする。できたら、ボタンの字で知らせる
    var ok = function () { btn.textContent = 'コピーしました'; setTimeout(function () { btn.textContent = label; }, 2000); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, function () { btn.textContent = 'コピーできません。文を選んでコピーしてください'; });
    else { try { document.execCommand('copy'); ok(); } catch (e) { btn.textContent = 'コピーできません'; } }
  }
  function list(note, url, quick, message) {   // quick：控えからすぐ出す（押したあとの動きは、いつも読み直す）
    ((quick && lastList) ? Promise.resolve(lastList) : api('oClients').then(function (r) { lastList = r; return r; })).then(function (r) {
      var code6 = el('input', { type: 'text', inputmode: 'numeric', maxlength: '10', autocomplete: 'off', placeholder: 'いまの6桁' });
      var m = el('p', { class: note && note.bad ? 'warn' : 'done', text: note ? note.text : '', hidden: note ? null : '' });
      function act(fn, args, done) {
        return function () {
          if (r.needTotp && !code6.value) { m.className = 'warn'; m.textContent = '上の欄に、認証アプリのいまの6桁を入れてから押してください。'; m.hidden = false; return; }
          args.totp = code6.value;
          api(fn, args).then(done).catch(function (e) { if (e.message !== 'sess') { lastList = null; list({ text: e.message, bad: true }); } });
        };
      }
      var rows = r.clients.map(function (c) {
        var state = !c.issued ? 'URLなし' : c.forgot ? '番号の決め直しの依頼あり（' + c.forgot.slice(5, 16).replace('T', ' ') + '）' : c.stopped ? '停止中（番号ちがい10回）' : c.expires < r.today ? 'URLの期限切れ' : !c.hasPin ? '番号を決める前' : '利用中';
        var sends = (c.sends || []).filter(function (x) { return !x.settled; }).map(function (x) {
          return el('div', {}, [document.createTextNode(x.wd + '分　期限 ' + x.due + '　残り ' + x.left + '件'),
            x.lastText ? el('button', { class: 'small', text: '最後の知らせをコピー', on: { click: function (ev) { copy(x.lastText, ev.currentTarget, '最後の知らせをコピー'); } } }) : null]);
        });
        return el('tr', {}, [
          el('td', { text: c.name }), el('td', { text: state }), el('td', { text: c.expires }), el('td', {}, sends.length ? sends : [document.createTextNode('—')]),
          el('td', {}, [
            el('button', { class: 'small', text: c.issued ? 'URLを作り直す' : 'URLを作る', on: { click: act('oIssue', { code: c.code }, function (x) {
              list({ text: c.name + ' のURLを作りました（期限 ' + x.expires + '）。古いURLは使えなくなりました。' }, x.url, false, x.message); }) } }),
            c.issued ? el('button', { class: 'small soft', text: c.forgot ? '番号を消す（依頼に応える）' : '番号を消す', on: { click: act('oReset', { code: c.code }, function () {
              list({ text: c.name + ' の番号を消しました。次に開いたとき、ご本人が決め直します。' }); }) } }) : null,
            el('button', { class: 'small soft', text: '回答を見る', on: { click: function () { status(c.code); } } }),
            c.doneText ? el('button', { class: 'small soft', text: '完了の知らせをコピー', on: { click: function (ev) {   // 第24版：質問が無い月に、LINE などへ貼る文
              copy(c.doneText, ev.currentTarget, '完了の知らせをコピー');
              api('oCopied', { code: c.code }).catch(function () {}); } } }) : null])]);
      });
      var urlBox = null;
      if (url) {
        var u = el('input', { type: 'text', readonly: '' }); u.value = url;
        urlBox = el('div', { class: 'card' }, [el('h2', { text: '顧問先へ送るURL' }),
          el('p', { class: 'sub', text: 'このURLは、その顧問先のご本人にだけ送ってください。この画面を閉じると、もう表示できません（作り直しはできます）。' }), u,
          el('button', { class: 'small soft', text: 'URLだけコピー', on: { click: function (ev) { u.select(); copy(url, ev.currentTarget, 'URLだけコピー'); } } })]);
        if (message) {   // 第24版：そのまま貼って送れる文（文はサーバーから届く）
          var ta = el('textarea', { readonly: '', rows: '9' }); ta.value = message;
          urlBox.appendChild(el('h2', { text: 'メッセージ付きで送る' }));
          urlBox.appendChild(ta);
          urlBox.appendChild(el('button', { class: 'small', text: 'メッセージごとコピー', on: { click: function (ev) { ta.select(); copy(message, ev.currentTarget, 'メッセージごとコピー'); } } }));
        }
      }
      show([el('button', { class: 'small soft', text: 'スキャン用パソコンの登録', on: { click: function () { pcs(); } } }), m, urlBox, el('div', { class: 'card' }, [el('h1', { text: '顧問先の一覧' }),
        r.needTotp ? el('label', { text: '前に6桁を入れてから60分たちました。URLを作る・番号を消すときは、認証アプリのいまの6桁を入れてから押します' }) : el('p', { class: 'sub', text: '6桁は、ログインから60分は入れなくて大丈夫です。' }),
        r.needTotp ? code6 : null,
        el('table', {}, [el('tr', {}, ['顧問先', '状態', 'URLの期限', '答え待ちの質問', '操作'].map(function (h) { return el('th', { text: h }); }))].concat(rows))])]);
    }).catch(function () {});
  }

  // 第26.2版：スキャン用パソコンの登録（合言葉を作る・作りなおす・止める）。Apps Script を開かなくてよい
  function pcs(made, note) {   // made：作った直後の合言葉（この1回だけ出す）
    api('oPcs').then(function (r) {
      var code6 = el('input', { type: 'text', inputmode: 'numeric', maxlength: '10', autocomplete: 'off', placeholder: '認証アプリの6桁' });
      var name = el('input', { type: 'text', maxlength: '40', autocomplete: 'off', placeholder: '例：キンキ-01' });
      var m = el('p', { class: note && note.bad ? 'warn' : 'done', text: note ? note.text : '', hidden: note ? null : '' });
      function act(fn, args, done, ask) {
        return function () {
          if (r.needTotp && !code6.value) { m.className = 'warn'; m.textContent = '認証アプリのいまの6桁を入れてから押してください。'; m.hidden = false; return; }
          if (ask && !window.confirm(ask)) return;
          var send = typeof args === 'function' ? args() : args;
          if (!send) return;
          send.totp = code6.value;
          api(fn, send).then(done).catch(function (e) { if (e.message !== 'sess') pcs(null, { text: e.message, bad: true }); });
        };
      }
      var keyBox = null;
      if (made) {
        var k = el('input', { type: 'text', readonly: '' }); k.value = made.key;
        var u = el('input', { type: 'text', readonly: '' }); u.value = API;
        keyBox = el('div', { class: 'card' }, [el('h2', { text: '「' + made.name + '」の合言葉' }),
          el('p', { class: 'warn', text: 'この1回だけ出ます。この画面を閉じると、もう表示できません（作りなおしはできます）。' }), k,
          el('button', { class: 'small', text: '合言葉をコピー', on: { click: function (ev) { k.select(); copy(made.key, ev.currentTarget, '合言葉をコピー'); } } }),
          el('h3', { text: 'ウェブアプリURL・合言葉の貼り付け場所' }),
          el('p', { text: '初めて設定：setup_scan.bat' }),
          el('p', { text: '2回目以降：set_relay.bat' }),
          el('p', { class: 'sub', text: 'そのパソコンの setup フォルダの中にあります。開くと、URL、合言葉の順に聞かれます。' }),
          u,
          el('button', { class: 'small', text: 'URLをコピー', on: { click: function (ev) { u.select(); copy(API, ev.currentTarget, 'URLをコピー'); } } }),
          el('p', { class: 'sub', text: '※URLは上の「https://script.google.com/～/exec」を貼り付けてください（デプロイを管理にあるウェブアプリのURLと同じものです）。' }),
          el('p', { class: 'sub', text: '※合言葉はチャット・メール・LINEなどには貼らないで下さい。' })]);
      }
      var rows = r.pcs.map(function (p) {
        return el('tr', {}, [el('td', { text: p.name }), el('td', { text: p.off ? '停止（' + p.offAt + '）' : '使用中' }), el('td', { text: p.at }),
          el('td', { text: p.off ? '—' : p.used + '回' }), el('td', { text: p.id }),
          el('td', {}, p.off ? [] : [
            el('button', { class: 'small', text: '合言葉を作りなおす', on: { click: act('oPcRenew', { id: p.id }, function (x) { pcs(x, { text: '「' + p.name + '」の合言葉を作りなおしました。前の合言葉は使えなくなりました。' }); },
              '「' + p.name + '」の合言葉を作りなおします。\n前の合言葉は、すぐに使えなくなります。そのパソコンに、新しい合言葉を入れなおすまで、AIの読み取りが止まります。\n\n作りなおしますか？') } }),
            el('button', { class: 'small soft', text: '止める', on: { click: act('oPcOff', { id: p.id }, function () { pcs(null, { text: '「' + p.name + '」を止めました。' }); },
              '「' + p.name + '」を止めます。\nそのパソコンは、AIの読み取りと事務所への報告ができなくなります。\n\n止めますか？') } })])]);
      });
      show([el('button', { class: 'small soft', text: '顧問先の一覧へ戻る', on: { click: function () { list(null, null, true); } } }), m, keyBox,
        el('div', { class: 'card' }, [el('h1', { text: 'スキャン用パソコンの登録' }),
          el('p', { class: 'sub', text: 'レシートスキャンのアプリを入れたパソコン1台ごと' }),
          el('p', { class: 'sub', text: '→合言葉を1つ作り、ウェブアプリURL・合言葉をセットします。' }),
          el('p', { class: 'sub', text: '合言葉でできるのは、AIの読み取りと事務所への報告だけです（ドライブの中は見られません）。' }),
          r.needTotp ? el('label', { text: '前に6桁を入れてから60分たちました。登録・作りなおし・停止のときは、認証アプリのいまの6桁を入れてから押します' }) : el('p', { class: 'sub', text: '6桁は、ログインから60分は入れなくて大丈夫です。' }),
          r.needTotp ? code6 : null,
          el('h2', { text: '新しいパソコンを登録' }),
          el('label', { text: '呼び名（所属-連番。人の名前は入れません）' }), name,
          el('button', { class: 'small', text: '登録して合言葉を作る', on: { click: act('oPcNew', function () {
            if (!name.value.trim()) { m.className = 'warn'; m.textContent = '呼び名を入れてください（例：キンキ-01）。'; m.hidden = false; return null; }
            return { name: name.value }; }, function (x) { pcs(x, { text: '「' + x.name + '」を登録しました。' }); }) } }),
          el('h2', { text: '登録してあるパソコン　今月の上限 ' + r.cap + '回（全部あわせて）' }),
          rows.length ? el('table', {}, [el('tr', {}, ['呼び名', '状態', '作った日', '今月の読み取り', '番号', '操作'].map(function (h) { return el('th', { text: h }); }))].concat(rows))
            : el('p', { class: 'sub', text: 'まだ、登録がありません。' })])]);
    }).catch(function () {});
  }

  function status(code, sent, pre) {   // sent：送った直後の結果（送る文を上に出す）。pre：もう手元にある中身（取り直さない）
    (pre ? Promise.resolve(pre) : api('oStatus', { code: code })).then(function (r) {
      var code6 = el('input', { type: 'text', inputmode: 'numeric', maxlength: '10', autocomplete: 'off', placeholder: '認証アプリの6桁' });
      var m = el('p', { class: 'warn', hidden: '' }), need = !lastList || lastList.needTotp;
      function reopen(wd) {
        return el('button', { class: 'small soft', text: '直せる状態に戻す', on: { click: function () {
          if (need && !code6.value) { m.textContent = '認証アプリのいまの6桁を入れてから押してください。'; m.hidden = false; return; }
          api('oReopen', { code: code, wd: wd, totp: code6.value }).then(function () { status(code); })
            .catch(function (e) { if (e.message !== 'sess') { m.textContent = e.message; m.hidden = false; } });
        } } });
      }
      var kids = [el('button', { class: 'small soft', text: '一覧へ戻る', on: { click: function () { list(null, null, true); } } }), el('h1', { text: r.name }), m,
        need ? el('label', { text: 'ログインから60分たちました。質問を送る・送信済みを戻すときは、認証アプリのいまの6桁を入れてください' }) : null, need ? code6 : null];
      if (!r.works.length) kids.push(el('p', { class: 'sub', text: '領収書の質問は、まだありません（ReceiptScan で保留にして出力すると出ます）。' }));
      if (sent) {
        var sta = el('textarea', { readonly: '', rows: '8' }); sta.value = sent.message;
        kids.push(el('div', { class: 'card' }, [el('p', { class: 'done', text: '顧問先のページに出しました（' + sent.n + '件、期限 ' + jday(sent.due) + '）。顧問先への知らせは、まだ送っていません。下の文をコピーして、公式LINEで送ってください。' + (sent.registered ? '' : 'この顧問先は、まだURLを作っていません。一覧で「URLを作る」を押してください。') }),
          el('h2', { text: '顧問先へ送る知らせの文（公式LINEに貼って送ります）' }), sta,
          el('button', { class: 'small', text: '文をコピー', on: { click: function (ev) { sta.select(); copy(sent.message, ev.currentTarget, '文をコピー'); } } })]));
      }
      var cards = r.works.map(function (w) { return workCard(r, w, reopen); });
      cards.forEach(function (c) { kids.push(c); });
      var rt = r.ratio;
      if (rt && (rt.history || []).length > 1) kids.push(el('p', { class: 'warn', text: '割合の送り直しが ' + (rt.history.length - 1) + '回 あります。いつからの内容か：'
        + rt.history.map(function (h) { return h.from === 'start' ? '年度のはじめから' : h.from + ' から'; }).join(' → ') + '（下の表は最新の内容。前の内容は回答のファイルの history にあります）' }));
      Object.keys((rt && rt.groups) || {}).forEach(function (name) {   // 住宅ローン控除を受けている人：控除額の計算に響くので、担当者が必ず見る
        var g = rt.groups[name];
        if (g.loan !== 'はい') return;
        kids.push(el('p', { class: g.percent > 10 || g.basis !== '広さ（面積）' ? 'warn' : 'done',
          text: '住宅ローン控除あり：' + name + ' 事業 ' + g.percent + '％（決め方：' + g.basis + '）。'
            + (g.percent > 50 ? '50％を超えています。控除が受けられるか確認してください。' : g.percent > 10 ? '10％を超えています。控除額の計算を確認してください。' : '')
            + (g.basis !== '広さ（面積）' ? '控除の判定は床面積です。床面積での割合を確認してください。' : '') }));
      });
      kids.push(el('div', { class: 'card' }, [
        el('h2', { text: r.year + '年分　事業供用割合　' + (rt && rt.submitted ? '回答済み ' + day(rt.submitted) : rt ? '回答中' : '未回答') }),
        rt ? el('table', {}, [el('tr', {}, ['項目', '割合', '決め方', '個別に変えた理由'].map(function (h) { return el('th', { text: h }); }))]
          .concat(r.items.map(function (name) {
            var a = rt.rows[name];
            return el('tr', {}, [el('td', { text: name }), el('td', { text: a ? a.percent + '％' : '（まだ）' }), el('td', { text: a ? a.basis : '' }), el('td', { text: a ? a.memo : '' })]);
          }))) : null, rt && rt.submitted ? reopen('ratio') : null]));
      var open = cards.filter(function (c) { return !c.locked; });
      if (open.length) kids.push(sendBox(r, open, code, code6, need, m, !r.corp && !(rt && rt.submitted)));
      kids.push(el('p', { class: 'sub', text: '回答は、顧問先のフォルダの 出力／回答 に保存されています。' }));
      show(kids);
    }).catch(function () {});
  }

  // 第26版：作業日ごとのカード。お答えがないときの処理と期限をセットして、プレビューしてから送る
  function fbLabel(a) { return a.fb === '割合' ? '割合 ' + a.percent + '％' : a.fb; }
  // 割合のドラム：0〜100％を5％きざみで、上下に回してえらぶ（0％＝私用、100％＝全額を経費）
  function drum(val, corp, off) {
    var H = 30, vals = [], cur = Math.max(0, Math.min(100, Math.round((val == null ? 100 : val) / 5) * 5)), rows = [];
    for (var v = 0; v <= 100; v += 5) vals.push(v);
    var box = el('div', { class: 'drum' + (off ? ' off' : ''), tabindex: off ? '-1' : '0', role: 'listbox', 'aria-label': '事業の割合（5％きざみ）' });
    function mark() { rows.forEach(function (d, i) { d.className = vals[i] === cur ? 'on' : ''; }); }
    function go(v, smooth) { cur = Math.max(0, Math.min(100, v)); mark(); var top = (cur / 5) * H; if (box.scrollTo) box.scrollTo({ top: top, behavior: smooth ? 'smooth' : 'auto' }); else box.scrollTop = top; }
    box.appendChild(el('div', { class: 'pad' }));
    vals.forEach(function (v) {
      var d = el('div', { text: v + '％' + (v === 0 ? (corp ? '（役員の負担）' : '（私用）') : v === 100 ? '（全額を経費）' : '') });
      if (!off) d.addEventListener('click', function () { go(v, true); });
      rows.push(d); box.appendChild(d);
    });
    box.appendChild(el('div', { class: 'pad' }));
    var ready = false;
    box.addEventListener('scroll', function () { if (!ready) return; var v = Math.round(box.scrollTop / H) * 5; if (v !== cur && v >= 0 && v <= 100) { cur = v; mark(); } });
    if (!off) box.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowUp') { ev.preventDefault(); go(cur - 5); } else if (ev.key === 'ArrowDown') { ev.preventDefault(); go(cur + 5); }
    });
    mark();
    (function place(n) { if (box.isConnected && box.clientHeight) { box.scrollTop = (cur / 5) * H; setTimeout(function () { ready = true; }, 60); } else if (n < 200) setTimeout(function () { place(n + 1); }, 30); })(0);
    box.value = function () { return cur; };
    return box;
  }
  function fbToPct(it) { return it.fb === '私用' ? 0 : it.fb === '割合' ? (it.pct == null ? 50 : it.pct) : 100; }   // 「担当者がもう一度見る」は、リストをやめたので 100％ から
  function workCard(r, w, reopen) {   // 作業日ごとの表。送るボタンは、ページのいちばん下（事業供用割合の下）にまとめる
    var locked = !!w.submitted, sels = {};
    var rows = w.items.map(function (it) {
      var dr = drum(fbToPct(it), r.corp || w.corp, locked);
      var ask = el('input', { type: 'checkbox', 'aria-label': '顧問先へ質問' }); ask.checked = it.ask !== false; if (locked || w.status === 'sent') ask.disabled = true;
      sels[it.seq] = { dr: dr, ask: ask };
      var a = it.answer;
      return el('tr', { class: it.ng ? 'ng' : it.high ? 'hi' : '' }, [el('td', { class: 'nw ck' }, [ask]), el('td', { class: 'nw', text: String(it.seq) }),
        el('td', {}, [el('div', { class: 'nw', text: it.date ? it.date.replace(/-/g, '/') : '（日付なし）' }),
          el('div', {}, [it.payee, it.content, it.amount == null ? '' : Number(it.amount).toLocaleString('ja-JP') + '円'].filter(Boolean).map(function (t) { return el('span', { class: 'nw', text: t + '　' }); }))]),
        el('td', { class: 'ronten' }, it.high || it.ng ? [it.high ? el('div', {}, [el('span', { class: 'tag hi', text: '1万円超' })]) : null, it.ng ? el('div', {}, [el('span', { class: 'tag ng', text: 'プライベート確認' })]) : null] : [document.createTextNode('—')]),
        el('td', { class: 'nw', text: it.kind || '（分類なし）' }),
        el('td', { text: it.question }), el('td', {}, [dr]),
        el('td', { class: 'nw', text: !a ? '（まだ）' : a.delegated ? '任せたい（' + fbLabel(a) + '）' : a.auto ? '期限切れ（' + fbLabel(a) + '）' : (a.percent == null ? '' : a.percent + '％ ') + (a.skipped ? '（お答えなし）' : [a.what, a.memo].filter(Boolean).join(' ／ ')) })]);
    });
    var state = w.settled ? '期限切れで確定 ' + day(w.settled) : w.submitted ? '回答済み ' + day(w.submitted) : w.status === 'sent' ? '答え待ち（期限 ' + jday(w.limit) + '）' : '下書き（まだ送っていません）';
    var card = el('div', { class: 'card' }, [
      el('h2', { text: 'スキャン作業日：' + ymd(w.workdate) + '　' + state }),
      el('table', {}, [el('tr', {}, ['顧問先へ質問', '番号', 'レシート情報', '論点', '分類', '質問', '回答期限切れの処理（事業の割合）', 'お答え'].map(function (h) { return el('th', { text: h }); }))].concat(rows)),
      w.lastText && !locked ? el('div', {}, [el('p', { class: 'sub', text: '最後の知らせの文（期限の2日前に用意しました）' }),
        el('button', { class: 'small', text: '最後の知らせをコピー', on: { click: function (ev) { copy(w.lastText, ev.currentTarget, '最後の知らせをコピー'); } } })]) : null,
      w.submitted ? reopen(w.workdate) : null]);
    card.locked = locked; card.w = w;
    card.picked = function () {
      var items = {};
      Object.keys(sels).forEach(function (k) { var v = sels[k].dr.value(); items[k] = { fb: v === 0 ? '私用' : v === 100 ? '全額を経費' : '割合', pct: v === 0 || v === 100 ? null : v, ask: sels[k].ask.checked }; });
      return items;
    };
    return card;
  }
  function fbLabel(a) { return a.fb === '割合' ? '割合 ' + a.percent + '％' : a.fb; }
  // ページのいちばん下：期限と、保存・プレビュー・セットして送る（まだ確定していない作業日を、事業供用割合とあわせて1回で送る）
  function sendBox(r, cards, code, code6, need, m, ratioOpen) {
    var first = cards[0].w, out = el('div', {});
    var due = el('input', { type: 'text', inputmode: 'numeric', placeholder: '例：2026/09/17', maxlength: '10', class: 'due' }); due.value = (first.limit || r.due || '').replace(/-/g, '/');
    function dueIso() { var dm = /^(\d{4})[\/\-.年](\d{1,2})[\/\-.月](\d{1,2})日?$/.exec(due.value.trim()); return dm ? dm[1] + '-' + ('0' + dm[2]).slice(-2) + '-' + ('0' + dm[3]).slice(-2) : due.value.trim(); }
    function err(e) { if (e.message !== 'sess') { m.textContent = e.message; m.hidden = false; window.scrollTo(0, 0); } }
    function sets() { return cards.map(function (c) { return { wd: c.w.workdate, items: c.picked() }; }); }
    function old(e) { return e && e.message === 'この操作はできません。'; }   // 中継がまだ前の版のとき：前のやり方（1つずつ）で行う
    function save() {   // 保存して、表示の中身を返す（1回の通信）
      m.hidden = true;
      return api('oSetAll', { code: code, due: dueIso(), sets: sets() }).then(function (x) { return x.status; }, function (e) {
        if (!old(e)) throw e;
        return cards.reduce(function (p, c) { return p.then(function () { return api('oSet', { code: code, wd: c.w.workdate, due: dueIso(), items: c.picked() }); }); }, Promise.resolve())
          .then(function () { return api('oStatus', { code: code }); });
      });
    }
    function preview() {
      save().then(function (r2) {
        var wds = cards.map(function (c) { return c.w.workdate; }), shown = [];
        r2.works.forEach(function (w2) { if (wds.indexOf(w2.workdate) >= 0) w2.items.forEach(function (it) { if (it.ask !== false) shown.push([w2, it]); }); });
        out.textContent = '';
        if (!shown.length) { out.appendChild(el('p', { class: 'warn', text: '「顧問先へ質問」に印の付いたものがありません。' })); return; }
        out.appendChild(el('h2', { text: 'プレビュー（顧問先のスマホで見える形）　' + shown.length + '件' }));
        out.appendChild(el('div', { class: 'phone' }, shown.map(function (p) { return phoneCard(p[0], p[1], r2.corp || r.corp); })));
      }).catch(err);
    }
    function send() {
      if (need && !code6.value) { m.textContent = '送る前に、上の欄へ認証アプリのいまの6桁を入れてください。'; m.hidden = false; window.scrollTo(0, 0); return; }
      var wds = cards.map(function (c) { return c.w.workdate; });
      m.hidden = true;
      api('oSendAll', { code: code, wds: wds, due: dueIso(), totp: code6.value, sets: sets() }).then(function (x) { status(code, x, x.status); }, function (e) {
        if (!old(e)) throw e;
        return save().then(function () { return api('oSend', { code: code, wds: wds, due: dueIso(), totp: code6.value }); }).then(function (x) { status(code, x); });
      }).catch(err);
    }
    return el('div', { class: 'card sendbox' }, [
      el('h2', { text: '顧問先へ送る' }),
      el('p', { class: 'sub', text: '上の表で「顧問先へ質問」に印を付けたものを、まとめて1回で送ります。' + (ratioOpen ? '事業供用割合が未回答なので、送る文に「事業で使っている割合もお答え下さい」が入ります。' : '') }),
      el('label', { text: '回答の期限（年/月/日）' }), due,
      el('div', {}, [
        el('button', { class: 'small soft', text: '保存', on: { click: function () { save().then(function () { m.className = 'done'; m.textContent = '保存しました。'; m.hidden = false; setTimeout(function () { m.className = 'warn'; }, 0); }).catch(err); } } }),
        el('button', { class: 'small soft', text: 'プレビュー', on: { click: preview } }),
        el('button', { class: 'small', text: cards.some(function (c) { return c.w.status === 'sent'; }) ? '直した内容で送り直す' : 'セットして送る', on: { click: send } })]),
      out]);
  }
  // 任せたい・期限切れのときの内訳（事業経費とプライベートの金額）
  function fbSplit(it) {
    if (it.fbPct == null || it.amount == null || isNaN(Number(it.amount))) return null;
    var amt = Number(it.amount), biz = Math.round(amt * it.fbPct / 100), yen = function (n) { return n.toLocaleString('ja-JP') + '円'; };
    return el('div', { class: 'split' }, [
      el('span', { text: it.fbPct + '％' }), el('span', { class: 'yen', text: yen(biz) }), el('span', { text: '事業経費' }),
      el('span', { text: (100 - it.fbPct) + '％' }), el('span', { class: 'yen', text: yen(amt - biz) }), el('span', { text: 'プライベート' })]);
  }
  // 顧問先の1枚の画面と同じ並び（app.js の receipt と合わせる）
  function phoneCard(w2, it, corp) {
    return el('div', { class: 'card' }, [
      el('p', { class: 'rinfo', text: [jday(it.date), it.payee, it.content, it.amount == null ? '' : Number(it.amount).toLocaleString('ja-JP') + '円'].filter(Boolean).join('　') }),
      el('p', { class: 'q', text: it.question }),
      el('div', { class: 'mode' }, [el('span', { class: 'pick on', text: '自分で回答' }), el('span', { class: 'pick', text: '任せたい' })]),
      corp ? el('div', { class: 'ans' }, [el('p', { class: 'ansh' }, [el('span', { class: 'no', text: '1' }), document.createTextNode('お相手のお名前（会社名）と、目的')]), el('div', { class: 'fake', text: '（ここに書いてもらう）' })])
        : el('div', {}, [
          el('div', { class: 'ans' }, [el('p', { class: 'ansh' }, [el('span', { class: 'no', text: '1' }), document.createTextNode(it.choices.length ? 'あてはまるものを押してください' : 'お答えを書いてください')]),
            it.choices.length ? el('div', { class: 'choices' }, it.choices.concat(['その他']).map(function (n) { return el('span', { class: 'pick', text: n }); })) : el('div', { class: 'fake', text: '（ここに書いてもらう）' })]),
          el('div', { class: 'ans' }, [el('p', { class: 'ansh' }, [el('span', { class: 'no', text: '2' }), document.createTextNode('事業で使った割合　100％')]), el('div', { class: 'fakebar' })])]),
      it.ex && it.ex.length ? el('div', { class: 'ex' }, it.ex.map(function (x, k) {
        return el('div', {}, [el('span', { class: 'exh', text: 'よくある考え方 ' + (k ? 'B' : 'A') }), el('p', { text: x.case }), el('p', { class: 'exa', text: '→ ' + x.answer })]); })) : null,
      el('div', { class: 'fbbox' }, [el('p', { class: 'fbt', text: '任せたい・回答期限切れ（' + jday(w2.limit) + '）：' + it.fbText }), fbSplit(it)])]);
  }

  if (!API) show([el('div', { class: 'card' }, [el('p', { text: '準備中です（config.js に GAS のURLを入れてください）。' })])]);
  else login();
})();
