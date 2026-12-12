'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const CODE_PATH = path.join(__dirname, '..', 'apps-script', 'Code.gs');
const CODE_SRC = fs.readFileSync(CODE_PATH, 'utf8');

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
  const callbackAnswers = [];
  const editedMarkups = [];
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
      newBlob: (s) => ({ getBytes: () => Buffer.from(String(s), 'utf8') }),
      computeHmacSha256Signature: (dataBytes, keyBytes) => {
        const buf = crypto.createHmac('sha256', Buffer.from(keyBytes)).update(Buffer.from(dataBytes)).digest();
        return Array.from(buf).map((b) => (b > 127 ? b - 256 : b));
      }
    },
    UrlFetchApp: {
      fetch: (url, req) => {
        const method = url.split('/').pop();
        const body = JSON.parse(req.payload || '{}');
        if (method === 'sendMessage') sentMessages.push(body);
        else if (method === 'answerCallbackQuery') callbackAnswers.push(body);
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
      newTrigger: () => ({ timeBased: () => ({ everyDays: () => ({ atHour: () => ({ create: () => {} }) }), onWeekDay: () => ({ atHour: () => ({ create: () => {} }) }) }) })
    }
  };

  vm.createContext(sandbox);
  vm.runInContext(CODE_SRC, sandbox);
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
    ctx: sandbox, sheets, props, sentMessages, callbackAnswers, editedMarkups,
    sendText, clickCallback, signInitData, callMini,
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
  // Sep Needs left = 400k - 200k = 200k, Wants left = 0 -> sweep = 200k
  assert.equal(sepClosing.sweep, 200000);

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
