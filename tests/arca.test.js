'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const CODE_PATH = path.join(__dirname, '..', 'apps-script', 'Code.gs');
const RECEIPT_PATH = path.join(__dirname, '..', 'apps-script', 'Receipt.gs');
const CODE_SRC = fs.readFileSync(CODE_PATH, 'utf8');
const RECEIPT_SRC = fs.readFileSync(RECEIPT_PATH, 'utf8');

function colIndex(letters) {
  let n = 0;
  for (let i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64);
  return n;
}

function parseA1(a1) {
  const m = String(a1).match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+)?)?$/);
  if (!m) return { r1: 1, c1: 1, r2: 1, c2: 1 };
  const c1 = colIndex(m[1]), r1 = Number(m[2]);
  const c2 = m[3] ? colIndex(m[3]) : c1;
  const r2 = m[4] ? Number(m[4]) : (m[3] ? 1000 : r1);
  return { r1, c1, r2, c2 };
}

function createMockSheet(name) {
  const cells = {};
  const charts = [];
  let cfRules = [];
  let maxRows = 1000;
  function key(r, c) { return r + ',' + c; }
  function getVal(r, c) { return Object.prototype.hasOwnProperty.call(cells, key(r, c)) ? cells[key(r, c)] : ''; }
  function setVal(r, c, v) { cells[key(r, c)] = v; }
  function lastRow() {
    let mx = 0;
    for (const k of Object.keys(cells)) {
      if (cells[k] !== '' && cells[k] !== undefined && cells[k] !== null) {
        const r = Number(k.split(',')[0]);
        if (r > mx) mx = r;
      }
    }
    return mx;
  }
  function makeRange(r1, c1, rows, cols) {
    const api = {
      getValue() { return getVal(r1, c1); },
      getValues() {
        const out = [];
        for (let r = 0; r < rows; r++) {
          const row = [];
          for (let c = 0; c < cols; c++) row.push(getVal(r1 + r, c1 + c));
          out.push(row);
        }
        return out;
      },
      setValue(v) { setVal(r1, c1, v); return api; },
      setValues(vals) {
        for (let r = 0; r < vals.length; r++) {
          for (let c = 0; c < vals[r].length; c++) setVal(r1 + r, c1 + c, vals[r][c]);
        }
        return api;
      },
      clearContent() {
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) delete cells[key(r1 + r, c1 + c)];
        return api;
      },
      clearFormat() { return api; },
      breakApart() { return api; },
      merge() { return api; },
      setBackground() { return api; },
      setFontColor() { return api; },
      setFontSize() { return api; },
      setFontWeight() { return api; },
      setFontFamily() { return api; },
      setVerticalAlignment() { return api; },
      setNumberFormat() { return api; },
      setWrap() { return api; },
      build() { return {}; }
    };
    return api;
  }
  return {
    getName: () => name,
    getLastRow: lastRow,
    getMaxRows: () => maxRows,
    insertRowsAfter: (_after, n) => { maxRows += n; },
    getRange(a, b, c, d) {
      if (typeof a === 'string') {
        const p = parseA1(a);
        return makeRange(p.r1, p.c1, p.r2 - p.r1 + 1, p.c2 - p.c1 + 1);
      }
      return makeRange(a, b, c || 1, d || 1);
    },
    setHiddenGridlines() {},
    setTabColor() {},
    setColumnWidth() {},
    setColumnWidths() {},
    setRowHeight() {},
    setRowHeights() {},
    setFrozenRows() {},
    getConditionalFormatRules: () => cfRules,
    setConditionalFormatRules: (rules) => { cfRules = rules; },
    getCharts: () => charts.slice(),
    removeChart: (ch) => { const i = charts.indexOf(ch); if (i >= 0) charts.splice(i, 1); },
    insertChart: (ch) => { charts.push(ch); },
    newChart: () => {
      const builder = {
        setChartType: () => builder,
        addRange: () => builder,
        setPosition: () => builder,
        setOption: () => builder,
        build: () => ({})
      };
      return builder;
    }
  };
}

function createHarness(opts) {
  opts = opts || {};
  const sheets = {};
  const props = Object.assign({
    BOT_TOKEN: '123456:TEST_BOT_TOKEN_SECRET',
    WEBHOOK_SECRET: 'test-webhook-secret-xyz',
    ALLOWED_CHAT_ID: '1001',
    SPREADSHEET_ID: 'sheet-1',
    WEB_APP_URL: 'https://script.google.com/macros/s/TEST_DEPLOY/exec',
    MINIAPP_URL: 'https://seibinbin.github.io/arca/'
  }, opts.props || {});

  const sentMessages = [];
  const sentPhotos = [];
  const callbackAnswers = [];
  const editedMarkups = [];
  let msgSeq = 100;
  let nowDate = new Date(opts.now || '2026-10-28T05:00:00Z'); // 12:00 WIB

  const spreadsheet = {
    getSheetByName: (name) => sheets[name] || null,
    insertSheet: (name) => { sheets[name] = createMockSheet(name); return sheets[name]; }
  };

  function formatTz(date, _tz, fmt) {
    const d = new Date(date.getTime() + 7 * 3600 * 1000); // Asia/Jakarta UTC+7
    const Y = d.getUTCFullYear();
    const M = String(d.getUTCMonth() + 1).padStart(2, '0');
    const D = String(d.getUTCDate()).padStart(2, '0');
    const H = String(d.getUTCHours()).padStart(2, '0');
    const Min = String(d.getUTCMinutes()).padStart(2, '0');
    const S = String(d.getUTCSeconds()).padStart(2, '0');
    if (fmt === 'yyyy-MM-dd') return `${Y}-${M}-${D}`;
    if (fmt === 'yyyy-MM') return `${Y}-${M}`;
    if (fmt === 'yyyy-MM-dd HH:mm:ss') return `${Y}-${M}-${D} ${H}:${Min}:${S}`;
    if (fmt === 'yyyy-MM-dd HH:mm') return `${Y}-${M}-${D} ${H}:${Min}`;
    if (fmt === 'yyyy-MM-dd_HH-mm-ss') return `${Y}-${M}-${D}_${H}-${Min}-${S}`;
    if (fmt === 'yyyyMMddHHmmss') return `${Y}${M}${D}${H}${Min}${S}`;
    if (fmt === 'dd MMM yyyy HH:mm') return `${D} Oct ${Y} ${H}:${Min}`;
    return `${Y}-${M}-${D}`;
  }

  const sandbox = {
    console: { log: () => {}, warn: () => {}, error: () => {} },
    SpreadsheetApp: {
      openById: () => spreadsheet,
      flush: () => {},
      newConditionalFormatRule: () => {
        const b = {
          whenTextEqualTo: () => b,
          setBackground: () => b,
          setFontColor: () => b,
          setRanges: () => b,
          build: () => ({})
        };
        return b;
      }
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (Object.prototype.hasOwnProperty.call(props, k) ? props[k] : null),
        setProperty: (k, v) => { props[k] = String(v); },
        deleteProperty: (k) => { delete props[k]; },
        getProperties: () => Object.assign({}, props)
      })
    },
    LockService: {
      getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} })
    },
    Utilities: {
      formatDate: formatTz,
      getUuid: () => crypto.randomUUID(),
      base64Decode: (s) => Array.from(Buffer.from(String(s), 'base64')).map((b) => (b > 127 ? b - 256 : b)),
      newBlob: (data, contentType, name) => {
        const buf = Array.isArray(data)
          ? Buffer.from(data.map((b) => b & 255))
          : Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
        return {
          _buf: buf,
          getBytes: () => Array.from(buf).map((b) => (b > 127 ? b - 256 : b)),
          getContentType: () => contentType || 'application/octet-stream',
          getName: () => name || ''
        };
      },
      gzip: (blob) => {
        const out = zlib.gzipSync(blob._buf || Buffer.from(blob.getBytes().map((b) => b & 255)));
        return {
          _buf: out,
          getBytes: () => Array.from(out).map((b) => (b > 127 ? b - 256 : b)),
          getContentType: () => 'application/gzip'
        };
      },
      ungzip: (blob) => {
        const out = zlib.gunzipSync(blob._buf || Buffer.from(blob.getBytes().map((b) => b & 255)));
        return {
          _buf: out,
          getBytes: () => Array.from(out).map((b) => (b > 127 ? b - 256 : b)),
          getContentType: () => 'application/octet-stream'
        };
      },
      computeHmacSha256Signature: (dataBytes, keyBytes) => {
        const buf = crypto.createHmac('sha256', Buffer.from(keyBytes)).update(Buffer.from(dataBytes)).digest();
        return Array.from(buf).map((b) => (b > 127 ? b - 256 : b));
      }
    },
    UrlFetchApp: {
      fetch: (url, req) => {
        const method = url.split('/').pop();
        if (method === 'sendPhoto') {
          const messageId = ++msgSeq;
          const p = req.payload || {};
          const markup = typeof p.reply_markup === 'string' ? JSON.parse(p.reply_markup) : p.reply_markup;
          const rec = { message_id: messageId, chat_id: p.chat_id, caption: p.caption, text: p.caption, photo: p.photo, reply_markup: markup };
          sentPhotos.push(rec);
          sentMessages.push(rec);
          return { getContentText: () => JSON.stringify({ ok: true, result: { message_id: messageId } }), getResponseCode: () => 200 };
        }
        const body = JSON.parse(req.payload || '{}');
        if (method === 'sendMessage') {
          const messageId = ++msgSeq;
          sentMessages.push(Object.assign({}, body, { message_id: messageId }));
          return { getContentText: () => JSON.stringify({ ok: true, result: { message_id: messageId } }), getResponseCode: () => 200 };
        }
        if (method === 'answerCallbackQuery') callbackAnswers.push(body);
        else if (method === 'editMessageReplyMarkup') editedMarkups.push(body);
        return { getContentText: () => JSON.stringify({ ok: true, result: true }), getResponseCode: () => 200 };
      }
    },
    ContentService: {
      MimeType: { JSON: 'JSON' },
      createTextOutput: (txt) => ({ setMimeType: () => ({ content: txt }) })
    },
    HtmlService: {
      createHtmlOutput: (txt) => ({ html: txt })
    },
    Charts: { ChartType: { LINE: 'LINE', PIE: 'PIE' } },
    DriveApp: {
      getFileById: () => ({ makeCopy: (name) => ({ getName: () => name, getId: () => 'backup-1' }) })
    },
    ScriptApp: {
      getService: () => ({ getUrl: () => props.WEB_APP_URL }),
      getProjectTriggers: () => [],
      newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => {} }), everyDays: () => ({ atHour: () => ({ create: () => {} }) }), onWeekDay: () => ({ atHour: () => ({ create: () => {} }) }) }) })
    },
    GmailApp: {
      _labels: {},
      _threads: opts.gmailThreads || [],
      getUserLabelByName(name) { return this._labels[name] || null; },
      createLabel(name) { this._labels[name] = { name }; return this._labels[name]; },
      search() { return this._threads; }
    }
  };

  vm.createContext(sandbox);
  vm.runInContext(CODE_SRC, sandbox);
  vm.runInContext(RECEIPT_SRC, sandbox);
  sandbox.bfNow_ = () => new Date(nowDate.getTime());

  let updateSeq = 500000000;
  function sendText(text, customDate) {
    const id = ++updateSeq;
    const unix = Math.floor((customDate || nowDate).getTime() / 1000);
    sandbox.doPost({
      parameter: { access_key: props.WEBHOOK_SECRET },
      postData: {
        contents: JSON.stringify({
          update_id: id,
          message: { chat: { id: 1001, type: 'private' }, date: unix, text }
        })
      }
    });
    return sentMessages[sentMessages.length - 1];
  }

  function replyText(text, replyToMsgId, customDate) {
    const id = ++updateSeq;
    const unix = Math.floor((customDate || nowDate).getTime() / 1000);
    sandbox.doPost({
      parameter: { access_key: props.WEBHOOK_SECRET },
      postData: {
        contents: JSON.stringify({
          update_id: id,
          message: {
            chat: { id: 1001, type: 'private' },
            date: unix,
            text,
            reply_to_message: { message_id: replyToMsgId }
          }
        })
      }
    });
    return sentMessages[sentMessages.length - 1];
  }

  function clickCallback(data, msgDateSec) {
    const id = ++updateSeq;
    sandbox.doPost({
      parameter: { access_key: props.WEBHOOK_SECRET },
      postData: {
        contents: JSON.stringify({
          update_id: id,
          callback_query: {
            id: 'cb-' + id,
            from: { id: 1001 },
            data,
            message: { chat: { id: 1001, type: 'private' }, message_id: 99, date: msgDateSec || Math.floor(nowDate.getTime() / 1000), reply_markup: { inline_keyboard: [] } }
          }
        })
      }
    });
    return { answer: callbackAnswers[callbackAnswers.length - 1], message: sentMessages[sentMessages.length - 1] };
  }

  function signInitData(userId, authDateSec) {
    const fields = {
      auth_date: String(authDateSec !== undefined ? authDateSec : Math.floor(nowDate.getTime() / 1000)),
      user: JSON.stringify({ id: Number(userId || 1001), first_name: 'Seibaa' })
    };
    const check = Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join('\n');
    const secret = crypto.createHmac('sha256', 'WebAppData').update(props.BOT_TOKEN).digest();
    const hash = crypto.createHmac('sha256', secret).update(check).digest('hex');
    return `auth_date=${encodeURIComponent(fields.auth_date)}&user=${encodeURIComponent(fields.user)}&hash=${hash}`;
  }

  function callMini(body) {
    const res = sandbox.doPost({
      parameter: { api: 'miniapp' },
      postData: { contents: JSON.stringify(body) }
    });
    return JSON.parse(res.content);
  }

  return {
    ctx: sandbox, sheets, props, sentMessages, sentPhotos, callbackAnswers, editedMarkups,
    sendText, replyText, clickCallback, signInitData, callMini,
    setNow: (iso) => { nowDate = new Date(iso); }
  };
}

test('1. Backward-compatible sheet guards accept BINBIN FINANCE headers and migrate to ARCA', () => {
  const h = createHarness();
  const dash = h.sheets.Dashboard = createMockSheet('Dashboard');
  dash.getRange('A2').setValue('BINBIN FINANCE   /   PERSONAL OVERVIEW');
  const ana = h.sheets.Analytics = createMockSheet('Analytics');
  ana.getRange('A1').setValue('BINBIN FINANCE / ANALYTICS');
  const loans = h.sheets.Loans = createMockSheet('Loans');
  loans.getRange('A1').setValue('BINBIN FINANCE / LOANS');

  h.sendText('/saldoawal 1000000');
  assert.equal(dash.getRange('A2').getValue(), 'ARCA   /   PERSONAL OVERVIEW');
  assert.equal(ana.getRange('A1').getValue(), 'ARCA / ANALYTICS');
  assert.equal(loans.getRange('A1').getValue(), 'ARCA / LOANS');
  assert.equal(h.ctx.doGet().html, 'Arca aktif.');
});

test('2. bfIndex_ single-pass projections match balances, budget, carryover, closing sweep, and FIFO invest', () => {
  const h = createHarness({ now: '2026-09-01T05:00:00Z' });
  h.sendText('/saldoawal 1000000');
  h.sendText('gajian 2000000');
  h.sendText('2026-09-05 makan siang 200000');
  h.sendText('2026-09-06 game steam 500000'); // Wants plan 400k -> 100k deficit
  h.setNow('2026-10-28T05:00:00Z');
  h.sendText('2026-10-01 gajian 2000000');
  h.sendText('2026-10-10 invest 300000'); // covers Sep 200k + Oct 100k of 200k

  const rows = h.ctx.bfAll_();
  const idx = h.ctx.bfIndex_(rows);
  const octBudget = h.ctx.bfBudgetEff_(idx, '2026-10');
  assert.equal(octBudget.wantsCarryIn, 100000);
  assert.equal(octBudget.wantsCut, 100000);
  assert.equal(octBudget.wantsBudget, 300000);

  const sepClosing = h.ctx.bfClosing_(idx, '2026-09');
  // Sep Saving left = 1,000k + Needs left = 200k + Wants left = 0 -> sweep = 1,200k
  assert.equal(sepClosing.sweep, 1200000);
  assert.equal(sepClosing.savingLeft, 1000000);
  assert.equal(sepClosing.budgetPool, 200000);

  const iv = h.ctx.bfInvestPlan_(idx);
  assert.equal(iv.months['2026-09'].covered, 200000);
  assert.equal(iv.months['2026-09'].due, 0);
  assert.equal(iv.months['2026-10'].covered, 100000);
  assert.equal(iv.months['2026-10'].due, 100000);
  assert.equal(iv.due, 100000);
});

test('3. Parser handles expanded Indonesian keywords, bfLoanDate_ agt/ags/sept, hapus fund, and multi-line', () => {
  const h = createHarness();
  h.sendText('/saldoawal 2000000');
  h.sendText('gofood bakso 25k\nlaundry 30k\nbayar kos 500k');

  const tx = h.ctx.bfTx_(h.ctx.bfAll_()).filter((r) => r.kind === 'Expense');
  assert.equal(tx.length, 3);
  assert.equal(tx[0].subcategory, 'Food & Drink');
  assert.equal(tx[0].category, 'Wants');
  assert.equal(tx[1].subcategory, 'Personal');
  assert.equal(tx[1].category, 'Needs');
  assert.equal(tx[2].subcategory, 'Bills');
  assert.equal(tx[2].category, 'Needs');

  assert.equal(h.ctx.bfLoanDate_('15 agt 2027'), '2027-08-15');
  assert.equal(h.ctx.bfLoanDate_('20 ags 2027'), '2027-08-20');
  assert.equal(h.ctx.bfLoanDate_('10 sept 2027'), '2027-09-10');

  const parsedClose = h.ctx.bfParse_('hapus fund kursi');
  assert.equal(parsedClose.type, 'fundClose');
  assert.equal(parsedClose.name, 'kursi');
});

test('4. Edit, categorize, subcategory, and cancel by description (single & multi-match picker)', () => {
  const h = createHarness();
  h.sendText('/saldoawal 1000000');
  h.sendText('potong rambut 30k'); // single match, Uncategorized
  h.sendText('/needs potong rambut');
  let tx = h.ctx.bfEffective_(h.ctx.bfAll_()).filter((r) => r.desc === 'potong rambut')[0];
  assert.equal(tx.category, 'Needs');

  h.sendText('/edit potong rambut 35k wants');
  tx = h.ctx.bfEffective_(h.ctx.bfAll_()).filter((r) => r.desc === 'potong rambut')[0];
  assert.equal(tx.amount, 35000);
  assert.equal(tx.category, 'Wants');

  // Multiple matches: two 'kopi' transactions
  h.sendText('kopi 18k');
  h.sendText('kopi 22k');
  const reply = h.sendText('/edit kopi 25k');
  assert.ok(reply.reply_markup && reply.reply_markup.inline_keyboard.length === 3); // 2 options + Batal

  // Tap second option (the 18k one)
  const cbData = reply.reply_markup.inline_keyboard[1][0].callback_data;
  assert.ok(cbData.startsWith('p:'));
  h.clickCallback(cbData);

  const kopis = h.ctx.bfEffective_(h.ctx.bfAll_()).filter((r) => r.desc === 'kopi');
  assert.deepEqual(kopis.map((k) => k.amount).sort(), [22000, 25000]);

  // Subcategory by name on unique description
  h.sendText('baterai 15k');
  h.sendText('/sub baterai Shopping');
  const bat = h.ctx.bfEffective_(h.ctx.bfAll_()).filter((r) => r.desc === 'baterai')[0];
  assert.equal(bat.subcategory, 'Shopping');

  // Cancel by name
  h.sendText('/batal baterai');
  assert.equal(h.ctx.bfEffective_(h.ctx.bfAll_()).filter((r) => r.desc === 'baterai').length, 0);
});

test('5. Subcategory auto-rules remembered after /sub', () => {
  const h = createHarness();
  h.sendText('/saldoawal 1000000');
  h.sendText('donasi masjid 50k');
  h.sendText('/sub donasi masjid Personal');
  h.sendText('donasi masjid 25k');

  const rows = h.ctx.bfEffective_(h.ctx.bfAll_()).filter((r) => r.desc === 'donasi masjid');
  assert.equal(rows.length, 2);
  assert.equal(rows[1].subcategory, 'Personal');
});

test('6. Sinking fund close lifecycle (zero balance, >0 confirm, emergency guard, reopen)', () => {
  const h = createHarness();
  h.sendText('/saldoawal 1000000');
  h.sendText('target kursi 500k');
  h.sendText('alokasi kursi 500k');
  h.sendText('beli kursi 500k dari fund kursi');

  // Balance is now 0 -> hapus fund kursi closes immediately
  const resZero = h.sendText('hapus fund kursi');
  assert.match(resZero.text, /ditutup/i);
  assert.equal(h.ctx.bfVisibleFunds_(h.ctx.bfFunds_(h.ctx.bfAll_())).some((f) => f.name === 'kursi'), false);
  // Historical FundExpense preserved
  assert.equal(h.ctx.bfEffective_(h.ctx.bfAll_()).filter((r) => r.kind === 'FundExpense' && r.fund === 'kursi').length, 1);

  // Reopen with target
  h.sendText('target kursi 300k');
  h.sendText('alokasi kursi 150k');
  const resPos = h.sendText('/hapusfund kursi');
  assert.ok(resPos.reply_markup);
  const okCb = resPos.reply_markup.inline_keyboard[0][0].callback_data;
  assert.ok(okCb.startsWith('a:'));
  h.clickCallback(okCb);

  const acc = h.ctx.bfAccounts_(h.ctx.bfAll_());
  assert.equal(acc.free, 500000); // 1,000k - 500k spent = 500k free restored
  assert.equal(h.ctx.bfVisibleFunds_(acc.funds).some((f) => f.name === 'kursi'), false);

  // Emergency cannot be closed
  const emRes = h.sendText('/hapusfund emergency');
  assert.match(emRes.text, /tidak bisa ditutup/i);
});

test('7. Mini App API enforces HMAC auth and executes full interactive write lifecycle', () => {
  const h = createHarness({ now: '2026-10-28T05:00:00Z' });
  h.sendText('/saldoawal 1000000');
  h.sendText('gajian 2000000');
  h.sendText('cuci motor 25k'); // Uncategorized

  // Auth rejections
  assert.equal(h.callMini({ initData: 'bad' }).code, 'auth');
  assert.equal(h.callMini({ initData: h.signInitData(9999) }).code, 'auth');
  const oldAuth = Math.floor(new Date('2026-10-26T00:00:00Z').getTime() / 1000);
  assert.equal(h.callMini({ initData: h.signInitData(1001, oldAuth) }).code, 'auth');

  const initData = h.signInitData(1001);

  // Read
  let res = h.callMini({ initData, action: 'read' });
  assert.equal(res.ok, true);
  assert.equal(res.saldo.total, 2975000);
  assert.equal(res.uncategorized.length, 1);

  // Categorize
  res = h.callMini({ initData, action: 'categorize', payload: { id: res.uncategorized[0].id, category: 'Needs' } });
  assert.equal(res.ok, true);
  assert.equal(res.uncategorized.length, 0);

  // Create expense & edit Income amount (verify allocation recalculated)
  res = h.callMini({ initData, action: 'create', payload: { kind: 'Expense', desc: 'kopi', amount: 30000, category: 'Wants', subcategory: 'Food & Drink' } });
  assert.equal(res.ok, true);
  assert.equal(res.saldo.total, 2945000);

  const incomeTx = res.transactions.filter((t) => t.kind === 'Income')[0];
  res = h.callMini({ initData, action: 'edit', payload: { id: incomeTx.id, amount: 3000000 } });
  assert.equal(res.ok, true);
  assert.equal(res.budget.income, 3000000);
  assert.equal(res.budget.planned[0], 600000); // 20% of 3M

  // Fund create -> allocate -> expense -> close with remaining balance
  res = h.callMini({ initData, action: 'fund_create', payload: { name: 'meja', target: 500000 } });
  assert.equal(res.ok, true);
  res = h.callMini({ initData, action: 'fund_allocate', payload: { name: 'meja', amount: 300000 } });
  assert.equal(res.ok, true);
  assert.equal(res.saldo.reserved, 300000);

  // Over-allocate rejected by invariant check
  const failAlloc = h.callMini({ initData, action: 'fund_allocate', payload: { name: 'meja', amount: 5000000 } });
  assert.equal(failAlloc.ok, false);

  res = h.callMini({ initData, action: 'fund_expense', payload: { name: 'meja', desc: 'beli lampu meja', amount: 100000 } });
  assert.equal(res.ok, true);
  res = h.callMini({ initData, action: 'fund_close', payload: { name: 'meja', confirm: true } });
  assert.equal(res.ok, true);
  assert.equal(res.funds.some((f) => f.name === 'meja'), false);
  assert.equal(res.saldo.reserved, 0);

  // Ratio update + Loan create & pay
  res = h.callMini({ initData, action: 'ratio', payload: { ratio: [50, 30, 10, 10], effective: 'now' } });
  assert.equal(res.ok, true);
  assert.deepEqual(res.budget.ratio, [50, 30, 10, 10]);

  res = h.callMini({ initData, action: 'create', payload: { kind: 'LoanLend', person: 'Budi', amount: 100000 } });
  assert.equal(res.ok, true);
  assert.equal(res.loans.length, 1);
  res = h.callMini({ initData, action: 'loan_pay', payload: { id: res.loans[0].id, amount: 'full' } });
  assert.equal(res.ok, true);
  assert.equal(res.loans.length, 0);

  // Cancel last created expense ('kopi')
  const kopiTx = res.transactions.filter((t) => t.desc === 'kopi')[0];
  res = h.callMini({ initData, action: 'cancel', payload: { id: kopiTx.id } });
  assert.equal(res.ok, true);
  assert.equal(res.transactions.some((t) => t.id === kopiTx.id), false);
});

test('8. Investment plan carries unpaid previous month balance into cumulative current month target', () => {
  const h = createHarness({ now: '2026-11-10T05:00:00Z' });
  h.sendText('/saldoawal 1000000');
  h.sendText('gajian 1105000'); // 10% -> 110500 investment plan

  h.setNow('2026-12-12T05:00:00Z');
  h.sendText('gajian 950000'); // 10% -> 95000 investment plan

  const initData = h.signInitData(1001);
  let res = h.callMini({ initData, action: 'read' });
  assert.equal(res.ok, true);
  assert.equal(res.budget.invest.plan, 95000);
  assert.equal(res.budget.invest.carryIn, 110500);
  assert.equal(res.budget.invest.totalPlan, 205500);
  assert.equal(res.budget.invest.totalCovered, 0);
  assert.equal(res.budget.invest.totalDue, 205500);

  // Deposit 50k in month 2 -> reduces totalDue from 205500 to 155500
  res = h.callMini({ initData, action: 'create', payload: { kind: 'InvestmentBuy', amount: 50000 } });
  assert.equal(res.ok, true);
  assert.equal(res.budget.invest.totalPlan, 205500);
  assert.equal(res.budget.invest.totalCovered, 50000);
  assert.equal(res.budget.invest.totalDue, 155500);
  assert.equal(res.budget.invest.dueAll, 155500);
});

test('9. Multi-pocket reconciliation via /sesuaikan (sum & labeled) and Mini App reconcile', () => {
  const h = createHarness({ now: '2026-12-20T05:00:00Z' });
  h.sendText('/saldoawal 1000000');
  h.sendText('target emergency 1000000');
  h.sendText('alokasi emergency 300000');

  // Sum expression via bot
  h.sendText('/sesuaikan 500k + 300k + 250k');
  assert.equal(h.ctx.bfAccounts_(h.ctx.bfAll_()).total, 1050000);

  // Labeled pockets via bot
  const reply = h.sendText('/sesuaikan wondr 500k, jago 350k, tunai 150k');
  assert.match(reply.text, /wondr/i);
  assert.equal(h.ctx.bfAccounts_(h.ctx.bfAll_()).total, 1000000);
  assert.deepEqual(Array.from(h.ctx.bfGetPockets_().items.map((x) => x.name)), ['wondr', 'jago', 'tunai']);

  // Mini App reconcile: diff != 0
  const initData = h.signInitData(1001);
  let res = h.callMini({
    initData,
    action: 'reconcile',
    payload: { items: [{ name: 'wondr', amount: 600000 }, { name: 'Jago', amount: 400000 }, { name: 'Tunai', amount: 100000 }], reason: 'cek mingguan' }
  });
  assert.equal(res.ok, true);
  assert.equal(res.saldo.total, 1100000);
  assert.equal(res.pockets.items.length, 3);

  // Mini App reconcile: diff === 0 still saves snapshot
  res = h.callMini({
    initData,
    action: 'reconcile',
    payload: { items: [{ name: 'wondr', amount: 550000 }, { name: 'Jago', amount: 450000 }, { name: 'Tunai', amount: 100000 }] }
  });
  assert.equal(res.ok, true);
  assert.equal(res.saldo.total, 1100000);
  assert.equal(res.toast, 'Saldo sudah cocok');
  assert.equal(res.pockets.items[0].amount, 550000);

  // Below reserved funds rejected
  const fail = h.callMini({
    initData,
    action: 'reconcile',
    payload: { items: [{ name: 'Tunai', amount: 100000 }] }
  });
  assert.equal(fail.ok, false);
});

test('10. Bank email parser handles Jago, wondr, BSI, Pluang deposit, Pluang USD ignore, Flip, and self-transfer', () => {
  const h = createHarness({ now: '2026-12-20T09:00:00Z' });
  const parse = (msg) => h.ctx.bfParseBankEmail_(msg);

  // Jago QRIS with Acquirer Name: GoPay (MUST NOT be flagged selfTransfer!)
  const jagoQris = parse({
    id: 'm1',
    from: 'Jago <noreply@jago.com>',
    subject: 'Payment successful',
    date: new Date('2026-12-20T08:15:00Z'),
    body: `Hello BINTANG BERLIAN PRATAMA ,
Thank you for trusting Jago! You have made a payment, and here are the details:
Transaction Summary
From
109074408629
To
KEDAI CIREMAI 003, DEPOK
9360091436477430362
Amount
Rp 10.000
Transaction Date
20 December 2026, 15:15 WIB
Transaction Status
Successful
Acquirer Name
GoPay`
  });
  assert.equal(jagoQris.ignore, false);
  assert.equal(jagoQris.source, 'Jago');
  assert.equal(jagoQris.kind, 'Expense');
  assert.equal(jagoQris.amount, 10000);
  assert.equal(jagoQris.desc, 'Kedai Ciremai');
  assert.equal(jagoQris.merchantKey, 'kedai ciremai');
  assert.equal(jagoQris.at, '2026-12-20');
  assert.equal(jagoQris.selfTransfer, false);

  // wondr by BNI QRIS
  const wondr = parse({
    id: 'm2',
    from: 'wondr by BNI <no-reply@bni.co.id>',
    subject: 'Transaksi QRIS berhasil',
    date: new Date('2026-12-18T15:14:12Z'),
    body: `Terima kasih udah bertransaksi dengan wondr by BNI! Kamu baru aja bayar pakai QRIS dengan detail sebagai berikut:
Penerima
Warteg kharisma bahari...
Sleman, 55281, ID
Tanggal
18 Des 2026
Waktu
22:14:12 WIB
Nominal
Rp13.000
Total
Rp13.000`
  });
  assert.equal(wondr.ignore, false);
  assert.equal(wondr.source, 'wondr');
  assert.equal(wondr.kind, 'Expense');
  assert.equal(wondr.amount, 13000);
  assert.equal(wondr.desc, 'Warteg kharisma bahari');
  assert.equal(wondr.at, '2026-12-18');
  assert.equal(wondr.selfTransfer, false);

  // BSI Payroll (US comma thousands + 10-DEC-26)
  const bsi = parse({
    id: 'm3',
    from: 'BSI <notifikasi@bankbsi.co.id>',
    subject: 'Informasi Transaksi',
    date: new Date('2026-12-10T01:00:00Z'),
    body: `Anda menerima transfer uang pada rekening Anda, 7373860454 - Bank Syariah Indonesia.
Tanggal Pembayaran
10-DEC-26
Jenis Transaksi
Payroll
Subject
P261210080758580841C8C072171-PAYROLL NOVEMBER TIM BSI-Slip November 2026
Rekening Pengirim
7800087777 - BANK SYARIAH INDONESIA
Nominal
900,000.00
Deskripsi
Success`
  });
  assert.equal(bsi.ignore, false);
  assert.equal(bsi.source, 'BSI');
  assert.equal(bsi.kind, 'Income');
  assert.equal(bsi.amount, 900000);
  assert.equal(bsi.desc, 'Gajian BSI');
  assert.equal(bsi.at, '2026-12-10');

  // Jago -> PLUANG-KKI-DEPO -> InvestmentBuy
  const jagoPluang = parse({
    id: 'm4',
    from: 'Jago <noreply@jago.com>',
    subject: 'Payment successful',
    date: new Date('2026-10-28T14:33:00Z'),
    body: `Thank you for trusting Jago! You have made a payment, and here are the details:
From
101592944870
To
PLUANG-KKI-DEPO
936008480000047895
Amount
Rp 46.870
Transaction Date
28 October 2026, 21:33 WIB
Transaction Status
Successful
Acquirer Name
XENDIT`
  });
  assert.equal(jagoPluang.ignore, false);
  assert.equal(jagoPluang.kind, 'InvestmentBuy');
  assert.equal(jagoPluang.amount, 46870);
  assert.equal(jagoPluang.at, '2026-10-28');

  // Pluang USD stock purchase -> ignored!
  const pluangUsd = parse({
    id: 'm5',
    from: 'Pluang <noreply@pluang.com>',
    subject: 'Konfirmasi Pembelian VOO',
    date: new Date('2026-12-15T17:23:00Z'),
    body: `Pembelian VOO kamu sebesar 0,016974649 saham sudah terkonfirmasi.
Nomor Order
14972615
Tipe Order
Market
Status
Selesai
Tanggal
Dec 16, 2026 00:23
Aset
VOO
Nilai Pembelian
$10,81`
  });
  assert.equal(pluangUsd.ignore, true);

  // Flip transfer
  const flip = parse({
    id: 'm6',
    from: 'Flip <no-reply@flip.id>',
    subject: 'Transfer kamu berhasil',
    date: new Date('2026-12-19T05:00:00Z'),
    body: `Transfer berhasil!
Penerima
Warung Pak Budi
Total Transfer
Rp 25.000
Tanggal Transaksi
19 Des 2026`
  });
  assert.equal(flip.ignore, false);
  assert.equal(flip.source, 'Flip');
  assert.equal(flip.kind, 'Expense');
  assert.equal(flip.amount, 25000);
  assert.equal(flip.desc, 'Warung Pak Budi');

  // Self-transfer (GoPay top-up in destination)
  const topup = parse({
    id: 'm7',
    from: 'Jago <noreply@jago.com>',
    subject: 'Payment successful',
    date: new Date('2026-12-20T08:00:00Z'),
    body: `Thank you for trusting Jago! You have made a payment:
To
GOPAY TOPUP
Amount
Rp 100.000
Transaction Date
20 December 2026
Transaction Status
Successful`
  });
  assert.equal(topup.ignore, false);
  assert.equal(topup.selfTransfer, true);
});

test('11. syncGmail deduplicates messages within the same thread and handles 1-tap callbacks', () => {
  const labeled = [];
  const makeMsg = (id, subject, body, dateIso) => ({
    getId: () => id,
    getFrom: () => 'Jago <noreply@jago.com>',
    getSubject: () => subject,
    getPlainBody: () => body,
    getBody: () => body,
    getDate: () => new Date(dateIso)
  });
  const threads = [
    {
      addLabel: (lbl) => labeled.push(lbl.name),
      getMessages: () => [
        makeMsg('gm-1', 'Payment successful', 'Thank you for trusting Jago! You have made a payment:\nTo\nKOPI KENANGAN\nAmount\nRp 25.000\nTransaction Date\n20 December 2026\nTransaction Status\nSuccessful', '2026-12-20T04:00:00Z'),
        makeMsg('gm-2', 'Payment successful', 'Thank you for trusting Jago! You have made a payment:\nTo\nPLUANG-KKI-DEPO\nAmount\nRp 50.000\nTransaction Date\n20 December 2026\nTransaction Status\nSuccessful', '2026-12-20T04:05:00Z')
      ]
    }
  ];

  const h = createHarness({
    now: '2026-12-20T05:00:00Z',
    props: { BF_GMAIL_SINCE: String(new Date('2026-12-20T00:00:00Z').getTime()) },
    gmailThreads: threads
  });
  h.sendText('/saldoawal 1000000');

  const r1 = h.ctx.syncGmail();
  assert.equal(r1.sent, 2);
  assert.deepEqual(labeled, ['Arca/Processed']);

  // Second run deduplicates both message IDs
  const r2 = h.ctx.syncGmail();
  assert.equal(r2.sent, 0);

  // Confirm card 1 as Wants, card 2 as InvestmentBuy
  const kopiCard = h.sentMessages.filter((m) => /Kopi Kenangan/i.test(m.text))[0];
  const pluangCard = h.sentMessages.filter((m) => /Pluang/i.test(m.text))[0];
  assert.ok(kopiCard && pluangCard);

  const cbWants = kopiCard.reply_markup.inline_keyboard[0][1].callback_data;
  const cbInvest = pluangCard.reply_markup.inline_keyboard[0][0].callback_data;
  assert.ok(cbWants.endsWith(':w'));
  assert.ok(cbInvest.endsWith(':v'));

  h.clickCallback(cbWants);
  h.clickCallback(cbInvest);

  const acc = h.ctx.bfAccounts_(h.ctx.bfAll_());
  assert.equal(acc.total, 925000); // 1,000,000 - 25,000 - 50,000
  const eff = h.ctx.bfEffective_(h.ctx.bfAll_());
  assert.equal(eff.filter((x) => x.kind === 'Expense' && x.category === 'Wants' && x.amount === 25000).length, 1);
  assert.equal(eff.filter((x) => x.kind === 'InvestmentBuy' && x.amount === 50000).length, 1);
});

test('12. Simplified debt commands and minimalist emoji-free bot responses', () => {
  const h = createHarness({ now: '2026-12-20T05:00:00Z' });
  h.sendText('/saldoawal 500000');

  // 1. pinjem 10k iqbal (LoanBorrow)
  let r = h.sendText('pinjem 10k iqbal');
  assert.match(r.text, /Utang dicatat/);
  assert.match(r.text, /Iqbal/);
  assert.doesNotMatch(r.text, /[✅🤝⚠️◈✦]/);
  assert.equal(h.ctx.bfAccounts_(h.ctx.bfAll_()).total, 510000);

  // 2. balikin 10k iqbal (LoanRepay -> Lunas)
  r = h.sendText('balikin 10k iqbal');
  assert.match(r.text, /Utang dibayar/);
  assert.match(r.text, /Lunas/);
  assert.doesNotMatch(r.text, /[✅🤝⚠️]/);
  assert.equal(h.ctx.bfAccounts_(h.ctx.bfAll_()).total, 500000);

  // 3. iqbal pinjem 10k tempo 25 des 2026 (LoanLend)
  r = h.sendText('iqbal pinjem 10k tempo 25 des 2026');
  assert.match(r.text, /Piutang dicatat/);
  assert.match(r.text, /2026-12-25/);
  assert.equal(h.ctx.bfAccounts_(h.ctx.bfAll_()).total, 490000);

  // 4. iqbal balikin 10k (LoanCollect -> Lunas)
  r = h.sendText('iqbal balikin 10k');
  assert.match(r.text, /Piutang kembali/);
  assert.match(r.text, /Lunas/);
  assert.equal(h.ctx.bfAccounts_(h.ctx.bfAll_()).total, 500000);
});

test('13. Smart QRIS categorization, concise auto-naming, reply-to-card, and learned merchant aliases', () => {
  const makeMsg = (id, toLine, amountStr, dateIso) => ({
    getId: () => id,
    getFrom: () => 'Jago <noreply@jago.com>',
    getSubject: () => 'Payment successful',
    getPlainBody: () => `Thank you for trusting Jago! You have made a payment:\nTo\n${toLine}\nAmount\n${amountStr}\nTransaction Date\n26 December 2026\nTransaction Status\nSuccessful\nAcquirer Name\nGoPay`,
    getBody: () => '',
    getDate: () => new Date(dateIso)
  });

  const threads = [
    {
      addLabel: () => {},
      getMessages: () => [
        makeMsg('q1', 'KEDAI CIREMAI 003, DEPOK', 'Rp 15.000', '2026-12-26T04:00:00Z'),
        makeMsg('q2', 'BERKAH JAYA 01, SLEMAN', 'Rp 20.000', '2026-12-26T04:05:00Z')
      ]
    }
  ];

  const h = createHarness({
    now: '2026-12-26T05:00:00Z',
    props: { BF_GMAIL_SINCE: String(new Date('2026-12-26T00:00:00Z').getTime()) },
    gmailThreads: threads
  });
  h.sendText('/saldoawal 1000000');

  // 1. Sync first two emails
  const r1 = h.ctx.syncGmail();
  assert.equal(r1.sent, 2);

  const ciremaiCard = h.sentMessages.filter((m) => /Kedai Ciremai/i.test(m.text))[0];
  const berkahCard = h.sentMessages.filter((m) => /Berkah Jaya/i.test(m.text))[0];
  assert.ok(ciremaiCard && berkahCard);

  // Kedai Ciremai -> auto-named "Makan · Kedai Ciremai", subcategory Food & Drink (no 003, not Other!)
  assert.match(ciremaiCard.text, /Makan · Kedai Ciremai/);
  assert.doesNotMatch(ciremaiCard.text, /003/);
  assert.match(ciremaiCard.text, /Food &amp; Drink/);
  assert.doesNotMatch(ciremaiCard.text, /balas untuk ubah/);

  // Tap Needs on Kedai Ciremai
  const ciremaiNeeds = ciremaiCard.reply_markup.inline_keyboard[0][0].callback_data;
  h.clickCallback(ciremaiNeeds);
  const eff1 = h.ctx.bfEffective_(h.ctx.bfAll_());
  const ciremaiTx = eff1.filter((x) => x.kind === 'Expense' && /Ciremai/i.test(x.desc))[0];
  assert.equal(ciremaiTx.desc, 'Makan · Kedai Ciremai');
  assert.equal(ciremaiTx.category, 'Needs');
  assert.equal(ciremaiTx.subcategory, 'Food & Drink');
  assert.equal(ciremaiTx.meta.merchantKey, 'kedai ciremai');

  // 2. Unknown merchant Berkah Jaya -> Other + "balas untuk ubah"
  assert.match(berkahCard.text, /Berkah Jaya/);
  assert.match(berkahCard.text, /Other/);
  assert.match(berkahCard.text, /balas untuk ubah/);

  // Reply "makan siang (needs)" to Berkah Jaya card
  const replyRes = h.replyText('makan siang (needs)', berkahCard.message_id);
  assert.match(replyRes.text, /Tercatat/);
  assert.match(replyRes.text, /Makan siang/);
  assert.match(replyRes.text, /Needs · Food &amp; Drink/);
  const updatedMarkup = h.editedMarkups.filter((e) => e.message_id === berkahCard.message_id).slice(-1)[0];
  assert.ok(updatedMarkup);
  assert.equal(updatedMarkup.reply_markup.inline_keyboard[0][0].text, 'Dicatat · Needs');

  const berkahTx = h.ctx.bfEffective_(h.ctx.bfAll_()).filter((x) => x.kind === 'Expense' && x.amount === 20000)[0];
  assert.equal(berkahTx.desc, 'Makan siang');
  assert.equal(berkahTx.category, 'Needs');
  assert.equal(berkahTx.subcategory, 'Food & Drink');

  // 3. Next email from BERKAH JAYA 02, SLEMAN automatically reuses learned alias, category & subcategory
  threads.push({
    addLabel: () => {},
    getMessages: () => [
      makeMsg('q3', 'BERKAH JAYA 02, SLEMAN', 'Rp 22.000', '2026-12-26T04:30:00Z')
    ]
  });
  const r2 = h.ctx.syncGmail();
  assert.equal(r2.sent, 1);
  const berkahCard2 = h.sentMessages[h.sentMessages.length - 1];
  assert.match(berkahCard2.text, /Makan siang/);
  assert.match(berkahCard2.text, /Food &amp; Drink/);
  assert.doesNotMatch(berkahCard2.text, /balas untuk ubah/);
  h.clickCallback(berkahCard2.reply_markup.inline_keyboard[0][0].callback_data);
  const berkahTx2 = h.ctx.bfEffective_(h.ctx.bfAll_()).filter((x) => x.kind === 'Expense' && x.amount === 22000)[0];
  assert.equal(berkahTx2.desc, 'Makan siang');
  assert.equal(berkahTx2.subcategory, 'Food & Drink');

  // 4. Mini App edit on Kedai Ciremai updates learned alias rule for future emails
  const initData = h.signInitData(1001);
  const editRes = h.callMini({
    initData,
    action: 'edit',
    payload: { id: ciremaiTx.id, desc: 'Makan · Ciremai', category: 'Wants' }
  });
  assert.equal(editRes.ok, true);
  threads.push({
    addLabel: () => {},
    getMessages: () => [
      makeMsg('q4', 'KEDAI CIREMAI 003, DEPOK', 'Rp 18.000', '2026-12-26T04:45:00Z')
    ]
  });
  const r3 = h.ctx.syncGmail();
  assert.equal(r3.sent, 1);
  const ciremaiCard2 = h.sentMessages[h.sentMessages.length - 1];
  assert.match(ciremaiCard2.text, /Makan · Ciremai/);

  // 5. /aturan displays alias rule cleanly and /aturan hapus removes it completely
  const listRes = h.sendText('/aturan');
  assert.match(listRes.text, /berkah jaya → "Makan siang"/);
  assert.match(listRes.text, /kedai ciremai → "Makan · Ciremai"/);
  h.sendText('/aturan hapus berkah jaya');
  const rulesAfter = h.ctx.bfRules_(h.ctx.bfAll_());
  assert.equal(rulesAfter['berkah jaya'], undefined);
});

test('14. Emergency target & auto-spillover: Emergency → sinking funds → Siap Invest (+ auto-draw)', () => {
  const h = createHarness({ now: '2026-09-10T05:00:00Z' });
  h.sendText('/saldoawal 2000000');
  h.sendText('2026-09-01 gajian 1000000'); // Needs 200k, Wants 200k, Saving 500k, Invest 100k
  h.sendText('2026-09-05 makan 100000'); // Needs left 100k, Wants left 200k -> Sep sweep = 300k

  // Set Emergency + 2 sinking funds (hp has smaller gap 100k < kursi 300k)
  h.sendText('target emergency 500k');
  h.sendText('target hp 100k');
  h.sendText('target kursi 300k');

  // 1. Manual allocation 650k to emergency -> fills emergency 500k, hp 100k, kursi 50k
  h.sendText('alokasi emergency 650k');
  let funds = h.ctx.bfFunds_(h.ctx.bfAll_());
  assert.equal(funds.emergency.balance, 500000);
  assert.equal(funds.hp.balance, 100000);
  assert.equal(funds.kursi.balance, 50000);

  // 2. Closing sweep in Oct for Sep (300k) -> fills kursi remaining 250k, overflow 50k goes to Siap Invest & adds to Investment plan!
  h.setNow('2026-10-05T05:00:00Z');
  const sweepRes = h.sendText('/closing sweep');
  assert.match(sweepRes.text, /Kursi Rp250\.000/);
  assert.match(sweepRes.text, /Siap Invest Rp50\.000/);
  funds = h.ctx.bfFunds_(h.ctx.bfAll_());
  assert.equal(funds.kursi.balance, 300000);
  assert.equal(funds.emergency.balance, 500000);
  assert.equal(funds['siap invest'].balance, 50000);
  let iv = h.ctx.bfInvestPlan_(h.ctx.bfAll_());
  assert.equal(iv.months['2026-09'].plan, 150000); // 100k routine + 50k Siap Invest overflow
  assert.equal(iv.due, 150000);

  // 3. Add late Sep expense 100k (Needs left becomes 0 -> sweep drops 300k -> 200k) and run /closing ulang
  h.sendText('2026-09-20 makan siang 100000');
  const recalcRes = h.sendText('/closing ulang');
  assert.match(recalcRes.text, /Closing September 2026/);
  assert.match(recalcRes.text, /Kursi Rp200\.000/);
  funds = h.ctx.bfFunds_(h.ctx.bfAll_());
  assert.equal(funds.kursi.balance, 250000); // 50k manual + 200k sweep
  assert.equal(funds.emergency.balance, 500000);
  assert.equal(funds['siap invest'] ? funds['siap invest'].balance : 0, 0);
  iv = h.ctx.bfInvestPlan_(h.ctx.bfAll_());
  assert.equal(iv.months['2026-09'].plan, 100000);

  // 4. Mini App fund_target updates Emergency target & fund_allocate spills into Siap Invest when all funds full
  const initData = h.signInitData(1001);
  let res = h.callMini({ initData, action: 'fund_target', payload: { name: 'emergency', target: 800000 } });
  assert.equal(res.ok, true);
  assert.equal(res.funds.filter((f) => f.name === 'emergency')[0].target, 800000);

  res = h.callMini({ initData, action: 'fund_create', payload: { name: 'liburan', target: 50000 } });
  assert.equal(res.ok, true);
  // emergency gap 300k, kursi gap 50k, liburan gap 50k -> 520k fills all three + 120k to Siap Invest!
  res = h.callMini({ initData, action: 'fund_allocate', payload: { name: 'emergency', amount: 520000 } });
  assert.equal(res.ok, true);
  const byName = Object.fromEntries(res.funds.map((f) => [f.name, f.balance]));
  assert.equal(byName.emergency, 800000);
  assert.equal(byName.kursi, 300000);
  assert.equal(byName.liburan, 50000);
  assert.equal(byName['siap invest'], 120000);

  // 5. Protected from closing
  const closeSiap = h.sendText('/hapusfund siap invest');
  assert.match(closeSiap.text, /tidak bisa ditutup/i);

  // 6. invest 150k auto-draws 120k from Siap Invest + 30k from free cash
  const accBefore = h.ctx.bfAccounts_(h.ctx.bfAll_());
  const invRes = h.sendText('invest 150k');
  assert.match(invRes.text, /Dari Siap Invest · Rp120\.000/);
  const accAfter = h.ctx.bfAccounts_(h.ctx.bfAll_());
  assert.equal(accAfter.funds['siap invest'].balance, 0);
  assert.equal(accAfter.total, accBefore.total - 150000);
  assert.equal(accAfter.free, accBefore.free - 30000);
  assert.equal(h.ctx.bfVisibleFunds_(accAfter.funds).some((f) => f.name === 'siap invest'), false);
  // Consuming Siap Invest must NOT reduce monthly Saving netContrib
  assert.equal(h.ctx.bfBudget_(h.ctx.bfAll_(), '2026-10').netContrib, 520000);
});

test('15. Auto-closing triggers automatically on day 1 via syncGmail and is idempotent with dailyTick', () => {
  const h = createHarness({ now: '2026-09-10T05:00:00Z' });
  h.sheets.Dashboard = createMockSheet('Dashboard');
  h.sheets.Dashboard.getRange('A2').setValue('ARCA   /   PERSONAL OVERVIEW');
  h.sheets.Analytics = createMockSheet('Analytics');
  h.sheets.Analytics.getRange('A1').setValue('ARCA / ANALYTICS');
  h.sheets.Loans = createMockSheet('Loans');
  h.sheets.Loans.getRange('A1').setValue('ARCA / LOANS');
  h.sendText('/saldoawal 2000000');
  h.sendText('2026-09-01 gajian 1000000'); // Needs 200k, Wants 200k, Saving 500k, Invest 100k
  h.sendText('2026-09-05 makan 100000'); // Saving 500k + Needs 100k + Wants 200k = 800k
  h.sendText('target emergency 200k'); // No sinking funds -> 200k Emergency, 600k Siap Invest!

  // Move to day 1 of October (2026-10-01)
  h.setNow('2026-10-01T01:00:00Z'); // 08:00 WIB
  h.ctx.syncGmail();

  assert.equal(h.sentPhotos.length, 1);
  assert.equal(h.sentPhotos[0].photo.getContentType(), 'image/png');
  assert.match(h.sentPhotos[0].caption, /Closing September 2026/);
  assert.match(h.sentPhotos[0].caption, /Emergency Rp200\.000/);
  assert.match(h.sentPhotos[0].caption, /Siap Invest Rp600\.000/);

  const funds = h.ctx.bfFunds_(h.ctx.bfAll_());
  assert.equal(funds.emergency.balance, 200000);
  assert.equal(funds['siap invest'].balance, 600000);

  // Subsequent dailyTick on the same day MUST be idempotent (no duplicate sweep/receipt)
  h.ctx.dailyTick();
  assert.equal(h.sentPhotos.length, 1);
  assert.equal(h.ctx.bfFunds_(h.ctx.bfAll_())['siap invest'].balance, 600000);
});

test('16. Closing v2 sweeps Saving + Needs left with invest reserve & configurable buffer, renders valid PNG receipt, and handles inline actions', () => {
  const h = createHarness({ now: '2026-11-10T05:00:00Z' });
  h.sendText('/saldoawal 1000000');
  h.sendText('2026-11-01 gajian 1103000'); // Invest 110,300, Wants 220,600
  h.sendText('2026-11-05 game steam 444600'); // Wants deficit = 224,000 -> wipes Dec Wants plan!
  h.sendText('target emergency 500k');
  h.sendText('alokasi emergency 500k');
  h.sendText('target monitor 1000000');

  h.setNow('2026-12-15T05:00:00Z');
  h.sendText('2026-12-01 gajian 1120000'); // Needs 224k, Wants 224k (cut to 0), Saving 560k, Invest 112k
  h.sendText('2026-12-10 makan siang 144500'); // Needs left = 79,500
  h.sendText('2026-12-12 kopi 36000'); // Wants deficit = 36,000
  h.sendText('2026-12-20 invest 215300'); // Total inv plan = 110,300 + 112,000 = 222,300 -> due = 7,000

  // Adjust free cash to exact real-life scenario: 623,780
  const cur = h.ctx.bfAccounts_(h.ctx.bfAll_());
  const adjustTo = cur.reserved + 623780;
  h.sendText('/sesuaikan ' + adjustTo);
  assert.equal(h.ctx.bfAccounts_(h.ctx.bfAll_()).free, 623780);

  // Move to 2027-01-01 and run closing sweep (default buffer 200k + invest reserve 7k)
  h.setNow('2027-01-01T01:00:00Z');
  const sweepOut = h.sendText('/closing 2026-12 sweep');
  assert.equal(sweepOut.photo.getContentType(), 'image/png');
  // Verify PNG signature, IHDR width=760, and valid zlib IDAT payload
  const pngBuf = sweepOut.photo._buf;
  assert.deepEqual(Array.from(pngBuf.subarray(0, 8)), [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(pngBuf.readUInt32BE(16), 760);

  // Sweep = 623,780 - 7,000 (invest reserve) - 200,000 (buffer) = 416,780
  assert.equal(h.ctx.bfFunds_(h.ctx.bfAll_()).monitor.balance, 416780);
  assert.equal(h.ctx.bfAccounts_(h.ctx.bfAll_()).free, 207000);
  assert.match(sweepOut.caption, /Monitor Rp416\.780/);

  // Optional: dump sample receipt PNG for visual inspection during test runs
  if (process.env.ARC_DUMP_PNG) {
    fs.writeFileSync(process.env.ARC_DUMP_PNG, pngBuf);
  }

  // Test inline "Hapus defisit" button on closing receipt
  const defCb = sweepOut.reply_markup.inline_keyboard[0].find((b) => b.callback_data.startsWith('c:def:')).callback_data;
  h.clickCallback(defCb);
  assert.equal(h.ctx.bfBudgetEff_(h.ctx.bfAll_(), '2026-12').wantsForgiven, true);

  // Test /closing buffer 0 + /closing ulang -> sweeps 616,780, leaves exact 7,000 for Invest!
  const bufRes = h.sendText('/closing buffer 0');
  assert.match(bufRes.text, /Rp0/);
  const reRes = h.sendText('/closing 2026-12 ulang');
  assert.equal(reRes.photo.getContentType(), 'image/png');
  assert.equal(h.ctx.bfFunds_(h.ctx.bfAll_()).monitor.balance, 616780);
  assert.equal(h.ctx.bfAccounts_(h.ctx.bfAll_()).free, 7000);
});
