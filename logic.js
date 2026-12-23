/*
 * 出題・間隔反復・日数の計算（画面に関係しない部分）
 * ブラウザでは window.KanjiLogic、Node では require で使う。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KanjiLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 間違えた語の出し直し：1日後 → 3日後 → 7日後 → 14日後 → 30日後 → 卒業
  var INTERVALS = [1, 3, 7, 14, 30];
  // 初めて見て正解した語は、14日後に1回だけ確認する
  var CHECK_DAYS = 14;
  var SESSION_SIZE = 30;
  // 1回の配分：期限が来た復習 最大15、前に正解した語 5、残りを新しい語
  var MAX_REVIEW = 15;
  var KNOWN = 5;
  // 1日にできる回数。毎日の目標は1回で、2〜15回目はおまけ
  var MAX_GAMES = 15;
  var TYPE_READING = '読み';
  // 逆向き（ひらがなを見て漢字を選ぶ）。読みで正解できた語だけ、1回に最大5問
  var TYPE_REVERSE = '逆';
  var MAX_REVERSE = 5;
  var READ_MS = 1000; // これより速い正解は「読めた」に数えない
  // 「演出」が「静か」の語（物語の悲しい場面など）は、1回に最大5問。正解してもはでな演出をしない
  var MAX_QUIET = 5;
  // テスト文がある語で、テスト文を出す割合（のこりは例文・別の例文）
  var TEST_RATE = 0.5;
  // 読みの問題で、正解済みの語と2週間後の確認は、文を出さずに語だけで出す（文から当てられないようにする）。文は答えたあとに見せる
  var BARE_REASONS = ['正解済み', '確認'];
  // 早押しの回：1問の時間の真ん中が1秒未満の回。記録は残すが、覚えた度合い（間隔反復・やりなおし・逆向きにできる語）には数えない。画面には何も出さない
  var FAST_GAME_MS = 1000;
  // 1回30問の配分：単漢字 最大12、文に合う語 最大12、のこり（6問ほど）を熟語の読み・逆向き
  // 単漢字：字を1つだけ見て、意味がわかる読みを選ぶ。出すのは「宿題」の字（優先）と、その字を使った語を読みで正解したことがある字
  var TYPE_KANJI = '漢字';
  var MAX_KANJI = 12;
  // 宿題の字（出典「宿題」）は、ちがう日に3回正解するまで、毎回の単漢字のうち最大8問に入れる
  var FOCUS_DAYS = 3, MAX_FOCUS = 8;
  // 文に合う語：例文の語を空らんにして、同じ字を使う語の中から入る語を選ぶ。読みで正解したことがある語だけ
  var TYPE_FILL = '文';
  var MAX_FILL = 6;
  // 熟語の意味：語を見て、意味（問題タブのヒントの文）を4つから選ぶ。読みで正解したことがある語だけ。文に合う語の前の段階
  var TYPE_MEANING = '意味';
  var MAX_MEANING = 6;
  // 英語から選ぶ：英語の意味（問題タブの「英語」）を見て、日本語の語を4つから選ぶ。読みで正解したことがある語だけ（2026-12-23〜）
  // 英語で知っていることばに、日本語の熟語をつなぐ。1回に最大3問（読み・逆向きの6問から回す）。日記の語を先に出す
  // 選択肢の語にはふりがなを付けない（字を読んで意味とつなぐ）。英語の意味がかさなる語は誤答にしない
  var TYPE_ENGLISH = '英語';
  var MAX_ENGLISH = 3;
  var BLANK = '［　　］';
  // 1日に同じ語（字）を出すのは DAY_MAX 回まで（もう一度の問題もふくむ）。こえた語は翌日にまわす
  // （同じ問題が何度も来ると、読まずに押しやすくなるため。宿題の字もこの数まで）
  var DAY_MAX = 3;
  // 1日に出す新しい問題（その種類ではじめて出す語・字）は MAX_NEW_DAY 問まで。のこりは復習と正解済みの語で埋める
  // 種類ごとの内わけは1回の配分に合わせる（単漢字8・熟語の意味4・文に合う語4・熟語の読み4）。先に決める単漢字だけで使い切らないようにするため
  // 逆向きは、読みで正解した語を反対から聞くだけで正答率も高いので数えない
  // 宿題の字は、はじめてでも出す（数には入れる）。ほかに出せる問題がなくて30問にならないときだけ、熟語の読みの新しい語で埋める
  // 2026-12-23 から英語から選ぶ問題の3をたして23
  var MAX_NEW_DAY = 23;
  var NEW_SHARE = {};
  NEW_SHARE[TYPE_KANJI] = 8; NEW_SHARE[TYPE_MEANING] = 4; NEW_SHARE[TYPE_FILL] = 4; NEW_SHARE[TYPE_READING] = 4; NEW_SHARE[TYPE_ENGLISH] = 3;

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function localDate(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function addDays(dateStr, n) {
    var p = dateStr.split('-').map(Number);
    return localDate(new Date(p[0], p[1] - 1, p[2] + n));
  }

  function itemKey(word, reading) { return word + '|' + reading; }

  function shuffle(arr, rng) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* 早押しの回のセッションID。時間は「結果」タブと同じく0.1秒単位にまるめてから真ん中を出す（アプリとシートで判定をそろえる） */
  function fastSessions(log) {
    var by = {};
    log.forEach(function (r) {
      if (!r.sid || r.ms === undefined || r.ms === null || r.ms === '' || isNaN(Number(r.ms))) return;
      (by[r.sid] || (by[r.sid] = [])).push(Math.round(Number(r.ms) / 100));
    });
    var fast = {};
    Object.keys(by).forEach(function (sid) {
      var a = by[sid].sort(function (x, y) { return x - y; }), n = a.length, m = Math.floor(n / 2);
      var med = n % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
      if (med * 100 < FAST_GAME_MS) fast[sid] = true;
    });
    return fast;
  }

  /* 覚えた度合いに数える記録（早押しの回をのぞく） */
  function countedLog(log) {
    var fast = fastSessions(log);
    return log.filter(function (r) { return !(r.sid && fast[r.sid]); });
  }

  /* 今日、語（字）ごとに何回出したか（早押しの回もふくむ。もう一度の問題もふくむ） */
  function dayCounts(log, today) {
    var c = {};
    log.forEach(function (r) { if (r.date === today) c[r.word] = (c[r.word] || 0) + 1; });
    return c;
  }


  /* 今日はじめて出した問題の数（種類ごとに、その語・字をはじめて出した日が今日のもの）。{ 種類: 数 } */
  function newToday(log, today) {
    var first = {};
    log.forEach(function (r) {
      var t = r.type || TYPE_READING;
      if (!NEW_SHARE[t]) return;   // 逆向きは数えない
      var k = t + '|' + itemKey(r.word, r.reading);
      if (!first[k] || r.date < first[k]) first[k] = r.date;
    });
    var n = {};
    Object.keys(first).forEach(function (k) {
      if (first[k] !== today) return;
      var b = k.split('|')[0];
      n[b] = (n[b] || 0) + 1;
    });
    return n;
  }

  /* 今日の出題の上限。capped(語)：今日（作っている回の分もふくめて）もう DAY_MAX 回出した語。count(語)：作っている回に入れた
     can(種類)／use(種類)：今日あと新しい問題を出せるか／1つ使う */
  function dayLimits(log, today) {
    var cnt = dayCounts(log, today), used = newToday(log, today), left = {};
    Object.keys(NEW_SHARE).forEach(function (t) { left[t] = NEW_SHARE[t] - (used[t] || 0); });
    return {
      capped: function (word) { return (cnt[word] || 0) >= DAY_MAX; },
      count: function (word) { cnt[word] = (cnt[word] || 0) + 1; },
      left: function (type) { return Math.max(0, left[type]); },
      can: function (type) { return left[type] > 0; },
      use: function (type) { left[type]--; }
    };
  }
  var NO_LIMITS = {
    capped: function () { return false; }, count: function () {}, left: function () { return Infinity; },
    can: function () { return true; }, use: function () {}
  };

  /* 回答の記録から、語ごとの状態を作り直す。
   * status: learning（間違えて出し直し中） / check（初回正解、確認待ち） / done（卒業）
   * 期限より前に正解しても（正解済みの語として出たとき）、段階は進めない。
   */
  function buildState(log, type) {
    type = type || TYPE_READING;
    var sorted = log.slice().sort(function (a, b) {
      return a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0;
    });
    var st = {};
    sorted.forEach(function (r) {
      if ((r.type || TYPE_READING) !== type) return;
      var k = itemKey(r.word, r.reading);
      var s = st[k];
      if (!s) {
        s = st[k] = { key: k, status: 'new', step: -1, due: null, seen: 0,
          correct: 0, wrong: 0, last: null, lastCorrect: null };
      }
      var d = r.date;
      if (!r.correct) {
        s.status = 'learning';
        s.step = 0;
        s.due = addDays(d, INTERVALS[0]);
        s.wrong++;
      } else {
        s.correct++;
        if (s.status === 'new') {
          s.status = 'check';
          s.due = addDays(d, CHECK_DAYS);
        } else if (s.status === 'check') {
          if (d >= s.due) { s.status = 'done'; s.due = null; }
        } else if (s.status === 'learning') {
          if (d >= s.due) {
            s.step++;
            if (s.step >= INTERVALS.length) { s.status = 'done'; s.due = null; }
            else s.due = addDays(d, INTERVALS[s.step]);
          }
        }
      }
      s.seen++;
      s.last = d;
      s.lastCorrect = !!r.correct;
    });
    return st;
  }

  function groupQuestions(questions) {
    var groups = {};
    var order = [];
    questions.forEach(function (q) {
      if ((q.type || TYPE_READING) !== TYPE_READING) return;
      if (!q.word || !q.reading || !q.sentence || !q.wrongs || q.wrongs.length < 3) return;
      var k = itemKey(q.word, q.reading);
      if (!groups[k]) { groups[k] = []; order.push(k); }
      groups[k].push(q);
    });
    return { groups: groups, order: order };
  }

  function kanjiOf(word) {
    return (word.match(/[㐀-鿿豈-﫿々]/g) || []);
  }

  // 同じ字が続かないように並べ替える（できる範囲で）
  function spreadOut(list) {
    var a = list.slice();
    for (var i = 1; i < a.length; i++) {
      var prev = kanjiOf(a[i - 1].word);
      var share = kanjiOf(a[i].word).some(function (c) { return prev.indexOf(c) >= 0; });
      if (!share) continue;
      for (var j = i + 1; j < a.length; j++) {
        var cand = kanjiOf(a[j].word);
        if (!cand.some(function (c) { return prev.indexOf(c) >= 0; })) {
          var t = a[i]; a[i] = a[j]; a[j] = t;
          break;
        }
      }
    }
    return a;
  }

  // 単漢字の問題は、その字を使った語の問題より前に出す（語を先に見ると、字だけでも前後から当てられるため）
  function kanjiFirst(list) {
    var a = list.slice();
    for (var i = 0; i < a.length; i++) {
      if (a[i].type !== TYPE_KANJI) continue;
      for (var j = 0; j < i; j++) {
        var hit = a[j].type !== TYPE_KANJI && (a[j].word.indexOf(a[i].word) >= 0 ||
          ((a[j].type === TYPE_FILL || a[j].type === TYPE_ENGLISH) && a[j].choices.some(function (c) { return c.text.indexOf(a[i].word) >= 0; })));
        if (hit) {
          var it = a.splice(i, 1)[0];
          a.splice(j, 0, it);
          break;
        }
      }
    }
    return a;
  }

  /* まちがえた問題を、同じ回のあとでもう一度出す。items：のこりもふくめた問題、idx：次に出す問題の番号。
     3〜5問あとに入れて、かわりにいちばん後ろの問題（もう一度の問題でないもの）をぬく（30問のまま）。
     1回に5問まで。もう一度の問題をまちがえても、もう入れない。入れられないときは -1
     seenToday（あれば）：今日この語を出した回数（いま答えた問題もふくむ）。この回ののこりにある同じ語と合わせて
     1日 DAY_MAX 回になるときは入れない（翌日にまわす） */
  var MAX_AGAIN = 5;
  function againPos(items, idx, item, rng, seenToday) {
    if (item.again) return -1;
    if (items.filter(function (x) { return x.again; }).length >= MAX_AGAIN) return -1;
    if (seenToday !== undefined) {
      var later = items.slice(idx).filter(function (x) { return x.word === item.word; }).length;
      if (seenToday + later >= DAY_MAX) return -1;
    }
    var pos = idx + 3 + Math.floor((rng || Math.random)() * 3);
    if (pos > items.length - 1) pos = items.length - 1;
    if (pos < idx + 2) return -1;
    return pos;
  }

  // 例文と「別の例文1〜5」から1つ選ぶ。新しい語はいつもの例文
  function pickVariant(q, reason, rng, allowTest) {
    // 読みの問題の復習・2週間後の確認・正解済みの語では、学校のテストに近い文（テスト文）があれば、2回に1回それを出す。
    // いつも同じ文だと文ごとおぼえてしまうので、のこりの半分はほかの例文から選ぶ
    if (allowTest && q.test && (reason === '復習' || reason === '確認' || reason === '正解済み') && rng() < TEST_RATE) return { text: q.test, name: 'テスト文' };
    var variants = [{ text: q.sentence, name: '例文' }];
    for (var n = 1; n <= 5; n++) {
      var t = q['alt' + n] !== undefined ? q['alt' + n] : (n <= 2 ? (q.alts || [])[n - 1] : '');
      if (t) variants.push({ text: t, name: '別の例文' + n });
    }
    return reason === '新規' ? variants[0] : variants[Math.floor(rng() * variants.length)];
  }

  // 逆向きの1問：例文の［語］を［よみ］にかえて、漢字を4つから選ぶ
  function makeReverseItem(q, k, reason, rng) {
    var v = pickVariant(q, reason === '新規' ? '' : reason, rng);
    var text = String(v.text);
    text = text.indexOf('［' + q.word + '］') >= 0 ? text.replace('［' + q.word + '］', '［' + q.reading + '］')
      : text.replace(q.word, '［' + q.reading + '］');
    var choices = [{ text: q.word, correct: true, type: '' }];
    for (var i = 0; i < 3; i++) choices.push({ text: q.rwrongs[i], correct: false, type: '' });
    return {
      qid: q.id, key: k, word: q.word, reading: q.reading, type: TYPE_REVERSE,
      sentence: text, variant: v.name, choices: shuffle(choices, rng), hint: q.hint || '',
      source: q.source || '', reason: reason, grade: Number(q.grade) || 9, quiet: !!q.quiet, en: enOf([q])
    };
  }

  // 英語の意味（同じ語の行のどれかに入っていればそれを使う）
  function enOf(qs) {
    for (var i = 0; i < qs.length; i++) if (qs[i].en) return String(qs[i].en);
    return '';
  }

  function makeItem(k, reason, groups, rng) {
    var qs = groups[k];
    var q;
    if (reason === '新規') {
      q = qs.filter(function (x) { return x.source === '日記'; })[0] || qs[0];
    } else {
      q = qs[Math.floor(rng() * qs.length)];
    }
    // 新しい語はいつもの例文、復習では「別の例文」もまぜる（復習と確認でテスト文があればテスト文）。どれを出したかは記録に残す
    var v = pickVariant(q, reason, rng, true);
    var choices = [{ text: q.reading, correct: true, type: '' }];
    for (var i = 0; i < 3; i++) {
      choices.push({ text: q.wrongs[i], correct: false, type: (q.wrongTypes && q.wrongTypes[i]) || '' });
    }
    var bare = BARE_REASONS.indexOf(reason) >= 0;
    return {
      qid: q.id, key: k, word: q.word, reading: q.reading, type: TYPE_READING,
      sentence: v.text, variant: bare ? '語だけ' : v.name, bare: bare,
      choices: shuffle(choices, rng), hint: q.hint || '',
      source: q.source || '', reason: reason, grade: Number(q.grade) || 9,
      quiet: qs.some(function (x) { return !!x.quiet; }), en: enOf(qs)
    };
  }

  /* 単漢字の問題：字ごとの行（同じ字が2行あれば先の行） */
  function kanjiQuestions(questions) {
    var out = [], seen = {};
    questions.forEach(function (q) {
      if (q.type !== TYPE_KANJI || !q.word || !q.reading || !q.wrongs || q.wrongs.length < 3 || !q.wrongs.every(Boolean)) return;
      if (kanjiOf(q.word).length !== 1 || seen[q.word]) return;
      seen[q.word] = true;
      out.push(q);
    });
    return out;
  }

  // その字を使った語（読みの問題）を3つまで。答えの読みが入っている語（育→育てる）→ 読みで正解したことがある語 → 短い語 の順
  function wordsWith(c, ans, g, readOk) {
    var ks = g.order.filter(function (k) { return g.groups[k][0].word !== c && g.groups[k][0].word.indexOf(c) >= 0; });
    var base = String(ans).split('（')[0];
    var score = function (k) {
      var q = g.groups[k][0];
      return (q.reading.indexOf(base) >= 0 ? 4 : 0) + (readOk[k] ? 2 : 0) - q.word.length * 0.1;
    };
    ks.sort(function (a, b) { return score(b) - score(a); });
    return ks.slice(0, 3).map(function (k) { var q = g.groups[k][0]; return { word: q.word, reading: q.reading }; });
  }

  function makeKanjiItem(q, reason, rng, words) {
    var choices = [{ text: q.reading, correct: true, type: '' }];
    for (var i = 0; i < 3; i++) choices.push({ text: q.wrongs[i], correct: false, type: (q.wrongTypes && q.wrongTypes[i]) || '' });
    return {
      qid: q.id, key: itemKey(q.word, q.reading), word: q.word, reading: q.reading, type: TYPE_KANJI,
      sentence: '', variant: '字だけ', bare: false, choices: shuffle(choices, rng), hint: q.hint || '',
      source: q.source || '', reason: reason, grade: Number(q.grade) || 9, quiet: false, en: q.en ? String(q.en) : '',
      words: words || []
    };
  }

  /* 今日の単漢字（最大 MAX_KANJI 問）。今日まちがえた字 → 期限が来た字 → 2週間後の確認 → まだ出していない字（宿題の字が先） → 前に正解した字（古い順） */
  function pickKanji(questions, log, today, rng, g, readOk, lim) {
    lim = lim || NO_LIMITS;
    var kq = kanjiQuestions(questions).filter(function (q) { return !lim.capped(q.word); });
    if (!kq.length) return [];
    // 字ごとに、その字を使った語を読みで正解したことがあるか
    var okChar = {};
    Object.keys(readOk).forEach(function (k) { kanjiOf(k.split('|')[0]).forEach(function (c) { okChar[c] = true; }); });
    var st = buildState(log, TYPE_KANJI);
    // 字ごとの、正解した日の数と、今日正解したか
    var okDays = {}, okToday = {};
    log.forEach(function (r) {
      if (r.type !== TYPE_KANJI || !r.correct) return;
      var k = itemKey(r.word, r.reading);
      (okDays[k] = okDays[k] || {})[r.date] = true;
      if (r.date === today) okToday[k] = true;
    });
    // 宿題の字は、問題タブの「追加日」から数える（前から出していた字をあとで宿題にしたとき、前の正解は数えない）
    var nDays = function (k, from) {
      return okDays[k] ? Object.keys(okDays[k]).filter(function (d) { return !from || d >= from; }).length : 0;
    };
    var focus = [];
    kq.forEach(function (q, i) {
      var k = itemKey(q.word, q.reading);
      if (q.source === '宿題' && nDays(k, q.added) < FOCUS_DAYS) focus.push({ q: q, i: i });
    });
    focus = shuffle(focus, rng).sort(function (a, b) {
      var ka = itemKey(a.q.word, a.q.reading), kb = itemKey(b.q.word, b.q.reading);
      var la = st[ka] ? st[ka].last : '', lb = st[kb] ? st[kb].last : '';
      return ((okToday[ka] ? 1 : 0) - (okToday[kb] ? 1 : 0)) || (la < lb ? -1 : la > lb ? 1 : 0) || (nDays(ka, a.q.added) - nDays(kb, b.q.added));
    });
    var retry = [], due = [], check = [], fresh = [], known = [];
    kq.forEach(function (q, i) {
      var k = itemKey(q.word, q.reading), s = st[k];
      if (!s) {
        if (q.source === '宿題' || okChar[q.word]) fresh.push({ q: q, i: i, prio: q.source === '宿題' ? 0 : 1 });
        return;
      }
      if (s.status === 'learning' && s.last === today && !s.lastCorrect) retry.push(q);
      else if (s.status === 'learning' && s.due <= today) due.push(q);
      else if (s.status === 'check' && s.due <= today) check.push(q);
      else if (!(s.status === 'learning' && !s.lastCorrect) && s.last !== today) known.push(q);   // 今日正解した字は、同じ日にはもう出さない
    });
    var key = function (q) { return itemKey(q.word, q.reading); };
    due.sort(function (a, b) { return st[key(a)].due < st[key(b)].due ? -1 : st[key(a)].due > st[key(b)].due ? 1 : st[key(b)].wrong - st[key(a)].wrong; });
    check.sort(function (a, b) { return st[key(a)].due < st[key(b)].due ? -1 : 1; });
    fresh.sort(function (a, b) { return (a.prio - b.prio) || (a.i - b.i); });
    known = shuffle(known, rng).sort(function (a, b) { return st[key(a)].last < st[key(b)].last ? -1 : st[key(a)].last > st[key(b)].last ? 1 : 0; });
    var picks = [];
    var add = function (list, reason, cap) {
      list.forEach(function (q) {
        if (picks.length >= (cap || MAX_KANJI) || picks.some(function (p) { return p.q === q; })) return;
        if (reason === '新規') {
          if (q.source !== '宿題' && !lim.can(TYPE_KANJI)) return;   // 宿題の字は、はじめてでも出す
          lim.use(TYPE_KANJI);
        }
        picks.push({ q: q, reason: reason });
      });
    };
    add(retry, 'やりなおし');
    var nf = 0;
    focus.forEach(function (f) {
      if (nf >= MAX_FOCUS || picks.length >= MAX_KANJI || picks.some(function (p) { return p.q === f.q; })) return;
      // はじめて出す宿題の字も、新しい問題に数える（宿題の字は数をこえても出す）
      if (!st[itemKey(f.q.word, f.q.reading)]) lim.use(TYPE_KANJI);
      picks.push({ q: f.q, reason: '宿題' }); nf++;
    });
    add(due, '復習');
    add(check, '確認');
    add(fresh.map(function (f) { return f.q; }), '新規');
    add(known, '正解済み');
    picks.forEach(function (p) { lim.count(p.q.word); });
    return picks.map(function (p) { return makeKanjiItem(p.q, p.reason, rng, wordsWith(p.q.word, p.q.reading, g, readOk)); });
  }

  /* 文に合う語の1問。例文の［語］を空らんにする */
  function makeFillItem(k, reason, g, rng, wrongs) {
    var qs = g.groups[k];
    var q = qs[Math.floor(rng() * qs.length)];
    var v = pickVariant(q, reason === '新規' ? '' : reason, rng, true);
    var text = String(v.text);
    var full = text.indexOf('［' + q.word + '］') >= 0 ? text : text.replace(q.word, '［' + q.word + '］');
    if (full.indexOf('［' + q.word + '］') < 0) return null;
    var choices = [{ text: q.word, correct: true, type: '' }].concat(wrongs.map(function (w) { return { text: w, correct: false, type: '' }; }));
    return {
      qid: q.id, key: k, word: q.word, reading: q.reading, type: TYPE_FILL,
      sentence: full.replace('［' + q.word + '］', BLANK), full: full, variant: v.name, bare: false,
      choices: shuffle(choices, rng), hint: q.hint || '', source: q.source || '', reason: reason,
      grade: Number(q.grade) || 9, quiet: false, en: enOf(qs)
    };
  }

  // 文に合う語の誤答：同じ字を使うほかの語（読みがちがい、どちらかがもう一方をふくまない語）。足りなければ、ほかの語
  function fillWrongs(k, g, rng) {
    var w = g.groups[k][0].word, r = g.groups[k][0].reading, cs = kanjiOf(w);
    var ok = function (k2) {
      var q = g.groups[k2][0];
      return k2 !== k && q.word !== w && q.reading !== r && q.word.indexOf(w) < 0 && w.indexOf(q.word) < 0 &&
        kanjiOf(q.word).length > 0 && !g.groups[k2].some(function (x) { return !!x.quiet; });
    };
    // 文に入ってしまう誤答をさけるため、同じ字を使う語の中でも、形（送りがなのあるなし）がちがう語を先に使う。
    // 形も、その字の位置も、字数も同じ語（毎週と毎月など）は、どちらも文に入ることがあるので使わない
    var tail = function (x) { return /[ぁ-ん]$/.test(x) ? 1 : 0; };
    var score = function (x) {
      if (tail(x) !== tail(w)) return 2;
      var same = cs.some(function (c) { return x.indexOf(c) >= 0 && x.indexOf(c) === w.indexOf(c); });
      return same && x.length === w.length ? 0 : 1;
    };
    var same = shuffle(g.order.filter(function (k2) {
      return ok(k2) && kanjiOf(g.groups[k2][0].word).some(function (c) { return cs.indexOf(c) >= 0; }) && score(g.groups[k2][0].word) > 0;
    }), rng).sort(function (a, b) { return score(g.groups[b][0].word) - score(g.groups[a][0].word); });
    var out = [], seen = {};
    same.forEach(function (k2) { var t = g.groups[k2][0].word; if (out.length < 3 && !seen[t]) { seen[t] = true; out.push(t); } });
    var shared = out.length;
    if (out.length < 3) {
      shuffle(g.order.filter(ok), rng).forEach(function (k2) { var t = g.groups[k2][0].word; if (out.length < 3 && !seen[t]) { seen[t] = true; out.push(t); } });
    }
    if (out.length !== 3) return null;
    out.shared = shared;
    return out;
  }

  // 語のグループの意味（ヒントの文。最初にあるもの）
  function meaningOf(qs) {
    for (var i = 0; i < qs.length; i++) if (qs[i].hint && String(qs[i].hint).trim()) return String(qs[i].hint).trim();
    return '';
  }

  /* 熟語の意味の1問 */
  function makeMeaningItem(k, reason, g, rng, wrongs) {
    var qs = g.groups[k];
    var q = qs[Math.floor(rng() * qs.length)];
    var m = meaningOf(qs);
    var v = pickVariant(q, reason === '新規' ? '' : reason, rng, true);
    var text = String(v.text);
    var full = text.indexOf('［' + q.word + '］') >= 0 ? text : text.replace(q.word, '［' + q.word + '］');
    var choices = [{ text: m, correct: true, type: '' }].concat(wrongs.map(function (w) { return { text: w, correct: false, type: '' }; }));
    return {
      qid: q.id, key: k, word: q.word, reading: q.reading, type: TYPE_MEANING,
      sentence: '', full: full.indexOf('［' + q.word + '］') >= 0 ? full : '', meaning: m, variant: '語だけ', bare: false,
      choices: shuffle(choices, rng), hint: '', source: q.source || '', reason: reason,
      grade: Number(q.grade) || 9, quiet: false, en: enOf(qs)
    };
  }

  // 熟語の意味の誤答：ほかの語の意味。同じ字を使う語（放送局なら薬局）の意味を先に使う。どちらかがもう一方をふくむ語（体育と体育館）は使わない
  function meaningWrongs(k, g, rng) {
    var w = g.groups[k][0].word, m = meaningOf(g.groups[k]), cs = kanjiOf(w);
    if (!m) return null;
    var ok = function (k2) {
      var q = g.groups[k2][0], m2 = meaningOf(g.groups[k2]);
      return k2 !== k && m2 && m2 !== m && q.word !== w && q.word.indexOf(w) < 0 && w.indexOf(q.word) < 0 &&
        !g.groups[k2].some(function (x) { return !!x.quiet; });
    };
    var same = shuffle(g.order.filter(function (k2) {
      return ok(k2) && kanjiOf(g.groups[k2][0].word).some(function (c) { return cs.indexOf(c) >= 0; });
    }), rng);
    var out = [], seen = {};
    seen[m] = true;
    same.forEach(function (k2) { var t = meaningOf(g.groups[k2]); if (out.length < 3 && !seen[t]) { seen[t] = true; out.push(t); } });
    var shared = out.length;
    if (out.length < 3) {
      shuffle(g.order.filter(ok), rng).forEach(function (k2) { var t = meaningOf(g.groups[k2]); if (out.length < 3 && !seen[t]) { seen[t] = true; out.push(t); } });
    }
    if (out.length !== 3) return null;
    out.shared = shared;
    return out;
  }

  // 英語の意味の、くらべるための語（小文字。to や the などはのぞく）
  var EN_STOP = { to: 1, a: 1, an: 1, the: 1, of: 1, and: 1, or: 1, for: 1, 'in': 1, on: 1, at: 1, with: 1, by: 1, be: 1,
    is: 1, it: 1, one: 1, some: 1, something: 1, someone: 1, thing: 1, things: 1, way: 1, 'do': 1, up: 1, out: 1, off: 1 };
  function enTokens(en) {
    var out = {};
    String(en || '').toLowerCase().split(/[^a-z]+/).forEach(function (t) {
      if (!t || EN_STOP[t]) return;
      out[t.replace(/(ies)$/, 'y').replace(/(es|s)$/, '')] = true;
    });
    return out;
  }
  // 意味の近い英語（どちらを選んでも正解に見えるので、たがいの誤答にしない）
  var EN_SYN = [
    ['practice', 'practise', 'training', 'drill', 'rehearse', 'exercise'],
    ['go', 'depart', 'departure', 'leave'],
    ['feeling', 'mood', 'emotion'],
    ['beginning', 'begin', 'start', 'first'],
    ['end', 'last', 'finish'],
    ['eat', 'meal', 'food'],
    ['trip', 'travel', 'tour', 'journey'],
    ['see', 'look', 'watch', 'view'],
    ['place', 'spot', 'location', 'venue', 'site'],
    ['result', 'outcome', 'effect'],
    ['picture', 'photo', 'drawing', 'painting']
  ];
  var EN_SYN_ID = {};
  EN_SYN.forEach(function (grp, i) { grp.forEach(function (w) { Object.keys(enTokens(w)).forEach(function (t) { EN_SYN_ID[t] = i; }); }); });
  function enClose(a, b) {
    return a === b || (Math.min(a.length, b.length) >= 4 && (a.indexOf(b) === 0 || b.indexOf(a) === 0)) ||
      (EN_SYN_ID[a] !== undefined && EN_SYN_ID[a] === EN_SYN_ID[b]);
  }
  function enGroup(qs) {
    var out = {};
    qs.forEach(function (q) { var t = enTokens(q.en); Object.keys(t).forEach(function (x) { out[x] = true; }); });
    return out;
  }

  // 英語から選ぶ問題の誤答：ほかの語。同じ字を使う語（結果なら結論・効果）を先に使う。
  // 英語の意味がかさなる語（気持ちと気分など）と、どちらかがもう一方をふくむ語は使わない
  function englishWrongs(k, g, rng) {
    var w = g.groups[k][0].word, cs = kanjiOf(w), mine = enGroup(g.groups[k]);
    if (!Object.keys(mine).length) return null;
    var ok = function (k2) {
      var qs2 = g.groups[k2], w2 = qs2[0].word;
      if (k2 === k || w2 === w || w2.indexOf(w) >= 0 || w.indexOf(w2) >= 0 || !kanjiOf(w2).length) return false;
      if (qs2.some(function (x) { return !!x.quiet; })) return false;
      var t2 = Object.keys(enGroup(qs2));
      if (!t2.length) return false;
      // 同じ語、片方がもう片方の頭の部分（begin と beginning など、4字以上）、意味の近い語なら、意味がかさなるとみる
      return !t2.some(function (t) {
        return Object.keys(mine).some(function (m) { return enClose(t, m); });
      });
    };
    var same = shuffle(g.order.filter(function (k2) {
      return ok(k2) && kanjiOf(g.groups[k2][0].word).some(function (c) { return cs.indexOf(c) >= 0; });
    }), rng);
    var out = [], seen = {};
    seen[w] = true;
    same.forEach(function (k2) { var t = g.groups[k2][0].word; if (out.length < 3 && !seen[t]) { seen[t] = true; out.push(t); } });
    var shared = out.length;
    if (out.length < 3) {
      shuffle(g.order.filter(ok), rng).forEach(function (k2) { var t = g.groups[k2][0].word; if (out.length < 3 && !seen[t]) { seen[t] = true; out.push(t); } });
    }
    if (out.length !== 3) return null;
    out.shared = shared;
    return out;
  }

  /* 英語から選ぶ問題の1問。日記の行に英語があれば、その英語を出す（本人が日記で使った英語） */
  function makeEnglishItem(k, reason, g, rng, wrongs) {
    var qs = g.groups[k].filter(function (q) { return q.en; });
    if (!qs.length) return null;
    var diary = qs.filter(function (q) { return q.source === '日記'; });
    var q = diary.length ? diary[Math.floor(rng() * diary.length)] : qs[Math.floor(rng() * qs.length)];
    var v = pickVariant(q, reason === '新規' ? '' : reason, rng, true);
    var text = String(v.text);
    var full = text.indexOf('［' + q.word + '］') >= 0 ? text : text.replace(q.word, '［' + q.word + '］');
    var choices = [{ text: q.word, correct: true, type: '' }].concat(wrongs.map(function (w) { return { text: w, correct: false, type: '' }; }));
    return {
      qid: q.id, key: k, word: q.word, reading: q.reading, type: TYPE_ENGLISH,
      sentence: '', full: full.indexOf('［' + q.word + '］') >= 0 ? full : '', prompt: String(q.en), variant: '英語', bare: false,
      choices: shuffle(choices, rng), hint: '', source: q.source || '', reason: reason,
      grade: Number(q.grade) || 9, quiet: false, en: String(q.en)
    };
  }

  /* 今日の「文に合う語」（最大 MAX_FILL 問）。今日まちがえた語 → 期限が来た語 → 2週間後の確認 → まだ出していない語（今日の単漢字や宿題の字を使う語が先） → 前に正解した語（古い順） */
  function pickFill(log, today, rng, g, readOk, kanjiItems, max, kind, exclude, lim) {
    kind = kind || TYPE_FILL;
    exclude = exclude || {};
    lim = lim || NO_LIMITS;
    var wrongsFn = kind === TYPE_MEANING ? meaningWrongs : kind === TYPE_ENGLISH ? englishWrongs : fillWrongs;
    var makeFn = kind === TYPE_MEANING ? makeMeaningItem : kind === TYPE_ENGLISH ? makeEnglishItem : makeFillItem;
    var isDiary = function (k) { return g.groups[k].some(function (q) { return q.source === '日記'; }) ? 0 : 1; };
    var st = buildState(log, kind);
    var focus = {};
    kanjiItems.forEach(function (it) { focus[it.word] = true; });
    var retry = [], due = [], check = [], fresh = [], known = [];
    g.order.forEach(function (k, i) {
      if (exclude[k] || !readOk[k] || g.groups[k].some(function (x) { return !!x.quiet; }) || !kanjiOf(g.groups[k][0].word).length) return;
      if (lim.capped(g.groups[k][0].word)) return;
      if (kind === TYPE_ENGLISH && !enOf(g.groups[k])) return;
      var s = st[k];
      if (!s) {
        var f = kanjiOf(g.groups[k][0].word).some(function (c) { return focus[c]; }) ? 0 : 1;
        if (kind === TYPE_ENGLISH) f = isDiary(k) * 2 + f;   // 英語から選ぶ問題は、日記の語を先に
        fresh.push({ k: k, i: i, f: f });
        return;
      }
      if (s.status === 'learning' && s.last === today && !s.lastCorrect) retry.push(k);
      else if (s.status === 'learning' && s.due <= today) due.push(k);
      else if (s.status === 'check' && s.due <= today) check.push(k);
      else if (!(s.status === 'learning' && !s.lastCorrect) && s.last !== today) known.push(k);
    });
    due.sort(function (a, b) { return st[a].due < st[b].due ? -1 : st[a].due > st[b].due ? 1 : st[b].wrong - st[a].wrong; });
    check.sort(function (a, b) { return st[a].due < st[b].due ? -1 : 1; });
    fresh = shuffle(fresh, rng).sort(function (a, b) { return a.f - b.f; });
    known = shuffle(known, rng).sort(function (a, b) { return st[a].last < st[b].last ? -1 : st[a].last > st[b].last ? 1 : 0; });
    var out = [];
    var add = function (list, reason, needShared) {
      list.forEach(function (k) {
        if (out.length >= max || out.some(function (x) { return x.key === k; })) return;
        if (reason === '新規' && !lim.can(kind)) return;
        if (lim.capped(g.groups[k][0].word)) return;
        var wr = wrongsFn(k, g, rng);
        if (!wr || (needShared && !wr.shared)) return;
        var it = makeFn(k, reason, g, rng, wr);
        if (it) {
          out.push(it);
          lim.count(it.word);
          if (reason === '新規') lim.use(kind);
        }
      });
    };
    add(retry, 'やりなおし');
    add(due, '復習');
    add(check, '確認');
    // まだ出していない語は、同じ字を使うほかの語がある語を先に（同じ字の語の使い分けが、この問題のねらい）
    if (kind === TYPE_ENGLISH) {
      // 英語から選ぶ問題は、日記の語を先に（同じ字の語がなくても）
      var fd = fresh.filter(function (f) { return f.f < 2; }).map(function (f) { return f.k; });
      add(fd, '新規', true);
      add(fd, '新規');
    }
    add(fresh.map(function (f) { return f.k; }), '新規', true);
    add(fresh.map(function (f) { return f.k; }), '新規');
    add(known, '正解済み');
    return out;
  }

  /* 今日の30問を作る */
  function buildSession(questions, log, today, rng) {
    rng = rng || Math.random;
    // 今日の上限（同じ語は1日 DAY_MAX 回まで、新しい問題は1日 MAX_NEW_DAY 問まで）は、早押しの回もふくめた記録で数える
    var lim = dayLimits(log, today);
    log = countedLog(log);
    var g = groupQuestions(questions);
    var st = buildState(log);
    var rank = {};
    g.order.forEach(function (k, i) { rank[k] = i; });

    // retry：今日まちがえて、まだ今日のうちに正解していない語（2回目以降で先に出す）
    // checkDue：2週間後の確認の期限が来た語。苦手な語の復習の枠ではなく、正解済みの枠を先に使う
    // （復習の枠に入れると、苦手な語の復習でいつもうまって、確認に順番が回ってこないため）
    var retry = [], due = [], known = [], fresh = [], checkDue = [];
    g.order.forEach(function (k) {
      if (lim.capped(g.groups[k][0].word)) return;   // 今日もう DAY_MAX 回出した語は、翌日にまわす
      var s = st[k];
      if (!s) { fresh.push(k); return; }
      if (s.status === 'learning' && s.last === today && !s.lastCorrect) retry.push(k);
      else if (s.status === 'check' && s.due <= today) checkDue.push(k);
      else if (s.status === 'learning' && s.due <= today) due.push(k);
      else if (s.status === 'done' || s.status === 'check' ||
               (s.status === 'learning' && s.lastCorrect)) known.push(k);
    });

    due.sort(function (a, b) {
      var A = st[a], B = st[b];
      var pa = A.status === 'learning' ? 0 : 1, pb = B.status === 'learning' ? 0 : 1;
      if (pa !== pb) return pa - pb;
      if (A.due !== B.due) return A.due < B.due ? -1 : 1;
      return B.wrong - A.wrong;
    });
    retry.sort(function (a, b) { return (st[b].wrong - st[a].wrong) || (rank[a] - rank[b]); });
    fresh.sort(function (a, b) {
      var da = g.groups[a].some(function (q) { return q.source === '日記'; }) ? 0 : 1;
      var db = g.groups[b].some(function (q) { return q.source === '日記'; }) ? 0 : 1;
      return (da - db) || (rank[a] - rank[b]);
    });
    known = shuffle(known, rng).sort(function (a, b) {
      return st[a].last < st[b].last ? -1 : st[a].last > st[b].last ? 1 : 0;
    });
    checkDue = shuffle(checkDue, rng).sort(function (a, b) {
      return st[a].due < st[b].due ? -1 : st[a].due > st[b].due ? 1 : 0;
    });
    known = checkDue.concat(known);

    // 逆向きにできる語：読みで（1秒以上かけて）正解したことがあり、漢字の選択肢がそろっている語
    var readOk = {};
    log.forEach(function (r) {
      if ((r.type || TYPE_READING) === TYPE_READING && r.correct && (r.ms === undefined || Number(r.ms) >= READ_MS)) {
        readOk[itemKey(r.word, r.reading)] = true;
      }
    });
    // 単漢字を先に決めて、のこりを語の問題にする（語の問題の配分は、のこりの問題数に合わせて小さくする）
    var kanjiItems = pickKanji(questions, log, today, rng, g, readOk, lim);
    // 熟語の意味 → 文に合う語（同じ語は同じ回に1つの種類だけ）
    // 文に合う語・英語から選ぶ問題で今日まちがえた語は、その種類のやりなおしに回す（先に決める熟語の意味で使わない）
    var retryKeys = function (kind) {
      var rs = buildState(log, kind), o = {};
      Object.keys(rs).forEach(function (k) { var s = rs[k]; if (s.status === 'learning' && s.last === today && !s.lastCorrect) o[k] = true; });
      return o;
    };
    var fillRetry = retryKeys(TYPE_FILL), engRetry = retryKeys(TYPE_ENGLISH);
    var ex0 = {};
    Object.keys(fillRetry).concat(Object.keys(engRetry)).forEach(function (k) { ex0[k] = true; });
    var meaningItems = pickFill(log, today, rng, g, readOk, kanjiItems, MAX_MEANING, TYPE_MEANING, ex0, lim);
    var used0 = {};
    meaningItems.forEach(function (it) { used0[it.key] = true; });
    Object.keys(engRetry).forEach(function (k) { if (!fillRetry[k]) used0[k] = true; });
    var fillItems = pickFill(log, today, rng, g, readOk, kanjiItems, MAX_FILL, TYPE_FILL, used0, lim);
    Object.keys(engRetry).forEach(function (k) { if (!fillRetry[k]) delete used0[k]; });
    fillItems.forEach(function (it) { used0[it.key] = true; });
    // 英語から選ぶ（読み・逆向きの6問から回す。同じ語は同じ回に1つの種類だけ）
    var englishItems = pickFill(log, today, rng, g, readOk, kanjiItems, MAX_ENGLISH, TYPE_ENGLISH, used0, lim);
    fillItems = meaningItems.concat(fillItems, englishItems);
    var SIZE = SESSION_SIZE - kanjiItems.length - fillItems.length;
    var scale = function (n) { return Math.round(n * SIZE / SESSION_SIZE); };
    var revCand = g.order.filter(function (k) {
      return readOk[k] && !lim.capped(g.groups[k][0].word) &&
        g.groups[k].some(function (q) { return q.rwrongs && q.rwrongs.length >= 3 && q.rwrongs.every(Boolean); });
    });
    var nRev = Math.min(scale(MAX_REVERSE), revCand.length);

    var N = SIZE - nRev;
    due = retry.concat(due);
    // 「静か」の語は1回に MAX_QUIET 問まで。こえた分は次の回にまわす
    var isQuiet = function (k) { return g.groups[k].some(function (q) { return !!q.quiet; }); };
    var quietLeft = MAX_QUIET, taken = {};
    fillItems.forEach(function (it) { taken[it.key] = true; });   // 文に合う語で出す語は、読みや逆向きでは出さない
    var take = function (list, n) {
      var out = [];
      for (var i = 0; i < list.length && out.length < n; i++) {
        var k = list[i];
        if (taken[k] || lim.capped(g.groups[k][0].word)) continue;
        if (isQuiet(k)) { if (quietLeft <= 0) continue; quietLeft--; }
        taken[k] = true;
        lim.count(g.groups[k][0].word);
        out.push(k);
      }
      return out;
    };
    // 新しい語が出せるときは、1回に1問は新しい語の枠を空けておく（読みの枠が少ないときに、復習だけでうまらないように。
    // 新しい語を読みで正解しないと、意味・文・英語の問題にも出せないため）
    var canNew = lim.can(TYPE_READING) && fresh.some(function (k) { return !lim.capped(g.groups[k][0].word); }) ? 1 : 0;
    var rev = take(due, Math.min(scale(MAX_REVIEW), Math.max(0, N - canNew)));
    var kn = take(known, Math.min(scale(KNOWN), Math.max(0, N - canNew - rev.length)));
    var nw = take(fresh, Math.min(lim.left(TYPE_READING), Math.max(canNew, N - rev.length - kn.length)));
    nw.forEach(function () { lim.use(TYPE_READING); });
    // 新しい語が足りないときは、正解済みの残り → 復習の残り の順で埋める
    // （苦手な語の復習は MAX_REVIEW 問までにして、正解できる語を多くする。苦手な語ばかりの回にしない）
    kn = kn.concat(take(known, N - rev.length - kn.length - nw.length));
    rev = rev.concat(take(due, N - rev.length - kn.length - nw.length));

    var picks = [];
    rev.forEach(function (k) {
      picks.push({ k: k, reason: retry.indexOf(k) >= 0 ? 'やりなおし' : '復習' });
    });
    kn.forEach(function (k) {
      var s = st[k];
      picks.push({ k: k, reason: s.status === 'check' && s.due <= today ? '確認' : '正解済み' });
    });
    nw.forEach(function (k) { picks.push({ k: k, reason: '新規' }); });

    var items = picks.map(function (p) { return makeItem(p.k, p.reason, g.groups, rng); });

    // 逆向き：期限が来た語 → まだ逆向きで出していない語 → 前に正解した語（古い順）。読みで出す語とは重ねない
    if (nRev) {
      var used = {};
      picks.forEach(function (p) { used[p.k] = true; });
      var rst = buildState(log, TYPE_REVERSE);
      var rDue = [], rFresh = [], rKnown = [];
      revCand.forEach(function (k) {
        if (used[k] || taken[k]) return;
        if (isQuiet(k) && quietLeft <= 0) return;
        var s = rst[k];
        if (!s) rFresh.push(k);
        else if ((s.status === 'learning' || s.status === 'check') && s.due <= today) rDue.push(k);
        else if (!(s.status === 'learning' && !s.lastCorrect)) rKnown.push(k);
      });
      rKnown.sort(function (a, b) { return rst[a].last < rst[b].last ? -1 : rst[a].last > rst[b].last ? 1 : 0; });
      var rPick = [];
      rDue.concat(shuffle(rFresh, rng), rKnown).forEach(function (k) {
        if (rPick.length >= nRev || lim.capped(g.groups[k][0].word)) return;
        if (isQuiet(k)) { if (quietLeft <= 0) return; quietLeft--; }
        lim.count(g.groups[k][0].word);
        rPick.push(k);
      });
      rPick.forEach(function (k) {
        var s = rst[k];
        var reason = !s ? '新規' : (s.status === 'learning' || s.status === 'check') && s.due <= today ? '復習' : '正解済み';
        var qs = g.groups[k].filter(function (q) { return q.rwrongs && q.rwrongs.length >= 3 && q.rwrongs.every(Boolean); });
        items.push(makeReverseItem(qs[Math.floor(rng() * qs.length)], k, reason, rng));
      });
      // 逆向きの語が足りないときは、読みの問題で30問にする
      var extra = fresh.concat(due, known).filter(function (k) {
        return !used[k] && !taken[k] && rPick.indexOf(k) < 0;
      });
      while (items.length < SIZE && extra.length) {
        var k2 = extra.shift();
        if (taken[k2] || lim.capped(g.groups[k2][0].word)) continue;
        if (!st[k2] && !lim.can(TYPE_READING)) continue;
        if (isQuiet(k2)) { if (quietLeft <= 0) continue; quietLeft--; }
        if (!st[k2]) lim.use(TYPE_READING);
        lim.count(g.groups[k2][0].word);
        taken[k2] = true;
        items.push(makeItem(k2, st[k2] ? '正解済み' : '新規', g.groups, rng));
      }
    }
    // まだ30問にならないとき（今日の上限で出せる問題が少ないとき）：正解済み → 復習 → 新しい語（1日の新しい問題の数をこえても）の順で、熟語の読みで埋める
    if (items.length < SIZE) {
      items.forEach(function (it) { taken[it.key] = true; });
      var rest = known.concat(due, fresh);
      for (var r = 0; r < rest.length && items.length < SIZE; r++) {
        var k3 = rest[r];
        if (taken[k3] || lim.capped(g.groups[k3][0].word)) continue;
        if (isQuiet(k3)) { if (quietLeft <= 0) continue; quietLeft--; }
        lim.count(g.groups[k3][0].word);
        taken[k3] = true;
        var s3 = st[k3];
        var why = !s3 ? '新規' : retry.indexOf(k3) >= 0 ? 'やりなおし' : due.indexOf(k3) >= 0 ? '復習' :
          s3.status === 'check' && s3.due <= today ? '確認' : '正解済み';
        items.push(makeItem(k3, why, g.groups, rng));
      }
    }
    items = items.concat(kanjiItems, fillItems);
    // 1問目は、できるだけ前に正解した語にする（はじめに1つ決まると取りかかりやすい）
    // 正解済みの語がないとき（はじめの日など）は、いちばん学年の低い語にする
    var first = null;
    for (var i = 0; i < items.length; i++) {
      if (items[i].reason === '正解済み' && items[i].type === TYPE_READING) { first = items.splice(i, 1)[0]; break; }
    }
    if (!first && items.length) {
      var low = -1;
      items.forEach(function (it, j) {
        if (it.type === TYPE_READING && (low < 0 || it.grade < items[low].grade)) low = j;
      });
      if (low < 0) low = 0;
      first = items.splice(low, 1)[0];
    }
    items = kanjiFirst(spreadOut(shuffle(items, rng)));
    if (first) items.unshift(first);
    return items;
  }

  /* きろくの画面に出すもの（早押しの回は数えない。読みの問題だけ）
     - total：読めた語の数（1秒以上かけて正解したことがある語。「集計_日」の「読めた語」と同じ数え方）
     - days：やった日ごとの、その日までの読めた語の数（合計なので下がらない）。新しい日から最大 maxDays 日
     - first：はじめの日の終わりの数
     - wins：前にまちがえたことがあって、いちばん新しい答えが正解の語から、ランダムに3つ */
  function progress(questions, log, rng, maxDays) {
    rng = rng || Math.random;
    maxDays = maxDays || 7;
    var g = groupQuestions(questions);
    var recs = countedLog(log).filter(function (r) { return (r.type || TYPE_READING) === TYPE_READING; })
      .sort(function (a, b) { return a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0; });
    var read = {}, readN = 0, wrong = {}, lastOk = {}, days = [];
    recs.forEach(function (r) {
      var k = itemKey(r.word, r.reading);
      var slow = r.ms === undefined || r.ms === null || r.ms === '' || Math.round(Number(r.ms) / 100) * 100 >= READ_MS;
      if (r.correct && slow && !read[k] && g.groups[k]) { read[k] = true; readN++; }
      if (!r.correct) wrong[k] = (wrong[k] || 0) + 1;
      lastOk[k] = !!r.correct;
      var d = days[days.length - 1];
      if (d && d.date === r.date) d.count = readN;
      else days.push({ date: r.date, count: readN });
    });
    var pick = function (min) {
      return g.order.filter(function (k) { return (wrong[k] || 0) >= min && lastOk[k]; });
    };
    var cand = pick(2);
    if (cand.length < 3) cand = pick(1);
    var wins = shuffle(cand, rng).slice(0, 3).map(function (k) {
      var q = g.groups[k][0];
      return { word: q.word, reading: q.reading };
    });
    return {
      total: readN,
      first: days.length ? days[0].count : 0,
      days: days.slice(-maxDays),
      wins: wins
    };
  }

  /* 連続日数と合計日数（30問を最後までやった日を数える） */
  function dayStats(log, today) {
    var done = {};
    log.forEach(function (r) {
      if (r.qno && r.qtotal && Number(r.qno) === Number(r.qtotal)) done[r.date] = true;
    });
    var streak = 0;
    var d = done[today] ? today : addDays(today, -1);
    while (done[d]) { streak++; d = addDays(d, -1); }
    return { streak: streak, total: Object.keys(done).length, doneToday: !!done[today], days: done };
  }

  /* その日に最後までやった回数 */
  function gamesOn(log, date) {
    var sids = {};
    log.forEach(function (r) {
      if (r.date === date && r.qno && r.qtotal && Number(r.qno) === Number(r.qtotal)) sids[r.sid || r.id || r.ts] = true;
    });
    return Object.keys(sids).length;
  }

  function percent(c, t) { return t ? Math.round(c * 100 / t) : 0; }

  /* いちばん最近、最後までやった回（今の回はのぞく）。同じ問題の記録が2つあっても1つと数える */
  function lastSession(log, excludeSid) {
    var by = {};
    log.forEach(function (r) {
      if (!r.sid || r.sid === excludeSid) return;
      var s = by[r.sid] || (by[r.sid] = { sid: r.sid, q: {}, total: 0, done: false, ts: '', date: r.date });
      if (r.qno) s.q[r.qno] = !!r.correct;
      if (r.qno && r.qtotal && Number(r.qno) === Number(r.qtotal)) { s.done = true; s.total = Number(r.qtotal); }
      if (String(r.ts || '') > s.ts) { s.ts = String(r.ts || ''); s.date = r.date; }
    });
    var best = null;
    Object.keys(by).forEach(function (k) {
      var s = by[k];
      if (s.done && (!best || s.ts > best.ts)) best = s;
    });
    if (!best) return null;
    var c = 0;
    Object.keys(best.q).forEach(function (n) { if (best.q[n]) c++; });
    return { sid: best.sid, date: best.date, correct: c, total: best.total, pct: percent(c, best.total) };
  }

  /* おわりの演出の段階。完走のお祝い（base）は毎回。前回より正答率が上がったら up、全問正解は perfect */
  function finishTier(prev, correct, total) {
    var pct = percent(correct, total);
    var up = prev ? pct - prev.pct : null;
    var tier = total && correct === total ? 'perfect' : (prev && up > 0 ? 'up' : 'base');
    return { tier: tier, pct: pct, up: up };
  }

  /* 画面に出る字の数（空白、［ ］、ふりがなは数えない） */
  function sentenceLength(sentence) {
    return String(sentence).replace(/\{([^|}]+)\|[^}]+\}/g, '$1').replace(/[\s［］]/g, '').length;
  }

  /* 例文の表示用：［語］を目立たせ、{字|よみ} をふりがなにする */
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function sentenceHtml(sentence, word) {
    var s = String(sentence);
    if (s.indexOf('［') < 0 && word && s.indexOf(word) >= 0) {
      s = s.replace(word, '［' + word + '］');
    }
    var out = '';
    var re = /［([^］]+)］|\{([^|}]+)\|([^}]+)\}/g;
    var last = 0, m;
    while ((m = re.exec(s))) {
      out += escapeHtml(s.slice(last, m.index));
      if (m[1]) out += '<mark class="target">' + escapeHtml(m[1]) + '</mark>';
      else out += '<ruby>' + escapeHtml(m[2]) + '<rt>' + escapeHtml(m[3]) + '</rt></ruby>';
      last = re.lastIndex;
    }
    out += escapeHtml(s.slice(last));
    return out;
  }

  /* 答えたあとに見せる、字のパーツ。2年生までの字は出さない。1つの語で2字まで
     parts：{ 字: 'パーツ|名前,パーツ,…' }、g12：1・2年生の字 */
  function partsOf(word, parts, g12) {
    var out = [];
    kanjiOf(word).forEach(function (c) {
      if (out.length >= 2 || !parts || !parts[c] || (g12 && g12.indexOf(c) >= 0)) return;
      if (out.some(function (o) { return o.kanji === c; })) return;
      out.push({ kanji: c, parts: String(parts[c]).split(',').map(function (x) {
        var a = x.split('|'); return { part: a[0], name: a[1] || '' };
      }) });
    });
    return out;
  }

  return {
    partsOf: partsOf,
    INTERVALS: INTERVALS, CHECK_DAYS: CHECK_DAYS, SESSION_SIZE: SESSION_SIZE,
    TYPE_READING: TYPE_READING, TYPE_REVERSE: TYPE_REVERSE, TYPE_KANJI: TYPE_KANJI, MAX_KANJI: MAX_KANJI,
    TYPE_FILL: TYPE_FILL, MAX_FILL: MAX_FILL, TYPE_MEANING: TYPE_MEANING, MAX_MEANING: MAX_MEANING,
    TYPE_ENGLISH: TYPE_ENGLISH, MAX_ENGLISH: MAX_ENGLISH, enTokens: enTokens, BLANK: BLANK, againPos: againPos, MAX_REVERSE: MAX_REVERSE, MAX_QUIET: MAX_QUIET, BARE_REASONS: BARE_REASONS,
    MAX_REVIEW: MAX_REVIEW, KNOWN: KNOWN, MAX_GAMES: MAX_GAMES, gamesOn: gamesOn,
    DAY_MAX: DAY_MAX, MAX_NEW_DAY: MAX_NEW_DAY, dayCounts: dayCounts, newToday: newToday,
    FAST_GAME_MS: FAST_GAME_MS, fastSessions: fastSessions, countedLog: countedLog, progress: progress,
    localDate: localDate, addDays: addDays, itemKey: itemKey, kanjiOf: kanjiOf,
    buildState: buildState, buildSession: buildSession, dayStats: dayStats,
    percent: percent, lastSession: lastSession, finishTier: finishTier,
    sentenceHtml: sentenceHtml, sentenceLength: sentenceLength, escapeHtml: escapeHtml
  };
});
