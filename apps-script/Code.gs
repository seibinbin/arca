/** Arca v2.5.0 — Google Apps Script. All .gs files share one global scope.
 * - Rebrand ke Arca dengan kompatibilitas penuh terhadap sheet Transactions/Dashboard/Analytics/Loans lama.
 * - Single-pass index (bfIndex_) agar kalkulasi ledger cepat meski baris ribuan.
 * - Siklus sinking fund lengkap: event FundClose + command `hapus fund <nama>` / `/hapusfund <nama>`.
 * - Target Emergency + auto-spillover: Emergency → sinking fund → Siap Invest (+ auto-tarik saat setor investasi).
 * - Closing v2: sapu Saving + sisa Needs/Wants (sisakan jatah Invest + buffer Bebas), struk PNG gelap + tombol inline.
 * - Edit, kategorikan, subkategori, & batal berdasarkan deskripsi (tanpa wajib hafal #ID) + inline picker.
 * - Aturan otomatis (/aturan) ikut mengingat alias merchant, kategori, & subkategori + kamus QRIS Indonesia.
 * - Rekonsiliasi saldo per kantong + snapshot (Mini App & /sesuaikan).
 * - Auto-baca email transaksi Gmail (wondr, Jago, BSI, Flip, deposit Pluang) -> konfirmasi 1-tap & balas kartu Telegram.
 * Format kolom sheet Transactions (A:M) tidak berubah. */
const BF = {
  name:'Arca', version:'2.5.0', tz:'Asia/Jakarta', sheet:'Transactions', dashboard:'Dashboard', closingDay:1, investFund:'siap invest', closingBuffer:200000,
  analytics:'Analytics', help:'README', defaultAccount:'Utama',
  headers:['Tanggal','Deskripsi','Nominal (Rp)','Kategori','Update ID','Jenis','Fund','Status','Akun','Subkategori','Tujuan','Meta JSON','Tanggal Efektif'],
  categories:['Needs','Wants','Uncategorized'],
  subcategories:['Food & Drink','Transport','Entertainment','Education','Bills','Health','Shopping','Personal','Other'],
  ratio:[20,20,50,10],
  palette:{navy:'#16283D',deep:'#233B58',teal:'#177E79',light:'#F3F7FB',white:'#FFFFFF',muted:'#65768A',red:'#BA4D52',blue:'#276CA8',purple:'#7857AF',gold:'#B98937',line:'#E2EAF3'}
};
function bfProp_(name,required) {
  const v=PropertiesService.getScriptProperties().getProperty(name);
  if(required && !v) throw new Error('Script Property belum diisi: '+name);
  return v || '';
}
function bfNow_(){return new Date();}
let BF_CLOCK_=null;
function bfClock_(){return BF_CLOCK_?new Date(BF_CLOCK_.getTime()):bfNow_();}
function bfMessageClock_(unixSeconds){
  const n=Number(unixSeconds);
  if(!Number.isFinite(n)||n<=0)return null;
  const t=Math.floor(n)*1000;
  if(t>bfNow_().getTime()+5*60*1000)return null;
  return new Date(t);
}
function bfDate_(date,format){return Utilities.formatDate(date || bfClock_(),BF.tz,format || 'yyyy-MM-dd');}
function bfMonth_(date){return bfDate_(date,'yyyy-MM');}
function bfRp_(amount){return (amount<0?'-':'')+'Rp'+Math.round(Math.abs(amount)).toLocaleString('id-ID');}
function bfHtml_(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function bfSafe_(s){const v=String(s||'');return /^[=+@\-]/.test(v)?"'"+v:v;}
function bfJson_(obj){return JSON.stringify(obj||{});}
function bfObject_(s){try{return typeof s==='object'&&s!==null?s:JSON.parse(s||'{}');}catch(_){return {};}}
function bfClean_(s){return String(s||'').trim().replace(/\s+/g,' ');}
function bfName_(s){return bfClean_(s).toLowerCase();}
function bfAssert_(cond,msg){if(!cond)throw new Error(msg);}
function bfMoney_(raw){
  const m=String(raw||'').trim().match(/^(?:rp\.?\s*)?([\d.,]+)\s*(k|rb|ribu|jt|juta)?$/i);
  if(!m)return null;
  const num=m[1],suffix=(m[2]||'').toLowerCase();
  let n;
  if(suffix){
    const d=num.match(/^(\d+)(?:[.,](\d{1,2}))?$/);
    if(!d)return null;
    const mult=(suffix==='jt'||suffix==='juta')?1000000:1000,frac=d[2]||'';
    n=Number(d[1])*mult+(frac?Number(frac)*mult/Math.pow(10,frac.length):0);
  } else {
    if(!/^\d+$/.test(num)&&!/^\d{1,3}([.,])\d{3}(?:\1\d{3})*$/.test(num))return null;
    n=Number(num.replace(/[.,]/g,''));
  }
  return Number.isSafeInteger(n)&&n>=0&&n<=10000000000?n:null;
}
function bfParseAmount_(v){
  if(typeof v==='number')return Number.isSafeInteger(v)&&v>=0&&v<=10000000000?v:null;
  return bfMoney_(String(v==null?'':v));
}
/** Nama bulan Indonesia lengkap dan singkatan, dipakai untuk tanggal transaksi dan jatuh tempo. */
const BF_MONTHS={jan:1,januari:1,januri:1,feb:2,februari:2,mar:3,maret:3,apr:4,april:4,mei:5,jun:6,juni:6,jul:7,juli:7,
  agu:8,agt:8,ags:8,agustus:8,sep:9,sept:9,september:9,okt:10,oktober:10,nov:11,november:11,des:12,desember:12};
const BF_AMOUNT_IN_TEXT=/(?:^|[^\p{L}\p{N}])(?:rp\.?\s*)?(?:\d+(?:[.,]\d+)?\s*(?:k|rb|ribu|jt|juta)|\d{1,3}(?:[.,]\d{3})+|[1-9]\d{3,9})(?=$|[^\p{L}\p{N}])/iu;
function bfRedact_(s){
  let out=String(s===undefined||s===null?'':s).replace(/bot\d+:[A-Za-z0-9_-]+/g,'bot<redacted>').replace(/access_key=[^&\s"']+/gi,'access_key=<redacted>');
  try{
    const p=PropertiesService.getScriptProperties();
    ['BOT_TOKEN','WEBHOOK_SECRET'].forEach(function(k){const v=p.getProperty(k);if(v&&v.length>=8)out=out.split(v).join('<redacted>');});
  }catch(_){}
  return out;
}
function bfPositive_(amount){return Number.isSafeInteger(amount)&&amount>0;}
function bfBudgetParts_(amount,ratio){
  const n=Math.round(amount*ratio[0]/100),w=Math.round(amount*ratio[1]/100),s=Math.round(amount*ratio[2]/100);
  return [n,w,s,amount-n-w-s];
}
function bfMoneyFmt_(){return '"Rp" #,##0;[Red]"-Rp" #,##0';}
function bfDateFromISO_(date){return new Date(date+'T12:00:00+07:00');}
function bfValidIsoDate_(iso){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(iso||'')))return false;
  return bfDate_(bfDateFromISO_(iso))===iso;
}
function bfNormDate_(value){
  if(value instanceof Date) return bfDate_(value);
  const m=String(value||'').match(/^(\d{4}-\d\d-\d\d)/);
  return m?m[1]:bfDate_();
}
function bfIsBeforeOrEqual_(a,b){return String(a)<=String(b);}
function bfLabel_(iso){const months=['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];return months[Number(iso.slice(5,7))-1]+' '+iso.slice(0,4);}
function bfBar_(used,max){if(max<=0)return '—';const p=Math.max(0,Math.round(used/max*100));const f=Math.min(10,Math.round(Math.min(p,100)/10));return '▰'.repeat(f)+'▱'.repeat(10-f)+' '+p+'%';}

/** Sheet storage — column layout A:M unchanged. */
function bfSS_(){return SpreadsheetApp.openById(bfProp_('SPREADSHEET_ID',true));}
function bfSheet_(){
  const ss=bfSS_();let sh=ss.getSheetByName(BF.sheet);
  if(!sh)sh=ss.insertSheet(BF.sheet);
  if(sh.getLastRow()===0)sh.getRange(1,1,1,BF.headers.length).setValues([BF.headers]);
  else BF.headers.forEach(function(name,i){if(!sh.getRange(1,i+1).getValue())sh.getRange(1,i+1).setValue(name);});
  return sh;
}
function bfRaw_(){const sh=bfSheet_(),n=sh.getLastRow();return n<=1?[]:sh.getRange(2,1,n-1,BF.headers.length).getValues();}
function bfRow_(raw,idx){
  const meta=bfObject_(raw[11]);
  return {idx:idx,id:String(raw[4]),at:bfNormDate_(raw[12] || raw[0]),timestamp:raw[0],desc:String(raw[1]||''),
    amount:Number(raw[2])||0,category:String(raw[3]||''),kind:String(raw[5]||''),fund:bfName_(raw[6]),
    status:String(raw[7]||'Active'),account:bfName_(raw[8]||BF.defaultAccount),subcategory:String(raw[9]||''),
    destination:bfName_(raw[10]),meta:meta};
}
function bfAll_(){return bfRaw_().map(function(r,i){return bfRow_(r,i);});}
function bfNew_(kind,description,amount,extra){
  return Object.assign({kind:kind,desc:description,amount:amount,category:'System',fund:'',account:bfName_(BF.defaultAccount),
    subcategory:'',destination:'',at:bfDate_(),meta:{}},extra||{});
}
function bfEntryId_(updateId,i,count){return count===1?String(updateId):String(updateId)+':'+(i+1);}
function bfAppend_(entries,updateId){
  if(!entries.length)return;
  const sh=bfSheet_();const stamp=bfDate_(bfClock_(),'yyyy-MM-dd HH:mm:ss');
  const values=entries.map(function(e,i){
    const id=bfEntryId_(updateId,i,entries.length);
    const meta=Object.assign({},e.meta||{}, {source_update_id:String(updateId)});
    return [stamp,bfSafe_(e.desc),e.amount,e.category||'System',id,e.kind,e.fund||'','Active',e.account||BF.defaultAccount,
      e.subcategory||'',e.destination||'',bfJson_(meta),e.at||bfDate_()];
  });
  const start=sh.getLastRow()+1,need=start+values.length-1,max=sh.getMaxRows();
  if(need>max){
    const add=Math.max(need-max,500);
    sh.insertRowsAfter(max,add);
    sh.getRange(max+1,3,add,1).setNumberFormat(bfMoneyFmt_());
    sh.getRange(max+1,5,add,1).setNumberFormat('@');
  }
  sh.getRange(start,1,values.length,BF.headers.length).setValues(values);
  SpreadsheetApp.flush();
}
function bfAlready_(rows,updateId){const id=String(updateId);return rows.some(function(r){return r.id===id||r.id.indexOf(id+':')===0;});}

/** Applies legacy Undone plus immutable Cancel/Correction rows, merging nested meta patches safely. */
function bfEffective_(rows){
  const cancels={},corrections={};
  rows.forEach(function(r){if(r.status!=='Undone'&&r.kind==='Cancel')cancels[String(r.meta.ref)]=true;});
  rows.forEach(function(r){
    if(r.status==='Undone')return;
    if(r.kind==='Correction'&&!cancels[r.id]){
      const ref=String(r.meta.ref),prev=corrections[ref]||{},patch=r.meta.patch||{};
      const mergedMeta=(prev.meta||patch.meta)?Object.assign({},prev.meta||{},patch.meta||{}):undefined;
      corrections[ref]=Object.assign({},prev,patch);
      if(mergedMeta)corrections[ref].meta=mergedMeta;
    }
  });
  return rows.filter(function(r){return r.status!=='Undone'&&!cancels[r.id]&&r.kind!=='Cancel'&&r.kind!=='Correction';})
    .map(function(r){
      const patch=corrections[r.id];
      if(!patch)return r;
      const out=Object.assign({},r,patch);
      if(patch.meta)out.meta=Object.assign({},r.meta||{},patch.meta);
      return out;
    });
}
/** Single-pass ledger index so projections iterate effective rows & monthly buckets once per request. */
function bfIndex_(rowsOrIdx){
  if(rowsOrIdx&&rowsOrIdx._idx)return rowsOrIdx;
  const rows=Array.isArray(rowsOrIdx)?rowsOrIdx:[];
  const effective=bfEffective_(rows),byMonth={};
  let startMonth=null;
  effective.forEach(function(r){
    const m=String(r.at||'').slice(0,7);
    if(m){if(!byMonth[m])byMonth[m]=[];byMonth[m].push(r);}
    if(!startMonth&&r.kind==='OpeningBalance'&&m)startMonth=m;
  });
  return {_idx:true,raw:rows,effective:effective,byMonth:byMonth,startMonth:startMonth};
}
function bfTx_(rowsOrIdx){return bfIndex_(rowsOrIdx).effective.filter(function(r){return ['Action','BudgetRule','AccountCreate','Reminder','ReminderDelete','ResetMarker'].indexOf(r.kind)<0;});}
function bfApply_(baseOrIdx,events){
  const base=(baseOrIdx&&baseOrIdx._idx)?baseOrIdx.raw:baseOrIdx;
  const sim=events.map(function(e,i){return Object.assign({id:'sim-'+i,status:'Active',idx:base.length+i},e);});
  return bfEffective_(base.concat(sim));
}

/** Ledger projections: deterministic, no writes. */
function bfFunds_(rowsOrIdx){
  const funds={emergency:{name:'emergency',balance:0,target:null,closed:false}};
  bfIndex_(rowsOrIdx).effective.forEach(function(r){
    if(['FundAllocation','FundRelease','FundExpense','FundTarget','FundClose','Refund','Sweep'].indexOf(r.kind)<0)return;
    const name=bfName_(r.fund);
    if(!name)return;
    if(!funds[name])funds[name]={name:name,balance:0,target:null,closed:false};
    if(r.kind==='FundTarget'){funds[name].target=r.amount>0?r.amount:null;funds[name].closed=false;}
    else if(r.kind==='FundAllocation'||r.kind==='Sweep'){funds[name].balance+=r.amount;funds[name].closed=false;}
    else if(r.kind==='FundRelease'||r.kind==='FundExpense')funds[name].balance-=r.amount;
    else if(r.kind==='Refund'&&r.meta.fundRefund)funds[name].balance+=r.amount;
    else if(r.kind==='FundClose'){funds[name].closed=true;funds[name].target=null;}
  });
  return funds;
}
function bfReserved_(funds){return Object.keys(funds).reduce(function(n,k){return n+funds[k].balance;},0);}
function bfFundLabel_(name){
  const n=bfName_(name);
  if(n==='emergency')return 'Emergency';
  if(n===BF.investFund)return 'Siap Invest';
  return bfCap_(name);
}
function bfVisibleFunds_(funds){
  return Object.keys(funds).sort(function(a,b){
    if(a==='emergency')return -1;if(b==='emergency')return 1;
    if(a===BF.investFund)return -1;if(b===BF.investFund)return 1;
    return a.localeCompare(b);
  })
    .map(function(k){return funds[k];})
    .filter(function(f){return !(f.closed&&f.balance===0)&&(f.balance!==0||f.target!==null||f.name==='emergency');});
}
/** Bagi dana ke Emergency sampai target penuh, lalu sinking fund bertarget (sisa terkecil dulu), sisanya ke Siap Invest. */
function bfDistributeEmergencyOverflow_(funds,amount){
  const total=Math.round(Number(amount)||0);
  if(total<=0)return [];
  const em=funds&&funds.emergency;
  if(!em||em.target===null||em.target===undefined||em.target<=0)return [{fund:'emergency',amount:total}];
  const plan=[];
  let rem=total;
  const emNeed=Math.max(0,em.target-em.balance);
  if(emNeed>0){
    const fill=Math.min(emNeed,rem);
    plan.push({fund:'emergency',amount:fill});
    rem-=fill;
  }
  if(rem>0){
    const targets=Object.keys(funds).filter(function(k){
      const f=funds[k];
      return k!=='emergency'&&k!==BF.investFund&&f&&!f.closed&&f.target!==null&&f.target>0&&f.balance<f.target;
    }).map(function(k){return funds[k];}).sort(function(a,b){
      const ga=a.target-a.balance,gb=b.target-b.balance;
      return ga!==gb?ga-gb:a.name.localeCompare(b.name);
    });
    for(let i=0;i<targets.length&&rem>0;i++){
      const f=targets[i],need=Math.max(0,f.target-f.balance);
      const fill=Math.min(need,rem);
      if(fill>0){plan.push({fund:f.name,amount:fill});rem-=fill;}
    }
  }
  if(rem>0){
    plan.push({fund:BF.investFund,amount:rem});
  }
  return plan;
}
function bfFormatSweepPlan_(items){
  if(!items||!items.length)return 'ke Emergency';
  if(items.length===1&&items[0].fund==='emergency')return 'ke Emergency';
  return '('+items.map(function(x){return bfFundLabel_(x.fund)+' '+bfRp_(x.amount);}).join(' · ')+')';
}
function bfAccounts_(rowsOrIdx){
  const idx=bfIndex_(rowsOrIdx),result={[bfName_(BF.defaultAccount)]:0};
  const effective=idx.effective,openingAt={};
  effective.forEach(function(r,i){if(r.kind==='OpeningBalance'){
    const account=bfName_(r.account || BF.defaultAccount);
    openingAt[account]=i;
  }});
  Object.keys(openingAt).forEach(function(account){result[account]=effective[openingAt[account]].amount;});
  effective.forEach(function(r,i){
    const account=bfName_(r.account||BF.defaultAccount);
    if(!(account in result))result[account]=0;
    if(r.kind==='AccountCreate'&&!(bfName_(r.desc) in result))result[bfName_(r.desc)]=0;
    if(i<=(openingAt[account]===undefined?-1:openingAt[account]))return;
    if(['Income','Refund','InvestmentSell','BalanceAdjustment','LoanBorrow','LoanCollect'].indexOf(r.kind)>=0)result[account]+=r.amount;
    if(['Expense','FundExpense','InvestmentBuy','LoanLend','LoanRepay'].indexOf(r.kind)>=0)result[account]-=r.amount;
    if(r.kind==='Transfer'){
      result[account]-=r.amount;
      if(!(r.destination in result))result[r.destination]=0;
      result[r.destination]+=r.amount;
    }
  });
  const liquid=Object.keys(result).reduce(function(n,k){return n+result[k];},0);
  const funds=bfFunds_(idx);
  return {byAccount:result,total:liquid,reserved:bfReserved_(funds),free:liquid-bfReserved_(funds),funds:funds,
    hasOpening:Object.keys(openingAt).length>0};
}
function bfRatioAt_(rowsOrIdx,at){
  const date=String(at||bfDate_());let selected=BF.ratio.slice(),best='';
  bfIndex_(rowsOrIdx).effective.forEach(function(r){
    if(r.kind!=='BudgetRule')return;
    const effective=String(r.meta.effective||r.at);
    if(effective<=date&&effective>=best&&Array.isArray(r.meta.ratio)&&r.meta.ratio.length===4){
      selected=r.meta.ratio.map(Number);best=effective;
    }
  });
  return selected;
}
function bfBudget_(rowsOrIdx,month){
  const idx=bfIndex_(rowsOrIdx),monthRows=idx.byMonth[month]||[];
  let income=0,needs=0,wants=0,unknown=0,refund=0,expenseFund=0,contrib=0,released=0,swept=0,debtFlow=0;
  const planned=[0,0,0,0];const categories={};const subcats={};
  monthRows.forEach(function(r){
    if(r.kind==='Income'){
      income+=r.amount;
      const allocation=Array.isArray(r.meta.allocation)?r.meta.allocation:bfBudgetParts_(r.amount,BF.ratio);
      for(let i=0;i<4;i++)planned[i]+=allocation[i];
    }
    if(r.kind==='Sweep'){swept+=r.amount;contrib+=r.amount;}
    if(r.kind==='FundAllocation')contrib+=r.amount;
    if(r.kind==='FundRelease'&&!(r.meta&&r.meta.forInvest))released+=r.amount;
    if(r.kind==='Expense'||r.kind==='FundExpense'||r.kind==='Refund'){
      const sign=r.kind==='Refund'?-1:1;
      if(r.kind==='FundExpense')expenseFund+=r.amount;
      if(r.kind==='Expense'||r.kind==='Refund'){
        if(r.category==='Needs')needs+=sign*r.amount;
        else if(r.category==='Wants')wants+=sign*r.amount;
        else unknown+=sign*r.amount;
      }
      const cat=r.category||'Uncategorized',sub=r.subcategory||bfSub_(r.desc);
      categories[cat]=(categories[cat]||0)+sign*r.amount;
      subcats[sub]=(subcats[sub]||0)+sign*r.amount;
      refund+=r.kind==='Refund'?r.amount:0;
    }
    if(r.kind==='LoanBorrow'||r.kind==='LoanCollect')debtFlow+=r.amount;
    else if(r.kind==='LoanLend'||r.kind==='LoanRepay')debtFlow-=r.amount;
  });
  const spent=Object.values(categories).reduce(function(a,b){return a+b;},0);
  const manualContrib=(contrib-swept)-released;
  const extraFromBudget=Math.max(0,swept-Math.max(0,planned[2]-Math.max(0,manualContrib)));
  return {month:month,income:income,planned:planned,needs:needs,wants:wants,unknown:unknown,
    spent:spent,refund:refund,fundSpent:expenseFund,contrib:contrib,released:released,
    manualContrib:manualContrib,netContrib:contrib-released,swept:swept,savingLimit:planned[2]+extraFromBudget,
    needsLeft:planned[0]-needs,wantsLeft:planned[1]-wants,categories:categories,subcategories:subcats,
    cashFlow:income-spent,debtCashFlow:debtFlow};
}
function bfCheckState_(rowsOrIdx){
  const idx=bfIndex_(rowsOrIdx),s=bfAccounts_(idx);
  if(s.hasOpening){
    if(s.total<0)throw new Error('Saldo likuid menjadi negatif.');
    if(s.free<0)throw new Error('Uang bebas tidak cukup; dana fund tidak boleh terpakai diam-diam.');
  }
  Object.keys(s.funds).forEach(function(k){if(s.funds[k].balance<0)throw new Error('Saldo fund '+k+' tidak cukup.');});
  bfLoans_(idx);
  return s;
}
function bfAllStats_(rowsOrIdx){
  const idx=bfIndex_(rowsOrIdx),account=bfAccounts_(idx),loans=bfLoans_(idx);
  return {account:account,loans:loans,netWorth:account.total+loans.receivable-loans.payable};
}
function bfSub_(desc){
  const s=String(desc||'').toLowerCase();
  if(/\b(makan|nasi|sarapan|kopi|minum|restoran|resto|warung|warteg|kedai|rumah makan|rm|depot|warmindo|burjo|angkringan|kantin|catering|snack|jajan|ayam|geprek|pecel|lalapan|penyet|padang|bubur|nasgor|nasi uduk|nasi kuning|es teh|gofood|grabfood|shopeefood|bakso|mie|soto|sate|galon|boba|starbucks|fore|kenangan|cafe|kafe|coffee|bakery|roti|martabak|dimsum|sushi|ramen|es krim|gelato|kfc|mcd|hokben|mixue|chatime|janji jiwa|tuku|point coffee|familymart|lawson)\b/.test(s))return 'Food & Drink';
  if(/\b(bensin|spbu|pertamina|shell|vivo|bp|parkir|parkiran|ojek|gojek|grab|bluebird|transport|motor|kereta|krl|kai|mrt|lrt|transjakarta|whoosh|bus|ojol|tol|servis|tambal|oli|bengkel|cuci motor|cuci mobil)\b/.test(s))return 'Transport';
  if(/\b(game|games|stik|controller|steam|playstation|nintendo|film|bioskop|xxi|cgv|cinepolis|hiburan|nongkrong|konser|karaoke|billiard|bowling|timezone|netflix|spotify|youtube|disney|viu|vidio|novel|liburan)\b/.test(s))return 'Entertainment';
  if(/\b(buku|kuliah|kursus|sekolah|fotokopi|pendidikan)\b/.test(s))return 'Education';
  if(/\b(listrik|air|pulsa|internet|wifi|tagihan|langganan|kos|kost|kontrakan|token|pln|pdam|indihome|biznet|myrepublic|firstmedia|telkomsel|xl|indosat|by\.u|smartfren|kuota|bpjs|pajak|iuran)\b/.test(s))return 'Bills';
  if(/\b(obat|dokter|apotek|kimia farma|k24|guardian|watsons|halodoc|alodokter|kesehatan|klinik|puskesmas|rumah sakit|fisioterapi|vitamin)\b/.test(s))return 'Health';
  if(/\b(laundry|barber|potong rambut|cukur|pangkas|salon|spa|skincare|gym|fitness|pilates)\b/.test(s))return 'Personal';
  if(/\b(belanja|baju|sepatu|sabun|shampoo|barang|indomaret|alfamart|alfamidi|superindo|hypermart|transmart|supermarket|minimarket|mr diy|miniso|uniqlo|h&m|zara|ace hardware|azko|ikea|gramedia|toko|shopee|tokopedia|blibli|lazada|tiktok shop)\b/.test(s))return 'Shopping';
  return 'Other';
}
function bfCat_(desc){
  const s=String(desc||'').toLowerCase();
  if(/\b(game|games|nongkrong|kopi|cafe|kafe|coffee|bioskop|xxi|cgv|cinepolis|film|hiburan|controller|stik|topup game|liburan|novel|konser|karaoke|billiard|bowling|timezone|steam|playstation|nintendo|gofood|grabfood|shopeefood|boba|starbucks|fore|kenangan|kfc|mcd|hokben|mixue|chatime|janji jiwa|tuku|point coffee|bakery|martabak|dimsum|sushi|ramen|es krim|gelato|netflix|spotify|youtube|disney|viu|vidio|shopee|tokopedia|blibli|lazada|tiktok shop|mr diy|miniso|uniqlo|h&m|zara|gramedia|salon|spa|gym|fitness|pilates)\b/.test(s))return 'Wants';
  if(/\b(makan|sarapan|siang|malam|nasi|kedai|rumah makan|rm|depot|warmindo|burjo|angkringan|kantin|geprek|pecel|lalapan|penyet|padang|bubur|nasgor|nasi uduk|nasi kuning|bensin|spbu|pertamina|shell|vivo|bp|transport|parkir|parkiran|krl|kai|mrt|lrt|transjakarta|bengkel|sabun|listrik|pulsa|air|minum|obat|apotek|kimia farma|k24|puskesmas|rumah sakit|buku|sekolah|kuliah|fotokopi|internet|wifi|bakso|mie|soto|sate|warteg|galon|ojol|tol|servis|tambal|oli|kos|kost|kontrakan|token|pln|pdam|indihome|biznet|myrepublic|firstmedia|telkomsel|xl|indosat|by\.u|smartfren|kuota|bpjs|pajak|iuran|laundry|klinik|vitamin)\b/.test(s))return 'Needs';
  return 'Uncategorized';
}
function bfRuleKey_(s){return bfName_(s).replace(/[.,;:!?]+$/,'');}
/** Aturan kategori, subkategori, & alias merchant milik pengguna, dibangun ulang dari ledger.
 *  Setiap entri: { key, category: 'Needs'|'Wants'|'', subcategory: string, alias: string, id }. */
function bfRules_(rows){
  const canceled=bfCanceledMap_(rows),rules={},byId={};
  rows.forEach(function(r){byId[r.id]=r;});
  rows.forEach(function(r){
    if(r.status==='Undone'||canceled[r.id])return;
    let rule=null;
    if(r.kind==='CategoryRule')rule=r.meta;
    else if(r.kind==='Expense'&&r.meta&&r.meta.rule)rule=r.meta.rule;
    else if(r.kind==='Correction'){
      const t=byId[String(r.meta.ref)],patch=r.meta.patch||{};
      if(r.meta.rule)rule=r.meta.rule;
      else if(t&&t.kind==='Expense'&&t.category==='Uncategorized'&&(patch.category==='Needs'||patch.category==='Wants'))rule={key:t.desc,category:patch.category};
    }
    if(!rule||!rule.key)return;
    const key=bfRuleKey_(rule.key);
    const cat=(rule.category==='Needs'||rule.category==='Wants')?rule.category:'';
    const sub=bfClean_(rule.subcategory||'');
    const alias=bfClean_(rule.alias||'');
    if(!cat&&!sub&&!alias){delete rules[key];return;}
    const prev=rules[key]||{key:key,category:'',subcategory:'',alias:'',id:r.id};
    rules[key]={key:key,category:cat||prev.category,subcategory:sub||prev.subcategory,alias:alias||prev.alias,id:r.id};
  });
  return rules;
}
function bfRuleFor_(rules,desc){
  const d=bfRuleKey_(desc);let best=null;
  Object.keys(rules).forEach(function(k){
    if((d===k||d.indexOf(k+' ')===0)&&(!best||k.length>best.key.length))best=rules[k];
  });
  return best;
}
function bfCap_(s){s=bfClean_(s);return s?s.charAt(0).toUpperCase()+s.slice(1):'';}
function bfShort_(s,n){s=String(s||'');return s.length>n?s.slice(0,n-1)+'…':s;}

/** Natural-language parsing. */
function bfWhen_(message,baseDate){
  let s=bfClean_(message),at=bfDate_(baseDate||bfClock_());
  let m=s.match(/^(?:kemarin)\s+(.+)$/i);
  if(m){const d=bfDateFromISO_(at);d.setDate(d.getDate()-1);return {text:m[1],date:bfDate_(d)};}
  m=s.match(/^(\d{4}-\d\d-\d\d)\s+(.+)$/);
  if(m){const d=bfDateFromISO_(m[1]);return bfDate_(d)===m[1]?{text:m[2],date:m[1]}:null;}
  m=s.match(/^(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?\s+(.+)$/i);
  if(m&&BF_MONTHS[m[2].toLowerCase()]){
    const month=BF_MONTHS[m[2].toLowerCase()],day=Number(m[1]);let year=Number(m[3]||at.slice(0,4));
    let iso=year+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');
    if(!m[3]&&iso>at){year-=1;iso=year+iso.slice(4);}
    if(bfDate_(bfDateFromISO_(iso))!==iso)return null;
    return {text:m[4],date:iso};
  }
  return {text:s,date:at};
}
function bfSplit_(text){return String(text).split(/\s*[,;]\s+(?=[^,;]+)/).map(function(s){return s.trim();}).filter(Boolean);}
function bfOverride_(text){
  const m=String(text).match(/^(.*?)\s*\((needs|wants)\)\s*$/i);
  return m?{text:m[1].trim(),category:m[2].toLowerCase()==='needs'?'Needs':'Wants'}:{text:String(text).trim(),category:null};
}
function bfParse_(sentence,baseDate){
  let plus=false,input=bfClean_(sentence);
  if(input.charAt(0)==='+'){plus=true;input=input.slice(1).trim();}
  const dateObj=bfWhen_(input,baseDate);if(!dateObj)return null;
  let rest=dateObj.text;
  if(rest.charAt(0)==='+'){if(plus)return null;plus=true;rest=rest.slice(1).trim();}
  const account=bfName_(BF.defaultAccount);
  const ov=bfOverride_(rest);const text=ov.text,at=dateObj.date;
  const sum='((?:rp\\.?\\s*)?[\\d.,]+\\s*(?:k|rb|ribu|jt|juta)?)';
  const plusError={type:'error',message:'Awalan + hanya untuk pemasukan. Perintah fund ditulis tanpa +, misalnya: alokasi emergency 50k.'};
  let m;
  m=text.match(/^(?:hapus|tutup)\s+fund\s+(.+)$/i);
  if(m){
    if(plus||ov.category)return {type:'error',message:'Gunakan format: hapus fund kursi (atau /hapusfund kursi).'};
    return {type:'fundClose',name:bfName_(m[1])};
  }
  m=text.match(new RegExp('^(tarik\\s+)?(?:invest|investasi)\\s+'+sum+'$','i'));
  if(m){
    if(plus)return {type:'error',message:'Awalan + hanya untuk pemasukan. Setoran investasi: invest 165k; penarikan: tarik invest 100k.'};
    if(ov.category)return {type:'error',message:'Investasi bukan Needs/Wants. Tulis tanpa (needs)/(wants), misalnya: invest 165k.'};
    const amount=bfMoney_(m[2]);
    return bfPositive_(amount)?{type:m[1]?'investSell':'investBuy',amount:amount,at:at}:null;
  }
  if(/^(?:target|alokasi|tabung|tarik)\s+(?:invest|investasi)(?:\s|$)/i.test(text))return {type:'error',message:BF_INVEST_HINT};
  m=text.match(new RegExp('^target\\s+(.+?)\\s+'+sum+'$','i'));
  if(m)return plus?plusError:bfAction_('target',m[1],m[2],at,ov.category);
  m=text.match(new RegExp('^(?:alokasi|tabung)\\s+(.+?)\\s+'+sum+'$','i'));
  if(m)return plus?plusError:bfAction_('fundAllocate',m[1],m[2],at,ov.category);
  m=text.match(new RegExp('^tarik\\s+(.+?)\\s+'+sum+'$','i'));
  if(m)return plus?plusError:bfAction_('fundRelease',m[1],m[2],at,ov.category);
  m=text.match(new RegExp('^(beli\\s+.+?)\\s+'+sum+'\\s+dari\\s+fund(?:\\s+(.+))?$','i'));
  if(m&&plus)return plusError;
  if(m){const amount=bfMoney_(m[2]);const name=bfName_(m[3]||m[1].replace(/^beli\s+/i,''));
    return bfPositive_(amount)&&bfValidName_(name)?{type:'fundExpense',desc:m[1],name:name,amount:amount,category:ov.category||bfCat_(m[1]),at:at,account:account}:null;}
  if(/^(pinjem|pinjam|dipinjem|dipinjam)\s/i.test(text))return {type:'error',message:bfLoanHint_()};
  m=text.match(new RegExp('^(.+?)\\s+'+sum+'$','i'));
  if(!m)return null;
  const desc=bfClean_(m[1]),amount=bfMoney_(m[2]);
  if(!bfPositive_(amount)||!desc||desc.length>120)return null;
  const hint=bfIntentHint_(desc);
  if(hint)return {type:'error',message:hint};
  const amountLike=desc.match(BF_AMOUNT_IN_TEXT);
  if(amountLike)return {type:'error',message:'Ada angka yang terlihat seperti nominal di deskripsi ("'+amountLike[0].trim()+'"). Kalau ini dua transaksi, pisahkan dengan koma + spasi atau baris baru.'};
  const kind=plus||/^(gaji|gajian|salary|income|pemasukan|pendapatan|honor|fee|bonus|upah|bayaran)(\b|$)/i.test(desc)?'Income':'Expense';
  if(kind==='Income'&&ov.category)return null;
  return {type:'transaction',kind:kind,desc:desc,amount:amount,category:kind==='Income'?'Income':(ov.category||bfCat_(desc)),
    explicit:!!ov.category,subcategory:kind==='Expense'?bfSub_(desc):'Income',at:at,account:account};
}
function bfLoanHint_(){return 'Format: pinjem 10k iqbal · balikin 10k iqbal · iqbal pinjem 10k · iqbal balikin 10k.';}
const BF_INVEST_HINT='Investasi bukan fund dan tidak memakai keterangan. Setoran: invest 165k. Penarikan: tarik invest 100k.';
function bfIntentHint_(desc){
  const s=bfName_(desc);
  if(/^(hapus|tutup)\s+fund$/.test(s))return 'Sebutkan nama fund yang ingin ditutup. Contoh: hapus fund kursi atau /hapusfund kursi.';
  if(/^(tarik )?(invest|investasi)( |$)/.test(s))return BF_INVEST_HINT;
  if(/^(tabung|nabung|alokasi|target|tarik)$/.test(s))return 'Sebutkan nama fund. Contoh: alokasi emergency 50k, target hp 1jt, tarik hp 20k.';
  if(/^(pinjem|pinjam|dipinjem|dipinjam)$/.test(s)||/^bayar (utang|hutang|piutang)(\s|$)/.test(s)||/(^|\s)(balikin|balikin uang|ngembaliin|bayar piutang)$/.test(s))return bfLoanHint_();
  return '';
}
function bfValidName_(s){return !!s&&s.length<=60&&/^[\p{L}\p{N}][\p{L}\p{N} _.-]*$/u.test(s);}
function bfAction_(type,name,raw,at,override){const n=bfName_(name),a=bfMoney_(raw);return !override&&bfValidName_(n)&&bfPositive_(a)?{type:type,name:n,amount:a,at:at}:null;}
function bfMoneyInput_(s){const amount=bfMoney_(s);if(amount===null)throw new Error('Nominal tidak valid. Contoh: 25000 atau 25k.');return amount;}
function bfInvestBuyEvents_(state,amount,at,extraMeta){
  bfAssert_(state.hasOpening,'Masukkan /saldoawal dulu sebelum mencatat setoran investasi.');
  const siapBal=(state.funds[BF.investFund]&&state.funds[BF.investFund].balance)||0;
  const fromSiap=Math.min(amount,siapBal);
  const fromFree=amount-fromSiap;
  bfAssert_(state.free>=fromFree,'Uang bebas tidak cukup untuk setoran ini: '+bfRp_(state.free)+(siapBal>0?' (+ Siap Invest '+bfRp_(siapBal)+')':'')+'. Dana di Funds tidak dipakai diam-diam.');
  const events=[];
  if(fromSiap>0){
    events.push(bfNew_('FundRelease','Pakai Siap Invest',fromSiap,{fund:BF.investFund,category:'Investment',at:at,meta:{forInvest:true}}));
  }
  const meta=Object.assign(fromSiap>0?{fromSiapInvest:fromSiap}:{},extraMeta||{});
  events.push(bfNew_('InvestmentBuy','Setor investasi',amount,{category:'Investment',at:at,meta:meta}));
  return events;
}
function bfNewEvents_(input,rows){
  const parsed=[];
  String(input).split(/\r?\n/).map(bfClean_).filter(Boolean).forEach(function(line){
    bfSplit_(line).forEach(function(s){parsed.push(bfParse_(s));});
  });
  const failed=parsed.filter(function(x){return x&&x.type==='error';})[0];
  if(failed)throw new Error(failed.message+' Tidak ada transaksi disimpan.');
  if(!parsed.length||parsed.some(function(x){return !x;}))throw new Error('Ada format transaksi yang belum dikenali. Ketik /help. Tidak ada transaksi disimpan.');
  if(parsed.some(function(x){return x.type==='fundClose';}))throw new Error('Penutupan fund harus ditulis di pesan tersendiri, misalnya: hapus fund kursi.');
  const result=[],rules=bfRules_(rows);
  parsed.forEach(function(a){
    const proposed=bfApply_(rows,result);
    const state=bfAccounts_(proposed),funds=state.funds;
    if(a.type==='target'){
      bfAssert_(a.name!==BF.investFund,'Siap Invest terisi otomatis dari kelebihan Emergency & sinking fund.');
      result.push(bfNew_('FundTarget','Target '+a.name,a.amount,{fund:a.name,at:a.at,category:'Fund'}));
    } else if(a.type==='fundAllocate'){
      bfAssert_(state.hasOpening,'Masukkan /saldoawal sebelum mengalokasikan dana.');
      bfAssert_(a.name!==BF.investFund,'Siap Invest terisi otomatis dari kelebihan Emergency & sinking fund.');
      bfAssert_(a.name==='emergency'||(!!funds[a.name]&&!funds[a.name].closed),'Fund belum ada atau sudah ditutup; buat dengan: target '+a.name+' 200k');
      bfAssert_(state.free>=a.amount,'Saldo bebas tidak cukup: '+bfRp_(state.free));
      if(a.name==='emergency'){
        const plan=bfDistributeEmergencyOverflow_(funds,a.amount);
        plan.forEach(function(p){result.push(bfNew_('FundAllocation','Alokasi '+p.fund,p.amount,{fund:p.fund,at:a.at,category:'Fund'}));});
      } else {
        result.push(bfNew_('FundAllocation','Alokasi '+a.name,a.amount,{fund:a.name,at:a.at,category:'Fund'}));
      }
    } else if(a.type==='fundRelease'){
      bfAssert_(!!funds[a.name]&&funds[a.name].balance>=a.amount,'Saldo fund tidak cukup. Cek /saldo.');
      result.push(bfNew_('FundRelease','Tarik '+a.name,a.amount,{fund:a.name,at:a.at,category:'Fund'}));
    } else if(a.type==='fundExpense'){
      bfAssert_(!!funds[a.name]&&funds[a.name].balance>=a.amount,'Saldo '+a.name+' tidak cukup.');
      const rule=bfRuleFor_(rules,a.desc),sub=(rule&&rule.subcategory)||bfSub_(a.desc);
      result.push(bfNew_('FundExpense',a.desc,a.amount,{fund:a.name,category:a.category,subcategory:sub,account:a.account,at:a.at}));
    } else if(a.type==='investBuy'){
      bfInvestBuyEvents_(state,a.amount,a.at).forEach(function(e){result.push(e);});
    } else if(a.type==='investSell'){
      bfAssert_(state.hasOpening,'Masukkan /saldoawal dulu sebelum mencatat penarikan investasi.');
      result.push(bfNew_('InvestmentSell','Tarik investasi',a.amount,{category:'Investment',at:a.at}));
    } else {
      const meta=a.kind==='Income'?{allocation:bfBudgetParts_(a.amount,bfRatioAt_(proposed,a.at))}:{};
      let category=a.category,subcategory=a.subcategory;
      if(a.kind==='Expense'){
        const rule=bfRuleFor_(rules,a.desc);
        if(rule){
          if(!a.explicit&&rule.category){category=rule.category;meta.catRule=rule.key;}
          if(rule.subcategory){subcategory=rule.subcategory;meta.subRule=rule.key;}
        }
      }
      result.push(bfNew_(a.kind,a.desc,a.amount,{category:category,subcategory:subcategory,account:a.account,at:a.at,meta:meta}));
    }
    bfCheckState_(bfApply_(rows,result));
  });
  return result;
}

/** Pending inline action state in ScriptProperties (expires after 10 minutes). */
function bfPutPending_(payload){
  const props=PropertiesService.getScriptProperties();
  const tok=Utilities.getUuid().replace(/-/g,'').slice(0,8);
  try{
    const all=props.getProperties(),now=Date.now();
    Object.keys(all).forEach(function(k){
      if(k.indexOf('BF_ACT_')===0){
        const v=bfObject_(all[k]);
        if(!v.ts||now-Number(v.ts)>15*60*1000)props.deleteProperty(k);
      }
    });
  }catch(_){}
  props.setProperty('BF_ACT_'+tok,bfJson_(Object.assign({ts:Date.now()},payload)));
  return tok;
}
function bfTakePending_(tok){
  if(!/^[a-f0-9]{6,16}$/i.test(String(tok||'')))return null;
  const props=PropertiesService.getScriptProperties(),key='BF_ACT_'+tok;
  const data=bfObject_(props.getProperty(key));
  if(!data.ts)return null;
  if(Date.now()-Number(data.ts)>10*60*1000){props.deleteProperty(key);throw new Error('Tombol ini sudah kedaluwarsa. Ulangi perintahmu.');}
  props.deleteProperty(key);
  return data;
}

/** Sinking fund close action (shared by bot command, natural text, callback, and Mini App). */
function bfCloseFundAction_(rows,rawName,confirmed){
  const name=bfName_(rawName);
  bfAssert_(!!name&&bfValidName_(name),'Sebutkan nama sinking fund yang ingin ditutup. Contoh: /hapusfund kursi.');
  bfAssert_(name!=='emergency'&&name!==BF.investFund,'Fund '+bfFundLabel_(name)+' tidak bisa ditutup.');
  const funds=bfFunds_(rows),f=funds[name];
  bfAssert_(!!f&&!f.closed,'Fund "'+name+'" tidak ditemukan atau sudah ditutup.');
  if(f.balance===0){
    const ev=bfNew_('FundClose','Tutup fund '+name,0,{fund:name,category:'Fund'});
    return bfResult_([ev],rows,'<b>Fund ditutup</b>\n'+bfHtml_(bfCap_(name)));
  }
  if(!confirmed){
    const tok=bfPutPending_({type:'fundClose',name:name});
    return {text:'<b>Tutup fund '+bfHtml_(bfCap_(name))+'</b>\nSaldo tersisa '+bfRp_(f.balance)+' akan dikembalikan ke uang bebas.',
      markup:{inline_keyboard:[[{text:'Kembalikan '+bfRp_(f.balance)+' & tutup',callback_data:'a:'+tok+':ok'},{text:'Batal',callback_data:'a:'+tok+':x'}]]}};
  }
  const bal=f.balance;
  const events=[
    bfNew_('FundRelease','Tarik '+name+' (tutup fund)',bal,{fund:name,category:'Fund'}),
    bfNew_('FundClose','Tutup fund '+name,0,{fund:name,category:'Fund'})
  ];
  return bfResult_(events,rows,'<b>Fund ditutup</b>\n'+bfHtml_(bfCap_(name))+' · sisa '+bfRp_(bal)+' kembali ke uang bebas');
}
function bfCloseFundMessage_(input,rows){
  const m=bfClean_(input).match(/^(?:hapus|tutup)\s+fund(?:\s+(.+))?$/i);
  if(!m)return null;
  if(!m[1])throw new Error('Sebutkan nama fund yang ingin ditutup. Contoh: hapus fund kursi.');
  return bfCloseFundAction_(rows,m[1],false);
}

/** Target lookup by #ID or description text (no ID required!). */
function bfResolveTarget_(rows,query,mode){
  const effective=bfIndex_(rows).effective;
  const candidates=mode==='expense'
    ?effective.filter(function(r){return r.kind==='Expense'||r.kind==='FundExpense';})
    :effective.filter(function(r){return BF_CANCELABLE.indexOf(r.kind)>=0;});
  const q=bfClean_(query||'').replace(/^#/,'');
  if(!q){
    bfAssert_(mode==='expense','Sebutkan nama atau ID transaksi. Contoh: /batal nasi goreng atau /batal 521424960.');
    const last=candidates.slice(-1)[0];
    bfAssert_(!!last,'Belum ada pengeluaran yang bisa dikoreksi.');
    return {target:last};
  }
  if(/^\d+(?::\d+)?$/.test(q)){
    const found=candidates.filter(function(r){return r.id===q;})[0];
    if(found)return {target:found};
    if(mode==='expense'&&effective.some(function(r){return r.id===q;}))
      throw new Error('#'+q+' bukan pengeluaran. Untuk transaksi lain: /batal '+q+' lalu catat ulang.');
    throw new Error((mode==='expense'?'Pengeluaran #':'Transaksi #')+q+' tidak ditemukan. Lihat /riwayat.');
  }
  const nq=bfName_(q),rev=candidates.slice().reverse();
  const sub=rev.filter(function(r){return bfName_(r.desc).indexOf(nq)>=0;});
  bfAssert_(sub.length>0,'Tidak ada transaksi yang cocok dengan "'+q+'". Cek /riwayat.');
  const exact=sub.filter(function(r){return bfName_(r.desc)===nq;});
  const matches=exact.length?exact:sub;
  if(matches.length===1)return {target:matches[0]};
  return {multiple:matches.slice(0,5)};
}
function bfPendingPick_(matches,actionSpec){
  const tok=bfPutPending_({type:'pick',action:actionSpec});
  const rows=matches.map(function(r){
    const d=Number(r.at.slice(8,10))+' '+bfLabel_(r.at).split(' ')[0];
    return [{text:d+' · '+bfShort_(r.desc,22)+' · '+bfRp_(r.amount),callback_data:'p:'+tok+':'+r.id}];
  });
  rows.push([{text:'Batal',callback_data:'p:'+tok+':x'}]);
  return {text:'Ditemukan beberapa transaksi yang cocok. Pilih yang dimaksud:',markup:{inline_keyboard:rows}};
}

/** Perintah yang dihapus. */
const BF_REMOVED_COMMANDS={
  '/review':'Ringkasan bulanan ada di /budget dan tombol Dashboard.',
  '/ceksaldo':'Pakai /sesuaikan SALDO_ASLI: bot menampilkan selisihnya lalu langsung menyamakan (bisa /undo).',
  '/pinjaman':'Pakai /hutang.',
  '/akun':'Multi-akun dihapus; semua saldo dihitung sebagai satu kas.',
  '/transfer':'Multi-akun dihapus; semua saldo dihitung sebagai satu kas.',
  '/rutin':'Pengingat rutin dihapus.',
  '/reset':'Reset dihapus supaya data tidak terhapus tanpa sengaja.'
};
function bfCommand_(raw,rows,chatId){
  const text=bfClean_(raw),cmd=text.split(/\s+/)[0].toLowerCase().split('@')[0];
  const params=text.includes(' ')?text.slice(text.indexOf(' ')+1).trim():'';
  const s=bfAccounts_(rows),month=bfMonth_();
  if(cmd==='/start'||cmd==='/help')return {text:bfHelp_()};
  if(cmd==='/saldo'||cmd==='/funds')return {text:bfRenderSaldo_(rows)};
  if(cmd==='/budget')return {text:bfRenderBudget_(rows,/^\d{4}-\d\d$/.test(params)?params:month)};
  if(cmd==='/riwayat'||cmd==='/recent')return {text:bfRenderRecent_(rows)};
  if(cmd==='/hutang')return bfLoanCommand_(params,rows,chatId);
  if(cmd==='/sesuaikan')return bfAdjustCommand_(params,rows);
  if(cmd==='/saldoawal'){
    const amount=bfMoneyInput_(params);
    bfAssert_(!s.hasOpening,'Saldo awal sudah ditetapkan. Kalau saldo tercatat beda dengan saldo asli, kirim /sesuaikan SALDO_ASLI.');
    const ev=bfNew_('OpeningBalance','Saldo awal',amount,{category:'Balance'});
    return bfResult_([ev],rows,'<b>Saldo awal</b>\n'+bfRp_(amount));
  }
  if(cmd==='/rasio'||cmd==='/setbudget')return bfRatioCommand_(cmd==='/setbudget'?params.replace(/\s+(sekarang|bulan-depan|bulan depan)$/i,''):params,rows);
  if(cmd==='/closing')return bfClosingCommand_(params,rows);
  if(cmd==='/hapusfund'||cmd==='/tutupfund')return bfCloseFundAction_(rows,params,false);
  if(cmd==='/needs'||cmd==='/wants')return bfSetCategoryCommand_(rows,params,cmd==='/needs'?'Needs':'Wants');
  if(cmd==='/kategori'){
    const m=params.match(/^(?:(.+?)\s+)?(needs|wants)$/i);
    bfAssert_(!!m,'Pakai /needs [nama/ID] atau /wants [nama/ID], misalnya /wants kopi.');
    return bfSetCategoryCommand_(rows,m[1]||'',m[2].toLowerCase()==='needs'?'Needs':'Wants');
  }
  if(cmd==='/sub'||cmd==='/subkategori')return bfSubcategoryCommand_(params,rows);
  if(cmd==='/edit')return bfEditCommand_(params,rows);
  if(cmd==='/undo')return bfUndoCommand_(rows);
  if(cmd==='/batal')return bfBatalCommand_(params,rows);
  if(cmd==='/aturan')return bfRuleCommand_(params,rows);
  if(cmd==='/defisit')return bfDeficitCommand_(params,rows);
  if(cmd==='/refund')return bfRefundCommand_(params,rows);
  if(cmd==='/cekemail'){
    const r=bfSyncGmail_({manual:true});
    return {text:r.sent>0?'<b>Cek email</b>\n'+r.sent+' mutasi baru dikirim.':
      '<b>Cek email</b>\nTidak ada mutasi baru ('+r.checked+' diperiksa'+(r.ignored?', '+r.ignored+' diabaikan':'')+').'};
  }
  if(cmd==='/backup'){const id=backupNow();return {text:'<b>Backup dibuat</b>\n<code>'+id+'</code>'};}
  if(BF_REMOVED_COMMANDS[cmd])throw new Error(cmd+' sudah dihapus. '+BF_REMOVED_COMMANDS[cmd]);
  throw new Error('Perintah belum dikenali. Ketik /help.');
}
function bfResult_(events,rows,message){bfCheckState_(bfApply_(rows,events));return {events:events,text:message};}

function bfRatioCommand_(p,rows){
  const cur=bfRatioAt_(rows,bfDate_()),fmt=function(r){return 'Needs '+r[0]+'% · Wants '+r[1]+'% · Saving '+r[2]+'% · Investment '+r[3]+'%';};
  if(!p)return {text:'<b>Rasio budget</b>\n'+fmt(cur)+'\n\n<i>Ubah: /rasio 50 30 20 atau /rasio 20 20 50 10</i>'};
  bfAssert_(!/^konfirmasi$/i.test(p),'Konfirmasi sekarang lewat tombol. Kirim /rasio 50 30 20 lalu pilih mulai kapan.');
  const m=p.match(/^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(?:\s+(\d{1,3}))?$/);
  bfAssert_(!!m,'Contoh: /rasio 50 30 20 atau /rasio 20 20 50 10 (Needs Wants Saving Investment).');
  const ratio=[+m[1],+m[2],+m[3],m[4]!==undefined?+m[4]:0],total=ratio.reduce(function(a,b){return a+b;},0);
  bfAssert_(ratio.every(function(n){return n>=0&&n<=100;})&&total===100,'Total persentase harus 100% (sekarang '+total+'%).');
  const key=ratio.join('.'),next=bfNextMonth_(bfMonth_());
  return {text:'<b>Rasio baru</b>\n'+fmt(ratio)+'\n<i>Sekarang: '+cur.join('/')+'</i>\nMulai kapan?',
    markup:{inline_keyboard:[[{text:'Mulai bulan ini',callback_data:'r:'+key+':now'},{text:'Mulai '+bfLabel_(next),callback_data:'r:'+key+':next'}],
      [{text:'Batal',callback_data:'r:x'}]]}};
}
function bfRatioButton_(rows,r,msg){
  const ratio=[+r[1],+r[2],+r[3],+r[4]],label=ratio.join('/');
  bfAssert_(ratio.every(function(n){return n>=0&&n<=100;})&&ratio.reduce(function(a,b){return a+b;},0)===100,'Rasio tidak valid.');
  const sent=Number(msg&&msg.date)*1000;
  bfAssert_(sent>0&&bfNow_().getTime()-sent<=10*60*1000,'Tombol ini sudah kedaluwarsa. Kirim /rasio lagi.');
  const today=bfDate_(bfNow_()),effective=r[5]==='now'?today:bfNextMonth_(today.slice(0,7))+'-01';
  const ev=bfNew_('BudgetRule','Rasio '+label,0,{meta:{ratio:ratio,effective:effective}});
  return {events:[ev],label:'Rasio '+label+' · mulai '+effective,
    toast:'Rasio '+label+' disimpan.'};
}
/** Pocket snapshot helpers for multi-wallet balance reconciliation (stored in Script Properties). */
const BF_DEFAULT_POCKETS=['wondr','Jago','BSI','DANA','GoPay','ShopeePay','Tunai'];
function bfGetPockets_(){
  const raw=bfObject_(PropertiesService.getScriptProperties().getProperty('BF_POCKETS_JSON'));
  if(Array.isArray(raw.items)&&raw.items.length){
    return {updatedAt:String(raw.updatedAt||''),items:raw.items.map(function(x){return {name:bfClean_(x.name||'').slice(0,40),amount:Math.max(0,Number(x.amount)||0)};}).filter(function(x){return !!x.name;})};
  }
  return {updatedAt:'',items:BF_DEFAULT_POCKETS.map(function(n){return {name:n,amount:0};})};
}
function bfSavePockets_(items){
  bfAssert_(Array.isArray(items)&&items.length>0,'Daftar kantong tidak boleh kosong.');
  const clean=items.map(function(x){
    const name=bfClean_(x&&x.name||'');
    bfAssert_(!!name&&name.length<=40,'Nama kantong tidak valid (1-40 karakter).');
    const amount=bfParseAmount_(x&&x.amount);
    bfAssert_(amount!==null&&amount>=0,'Nominal kantong "'+name+'" tidak valid.');
    return {name:name,amount:amount};
  });
  const saved={updatedAt:bfDate_(bfNow_(),'yyyy-MM-dd HH:mm'),items:clean};
  PropertiesService.getScriptProperties().setProperty('BF_POCKETS_JSON',bfJson_(saved));
  return saved;
}
function bfAdjustCommand_(p,rows){
  const raw=String(p||'').trim();
  bfAssert_(!!raw,'Contoh:\n• <code>/sesuaikan 1.500.000</code>\n• <code>/sesuaikan 500k + 300k + 125.500</code>\n• <code>/sesuaikan wondr 500k, jago 350k, tunai 100k</code>');
  const s=bfAccounts_(rows);
  let amount=null,reason='koreksi saldo',pockets=null;
  const sumToken='((?:rp\\.?\\s*)?[\\d.,]+\\s*(?:k|rb|ribu|jt|juta)?)';
  if(/[\n,]/.test(raw)&&/[a-zA-Z]/.test(raw)){
    const parts=raw.split(/[\r\n,;]+/).map(bfClean_).filter(Boolean);
    const items=[];
    parts.forEach(function(part){
      const pm=part.match(new RegExp('^(.+?)\\s+'+sumToken+'$','i'));
      bfAssert_(!!pm,'Format kantong tidak valid: "'+part+'". Contoh: wondr 500k, jago 350k, tunai 100k.');
      const nm=bfClean_(pm[1]),amt=bfMoneyInput_(pm[2]);
      bfAssert_(nm.length>=1&&nm.length<=40,'Nama kantong maksimal 40 karakter.');
      items.push({name:nm,amount:amt});
    });
    bfAssert_(s.hasOpening,'Belum ada saldo awal. Mulai dengan /saldoawal '+bfNum_(items.reduce(function(n,x){return n+x.amount;},0))+'.');
    pockets=bfSavePockets_(items).items;
    amount=pockets.reduce(function(n,x){return n+x.amount;},0);
    reason='cek saldo kantong';
  } else if(/\+/.test(raw)){
    const exprMatch=raw.match(new RegExp('^('+sumToken+'(?:\\s*\\+\\s*'+sumToken+')+)(?:\\s+(?:alasan\\s+)?(.+))?$','i'));
    bfAssert_(!!exprMatch,'Contoh: /sesuaikan 500k + 300k + 125.500 [alasan]');
    const terms=exprMatch[1].split('+').map(function(t){return bfMoneyInput_(t.trim());});
    amount=terms.reduce(function(a,b){return a+b;},0);
    reason=bfClean_(exprMatch[2]||'')||'koreksi saldo';
    bfAssert_(s.hasOpening,'Belum ada saldo awal. Mulai dengan /saldoawal '+bfNum_(amount)+'.');
  } else {
    const m=raw.match(new RegExp('^'+sumToken+'(?:\\s+(?:alasan\\s+)?(.+))?$','i'));
    bfAssert_(!!m,'Contoh: /sesuaikan 1.500.000 atau /sesuaikan wondr 500k, jago 350k, tunai 100k.');
    amount=bfMoneyInput_(m[1]);
    reason=bfClean_(m[2]||'')||'koreksi saldo';
    bfAssert_(s.hasOpening,'Belum ada saldo awal. Mulai dengan /saldoawal '+bfNum_(amount)+'.');
  }
  bfAssert_(reason.length<=80,'Alasan maksimal 80 karakter.');
  const diff=amount-s.total;
  const breakdown=pockets?'\n'+pockets.map(function(x){return '• '+bfHtml_(x.name)+' · '+bfRp_(x.amount);}).join('\n')+'\n':'';
  if(diff===0)return {text:'<b>Saldo cocok</b>\n'+bfRp_(s.total)+(pockets?breakdown:'')};
  bfAssert_(amount>=s.reserved,'Saldo asli '+bfRp_(amount)+' lebih kecil dari total Funds '+bfRp_(s.reserved)+
    '. Tarik dulu dana fund yang sudah terpakai (misalnya: tarik emergency 50k).');
  const meta={reason:reason,target:amount};
  if(pockets)meta.pockets=pockets;
  const ev=bfNew_('BalanceAdjustment','Penyesuaian: '+reason,diff,{account:bfName_(BF.defaultAccount),category:'Balance',meta:meta});
  return bfResult_([ev],rows,'<b>Penyesuaian saldo</b>'+breakdown+'\nTercatat '+bfRp_(s.total)+' → <b>'+bfRp_(amount)+'</b>\nSelisih <b>'+(diff>0?'+':'')+bfRp_(diff)+'</b>');
}

function bfSetCategoryTarget_(rows,original,category){
  const label=bfHtml_(bfShort_(original.desc,40))+' ('+bfRp_(original.amount)+')';
  if(original.category===category)return {events:[],text:label+' sudah '+category+'.'};
  const mKey=original.kind==='Expense'&&original.meta&&original.meta.merchantKey?bfRuleKey_(original.meta.merchantKey):'';
  const rule=mKey?{key:mKey,category:category}:null;
  const out=bfCorrect_(original,{category:category},rows,rule);
  out.text='<b>Diperbarui</b>\n'+label+' → <b>'+category+'</b>'+(rule?'\n<i>Aturan "'+bfHtml_(mKey)+'" → '+category+' disimpan</i>':bfRuleNote_(rows,original,category));
  return out;
}
function bfSetCategoryCommand_(rows,query,category){
  const res=bfResolveTarget_(rows,query,'expense');
  if(res.multiple)return bfPendingPick_(res.multiple,{cmd:'cat',category:category});
  return bfSetCategoryTarget_(rows,res.target,category);
}
function bfRuleNote_(rows,target,category){
  const raw=rows.filter(function(r){return r.id===target.id;})[0];
  return raw&&raw.kind==='Expense'&&raw.category==='Uncategorized'?
    '\n<i>Aturan "'+bfHtml_(bfRuleKey_(target.desc))+'" → '+category+' disimpan</i>':'';
}

function bfCanonicalSub_(raw){
  const n=bfName_(raw);
  for(let i=0;i<BF.subcategories.length;i++){if(BF.subcategories[i].toLowerCase()===n)return BF.subcategories[i];}
  return null;
}
function bfSubTarget_(rows,target,name){
  const patch={subcategory:name};
  const key=(target.meta&&target.meta.merchantKey)||bfRuleKey_(target.desc);
  const rule=target.kind==='Expense'?{key:key,subcategory:name}:null;
  const out=bfCorrect_(target,patch,rows,rule);
  out.text='<b>Subkategori diperbarui</b>\n'+bfHtml_(bfShort_(target.desc,40))+' · <b>'+bfHtml_(name)+'</b>'+
    (rule?'\n<i>Aturan "'+bfHtml_(rule.key)+'" disimpan</i>':'');
  return out;
}
function bfSubcategoryCommand_(p,rows){
  const raw=bfClean_(p);
  bfAssert_(!!raw,'Contoh: /sub Food & Drink (expense terakhir), /sub kopi Bills, atau /sub 521424960 Education.');
  let query='',subRaw='';
  const idMatch=raw.match(/^#?(\d+(?::\d+)?)\s+(.+)$/);
  if(idMatch){query=idMatch[1];subRaw=idMatch[2];}
  else {
    const exactKnown=bfCanonicalSub_(raw);
    if(exactKnown){subRaw=exactKnown;}
    else {
      const sortedSubs=BF.subcategories.slice().sort(function(a,b){return b.length-a.length;});
      let matchedKnown=null;
      for(let i=0;i<sortedSubs.length;i++){
        const sc=sortedSubs[i],suf=' '+sc.toLowerCase();
        if(raw.toLowerCase().endsWith(suf)&&raw.length>suf.length){
          query=raw.slice(0,raw.length-suf.length).trim();
          matchedKnown=sc;break;
        }
      }
      if(matchedKnown){subRaw=matchedKnown;}
      else if(!/\s/.test(raw)){subRaw=raw;}
      else throw new Error('Untuk menyebut nama transaksi, akhiri dengan subkategori standar ('+BF.subcategories.join(', ')+'). Contoh: /sub kopi Food & Drink.');
    }
  }
  const subName=bfCanonicalSub_(subRaw)||bfClean_(subRaw);
  bfAssert_(/^[\p{L}\p{N} &_.-]{2,50}$/u.test(subName),'Nama subkategori tidak valid (2-50 karakter).');
  const res=bfResolveTarget_(rows,query,'expense');
  if(res.multiple)return bfPendingPick_(res.multiple,{cmd:'sub',subcategory:subName});
  return bfSubTarget_(rows,res.target,subName);
}

function bfEditTarget_(rows,target,amount,category){
  const refunded=bfIndex_(rows).effective.filter(function(r){return r.kind==='Refund'&&String(r.meta.ref)===target.id;}).reduce(function(n,r){return n+r.amount;},0);
  bfAssert_(amount>=refunded,'Nominal baru lebih kecil dari total refund transaksi ini ('+bfRp_(refunded)+').');
  const patch={amount:amount};
  if(category)patch.category=category;
  bfAssert_(amount!==target.amount||(category&&category!==target.category),bfShort_(target.desc,30)+' sudah '+bfRp_(amount)+(category?' · '+category:'')+'. Tidak ada yang diubah.');
  const out=bfCorrect_(target,patch,rows);
  out.text='<b>Diperbarui</b>\n'+bfHtml_(bfShort_(target.desc,40))+' · '+bfRp_(target.amount)+' → <b>'+bfRp_(amount)+'</b>'+
    (category?' · '+category:'')+(category?bfRuleNote_(rows,target,category):'');
  return out;
}
function bfEditCommand_(p,rows){
  const m=String(p||'').match(/^(?:(.+?)\s+)?((?:rp\.?\s*)?[\d.,]+\s*(?:k|rb|ribu|jt|juta)?)(?:\s+(needs|wants))?$/i);
  bfAssert_(!!m,'Contoh: /edit kopi 15k, /edit kopi 15k wants, atau /edit 15k (expense terakhir).');
  const query=bfClean_(m[1]||''),lone=m[2].trim();
  const looksId=/^\d+$/.test(lone)&&(lone.length>=9||rows.some(function(r){return r.id===lone;}));
  bfAssert_(!!query||!looksId,'Sepertinya '+lone+' adalah ID. Tulis nominal barunya: /edit '+lone+' 15k. Untuk ganti kategori saja: /needs '+lone+' atau /wants '+lone+'.');
  const amount=bfMoneyInput_(m[2]);bfAssert_(bfPositive_(amount),'Nominal harus lebih dari 0.');
  const category=m[3]?(m[3].toLowerCase()==='needs'?'Needs':'Wants'):null;
  const res=bfResolveTarget_(rows,query,'expense');
  if(res.multiple)return bfPendingPick_(res.multiple,{cmd:'edit',amount:amount,category:category});
  return bfEditTarget_(rows,res.target,amount,category);
}
function bfCorrect_(target,patch,rows,rule){
  const meta={ref:target.id,patch:patch};
  if(rule)meta.rule=rule;
  const ev=bfNew_('Correction','Koreksi #'+target.id,0,{meta:meta});
  return bfResult_([ev],rows,'<b>Diperbarui</b>\n#'+target.id);
}

const BF_CANCELABLE=['Income','Expense','FundExpense','FundAllocation','FundRelease','FundTarget','FundClose','Correction','Refund',
  'Transfer','InvestmentBuy','InvestmentSell','Sweep','LoanBorrow','LoanLend','LoanRepay','LoanCollect','LoanDue','BalanceAdjustment','CategoryRule','CarryForgive'];
function bfDescribe_(r){
  if(r.kind==='Correction')return 'koreksi untuk #'+bfHtml_(String(r.meta.ref))+(r.meta.rule&&r.meta.rule.key?' beserta aturan "'+bfHtml_(r.meta.rule.key)+'"':'');
  return bfHtml_(r.desc)+(r.amount?' ('+bfRp_(r.amount)+')':'');
}
const BF_NOT_CANCELABLE={
  OpeningBalance:['saldo awal','Untuk mengoreksi saldo, kirim /sesuaikan SALDO_ASLI.'],
  BudgetRule:['perubahan rasio budget','Untuk mengubah rasio, kirim /rasio lagi.'],
  AccountCreate:['pembuatan akun (fitur lama)',''],
  Reminder:['pengingat rutin (fitur lama)',''],
  ReminderDelete:['penghapusan pengingat (fitur lama)',''],
  Cancel:['pembatalan','Kalau pembatalannya keliru, catat ulang transaksinya.'],
  Action:['catatan lama (hanya keterangan, tidak memengaruhi saldo)','']
};
function bfCanceledMap_(rows){
  const canceled={};
  rows.forEach(function(r){if(r.kind==='Cancel'&&r.status!=='Undone')canceled[String(r.meta.ref)]=true;});
  return canceled;
}
function bfNotCancelable_(r){
  const info=BF_NOT_CANCELABLE[r.kind]||['aksi '+r.kind,''];
  const label=r.kind==='Cancel'?'pembatalan lewat '+(r.meta.via==='batal'?'/batal':'/undo'):info[0];
  return {label:label,hint:info[1]};
}
function bfLastAction_(rows){
  const canceled=bfCanceledMap_(rows);
  for(let i=rows.length-1;i>=0;i--){
    const r=rows[i];
    if(r.status==='Undone'||canceled[r.id]||r.kind==='Action')continue;
    if(r.kind==='Cancel'&&r.meta.via!=='batal')continue;
    if(r.kind==='Sweep'&&r.meta.auto)continue;
    return r;
  }
  return null;
}
function bfUndoCommand_(rows){
  const last=bfLastAction_(rows);
  bfAssert_(!!last,'Tidak ada transaksi yang bisa dibatalkan.');
  if(BF_CANCELABLE.indexOf(last.kind)<0){
    const info=bfNotCancelable_(last);
    throw new Error('Aksi terakhir ('+info.label+') tidak bisa dibatalkan dengan /undo. '+(info.hint?info.hint+' ':'')+
      'Untuk membatalkan transaksi tertentu: /batal <nama atau ID>.');
  }
  const ev=bfNew_('Cancel','Undo #'+last.id,0,{meta:{ref:last.id}});
  return bfResult_([ev],rows,'<b>Dibatalkan</b>\n'+bfDescribe_(last));
}
function bfRuleCommand_(p,rows){
  const rules=bfRules_(rows),keys=Object.keys(rules).sort();
  if(!p||/^list$/i.test(p))return {text:'<b>Aturan</b>\n'+
    (keys.length?keys.map(function(k){
      const r=rules[k],parts=[r.alias?('"'+bfHtml_(r.alias)+'"'):'',r.category?('<b>'+r.category+'</b>'):'',r.subcategory?bfHtml_(r.subcategory):''].filter(Boolean);
      return '• '+bfHtml_(k)+' → '+parts.join(' · ');
    }).join('\n'):'Belum ada aturan.')+
    '\n\n<code>/aturan tambal ban needs</code>\n<code>/aturan hapus tambal ban</code>'};
  let m=p.match(/^hapus\s+(.+)$/i);
  if(m){
    const key=bfRuleKey_(m[1]);bfAssert_(!!rules[key],'Aturan "'+key+'" tidak ada. Lihat /aturan.');
    return bfResult_([bfNew_('CategoryRule','Hapus aturan: '+key,0,{meta:{key:key,category:'',subcategory:'',alias:''}})],rows,
      '<b>Aturan dihapus</b>\n'+bfHtml_(key));
  }
  m=p.match(/^(.+?)\s+(needs|wants)$/i);
  bfAssert_(!!m,'Contoh: /aturan, /aturan tambal ban needs, atau /aturan hapus tambal ban.');
  const key=bfRuleKey_(m[1]),category=m[2].toLowerCase()==='needs'?'Needs':'Wants';
  bfAssert_(bfValidName_(key)&&!BF_AMOUNT_IN_TEXT.test(key),'Kata kunci tidak valid. Pakai awal deskripsi tanpa nominal, misalnya: tambal ban.');
  return bfResult_([bfNew_('CategoryRule','Aturan: '+key+' → '+category,0,{meta:{key:key,category:category}})],rows,
    '<b>Aturan disimpan</b>\n'+bfHtml_(key)+' → <b>'+category+'</b>');
}
function bfCategoryKeyboard_(events,updateId){
  const rows=[];
  events.forEach(function(e,i){
    if(e.kind!=='Expense'||e.category!=='Uncategorized'||rows.length>=5)return;
    const id=bfEntryId_(updateId,i,events.length),label=events.length>1?bfShort_(e.desc,18)+' · ':'';
    rows.push([{text:label+'Needs',callback_data:'k:'+id+':n'},{text:label+'Wants',callback_data:'k:'+id+':w'}]);
  });
  return rows.length?{inline_keyboard:rows}:null;
}
function bfCategoryButton_(rows,txId,category){
  const target=bfIndex_(rows).effective.filter(function(r){return r.id===txId&&r.kind==='Expense';})[0];
  bfAssert_(!!target,'Transaksi #'+txId+' sudah dibatalkan atau tidak ditemukan.');
  const key=(target.meta&&target.meta.merchantKey)||bfRuleKey_(target.desc),rule=bfRules_(rows)[key],label=bfShort_(target.desc,22)+' → '+category;
  if(target.category===category&&rule&&rule.category===category)return {events:[],toast:'Sudah '+category+'.',label:label};
  const ev=bfNew_('Correction','Koreksi #'+target.id,0,{meta:{ref:target.id,patch:{category:category},rule:{key:key,category:category}}});
  return {events:[ev],label:label,
    toast:bfShort_(target.desc,40)+' → '+category};
}
function bfMarkKeyboard_(markup,txId,label){
  const prefix='k:'+txId+':',rows=(markup&&markup.inline_keyboard)||[];
  const done=[{text:label,callback_data:'k:ok'}];
  const out=rows.map(function(row){
    return row.some(function(b){return String(b.callback_data||'').indexOf(prefix)===0;})?done:row;
  });
  return {inline_keyboard:out.length?out:[done]};
}

function bfExecutePick_(rows,action,txId){
  if(action.cmd==='batal')return bfBatalById_(rows,txId);
  const target=bfIndex_(rows).effective.filter(function(r){return r.id===txId&&(r.kind==='Expense'||r.kind==='FundExpense');})[0];
  bfAssert_(!!target,'Transaksi #'+txId+' tidak ditemukan atau sudah dibatalkan.');
  if(action.cmd==='cat')return bfSetCategoryTarget_(rows,target,action.category);
  if(action.cmd==='sub')return bfSubTarget_(rows,target,action.subcategory);
  if(action.cmd==='edit')return bfEditTarget_(rows,target,action.amount,action.category||null);
  throw new Error('Aksi pilihan tidak dikenali.');
}

/** callback_query handler: k: (category), r: (ratio), a: (fundClose confirm), p: (multi-match picker), g: (gmail 1-tap). */
function bfCallbackQuery_(payload){
  const cq=payload.callback_query||{},allowed=bfProp_('ALLOWED_CHAT_ID',true),msg=cq.message;
  const from=String(cq.from&&cq.from.id||''),chatId=msg&&msg.chat?String(msg.chat.id):from;
  if(from!==allowed||chatId!==allowed||(msg&&msg.chat&&msg.chat.type&&msg.chat.type!=='private'))return;
  const answer=function(text,alert){
    try{bfTelegram_('answerCallbackQuery',{callback_query_id:String(cq.id),text:String(text).slice(0,190),show_alert:!!alert});}
    catch(e){console.error('answerCallbackQuery: '+bfRedact_(e&&e.message||e));}
  };
  const edit=function(markup){
    if(!msg||!msg.message_id)return;
    try{bfTelegram_('editMessageReplyMarkup',{chat_id:chatId,message_id:msg.message_id,reply_markup:markup});}
    catch(e){console.error('Edit tombol: '+bfRedact_(e&&e.message||e));}
  };
  const id=String(payload.update_id),data=String(cq.data||'');
  if(data==='k:ok'||data==='r:ok'||data==='a:ok'||data==='p:ok'||data==='g:ok'||data==='c:ok'){answer('Sudah diproses.');return;}
  if(data==='r:x'){answer('Dibatalkan. Rasio tidak berubah.');edit({inline_keyboard:[[{text:'✕ Dibatalkan',callback_data:'r:ok'}]]});return;}
  const k=data.match(/^k:(\d+(?::\d+)?):(n|w)$/);
  const r=data.match(/^r:(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3}):(now|next)$/);
  const a=data.match(/^a:([a-f0-9]+):(ok|x)$/i);
  const p=data.match(/^p:([a-f0-9]+):(\d+(?::\d+)?|x)$/i);
  const g=data.match(/^g:([a-f0-9]+):(n|w|i|v|x)$/i);
  const c=data.match(/^c:(sw|re|def):(\d{4}-\d\d)$/);
  if(!/^\d+$/.test(id)||(!k&&!r&&!a&&!p&&!g&&!c)){answer('Tombol tidak dikenali.',true);return;}
  let result=null,error=null,cancelled=false;
  const lock=LockService.getScriptLock();lock.waitLock(25000);
  try{
    const rows=bfAll_();
    if(bfAlready_(rows,id))return;
    if(k)result=bfCategoryButton_(rows,k[1],k[2]==='n'?'Needs':'Wants');
    else if(r)result=bfRatioButton_(rows,r,msg);
    else if(a){
      const pend=bfTakePending_(a[1]);
      if(a[2]==='x'){cancelled=true;result={events:[],toast:'Dibatalkan.',label:'✕ Dibatalkan'};}
      else {
        bfAssert_(!!pend&&pend.type==='fundClose','Konfirmasi sudah kedaluwarsa. Ulangi perintah hapus fund.');
        result=bfCloseFundAction_(rows,pend.name,true);
        result.toast='Fund '+pend.name+' ditutup.';result.label='Fund '+pend.name+' ditutup';
      }
    } else if(p){
      const pend=bfTakePending_(p[1]);
      if(p[2]==='x'){cancelled=true;result={events:[],toast:'Dibatalkan.',label:'Dibatalkan'};}
      else {
        bfAssert_(!!pend&&pend.type==='pick','Pilihan sudah kedaluwarsa. Ulangi perintahmu.');
        result=bfExecutePick_(rows,pend.action,p[2]);
        result.toast='Selesai.';result.label='Selesai';
      }
    } else if(g){
      result=bfGmailButton_(rows,g[1],g[2]);
      if(g[2]==='x')cancelled=true;
    } else if(c){
      result=bfClosingButton_(rows,c[1],c[2]);
    }
    if(result&&result.events&&result.events.length){bfCheckState_(bfApply_(rows,result.events));bfAppend_(result.events,id);}
  }catch(err){error=err;}
  finally{lock.releaseLock();}
  if(error){answer(bfRedact_(error&&error.message||String(error)),true);return;}
  answer(result.toast||'Selesai.');
  if(k)edit(bfMarkKeyboard_(msg&&msg.reply_markup,k[1],result.label));
  else if(r)edit({inline_keyboard:[[{text:result.label,callback_data:'r:ok'}]]});
  else if(a){
    edit({inline_keyboard:[[{text:result.label,callback_data:'a:ok'}]]});
    if(!cancelled&&result.text)bfSend_(chatId,result.text);
  } else if(p){
    edit({inline_keyboard:[[{text:result.label,callback_data:'p:ok'}]]});
    if(!cancelled&&result.text)bfSend_(chatId,result.text);
  } else if(g){
    edit({inline_keyboard:[[{text:result.label,callback_data:'g:ok'}]]});
  } else if(c){
    edit({inline_keyboard:[[{text:result.label,callback_data:'c:ok'}]]});
    if(result.photo)bfSendPhoto_(chatId,result.photo,result.caption,result.markup,result.text);
    else if(result.text)bfSend_(chatId,result.text,result.markup);
  }
  if(result&&result.events&&result.events.length){try{const now=bfAll_();bfRefreshDashboard_(now);bfRefreshAnalytics_(now);bfRefreshLoans_(now);}catch(d){console.error('Dashboard refresh: '+bfRedact_(d&&d.stack||d));}}
}

function bfBatalById_(rows,id){
  const target=rows.filter(function(r){return r.id===id;}).slice(-1)[0];
  bfAssert_(!!target,'ID '+id+' tidak ditemukan. Lihat /riwayat.');
  bfAssert_(target.status!=='Undone'&&!bfCanceledMap_(rows)[id],'#'+id+' sudah dibatalkan sebelumnya.');
  if(BF_CANCELABLE.indexOf(target.kind)<0){
    const info=bfNotCancelable_(target);
    throw new Error('#'+id+' adalah '+info.label+' dan tidak bisa dibatalkan.'+(info.hint?' '+info.hint:''));
  }
  const effective=bfIndex_(rows).effective;
  const children=effective.filter(function(r){
    return String(r.meta.ref)===id&&['Refund','LoanRepay','LoanCollect','LoanDue'].indexOf(r.kind)>=0;
  });
  if(children.length){
    throw new Error('#'+id+' masih punya '+children.map(function(r){return (r.kind==='Refund'?'refund':r.kind==='LoanDue'?'perubahan tempo':'pembayaran')+' #'+r.id;}).join(', ')+
      '. Batalkan itu dulu dengan /batal, lalu ulangi.');
  }
  const ev=bfNew_('Cancel','Batal #'+id,0,{meta:{ref:id,via:'batal'}});
  try{bfCheckState_(bfApply_(rows,[ev]));}
  catch(e){throw new Error('#'+id+' tidak bisa dibatalkan: '+(e&&e.message||e));}
  const shown=effective.filter(function(r){return r.id===id;})[0]||target;
  const text=target.kind==='Correction'?'<b>Koreksi dibatalkan</b>\n#'+bfHtml_(id)+' (transaksi #'+bfHtml_(String(target.meta.ref))+')':
    target.kind==='CategoryRule'?'<b>Aturan dibatalkan</b>\n'+bfHtml_(target.desc):
    '<b>Dibatalkan</b>\n'+bfHtml_(shown.desc)+' · '+bfRp_(shown.amount);
  return {events:[ev],text:text};
}
function bfBatalCommand_(p,rows){
  const q=bfClean_(p||'');
  bfAssert_(!!q,'Contoh: /batal nasi goreng atau /batal 521424960 (ID dari /riwayat).');
  const idMatch=q.match(/^#?(\d+(?::\d+)?)$/);
  if(idMatch)return bfBatalById_(rows,idMatch[1]);
  const res=bfResolveTarget_(rows,q,'cancelable');
  if(res.multiple)return bfPendingPick_(res.multiple,{cmd:'batal'});
  return bfBatalById_(rows,res.target.id);
}
function bfRefundCommand_(p,rows){
  const m=p.match(/^#?(\d+(?::\d+)?)\s+((?:rp\.?\s*)?[\d.,]+\s*(?:k|rb|ribu|jt|juta)?)$/i);
  bfAssert_(!!m,'Contoh: /refund 521424960 20k (ID dari /riwayat).');
  const original=bfResolveTarget_(rows,m[1],'expense').target,amount=bfMoneyInput_(m[2]);
  const existing=bfIndex_(rows).effective.filter(function(r){return r.kind==='Refund'&&r.meta.ref===original.id;}).reduce(function(n,r){return n+r.amount;},0);
  bfAssert_(bfPositive_(amount)&&amount+existing<=original.amount,'Refund melebihi nilai transaksi awal.');
  const ev=bfNew_('Refund','Refund: '+original.desc,amount,{category:original.category,subcategory:original.subcategory,
    fund:original.fund,account:original.account,meta:{ref:original.id,fundRefund:original.kind==='FundExpense'}});
  return bfResult_([ev],rows,'<b>Refund dicatat</b>\n'+bfHtml_(original.desc)+' · +'+bfRp_(amount));
}

/* ------------------------------------------------------------------
 * Tutup buku bulanan: carryover defisit Wants, sapu sisa ke Emergency, struk.
 * ------------------------------------------------------------------ */
function bfNextMonth_(m){const y=Number(m.slice(0,4)),n=Number(m.slice(5,7));return n===12?(y+1)+'-01':y+'-'+String(n+1).padStart(2,'0');}
function bfPrevMonth_(m){const y=Number(m.slice(0,4)),n=Number(m.slice(5,7));return n===1?(y-1)+'-12':y+'-'+String(n-1).padStart(2,'0');}
function bfMonthName_(m){
  const names=['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  return names[Number(m.slice(5,7))-1]+' '+m.slice(0,4);
}
function bfNum_(n){return Math.round(n).toLocaleString('id-ID');}
function bfMonthArg_(m){return m===bfPrevMonth_(bfMonth_())?'':' '+m;}
function bfStartMonth_(rowsOrIdx){
  return bfIndex_(rowsOrIdx).startMonth;
}
function bfCarry_(rowsOrIdx,uptoMonth){
  const idx=bfIndex_(rowsOrIdx),start=idx.startMonth,out={},forgiven={};
  if(!start)return out;
  idx.effective.forEach(function(r){if(r.kind==='CarryForgive'&&r.meta.month)forgiven[r.meta.month]=r.id;});
  let m=start,carryIn=0,guard=0;
  while(m<=uptoMonth&&guard++<600){
    const b=bfBudget_(idx,m),plan=b.planned[1],cut=Math.min(carryIn,plan),budget=plan-cut,raw=Math.max(0,b.wants-budget);
    out[m]={carryIn:carryIn,cut:cut,budget:budget,spent:b.wants,rawDeficit:raw,deficit:forgiven[m]?0:raw,forgiven:!!forgiven[m]};
    carryIn=out[m].deficit;m=bfNextMonth_(m);
  }
  return out;
}
function bfBudgetEff_(rowsOrIdx,month){
  const idx=bfIndex_(rowsOrIdx),b=bfBudget_(idx,month),c=bfCarry_(idx,month)[month];
  b.wantsCarryIn=c?c.carryIn:0;b.wantsCut=c?c.cut:0;b.wantsBudget=c?c.budget:b.planned[1];b.wantsLeftEff=b.wantsBudget-b.wants;
  b.wantsDeficit=c?c.deficit:Math.max(0,b.wants-b.planned[1]);b.wantsForgiven=!!(c&&c.forgiven);
  return b;
}
function bfClosingBuffer_(){
  const raw=PropertiesService.getScriptProperties().getProperty('BF_CLOSING_BUFFER');
  if(raw===null||raw==='')return BF.closingBuffer;
  const n=Number(raw);
  return Number.isFinite(n)&&n>=0?Math.round(n):BF.closingBuffer;
}
function bfClosing_(rowsOrIdx,month){
  const idx=bfIndex_(rowsOrIdx),b=bfBudgetEff_(idx,month),s=bfAccounts_(idx),iv=bfInvestPlan_(idx);
  const sweeps=(idx.byMonth[month]||[]).filter(function(r){return r.kind==='Sweep'&&r.meta.month===month;});
  const swept=sweeps.reduce(function(n,r){return n+r.amount;},0);
  const needsLeft=b.planned[0]-b.needs,wantsLeft=b.wantsLeftEff,unknown=Math.max(0,b.unknown);
  const manualContrib=b.manualContrib!==undefined?b.manualContrib:(b.netContrib-b.swept);
  const savingLeft=Math.max(0,b.planned[2]-Math.max(0,manualContrib));
  const budgetPool=Math.max(0,(needsLeft+Math.max(0,wantsLeft))-unknown);
  const sweepTarget=savingLeft+budgetPool;
  const siapBal=(s.funds[BF.investFund]&&s.funds[BF.investFund].balance)||0;
  const investReserve=Math.max(0,iv.due-siapBal);
  const buffer=bfClosingBuffer_();
  const available=Math.max(0,s.free+swept-investReserve-buffer);
  const sweep=s.hasOpening?Math.min(sweepTarget,available):0;
  return {month:month,rows:idx.raw,idx:idx,b:b,s:s,iv:iv,sweeps:sweeps,swept:swept,
    needsLeft:needsLeft,wantsLeft:wantsLeft,unknown:unknown,
    manualContrib:manualContrib,savingLeft:savingLeft,budgetPool:budgetPool,
    sweepTarget:sweepTarget,investReserve:investReserve,buffer:buffer,
    cappedByFree:sweep<sweepTarget,sweep:sweep};
}
function bfClosingCaption_(c,mode){
  const b=c.b,amt=mode==='done'?c.swept:c.sweep;
  const items=mode==='done'
    ?c.sweeps.map(function(r){return {fund:r.fund||'emergency',amount:r.amount};})
    :(amt>0?bfDistributeEmergencyOverflow_(c.s.funds,amt):[]);
  const dest=items.length?(' '+bfHtml_(bfFormatSweepPlan_(items))):'';
  const def=b.wantsDeficit>0&&!b.wantsForgiven?' · defisit Wants '+bfRp_(b.wantsDeficit):'';
  return '<b>'+(mode==='done'?'Closing ':'Preview ')+bfHtml_(bfMonthName_(c.month))+'</b> · '+
    (amt>0?('Sapu '+bfRp_(amt)+dest):'Tidak ada yang disapu')+def;
}
function bfClosingMarkup_(c,mode){
  const b=c.b,m=c.month,now=bfMonth_(),row=[];
  if(mode==='done'){
    row.push({text:'Hitung ulang',callback_data:'c:re:'+m});
    if(b.wantsDeficit>0&&!b.wantsForgiven)row.push({text:'Hapus defisit',callback_data:'c:def:'+m});
  } else {
    if(m<now&&!c.sweeps.length&&c.sweep>0)row.push({text:'Sapu '+bfRp_(c.sweep),callback_data:'c:sw:'+m});
    else if(m<now&&c.sweeps.length&&c.sweep!==c.swept)row.push({text:'Hitung ulang',callback_data:'c:re:'+m});
    if(m<now&&b.wantsDeficit>0&&!b.wantsForgiven)row.push({text:'Hapus defisit',callback_data:'c:def:'+m});
  }
  return row.length?{inline_keyboard:[row]}:null;
}
function bfClosingButton_(rows,act,month){
  if(act==='sw'||act==='re'){
    const out=bfClosingCommand_(month+(act==='sw'?' sweep':' ulang'),rows);
    return Object.assign(out,{toast:act==='sw'?'Closing dicatat.':'Closing diperbarui.',label:'Selesai'});
  }
  if(act==='def'){
    const out=bfDeficitCommand_('hapus '+month,rows);
    return Object.assign(out,{toast:'Defisit dihapus.',label:'Defisit dihapus'});
  }
  throw new Error('Aksi closing tidak dikenali.');
}
function bfTryRenderClosingPng_(c,mode){
  try{return typeof bfRenderClosingPng_==='function'?bfRenderClosingPng_(c,mode):null;}
  catch(e){console.error('Render PNG closing: '+bfRedact_(e&&e.stack||e));return null;}
}
function bfSweepEvents_(month,amount,funds,auto){
  const closingDate=bfDate_(new Date(bfDateFromISO_(month+'-01').getFullYear(),bfDateFromISO_(month+'-01').getMonth()+1,0,12));
  const meta=auto?{month:month,auto:true}:{month:month};
  const plan=bfDistributeEmergencyOverflow_(funds,amount);
  return plan.map(function(p){
    return bfNew_('Sweep','Closing '+month+' → '+p.fund,p.amount,{category:'Fund',fund:p.fund,at:closingDate,meta:meta});
  });
}
function bfRenderClosing_(c,mode){
  const b=c.b,m=c.month,inc=b.income,pct=function(x){return inc>0?Math.round(x/inc*100)+'%':'—';};
  const manualSav=Math.max(0,c.manualContrib!==undefined?c.manualContrib:(b.netContrib-b.swept));
  const lines=[];
  lines.push((mode==='done'?'<b>Closing ':'<b>Preview closing ')+bfHtml_(bfMonthName_(m))+'</b>');
  lines.push('Pemasukan · <b>'+bfRp_(inc)+'</b>');
  lines.push('Needs · '+bfRp_(b.needs)+' / '+bfRp_(b.planned[0])+' ('+pct(b.needs)+')');
  lines.push('Wants · '+bfRp_(b.wants)+' / '+bfRp_(b.wantsBudget)+' ('+pct(b.wants)+')');
  if(b.wantsCut>0)lines.push('<i>Wants dipotong '+bfRp_(b.wantsCut)+' (defisit '+bfHtml_(bfMonthName_(bfPrevMonth_(m)))+')</i>');
  lines.push('');
  if(mode==='done'){
    if(c.swept>0){
      const donePlan=c.sweeps.map(function(r){return {fund:r.fund||'emergency',amount:r.amount};});
      lines.push('Disapu '+bfHtml_(bfFormatSweepPlan_(donePlan))+' · <b>'+bfRp_(c.swept)+'</b>');
    } else lines.push('Tidak ada sisa yang disapu');
  } else {
    const estPlan=c.sweep>0?bfDistributeEmergencyOverflow_(c.s.funds,c.sweep):[];
    lines.push('Estimasi sapu · <b>'+bfRp_(c.sweep)+'</b>'+(estPlan.length&&!(estPlan.length===1&&estPlan[0].fund==='emergency')?' '+bfHtml_(bfFormatSweepPlan_(estPlan)):'')+(c.swept>0?' (tercatat '+bfRp_(c.swept)+')':''));
  }
  lines.push('Saving · manual '+bfRp_(manualSav)+' · closing '+bfRp_(mode==='done'?c.swept:c.sweep)+' (target '+bfRp_(b.planned[2])+')');
  lines.push('Investment · '+bfInvestText_(c.iv||bfInvestPlan_(c.idx||c.rows),m,b.planned[3]));
  if(c.unknown)lines.push(bfRp_(c.unknown)+' belum berkategori');
  if(c.needsLeft<0)lines.push('Needs lebih '+bfRp_(-c.needsLeft));
  if(b.wantsForgiven&&c.wantsLeft<0)lines.push('Wants lebih '+bfRp_(-c.wantsLeft)+' (potongan dihapus)');
  else if(b.wantsDeficit>0)lines.push('Wants lebih '+bfRp_(b.wantsDeficit)+' → dipotong bulan depan');
  if(c.cappedByFree&&(c.investReserve>0||c.buffer>0)){
    lines.push('<i>Dibatasi kas bebas (invest '+bfRp_(c.investReserve)+' · buffer '+bfRp_(c.buffer)+')</i>');
  }
  if(mode==='done')lines.push('\nKas '+bfRp_(c.s.total)+' · Bebas '+bfRp_(c.s.free));
  return lines.join('\n');
}
function bfClosingCommand_(p,rows){
  const bm=String(p||'').trim().match(/^buffer(?:\s+(.+))?$/i);
  if(bm){
    if(!bm[1])return {text:'<b>Buffer closing</b>\nSaat ini <b>'+bfRp_(bfClosingBuffer_())+'</b>\n<i>Ubah: /closing buffer 200k (atau 0 untuk tanpa buffer)</i>'};
    const amt=bfMoneyInput_(bm[1]);
    PropertiesService.getScriptProperties().setProperty('BF_CLOSING_BUFFER',String(amt));
    return {text:'<b>Buffer closing disimpan</b>\n<b>'+bfRp_(amt)+'</b>'};
  }
  const parts=p.split(/\s+/).filter(Boolean),given=parts.filter(function(x){return /^\d{4}-\d\d$/.test(x);})[0];
  const action=(parts.filter(function(x){return !/^\d{4}-\d\d$/.test(x);})[0]||'').toLowerCase();
  const month=given||(action?bfPrevMonth_(bfMonth_()):bfMonth_()),arg=bfMonthArg_(month);
  const c=bfClosing_(rows,month);
  if(!action){
    return {photo:bfTryRenderClosingPng_(c,'preview'),caption:bfClosingCaption_(c,'preview'),
      text:bfRenderClosing_(c,'preview'),markup:bfClosingMarkup_(c,'preview')};
  }
  bfAssert_(action==='sweep'||action==='ulang','Gunakan /closing (preview), /closing ulang, /closing buffer 200k, atau /closing 2026-10.');
  bfAssert_(month<bfMonth_(),'Sapu hanya bisa setelah bulan '+month+' selesai. Kirim /closing untuk preview.');
  bfAssert_(c.s.hasOpening,'Belum ada saldo awal.');
  if(action==='sweep'){
    bfAssert_(!c.sweeps.length,'Bulan ini sudah disapu '+bfRp_(c.swept)+'. Untuk menghitung ulang: /closing'+arg+' ulang.');
    bfAssert_(c.sweep>0,'Tidak ada sisa yang bisa disapu.');
    const evs=bfSweepEvents_(month,c.sweep,c.s.funds,false);
    bfCheckState_(bfApply_(rows,evs));
    const after=bfClosing_(bfApply_(rows,evs),month);
    return {events:evs,photo:bfTryRenderClosingPng_(after,'done'),caption:bfClosingCaption_(after,'done'),
      text:bfRenderClosing_(after,'done'),markup:bfClosingMarkup_(after,'done')};
  }
  const cancelEvents=c.sweeps.map(function(r){return bfNew_('Cancel','Hitung ulang closing #'+r.id,0,{meta:{ref:r.id,via:'closing'}});});
  const events=cancelEvents.slice();
  if(c.sweep>0){
    const fundsAfterCancel=bfFunds_(bfApply_(rows,cancelEvents));
    bfSweepEvents_(month,c.sweep,fundsAfterCancel,false).forEach(function(e){events.push(e);});
  }
  bfAssert_(events.length>0,'Belum ada sapu dan tidak ada sisa yang bisa disapu.');
  bfAssert_(c.sweep!==c.swept,'Sapu '+bfHtml_(bfMonthName_(month))+' sudah sesuai: '+bfRp_(c.swept)+'.');
  bfCheckState_(bfApply_(rows,events));
  const after=bfClosing_(bfApply_(rows,events),month);
  return {events:events,photo:bfTryRenderClosingPng_(after,'done'),caption:bfClosingCaption_(after,'done'),
    text:bfRenderClosing_(after,'done'),markup:bfClosingMarkup_(after,'done')};
}
function bfDeficitCommand_(p,rows){
  const now=bfMonth_(),carry=bfCarry_(rows,now);
  const m=String(p||'').match(/^hapus(?:\s+(\d{4}-\d\d))?$/i);
  if(m){
    const month=m[1]||bfPrevMonth_(now),c=carry[month];
    bfAssert_(month<now,'Defisit hanya bisa dihapus untuk bulan yang sudah selesai.');
    bfAssert_(!!c&&c.rawDeficit>0,'Tidak ada defisit Wants di '+month+'.');
    bfAssert_(!c.forgiven,'Defisit '+month+' sudah dihapus sebelumnya.');
    return bfResult_([bfNew_('CarryForgive','Hapus defisit Wants '+month,0,{meta:{month:month}})],rows,
      '<b>Defisit dihapus</b>\n'+bfHtml_(bfMonthName_(month))+' · '+bfRp_(c.rawDeficit));
  }
  bfAssert_(!p,'Gunakan /defisit atau /defisit hapus (bulan lalu).');
  const cur=carry[now],prev=carry[bfPrevMonth_(now)];
  const lines=['<b>Carryover Wants</b>'];
  if(!cur&&!prev)lines.push('Belum ada data (mulai dihitung sejak bulan saldo awal).');
  if(prev)lines.push(bfHtml_(bfMonthName_(bfPrevMonth_(now)))+': '+(prev.forgiven?'defisit '+bfRp_(prev.rawDeficit)+' dihapus':prev.deficit>0?'defisit '+bfRp_(prev.deficit):'tidak ada defisit'));
  if(cur){
    lines.push(bfHtml_(bfMonthName_(now))+': jatah Wants '+bfRp_(cur.budget+cur.cut)+' − potongan '+bfRp_(cur.cut)+' = <b>'+bfRp_(cur.budget)+'</b>');
    if(cur.carryIn>cur.cut)lines.push('<i>Sisa potongan '+bfRp_(cur.carryIn-cur.cut)+' baru berlaku kalau ada pemasukan lagi bulan ini.</i>');
    lines.push('Wants terpakai '+bfRp_(cur.spent)+' · sisa '+bfRp_(cur.budget-cur.spent));
  }
  if(prev&&prev.deficit>0)lines.push('\n<i>Hapus potongan: /defisit hapus</i>');
  return {text:lines.join('\n')};
}
function bfAutoClosing_(chat,p){
  const today=bfDate_(),day=Number(today.slice(8,10)),month=bfPrevMonth_(today.slice(0,7)),key='BF_CLOSING_SENT_'+month;
  if(day<BF.closingDay||p.getProperty(key))return false;
  let changed=false,text=null,caption=null,markup=null,photo=null;
  const lock=LockService.getScriptLock();lock.waitLock(25000);
  try{
    const rows=bfAll_(),start=bfStartMonth_(rows);
    if(!start||month<start){p.setProperty(key,'skip');return false;}
    let c=bfClosing_(rows,month);
    if(!c.sweeps.length&&c.sweep>0){
      const events=bfSweepEvents_(month,c.sweep,c.s.funds,true);
      bfCheckState_(bfApply_(rows,events));
      bfAppend_(events,'9'+bfDate_(bfNow_(),'yyyyMMddHHmmss'));
      changed=true;c=bfClosing_(bfAll_(),month);
    }
    text=bfRenderClosing_(c,'done');
    caption=bfClosingCaption_(c,'done');
    markup=bfClosingMarkup_(c,'done');
    photo=bfTryRenderClosingPng_(c,'done');
  } finally {lock.releaseLock();}
  if(photo)bfSendPhoto_(chat,photo,caption,markup,text);
  else bfSend_(chat,text,markup);
  p.setProperty(key,new Date().toISOString());
  return changed;
}
function bfLateClosingNote_(rowsAfter,events){
  const idx=bfIndex_(rowsAfter),now=bfMonth_(),seen={},notes=[];
  events.forEach(function(e){
    const m=String(e.at||'').slice(0,7);if(!/^\d{4}-\d\d$/.test(m)||m>=now||seen[m])return;seen[m]=true;
    const c=bfClosing_(idx,m);
    if(c.sweeps.length&&c.sweep!==c.swept)notes.push(bfHtml_(bfMonthName_(m))+' sudah ditutup ('+bfRp_(c.swept)+' → '+bfRp_(c.sweep)+'). Jalankan <code>/closing'+bfMonthArg_(m)+' ulang</code>.');
  });
  return notes.join('\n');
}

/* ------------------------------------------------------------------
 * Setoran investasi FIFO.
 * ------------------------------------------------------------------ */
function bfInvestPlan_(rowsOrIdx){
  const idx=bfIndex_(rowsOrIdx),start=idx.startMonth,now=bfMonth_(),months={},depByMonth={},siapInByMonth={};
  let deposited=0,withdrawn=0;
  if(start)idx.effective.forEach(function(r){
    const em=String(r.at).slice(0,7);
    if(em<start)return;
    if(r.kind==='InvestmentBuy'){
      deposited+=r.amount;
      const bucket=em>now?now:em;
      depByMonth[bucket]=(depByMonth[bucket]||0)+r.amount;
    } else if(r.kind==='InvestmentSell')withdrawn+=r.amount;
    else if((r.kind==='Sweep'||r.kind==='FundAllocation')&&r.fund===BF.investFund){
      siapInByMonth[em]=(siapInByMonth[em]||0)+r.amount;
    } else if(r.kind==='FundRelease'&&r.fund===BF.investFund&&!(r.meta&&r.meta.forInvest)){
      siapInByMonth[em]=(siapInByMonth[em]||0)-r.amount;
    }
  });
  let pool=deposited,due=0,m=start,guard=0,carryDue=0,carrySurplus=0;
  while(start&&m<=now&&guard++<600){
    const basePlan=bfBudget_(idx,m).planned[3];
    const extraPlan=Math.max(0,siapInByMonth[m]||0);
    const plan=basePlan+extraPlan,covered=Math.min(plan,pool);
    pool-=covered;due+=plan-covered;
    const totalPlan=plan+carryDue,avail=carrySurplus+(depByMonth[m]||0);
    const totalCovered=Math.min(totalPlan,avail),totalDue=totalPlan-totalCovered;
    months[m]={plan:plan,basePlan:basePlan,extraPlan:extraPlan,covered:covered,due:plan-covered,carryIn:carryDue,totalPlan:totalPlan,totalCovered:totalCovered,totalDue:totalDue};
    carryDue=totalDue;carrySurplus=Math.max(0,avail-totalPlan);
    m=bfNextMonth_(m);
  }
  return {months:months,deposited:deposited,withdrawn:withdrawn,due:due,surplus:pool};
}
function bfInvestText_(iv,month,plan){
  const mi=iv.months[month];
  if(!mi)return 'rencana '+bfRp_(plan)+(plan?' (sebelum saldo awal, tidak dihitung)':'');
  if(mi.carryIn>0){
    return 'rencana '+bfRp_(mi.totalPlan)+' ('+bfRp_(mi.plan)+' + '+bfRp_(mi.carryIn)+' bulan lalu) · disetor '+bfRp_(mi.totalCovered)+
      (mi.totalDue>0?' · kurang '+bfRp_(mi.totalDue):(mi.totalPlan>0?' ✓':''));
  }
  let t='rencana '+bfRp_(mi.plan)+' · disetor '+bfRp_(mi.covered)+(mi.due>0?' · kurang '+bfRp_(mi.due):mi.plan>0?' ✓':'');
  if(iv.due-mi.due>0)t+=' (bulan lain kurang '+bfRp_(iv.due-mi.due)+')';
  if(iv.surplus>0)t+=' · kelebihan '+bfRp_(iv.surplus)+' untuk bulan berikutnya';
  return t;
}
function bfInvestNote_(before,after,events){
  const a=bfInvestPlan_(before),b=bfInvestPlan_(after),s=bfAccounts_(after),lines=['<b>Investment</b>'];
  const fromSiap=events.reduce(function(n,e){return n+(e.kind==='InvestmentBuy'&&e.meta&&e.meta.fromSiapInvest?e.meta.fromSiapInvest:0);},0);
  if(fromSiap>0)lines.push('Dari Siap Invest · '+bfRp_(fromSiap));
  const covered=Object.keys(b.months).filter(function(m){return b.months[m].covered>((a.months[m]||{}).covered||0);})
    .map(function(m){return bfMonthName_(m)+' '+bfRp_(b.months[m].covered-((a.months[m]||{}).covered||0));});
  if(covered.length)lines.push('Menutup rencana: '+covered.join(', '));
  lines.push(b.due>0?'Belum disetor: '+bfRp_(b.due):'Rencana sampai bulan ini sudah tertutup semua.');
  if(b.surplus>0)lines.push('Kelebihan '+bfRp_(b.surplus)+' dihitung untuk rencana bulan berikutnya.');
  lines.push('Kas '+bfRp_(s.total)+' · bebas '+bfRp_(s.free));
  return lines.join('\n');
}

/** Compact Telegram HTML responses. */
function bfRenderSaldo_(rows){
  const idx=bfIndex_(rows),stats=bfAllStats_(idx),s=stats.account;
  if(!s.hasOpening)return '<b>Saldo</b>\nBelum ada saldo awal. Ketik <code>/saldoawal 1500000</code>';
  const funds=bfVisibleFunds_(s.funds).map(function(f){
    return '• '+bfHtml_(bfFundLabel_(f.name))+' · '+bfRp_(f.balance)+(f.target===null?'':' / '+bfRp_(f.target));});
  const iv=bfInvestPlan_(idx);
  return '<b>Saldo</b>\n'+
    'Total <b>'+bfRp_(s.total)+'</b>\n'+
    'Bebas '+bfRp_(s.free)+' · Funds '+bfRp_(s.reserved)+
    (funds.length?'\n\n<b>Funds</b>\n'+funds.join('\n'):'')+
    (iv.due>0?'\n\nInvestment belum disetor · '+bfRp_(iv.due):'')+
    (stats.loans.receivable||stats.loans.payable?'\nPiutang '+bfRp_(stats.loans.receivable)+' · Utang '+bfRp_(stats.loans.payable):'');
}
function bfRenderBudget_(rows,month){
  const idx=bfIndex_(rows),b=bfBudgetEff_(idx,month),contrib=b.netContrib;
  const warning=contrib>b.savingLimit?'Lebih '+bfRp_(contrib-b.savingLimit):'Sisa '+bfRp_(Math.max(0,b.savingLimit-contrib));
  const cutNote=b.wantsCarryIn>0?' <i>(−'+bfRp_(b.wantsCut)+' defisit)</i>':'';
  return '<b>Budget · '+bfHtml_(bfLabel_(month))+'</b>\n'+
    'Pemasukan <b>'+bfRp_(b.income)+'</b>\n\n'+
    '<b>Needs</b> · '+bfRp_(b.needs)+' / '+bfRp_(b.planned[0])+'\n'+bfBar_(b.needs,b.planned[0])+'\nSisa '+bfRp_(b.needsLeft)+'\n\n'+
    '<b>Wants</b> · '+bfRp_(b.wants)+' / '+bfRp_(b.wantsBudget)+cutNote+'\n'+bfBar_(b.wants,b.wantsBudget)+'\nSisa '+bfRp_(b.wantsLeftEff)+'\n\n'+
    '<b>Saving</b> · '+bfRp_(contrib)+' / '+bfRp_(b.planned[2])+'\n'+warning+'\n\n'+
    '<b>Investment</b>\n'+bfInvestText_(bfInvestPlan_(idx),month,b.planned[3]).replace(/^r/,'R')+
    (b.unknown?'\n\nBelum kategori · '+bfRp_(b.unknown):'');
}
function bfKindLabel_(r){
  switch(r.kind){
    case 'Income':return 'Pemasukan';
    case 'Expense':return r.category==='Uncategorized'?'belum berkategori':r.category;
    case 'FundExpense':return 'dari fund '+r.fund;
    case 'Refund':return 'refund';
    case 'FundAllocation':return 'alokasi ke fund';
    case 'FundRelease':return 'tarik dari fund';
    case 'FundClose':return 'tutup fund';
    case 'Sweep':return 'sapu ke '+(r.fund?bfFundLabel_(r.fund):'Emergency');
    case 'InvestmentBuy':return 'setor investasi';
    case 'InvestmentSell':return 'tarik investasi';
    case 'LoanBorrow':return 'utang masuk';
    case 'LoanLend':return 'piutang keluar';
    case 'LoanRepay':return 'bayar utang';
    case 'LoanCollect':return 'piutang kembali';
    case 'BalanceAdjustment':return 'penyesuaian saldo';
    case 'Transfer':return 'transfer (lama)';
    default:return r.kind;
  }
}
function bfRenderRecent_(rows){
  const wanted=['Income','Expense','FundExpense','FundAllocation','FundRelease','Refund','InvestmentBuy','InvestmentSell','Transfer','LoanBorrow','LoanLend','LoanRepay','LoanCollect','BalanceAdjustment','Sweep'];
  const out=['Expense','FundExpense','InvestmentBuy','LoanLend','LoanRepay'],into=['Income','Refund','InvestmentSell','LoanBorrow','LoanCollect'];
  const last=bfIndex_(rows).effective.filter(function(r){return wanted.includes(r.kind);}).slice(-10).reverse();
  return '<b>Riwayat</b>\n\n'+(last.length?last.map(function(r){
    const sign=out.includes(r.kind)?'−':into.includes(r.kind)?'+':r.kind==='BalanceAdjustment'?(r.amount<0?'−':'+'):'';
    return '<b>'+bfHtml_(bfShort_(r.desc,40))+'</b> · '+sign+bfRp_(Math.abs(r.amount))+
      '\n<i>'+Number(r.at.slice(8,10))+' '+bfLabel_(r.at).split(' ')[0]+' · '+bfHtml_(bfKindLabel_(r))+'</i>';
  }).join('\n\n'):'Belum ada transaksi.');
}
function bfHelp_(){return '<b>Arca</b>\n\n'+
  '<b>Catat</b>\n<code>makan 15k</code> · <code>kopi 20k (wants)</code>\n<code>kemarin bensin 30k</code> · <code>25 okt parkir 2k</code>\n'+
  '<code>gajian 900k</code> · <code>+jual sepatu 200k</code>\n<code>invest 165k</code> · <code>tarik invest 100k</code>\n\n'+
  '<b>Funds</b>\n<code>target kursi 1jt</code> · <code>alokasi kursi 50k</code>\n<code>tarik kursi 20k</code> · <code>beli kursi 1jt dari fund</code>\n<code>hapus fund kursi</code>\n\n'+
  '<b>Utang &amp; Piutang</b>\n<code>pinjem 10k iqbal</code> · <code>balikin 10k iqbal</code>\n<code>iqbal pinjem 10k</code> · <code>iqbal balikin 10k</code>\n\n'+
  '<b>Cek</b>\n/saldo · /budget · /riwayat · /hutang · /cekemail\n\n'+
  '<b>Koreksi</b>\n/undo · /batal <i>nama</i> · /edit <i>nama</i> 15k\n/needs · /wants · /sub · /refund\n/sesuaikan wondr 500k, jago 350k, tunai 100k\n\n'+
  '<b>Lainnya</b>\n/aturan · /rasio · /closing · /defisit · /backup';}

/** Sheet interface. Transactions remains the sole source of truth. */
function bfPaint_(s,range,bg,fg,size,bold){
  const r=s.getRange(range);r.setBackground(bg).setFontColor(fg).setFontSize(size||10).setFontWeight(bold?'bold':'normal').setVerticalAlignment('middle');return r;
}
function bfMerge_(s,range,value,bg,fg,size,bold){
  const r=s.getRange(range);r.merge();bfPaint_(s,range,bg,fg,size,bold);
  s.getRange(range.split(':')[0]).setValue(value||'');return r;
}
function bfDashboardSheet_(){
  const ss=bfSS_();let s=ss.getSheetByName(BF.dashboard);
  if(s){
    const h=String(s.getRange('A2').getValue());
    if(h.indexOf('ARCA')!==0&&h.indexOf('BINBIN FINANCE')!==0&&h.indexOf('PERSONAL FINANCE')!==0)
      throw new Error('Dashboard sudah ada dan bukan milik Arca. Rename dulu untuk melindungi data.');
  }
  if(!s)s=ss.insertSheet(BF.dashboard,0);
  return s;
}
function bfBuildDashboard_(){
  const s=bfDashboardSheet_(),C=BF.palette;
  s.getRange('A1:L56').breakApart();s.getRange('A1:L56').clearContent();s.getRange('A1:L56').clearFormat();
  s.getRange('A1:L56').setBackground(C.light).setFontFamily('Arial').setFontColor(C.navy).setFontSize(10);
  s.setHiddenGridlines(true);s.setTabColor(C.teal);s.setColumnWidths(1,12,94);s.setRowHeights(1,56,28);s.setFrozenRows(4);
  s.setRowHeight(1,12);s.setRowHeight(2,40);s.setRowHeight(3,24);s.setRowHeight(4,24);
  bfMerge_(s,'A2:L3','ARCA   /   PERSONAL OVERVIEW',C.navy,C.white,21,true);
  bfMerge_(s,'A4:L4','',C.deep,'#D8E7F5',10,false);
  const cards=[['A6:C6','A7:C8','TOTAL LIQUID',C.teal],['D6:F6','D7:F8','MONTHLY INCOME',C.blue],
    ['G6:I6','G7:I8','MONTHLY SPENDING',C.red],['J6:L6','J7:L8','NET CASH FLOW',C.purple]];
  cards.forEach(function(x){bfMerge_(s,x[0],x[2],C.white,C.muted,9,true);bfMerge_(s,x[1],'—',C.white,x[3],18,true);});
  bfMerge_(s,'A10:L10','01   /   MONTHLY BUDGET',C.navy,C.white,12,true);
  [['A11:C11','CATEGORY'],['D11:F11','ALLOCATED'],['G11:I11','SPENT'],['J11:L11','REMAINING']].forEach(function(x){bfMerge_(s,x[0],x[1],C.deep,C.white,9,true);});
  [12,13].forEach(function(n){[['A','C'],['D','F'],['G','I'],['J','L']].forEach(function(x){bfMerge_(s,x[0]+n+':'+x[1]+n,'',C.white,C.navy,11,false);});s.setRowHeight(n,36);});
  bfMerge_(s,'A14:F14','', '#E8F2FE',C.blue,10,true);bfMerge_(s,'G14:L14','','#F3EDFA',C.purple,10,true);
  bfMerge_(s,'A16:F16','', '#E7F6F2',C.teal,11,true);bfMerge_(s,'G16:L16','','#F9F2E6',C.gold,11,true);
  bfMerge_(s,'A17:L17','',C.light,C.muted,9,false);
  bfMerge_(s,'A19:L19','02   /   SAVINGS & FUNDS',C.navy,C.white,12,true);
  [['A20:D20','FUND'],['E20:G20','SAVED'],['H20:J20','TARGET'],['K20:L20','PROGRESS']].forEach(function(x){bfMerge_(s,x[0],x[1],C.deep,C.white,9,true);});
  for(let n=21;n<=28;n++)[['A','D'],['E','G'],['H','J'],['K','L']].forEach(function(x){bfMerge_(s,x[0]+n+':'+x[1]+n,'',n%2?C.white:'#F8FAFD',C.navy,10,false);});
  bfMerge_(s,'A29:L29','',C.light,C.muted,9,false);
  bfMerge_(s,'A31:L31','03   /   RECENT ACTIVITY',C.navy,C.white,12,true);
  [['A32:B32','DATE'],['C32:F32','DESCRIPTION'],['G32:H32','TYPE'],['I32:J32','CATEGORY'],['K32:L32','AMOUNT']].forEach(function(x){bfMerge_(s,x[0],x[1],C.deep,C.white,9,true);});
  for(let n=33;n<=42;n++)[['A','B'],['C','F'],['G','H'],['I','J'],['K','L']].forEach(function(x){bfMerge_(s,x[0]+n+':'+x[1]+n,'',n%2?C.white:'#F8FAFD',C.navy,10,false);});
  bfMerge_(s,'A44:L44','04   /   FINANCIAL HEALTH',C.navy,C.white,12,true);
  bfMerge_(s,'A45:F46','',C.white,C.teal,12,true);bfMerge_(s,'G45:L46','',C.white,C.purple,12,true);
  bfMerge_(s,'A48:L49','',C.light,C.muted,9,false);s.getRange('A48').setWrap(true);
  bfMerge_(s,'A51:L51','05   /   UTANG & PIUTANG',C.navy,C.white,12,true);
  bfMerge_(s,'A52:F53','',C.white,C.red,12,true);
  bfMerge_(s,'G52:L53','',C.white,C.teal,12,true);
  bfStyleTransactions_();
}
function bfStyleTransactions_(){
  const s=bfSheet_(),C=BF.palette;
  bfPaint_(s,'A1:M1',C.navy,C.white,10,true);s.setRowHeight(1,36);s.setFrozenRows(1);s.setTabColor(C.blue);
  [170,245,145,130,155,155,155,105,115,135,135,245,135].forEach(function(w,i){s.setColumnWidth(i+1,w);});
  s.getRange('C2:C').setNumberFormat(bfMoneyFmt_());s.getRange('E2:E').setNumberFormat('@');
  if(!s.getConditionalFormatRules().length){
    const c=[['Income','#E4F5EF','#1A734E'],['Needs','#EAF2FA','#215F97'],['Wants','#F3EAFB','#7546A2']].map(function(x){return SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(x[0]).setBackground(x[1]).setFontColor(x[2]).setRanges([s.getRange('D2:D')]).build();});
    s.setConditionalFormatRules(c);
  }
}
function bfAnalyticsSheet_(){
  const ss=bfSS_();let s=ss.getSheetByName(BF.analytics);
  if(s){
    const h=String(s.getRange('A1').getValue());
    if(h.indexOf('ARCA')!==0&&h.indexOf('BINBIN FINANCE')!==0)
      throw new Error('Sheet Analytics sudah ada dan bukan milik Arca. Rename dulu.');
  }
  if(!s)s=ss.insertSheet(BF.analytics);return s;
}
function bfBuildAnalytics_(){
  const s=bfAnalyticsSheet_(),C=BF.palette;s.getRange('A1:N50').clearContent();s.getRange('A1:N50').clearFormat();
  s.getRange('A1:N50').setFontFamily('Arial').setBackground(C.white);
  s.getRange('A1').setValue('ARCA / ANALYTICS').setFontSize(17).setFontWeight('bold').setFontColor(C.navy);
  const heads=['Month','Income','Spending','Net Cash Flow','Needs','Wants','Saving Plan','Funds Added Net','Investment Plan'];
  s.getRange(3,1,1,heads.length).setValues([heads]);bfPaint_(s,'A3:I3',C.navy,C.white,10,true);s.setRowHeight(3,34);
  s.setColumnWidth(1,120);s.setColumnWidths(2,9,142);s.setColumnWidth(11,25);s.setColumnWidths(12,3,170);
  s.getRange('L3').setValue('SPENDING BREAKDOWN').setFontWeight('bold').setFontColor(C.navy);
  s.getRange('L4:M4').setValues([['Subcategory','Monthly expense']]);bfPaint_(s,'L4:M4',C.deep,C.white,10,true);
  s.getRange('L22:M22').setValues([['Category','Monthly expense']]);bfPaint_(s,'L22:M22',C.deep,C.white,10,true);
  s.setFrozenRows(3);s.setTabColor(C.purple);
  try {
    s.getCharts().forEach(function(chart){s.removeChart(chart);});
    const trend=s.newChart().setChartType(Charts.ChartType.LINE)
      .addRange(s.getRange('A3:C15')).setPosition(18,1,0,0)
      .setOption('title','Income vs Spending · 12 Months')
      .setOption('legend',{position:'bottom'}).setOption('backgroundColor','#FFFFFF').build();
    const split=s.newChart().setChartType(Charts.ChartType.PIE)
      .addRange(s.getRange('L4:M20')).setPosition(18,12,0,0)
      .setOption('title','Spending by Subcategory')
      .setOption('legend',{position:'right'}).build();
    s.insertChart(trend);s.insertChart(split);
  } catch (chartError) {console.error('Chart setup: '+chartError);}
}
function bfRefreshDashboard_(rows){
  const s=bfDashboardSheet_(),header=String(s.getRange('A2').getValue());
  if(!s||(!header.includes('ARCA')&&!header.includes('FINANCE')))throw new Error('Jalankan setup() sebelum refresh dashboard.');
  if(header.indexOf('ARCA')!==0)s.getRange('A2').setValue('ARCA   /   PERSONAL OVERVIEW');
  const idx=bfIndex_(rows),month=bfMonth_(),b=bfBudgetEff_(idx,month),stats=bfAllStats_(idx),C=BF.palette;
  s.getRange('A4').setValue(bfLabel_(month)+'  •  Diperbarui '+bfDate_(null,'dd MMM yyyy HH:mm')+' WIB');
  [['A7',stats.account.hasOpening?stats.account.total:'—'],['D7',b.income],['G7',b.spent],['J7',b.cashFlow]].forEach(function(x){s.getRange(x[0]).setValue(x[1]).setNumberFormat(bfMoneyFmt_());});
  [['Needs',b.planned[0],b.needs],['Wants',b.wantsBudget,b.wants]].forEach(function(x,i){
    const n=12+i;s.getRange('A'+n).setValue(x[0]).setFontWeight('bold');
    s.getRange('D'+n).setValue(x[1]).setNumberFormat(bfMoneyFmt_());
    s.getRange('G'+n).setValue(x[2]).setNumberFormat(bfMoneyFmt_());
    s.getRange('J'+n).setValue(x[1]-x[2]).setNumberFormat(bfMoneyFmt_()).setFontColor(x[1]>=x[2]?C.teal:C.red);
  });
  s.getRange('A14').setValue('NEEDS    '+bfBar_(b.needs,b.planned[0]));
  s.getRange('G14').setValue('WANTS    '+bfBar_(b.wants,b.wantsBudget));
  s.getRange('A16').setValue('SAVING PLAN  '+bfRp_(b.planned[2])+'  ·  FUND ALLOCATED '+bfRp_(b.netContrib));
  const iv=bfInvestPlan_(idx),mi=iv.months[month];
  s.getRange('G16').setValue('INVESTMENT PLAN  '+bfRp_(mi?mi.plan:b.planned[3])+(mi?'  ·  DISETOR '+bfRp_(mi.covered)+(mi.due>0?'  ·  KURANG '+bfRp_(mi.due):''):'')+
    (iv.due-(mi?mi.due:0)>0?'  ·  bulan lain kurang '+bfRp_(iv.due-(mi?mi.due:0)):''));
  s.getRange('A17').setValue((b.netContrib>b.savingLimit?'⚠ Saving melebihi rencana '+bfRp_(b.netContrib-b.savingLimit):'Sisa rencana saving '+bfRp_(b.savingLimit-b.netContrib))+
    (b.wantsCut>0?'  ·  Jatah Wants '+bfRp_(b.planned[1])+' dipotong '+bfRp_(b.wantsCut)+' (defisit bulan lalu)':''));

  const visibleFunds=bfVisibleFunds_(stats.account.funds).slice(0,8);
  const fundGrid=[];
  for(let i=0;i<8;i++){
    const f=visibleFunds[i];
    if(f)fundGrid.push([f.name==='emergency'?'🛡  Emergency':f.name,'','','',f.balance,'','',f.target===null?'—':f.target,'','',f.target===null?'No target':bfBar_(f.balance,f.target),'']);
    else fundGrid.push(['','','','','','','','','','','','']);
  }
  s.getRange('A21:L28').setValues(fundGrid);
  s.getRange('E21:E28').setNumberFormat(bfMoneyFmt_());
  visibleFunds.forEach(function(f,i){
    const r=s.getRange('H'+(21+i));
    if(f.target!==null)r.setNumberFormat(bfMoneyFmt_());else r.setNumberFormat('@');
  });
  s.getRange('A29').setValue('Total reserved: '+bfRp_(stats.account.reserved)+'  •  '+visibleFunds.length+' funds  •  Semua saldo fund termasuk dalam saldo likuid.');

  const shown=idx.effective.filter(function(r){
    return ['Income','Expense','FundExpense','Refund','InvestmentBuy','InvestmentSell','Transfer','FundAllocation','FundRelease','Sweep','BalanceAdjustment','LoanBorrow','LoanLend','LoanRepay','LoanCollect'].includes(r.kind);
  }).slice(-10).reverse();
  const txGrid=[];
  for(let i=0;i<10;i++){
    const r=shown[i];
    if(r){
      const internal=['FundAllocation','FundRelease','Sweep','Transfer'].includes(r.kind);
      const out=['Expense','FundExpense','InvestmentBuy','LoanLend','LoanRepay'].includes(r.kind)||(r.kind==='BalanceAdjustment'&&r.amount<0);
      const val=internal?'↔ '+bfRp_(r.amount):(r.kind==='BalanceAdjustment'?r.amount:(out?-Math.abs(r.amount):Math.abs(r.amount)));
      txGrid.push([r.at,'',bfSafe_(r.desc),'','','',r.kind,'',bfSafe_(r.category),'',val,'']);
    } else txGrid.push(['','','','','','','','','','','','']);
  }
  s.getRange('A33:L42').setValues(txGrid);
  shown.forEach(function(r,i){
    const n=33+i,cell=s.getRange('K'+n);
    const internal=['FundAllocation','FundRelease','Sweep','Transfer'].includes(r.kind);
    const out=['Expense','FundExpense','InvestmentBuy','LoanLend','LoanRepay'].includes(r.kind)||(r.kind==='BalanceAdjustment'&&r.amount<0);
    if(internal)cell.setNumberFormat('@').setFontColor(C.muted);
    else cell.setNumberFormat(bfMoneyFmt_()).setFontColor(out?C.red:C.teal);
  });

  s.getRange('A45').setValue('Funds disisihkan: '+bfRp_(stats.account.reserved)+'  /  Unallocated: '+bfRp_(stats.account.free));
  s.getRange('G45').setValue('Total likuid: '+bfRp_(stats.account.total)+'  ·  Posisi neto: '+bfRp_(stats.netWorth));
  s.getRange('A52').setValue('Utang belum lunas: '+bfRp_(stats.loans.payable));
  s.getRange('G52').setValue('Piutang belum diterima: '+bfRp_(stats.loans.receivable));
  s.getRange('A48').setValue('Arca v'+BF.version+' · Data historis tetap di Transactions.');
}
function bfRefreshAnalytics_(rows){
  const s=bfAnalyticsSheet_(),idx=bfIndex_(rows),now=bfMonth_(),months=[];
  s.getRange('A1').setValue('ARCA / ANALYTICS');
  let d=bfDateFromISO_(now+'-01');for(let n=0;n<12;n++){months.unshift(bfMonth_(d));d.setMonth(d.getMonth()-1);}
  const values=months.map(function(m){const b=bfBudget_(idx,m);return [m,b.income,b.spent,b.cashFlow,b.needs,b.wants,b.planned[2],b.netContrib,b.planned[3]];});
  s.getRange('A4:I15').setValues(values);s.getRange('B4:I15').setNumberFormat(bfMoneyFmt_());
  const b=bfBudget_(idx,now),sub=Object.keys(b.subcategories).sort(function(a,c){return b.subcategories[c]-b.subcategories[a];}).map(function(name){return [bfSafe_(name),b.subcategories[name]];});
  const cat=Object.keys(b.categories).map(function(name){return [bfSafe_(name),b.categories[name]];});
  s.getRange('L5:M20').clearContent();s.getRange('L23:M33').clearContent();
  if(sub.length)s.getRange('L5:M'+(4+Math.min(sub.length,16))).setValues(sub.slice(0,16));
  if(cat.length)s.getRange('L23:M'+(22+Math.min(cat.length,11))).setValues(cat.slice(0,11));
  s.getRange('M5:M33').setNumberFormat(bfMoneyFmt_());
}
function refreshDashboard(){const rows=bfAll_();bfRefreshDashboard_(rows);bfRefreshAnalytics_(rows);bfRefreshLoans_(rows);console.log('Dashboard, Analytics & Loans refreshed.');}

/** Setup, security, backup and optional time triggers. */
function setup(){
  bfProp_('BOT_TOKEN',true);bfProp_('SPREADSHEET_ID',true);
  const p=PropertiesService.getScriptProperties();
  if(!p.getProperty('WEBHOOK_SECRET'))p.setProperty('WEBHOOK_SECRET',Utilities.getUuid().replace(/-/g,'')+Utilities.getUuid().replace(/-/g,''));
  bfSheet_();bfBuildDashboard_();bfBuildAnalytics_();bfLoansSheet_();refreshDashboard();
  console.log('Arca v'+BF.version+' setup selesai; data Transactions lama TIDAK dihapus.');
}
function findChatId(){
  const r=bfTelegram_('getUpdates',{limit:100,timeout:0});
  console.log((r.result||[]).map(function(x){return x.message&&x.message.chat&&x.message.chat.id;}).filter(Boolean).join(', ')||'Tidak ada pesan baru.');
}
function activateWebhook(){
  const secret=bfProp_('WEBHOOK_SECRET',true);
  bfProp_('ALLOWED_CHAT_ID',true);
  const url=bfProp_('WEB_APP_URL')||ScriptApp.getService().getUrl();
  bfAssert_(!!url&&url.indexOf('/exec')!==-1,'WEB_APP_URL deployment /exec tidak valid.');
  const actual=url.split('?')[0]+'?access_key='+encodeURIComponent(secret);
  const r=bfTelegram_('setWebhook',{url:actual,allowed_updates:['message','callback_query'],drop_pending_updates:false,max_connections:1});
  console.log(r.description);
  try{setupCommands();}catch(e){console.warn('Daftar perintah belum terpasang: '+bfRedact_(e&&e.message||e));}
}
const BF_COMMANDS=[
  ['saldo','Saldo, funds, utang-piutang'],['budget','Budget bulan ini'],['riwayat','Transaksi terakhir + ID'],
  ['undo','Batalkan aksi terakhir'],['needs','Jadikan Needs: /needs [nama/ID]'],['wants','Jadikan Wants: /wants [nama/ID]'],
  ['edit','Ubah nominal: /edit [nama/ID] 15k'],['batal','Batalkan transaksi: /batal nama/ID'],['sub','Ubah subkategori: /sub [nama/ID] Food & Drink'],
  ['hapusfund','Tutup sinking fund: /hapusfund nama'],['refund','Refund: /refund ID 10k'],['hutang','Utang & piutang'],
  ['sesuaikan','Samakan saldo: /sesuaikan wondr 500k, jago 350k'],['cekemail','Cek email mutasi bank terbaru'],
  ['aturan','Aturan kategori & subkategori'],
  ['rasio','Rasio budget: /rasio 50 30 20'],['closing','Tutup buku: /closing · /closing ulang'],
  ['defisit','Carryover Wants'],['backup','Backup spreadsheet'],['help','Bantuan singkat']
];
function setupCommands(){
  const chat=bfProp_('ALLOWED_CHAT_ID',true);
  bfTelegram_('setMyCommands',{commands:BF_COMMANDS.map(function(c){return {command:c[0],description:c[1]};}),scope:{type:'chat',chat_id:chat}});
  console.log('Daftar perintah terpasang ('+BF_COMMANDS.length+'). Ketik "/" di chat bot untuk melihatnya.');
}
function removeCommands(){
  bfTelegram_('deleteMyCommands',{scope:{type:'chat',chat_id:bfProp_('ALLOWED_CHAT_ID',true)}});
  console.log('Daftar perintah khusus dihapus.');
}
function checkWebhook(){const r=bfTelegram_('getWebhookInfo',{}).result;if(r)delete r.url;console.log(JSON.stringify(r,null,2));}
function deactivateWebhook(){console.log(bfTelegram_('deleteWebhook',{drop_pending_updates:false}).description);}
function bfTelegram_(method,params){
  const url='https://api.telegram.org/bot'+bfProp_('BOT_TOKEN',true)+'/'+method;
  let res;
  try{res=UrlFetchApp.fetch(url,{method:'post',contentType:'application/json',payload:JSON.stringify(params||{}),muteHttpExceptions:true});}
  catch(e){throw new Error('Telegram '+method+': koneksi gagal ('+bfRedact_(e&&e.message||e)+')');}
  const data=JSON.parse(res.getContentText());if(!data.ok)throw new Error('Telegram '+method+': '+String(data.description||res.getResponseCode()));
  return data;
}
function bfSend_(chat,text,markup){
  const params={chat_id:String(chat),text:String(text||'').slice(0,3990),parse_mode:'HTML',disable_web_page_preview:true};
  if(markup)params.reply_markup=markup;
  return bfTelegram_('sendMessage',params);
}
function bfSendPhoto_(chat,blob,caption,markup,fallbackText){
  if(!blob)return bfSend_(chat,fallbackText||caption||'',markup);
  const url='https://api.telegram.org/bot'+bfProp_('BOT_TOKEN',true)+'/sendPhoto';
  const payload={chat_id:String(chat),photo:blob,caption:String(caption||'').slice(0,1020),parse_mode:'HTML'};
  if(markup)payload.reply_markup=JSON.stringify(markup);
  try{
    const res=UrlFetchApp.fetch(url,{method:'post',payload:payload,muteHttpExceptions:true});
    const data=JSON.parse(res.getContentText());
    if(!data.ok)throw new Error(String(data.description||res.getResponseCode()));
    return data;
  }catch(e){
    console.error('Telegram sendPhoto: '+bfRedact_(e&&e.message||e));
    return bfSend_(chat,fallbackText||caption||'',markup);
  }
}
function backupNow(){
  const name='ARCA_BACKUP_'+bfDate_(null,'yyyy-MM-dd_HH-mm-ss');
  const file=DriveApp.getFileById(bfProp_('SPREADSHEET_ID',true));
  const copy=file.makeCopy(name);
  console.log('Backup dibuat di Google Drive: '+copy.getName()+' | '+copy.getId());
  return copy.getId();
}
function setupTriggers(){
  ScriptApp.getProjectTriggers().forEach(function(t){
    if(['dailyTick','weeklyBackup'].indexOf(t.getHandlerFunction())!==-1)ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('dailyTick').timeBased().everyDays(1).atHour(8).create();
  ScriptApp.newTrigger('weeklyBackup').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(3).create();
  console.log('Trigger: tutup buku + pengingat utang + refresh harian (~08 WIB), backup mingguan Minggu (~03 WIB).');
}
function weeklyBackup(){backupNow();}
function dailyTick(){
  let rows=bfAll_();const errors=[];
  const chat=bfProp_('ALLOWED_CHAT_ID');
  if(chat){
    const p=PropertiesService.getScriptProperties();
    try{if(bfAutoClosing_(chat,p))rows=bfAll_();}catch(e){errors.push('Closing otomatis: '+(e&&e.message||e));}
    try{bfDailyLoanReminder_(rows,chat,p);}catch(e){errors.push('Pengingat utang: '+(e&&e.message||e));}
  }
  try{bfRefreshDashboard_(rows);bfRefreshAnalytics_(rows);bfRefreshLoans_(rows);}catch(e){errors.push('Refresh tampilan: '+(e&&e.message||e));}
  if(errors.length)throw new Error(bfRedact_(errors.join(' | ')));
}

/* ------------------------------------------------------------------
 * Telegram Mini App (Arca v2.0): baca + tulis interaktif via initData HMAC.
 * ------------------------------------------------------------------ */
const BF_EXEC_URL=/^https:\/\/script\.google\.com\/(?:a\/macros\/[^/?#]+|macros)\/s\/[A-Za-z0-9_-]+\/exec$/;
function bfBytes_(s){return Utilities.newBlob(String(s)).getBytes();}
function bfHex_(bytes){return bytes.map(function(b){return ('0'+((b+256)%256).toString(16)).slice(-2);}).join('');}
function bfSafeEqual_(a,b){
  a=String(a);b=String(b);if(a.length!==b.length)return false;
  let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}
function bfVerifyInitData_(initData){
  const raw=String(initData||'');
  if(!raw||raw.length>8192)throw new Error('auth: initData kosong');
  const fields={};let hash='';
  try{
    raw.split('&').forEach(function(pair){
      const i=pair.indexOf('=');if(i<1)return;
      const k=decodeURIComponent(pair.slice(0,i).replace(/\+/g,' ')),v=decodeURIComponent(pair.slice(i+1).replace(/\+/g,' '));
      if(k==='hash')hash=v;else fields[k]=v;
    });
  }catch(_){throw new Error('auth: format initData salah');}
  if(!/^[0-9a-f]{64}$/.test(hash))throw new Error('auth: hash tidak ada');
  const check=Object.keys(fields).sort().map(function(k){return k+'='+fields[k];}).join('\n');
  const secret=Utilities.computeHmacSha256Signature(bfBytes_(bfProp_('BOT_TOKEN',true)),bfBytes_('WebAppData'));
  if(!bfSafeEqual_(bfHex_(Utilities.computeHmacSha256Signature(bfBytes_(check),secret)),hash))throw new Error('auth: tanda tangan tidak cocok');
  const age=bfNow_().getTime()/1000-Number(fields.auth_date||0);
  if(!(Number(fields.auth_date)>0)||age>86400||age<-300)throw new Error('auth: sesi kedaluwarsa, buka ulang Mini App');
  let user={};try{user=JSON.parse(fields.user||'{}');}catch(_){}
  if(String(user.id||'')!==bfProp_('ALLOWED_CHAT_ID',true))throw new Error('auth: pengguna tidak terdaftar');
  return user;
}
const BF_MINI_KINDS=['OpeningBalance','Income','Expense','FundExpense','Refund','Transfer','FundAllocation','FundRelease','Sweep',
  'InvestmentBuy','InvestmentSell','LoanBorrow','LoanLend','LoanRepay','LoanCollect','BalanceAdjustment'];
function bfMiniTx_(r){
  const spend=r.kind==='Expense'||r.kind==='FundExpense'||r.kind==='Refund';
  return {id:r.id,at:r.at,desc:r.desc,amount:r.amount,kind:r.kind,category:r.category,sub:spend?(r.subcategory||bfSub_(r.desc)):(r.subcategory||''),fund:r.fund||''};
}
function bfMiniAppData_(rows,month){
  const idx=bfIndex_(rows),now=bfMonth_(),today=bfDate_();
  const stats=bfAllStats_(idx),acc=stats.account,eff=idx.effective;
  const b=bfBudgetEff_(idx,month),c=bfClosing_(idx,month),iv=bfInvestPlan_(idx),mi=iv.months[month];
  const recent=eff.filter(function(r){return BF_MINI_KINDS.indexOf(r.kind)>=0&&r.kind!=='OpeningBalance';}).slice(-8).reverse().map(bfMiniTx_);
  const transactions=(idx.byMonth[month]||[]).filter(function(r){return BF_MINI_KINDS.indexOf(r.kind)>=0;})
    .sort(function(x,y){return x.at<y.at?1:x.at>y.at?-1:y.idx-x.idx;}).slice(0,1000).map(bfMiniTx_);
  const unc=(idx.byMonth[now]||[]).filter(function(r){return r.kind==='Expense'&&r.category==='Uncategorized';});
  const funds=bfVisibleFunds_(acc.funds).map(function(f){return {name:f.name,balance:f.balance,target:f.target};});
  const loans=stats.loans.active.map(function(l){
    return {id:l.id,type:l.kind==='LoanLend'?'piutang':'utang',person:l.person,remaining:l.remaining,original:l.original,due:l.due||'',overdue:!!(l.due&&l.due<today)};
  });
  const trend=[];let m=month;
  for(let i=0;i<6;i++){const t=bfBudget_(idx,m);trend.unshift({month:m,income:t.income,spent:t.spent});m=bfPrevMonth_(m);}
  const subs=Object.keys(b.subcategories).map(function(k){return [k,b.subcategories[k]];})
    .filter(function(x){return x[1]>0;}).sort(function(x,y){return y[1]-x[1];});
  return {ok:true,v:BF.version,generatedAt:bfDate_(bfNow_(),'yyyy-MM-dd HH:mm'),today:today,month:month,current:now,start:idx.startMonth,
    saldo:{total:acc.total,free:acc.free,reserved:acc.reserved,receivable:stats.loans.receivable,payable:stats.loans.payable,net:stats.netWorth,hasOpening:acc.hasOpening,investDue:iv.due},
    budget:{income:b.income,spent:b.spent,cashFlow:b.cashFlow,planned:b.planned,ratio:bfRatioAt_(idx,month===now?today:month+'-31'),
      needs:b.needs,wants:b.wants,unknown:b.unknown,wantsBudget:b.wantsBudget,wantsCut:b.wantsCut,wantsCarryIn:b.wantsCarryIn,
      netContrib:b.netContrib,savingLimit:b.savingLimit,fundSpent:b.fundSpent,swept:c.swept,sweep:c.sweep,subcategories:subs,
      invest:{plan:mi?mi.plan:b.planned[3],tracked:!!mi,covered:mi?mi.covered:0,due:mi?mi.due:0,dueAll:iv.due,surplus:iv.surplus,
        carryIn:mi?mi.carryIn:0,totalPlan:mi?mi.totalPlan:b.planned[3],totalCovered:mi?mi.totalCovered:0,totalDue:mi?mi.totalDue:b.planned[3]}},
    attention:{count:unc.length,total:unc.reduce(function(n,r){return n+r.amount;},0)},
    uncategorized:unc.slice().reverse().map(bfMiniTx_),
    recent:recent,transactions:transactions,funds:funds,loans:loans,trend:trend,pockets:bfGetPockets_()};
}
function bfMiniWrite_(rows,action,p){
  const idx=bfIndex_(rows),today=bfDate_();
  const requireDate=function(raw){
    const d=raw?String(raw):today;
    bfAssert_(bfValidIsoDate_(d),'Tanggal tidak valid (format YYYY-MM-DD).');
    return d;
  };
  const requirePos=function(raw,msg){
    const n=bfParseAmount_(raw);
    bfAssert_(bfPositive_(n),msg||'Nominal harus lebih dari 0.');
    return n;
  };
  if(action==='create'){
    const kind=String(p.kind||'Expense'),at=requireDate(p.at);
    const amount=requirePos(p.amount,'Nominal tidak valid.');
    const state=bfAccounts_(idx);
    if(kind==='Expense'){
      const desc=bfClean_(p.desc||'');
      bfAssert_(!!desc&&desc.length<=120,'Deskripsi wajib diisi (maks. 120 karakter).');
      const rules=bfRules_(rows),rule=bfRuleFor_(rules,desc);
      const explicitCat=p.category==='Needs'||p.category==='Wants';
      const cat=explicitCat?p.category:((rule&&rule.category)||bfCat_(desc));
      const explicitSub=p.subcategory&&p.subcategory!=='Auto';
      const sub=explicitSub?bfClean_(p.subcategory):((rule&&rule.subcategory)||bfSub_(desc));
      bfAssert_(sub.length<=50,'Subkategori maksimal 50 karakter.');
      const meta=(!explicitCat&&rule&&rule.key)?{catRule:rule.key}:{};
      return {events:[bfNew_('Expense',desc,amount,{category:cat,subcategory:sub,at:at,meta:meta})],toast:'Pengeluaran dicatat'};
    }
    if(kind==='Income'){
      const desc=bfClean_(p.desc||'Pemasukan');
      bfAssert_(!!desc&&desc.length<=120,'Deskripsi wajib diisi (maks. 120 karakter).');
      const alloc=bfBudgetParts_(amount,bfRatioAt_(idx,at));
      return {events:[bfNew_('Income',desc,amount,{category:'Income',subcategory:'Income',at:at,meta:{allocation:alloc}})],toast:'Pemasukan dicatat'};
    }
    if(kind==='InvestmentBuy'){
      return {events:bfInvestBuyEvents_(state,amount,at),toast:'Setoran investasi dicatat'};
    }
    if(kind==='InvestmentSell'){
      bfAssert_(state.hasOpening,'Atur /saldoawal terlebih dahulu.');
      return {events:[bfNew_('InvestmentSell','Tarik investasi',amount,{category:'Investment',at:at})],toast:'Penarikan investasi dicatat'};
    }
    if(kind==='LoanBorrow'||kind==='LoanLend'){
      const due=p.due?bfLoanDate_(String(p.due)):'';
      const res=bfLoanOpen_(kind,String(p.person||''),amount,due,rows);
      return {events:res.events,toast:kind==='LoanBorrow'?'Utang dicatat':'Piutang dicatat'};
    }
    throw new Error('Jenis transaksi tidak dikenali.');
  }
  if(action==='categorize'){
    const cat=String(p.category||'');
    bfAssert_(cat==='Needs'||cat==='Wants','Kategori harus Needs atau Wants.');
    const res=bfCategoryButton_(rows,String(p.id||''),cat);
    return {events:res.events,toast:String(res.toast||'').replace(/^(?:✅|✓|✔️|↩️)\s*/u,'')};
  }
  if(action==='edit'){
    const id=String(p.id||'');
    const target=idx.effective.filter(function(r){return r.id===id;})[0];
    bfAssert_(!!target,'Transaksi #'+id+' tidak ditemukan.');
    bfAssert_(['Expense','FundExpense','Income','InvestmentBuy','InvestmentSell'].indexOf(target.kind)>=0,'Transaksi jenis '+target.kind+' tidak bisa diedit lewat sini.');
    const patch={},isSpend=target.kind==='Expense'||target.kind==='FundExpense';
    if(p.desc!==undefined){
      const d=bfClean_(p.desc);bfAssert_(!!d&&d.length<=120,'Deskripsi wajib diisi (maks. 120 karakter).');
      if(d!==target.desc)patch.desc=d;
    }
    if(p.amount!==undefined){
      const amt=requirePos(p.amount,'Nominal harus lebih dari 0.');
      if(isSpend){
        const refunded=idx.effective.filter(function(r){return r.kind==='Refund'&&String(r.meta.ref)===target.id;}).reduce(function(n,r){return n+r.amount;},0);
        bfAssert_(amt>=refunded,'Nominal baru lebih kecil dari total refund ('+bfRp_(refunded)+').');
      }
      if(amt!==target.amount)patch.amount=amt;
    }
    if(p.at!==undefined){
      const at=requireDate(p.at);
      if(at!==target.at)patch.at=at;
    }
    if(isSpend&&p.category!==undefined){
      bfAssert_(p.category==='Needs'||p.category==='Wants'||p.category==='Uncategorized','Kategori tidak valid.');
      if(p.category!==target.category)patch.category=p.category;
    }
    if(isSpend&&p.subcategory!==undefined){
      const sub=bfClean_(p.subcategory);
      bfAssert_(!!sub&&sub.length<=50,'Subkategori tidak valid.');
      if(sub!==target.subcategory)patch.subcategory=sub;
    }
    if(target.kind==='Income'&&(patch.amount!==undefined||patch.at!==undefined)){
      const newAmt=patch.amount!==undefined?patch.amount:target.amount;
      const newAt=patch.at!==undefined?patch.at:target.at;
      patch.meta={allocation:bfBudgetParts_(newAmt,bfRatioAt_(idx,newAt))};
    }
    bfAssert_(Object.keys(patch).length>0,'Tidak ada perubahan.');
    let rule=null;
    const mKey=target.meta&&target.meta.merchantKey?bfRuleKey_(target.meta.merchantKey):'';
    if(target.kind==='Expense'&&p.saveRule!==false){
      if(mKey&&(patch.desc!==undefined||patch.category==='Needs'||patch.category==='Wants'||patch.subcategory)){
        rule={key:mKey};
        if(patch.desc!==undefined)rule.alias=patch.desc;
        if(patch.category==='Needs'||patch.category==='Wants')rule.category=patch.category;
        if(patch.subcategory)rule.subcategory=patch.subcategory;
      } else if(patch.category==='Needs'||patch.category==='Wants'||patch.subcategory){
        rule={key:bfRuleKey_(patch.desc!==undefined?patch.desc:target.desc)};
        if(patch.category==='Needs'||patch.category==='Wants')rule.category=patch.category;
        if(patch.subcategory)rule.subcategory=patch.subcategory;
      }
    }
    const meta={ref:target.id,patch:patch};
    if(rule)meta.rule=rule;
    return {events:[bfNew_('Correction','Koreksi #'+target.id,0,{meta:meta})],toast:'Transaksi diperbarui'};
  }
  if(action==='cancel'){
    const res=bfBatalById_(rows,String(p.id||''));
    return {events:res.events,toast:'Transaksi dibatalkan'};
  }
  if(action==='fund_create'){
    const name=bfName_(p.name||'');
    bfAssert_(bfValidName_(name),'Nama fund tidak valid (maks. 60 karakter).');
    bfAssert_(name!=='emergency'&&name!==BF.investFund,'Fund '+bfFundLabel_(name)+' dikelola otomatis.');
    let target=0;
    if(p.target!==null&&p.target!==undefined&&String(p.target).trim()!==''&&Number(p.target)!==0){
      target=requirePos(p.target,'Target fund harus lebih dari 0.');
    }
    return {events:[bfNew_('FundTarget','Target '+name,target,{fund:name,category:'Fund'})],toast:'Fund '+name+' disimpan'};
  }
  if(action==='fund_target'){
    const name=bfName_(p.name||''),s=bfAccounts_(idx);
    bfAssert_(bfValidName_(name),'Nama fund tidak valid.');
    bfAssert_(name!==BF.investFund,'Siap Invest tidak memakai target manual.');
    bfAssert_(name==='emergency'||(!!s.funds[name]&&!s.funds[name].closed),'Fund belum ada atau sudah ditutup.');
    let target=0;
    if(p.target!==null&&p.target!==undefined&&String(p.target).trim()!==''&&Number(p.target)!==0){
      target=requirePos(p.target,'Target fund harus lebih dari 0.');
    }
    const ev=bfNew_('FundTarget','Target '+name,target,{fund:name,category:'Fund'});
    return {events:[ev],toast:target>0?'Target '+name+' disimpan':'Target '+name+' dihapus'};
  }
  if(action==='fund_allocate'){
    const name=bfName_(p.name||''),amt=requirePos(p.amount),s=bfAccounts_(idx);
    bfAssert_(s.hasOpening,'Atur /saldoawal terlebih dahulu.');
    bfAssert_(name!==BF.investFund,'Siap Invest terisi otomatis dari kelebihan Emergency & sinking fund.');
    bfAssert_(name==='emergency'||(!!s.funds[name]&&!s.funds[name].closed),'Fund belum ada atau sudah ditutup.');
    bfAssert_(s.free>=amt,'Uang bebas tidak cukup ('+bfRp_(s.free)+').');
    if(name==='emergency'){
      const plan=bfDistributeEmergencyOverflow_(s.funds,amt);
      const events=plan.map(function(x){return bfNew_('FundAllocation','Alokasi '+x.fund,x.amount,{fund:x.fund,category:'Fund'});});
      const msg=plan.length===1&&plan[0].fund==='emergency'?'Dialokasikan ke emergency':'Dialokasikan '+bfFormatSweepPlan_(plan);
      return {events:events,toast:msg};
    }
    return {events:[bfNew_('FundAllocation','Alokasi '+name,amt,{fund:name,category:'Fund'})],toast:'Dialokasikan ke '+name};
  }
  if(action==='fund_release'){
    const name=bfName_(p.name||''),amt=requirePos(p.amount),f=bfFunds_(idx)[name];
    bfAssert_(!!f&&f.balance>=amt,'Saldo fund '+name+' tidak cukup.');
    return {events:[bfNew_('FundRelease','Tarik '+name,amt,{fund:name,category:'Fund'})],toast:'Dana ditarik dari '+name};
  }
  if(action==='fund_expense'){
    const name=bfName_(p.name||''),desc=bfClean_(p.desc||''),amt=requirePos(p.amount),at=requireDate(p.at);
    bfAssert_(!!desc&&desc.length<=120,'Deskripsi belanja wajib diisi.');
    const f=bfFunds_(idx)[name];
    bfAssert_(!!f&&f.balance>=amt,'Saldo '+name+' tidak cukup.');
    const cat=(p.category==='Needs'||p.category==='Wants')?p.category:bfCat_(desc);
    const sub=(p.subcategory&&p.subcategory!=='Auto')?bfClean_(p.subcategory):bfSub_(desc);
    return {events:[bfNew_('FundExpense',desc,amt,{fund:name,category:cat,subcategory:sub,at:at})],toast:'Belanja dari fund '+name+' dicatat'};
  }
  if(action==='fund_close'){
    bfAssert_(p.confirm===true,'Konfirmasi diperlukan untuk menutup fund.');
    const res=bfCloseFundAction_(rows,String(p.name||''),true);
    return {events:res.events,toast:'Fund ditutup'};
  }
  if(action==='loan_pay'){
    const loan=bfLoanResolve_(rows,String(p.id||''),'');
    const amt=p.amount==='full'?loan.remaining:requirePos(p.amount);
    const res=bfLoanPay_(rows,loan,amt);
    return {events:res.events,toast:'Pembayaran dicatat'};
  }
  if(action==='ratio'){
    const ratio=Array.isArray(p.ratio)?p.ratio.map(Number):[];
    bfAssert_(ratio.length===4&&ratio.every(function(n){return Number.isInteger(n)&&n>=0&&n<=100;})&&ratio.reduce(function(a,b){return a+b;},0)===100,'Total rasio harus 100%.');
    const effective=p.effective==='next'?bfNextMonth_(today.slice(0,7))+'-01':today;
    return {events:[bfNew_('BudgetRule','Rasio '+ratio.join('/'),0,{meta:{ratio:ratio,effective:effective}})],toast:'Rasio '+ratio.join('/')+' disimpan'};
  }
  if(action==='reconcile'){
    const s=bfAccounts_(idx);
    bfAssert_(s.hasOpening,'Atur /saldoawal terlebih dahulu.');
    const saved=bfSavePockets_(p.items);
    const total=saved.items.reduce(function(n,x){return n+x.amount;},0);
    const reason=bfClean_(p.reason||'')||'cek saldo kantong';
    bfAssert_(reason.length<=80,'Alasan maksimal 80 karakter.');
    bfAssert_(total>=s.reserved,'Saldo asli '+bfRp_(total)+' lebih kecil dari total Funds '+bfRp_(s.reserved)+'.');
    const diff=total-s.total;
    if(diff===0)return {events:[],toast:'Saldo sudah cocok'};
    const ev=bfNew_('BalanceAdjustment','Penyesuaian: '+reason,diff,{account:bfName_(BF.defaultAccount),category:'Balance',meta:{reason:reason,target:total,pockets:saved.items}});
    return {events:[ev],toast:'Saldo disesuaikan ('+(diff>0?'+':'-')+bfRp_(Math.abs(diff))+')'};
  }
  throw new Error('Aksi tidak dikenali: '+action);
}
function bfMiniApp_(e){
  let out;
  try{
    let body={};try{body=JSON.parse(String(e.postData&&e.postData.contents||'{}'));}catch(_){throw new Error('auth: format permintaan salah');}
    bfVerifyInitData_(body.initData);
    const month=/^\d{4}-\d\d$/.test(String(body.month||''))?String(body.month):bfMonth_();
    const action=body.action?String(body.action):'read';
    if(action==='read'){
      out=bfMiniAppData_(bfAll_(),month);
    } else {
      let rowsAfter=null,toastMsg='Berhasil.';
      const lock=LockService.getScriptLock();lock.waitLock(25000);
      try{
        const rows=bfAll_();
        const res=bfMiniWrite_(rows,action,body.payload||{});
        toastMsg=res.toast||toastMsg;
        if(res.events&&res.events.length){
          bfCheckState_(bfApply_(rows,res.events));
          const eventId='8'+Date.now()+String(Math.floor(Math.random()*90+10));
          bfAppend_(res.events,eventId);
        }
        rowsAfter=bfAll_();
      } finally {lock.releaseLock();}
      try{bfRefreshDashboard_(rowsAfter);bfRefreshAnalytics_(rowsAfter);bfRefreshLoans_(rowsAfter);}catch(d){console.error('Dashboard refresh: '+bfRedact_(d&&d.stack||d));}
      out=Object.assign(bfMiniAppData_(rowsAfter,month),{toast:toastMsg});
    }
  }catch(err){
    const msg=bfRedact_(err&&err.message||String(err)),auth=msg.indexOf('auth:')===0;
    console.warn('Mini App: '+msg.slice(0,200));
    out={ok:false,code:auth?'auth':'error',error:auth?msg.slice(6):msg};
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
function activateMiniApp(){
  const base=bfProp_('MINIAPP_URL',true).trim();
  bfAssert_(/^https:\/\/[^\s?#]+$/.test(base),'MINIAPP_URL harus alamat https tanpa ? atau #, misalnya https://nama.github.io/arca/');
  const exec=String(bfProp_('WEB_APP_URL')||ScriptApp.getService().getUrl()||'').split('?')[0];
  bfAssert_(BF_EXEC_URL.test(exec),'Alamat web app /exec tidak valid. Isi Script Property WEB_APP_URL dengan URL deployment yang berakhiran /exec.');
  const url=base+'?api='+encodeURIComponent(exec);
  bfTelegram_('setChatMenuButton',{chat_id:bfProp_('ALLOWED_CHAT_ID',true),menu_button:{type:'web_app',text:'Dashboard',web_app:{url:url}}});
  console.log('Tombol Dashboard terpasang di chat bot Arca.');
}
function deactivateMiniApp(){
  bfTelegram_('setChatMenuButton',{chat_id:bfProp_('ALLOWED_CHAT_ID',true),menu_button:{type:'default'}});
  console.log('Tombol Dashboard dilepas.');
}

/** Entrypoint; obey single allowlisted chat and secret URL. */
function doGet(){return HtmlService.createHtmlOutput('Arca aktif.');}
function doPost(e){
  if(e&&e.parameter&&e.parameter.api==='miniapp')return bfMiniApp_(e);
  if(!e||!e.parameter||e.parameter.access_key!==bfProp_('WEBHOOK_SECRET',true))return HtmlService.createHtmlOutput('OK');
  let chat=null;
  try {
    const payload=JSON.parse(e.postData&&e.postData.contents||'{}');
    if(payload.callback_query){bfCallbackQuery_(payload);return HtmlService.createHtmlOutput('OK');}
    const msg=payload.message;
    if(!msg||!msg.chat||typeof msg.text!=='string')return HtmlService.createHtmlOutput('OK');
    const chatId=String(msg.chat.id);
    if(chatId!==bfProp_('ALLOWED_CHAT_ID',true)||msg.chat.type!=='private')return HtmlService.createHtmlOutput('OK');
    chat=chatId;
    BF_CLOCK_=bfMessageClock_(msg.date);
    const id=String(payload.update_id),rawText=String(msg.text).trim(),text=bfClean_(rawText);
    if(!/^\d+$/.test(id)||!text)return HtmlService.createHtmlOutput('OK');
    const lock=LockService.getScriptLock();lock.waitLock(25000);
    let output=null,changed=false;
    try{
      const rows=bfAll_();
      if(bfAlready_(rows,id))return HtmlService.createHtmlOutput('OK');
      if(text.charAt(0)==='/')output=bfCommand_(text,rows,chat);
      else {
        const singleLine=!/\n/.test(rawText);
        const gmailReply=singleLine?bfGmailReplyMessage_(msg,rows,id):null;
        const specialReply=gmailReply||(singleLine?(bfCloseFundMessage_(text,rows)||bfLoanMessage_(text,rows,chat)):null);
        if(specialReply){output=specialReply;} else {
          const events=bfNewEvents_(rawText,rows);
          const later=bfApply_(rows,events),monthly=bfBudget_(later,bfMonth_());
          const visibleEvents=events.filter(function(x){return !(x.meta&&x.meta.forInvest);});
          let details=visibleEvents.map(function(x){
            const sgn=x.kind==='Income'||x.kind==='InvestmentSell'?'+':x.kind==='Expense'||x.kind==='FundExpense'||x.kind==='InvestmentBuy'?'−':'';
            return bfHtml_(bfCap_(x.desc))+' · <b>'+sgn+bfRp_(x.amount)+'</b>'+
              (x.kind==='Expense'?' · <i>'+(x.category==='Uncategorized'?'belum berkategori':x.category)+'</i>':'');
          }).join('\n');
          const markup=bfCategoryKeyboard_(events,id);
          const late=bfLateClosingNote_(later,events);
          if(late)details+='\n\n'+late;
          if(events.some(function(x){return x.kind==='Income';})){
            details+='\n\n<b>Budget '+bfMonth_()+'</b>\nNeeds '+bfRp_(monthly.planned[0])+' · Wants '+bfRp_(monthly.planned[1])+
              '\nSaving '+bfRp_(monthly.planned[2])+' · Invest '+bfRp_(monthly.planned[3]);
          }
          if(visibleEvents.some(function(x){return x.kind==='FundAllocation'||x.kind==='FundRelease';})){
            const s=bfAccounts_(later), b=bfBudget_(later,bfMonth_());
            details+='\n\nFunds '+bfRp_(s.reserved)+' · Total '+bfRp_(s.total);
            if(b.netContrib>b.savingLimit)details+='\nMelebihi rencana Saving '+bfRp_(b.netContrib-b.savingLimit);
          }
          if(events.some(function(x){return x.kind==='InvestmentBuy'||x.kind==='InvestmentSell';}))details+='\n\n'+bfInvestNote_(rows,later,events);
          output={events:events,text:'<b>Tercatat</b>\n'+details,markup:markup};
        }
      }
      if(output&&output.events&&output.events.length){
        bfCheckState_(bfApply_(rows,output.events));
        bfAppend_(output.events,id);changed=true;
      }
      if(output&&output.gmailCard&&output.gmailCard.tok){
        bfTakeGmailPending_(output.gmailCard.tok);
      }
    } finally {lock.releaseLock();}
    if(output&&output.gmailCard&&output.gmailCard.msgId){
      try{bfTelegram_('editMessageReplyMarkup',{chat_id:chat,message_id:output.gmailCard.msgId,reply_markup:{inline_keyboard:[[{text:output.gmailCard.label,callback_data:'g:ok'}]]}});}
      catch(e){console.error('Edit kartu gmail: '+bfRedact_(e&&e.message||e));}
    }
    if(output&&output.photo)bfSendPhoto_(chat,output.photo,output.caption,output.markup,output.text);
    else if(output&&output.text)bfSend_(chat,output.text,output.markup);
    if(changed){try{const now=bfAll_();bfRefreshDashboard_(now);bfRefreshAnalytics_(now);bfRefreshLoans_(now);}catch(d){console.error('Dashboard refresh: '+bfRedact_(d&&d.stack||d));}}
  } catch(err){
    console.error(bfRedact_(err&&err.stack||err));
    const reason=bfRedact_(err&&err.message||String(err)).slice(0,900);
    if(chat){try{bfSend_(chat,'<b>Gagal diproses</b>\n'+bfHtml_(reason));}catch(_){} }
  } finally {
    BF_CLOCK_=null;
  }
  return HtmlService.createHtmlOutput('OK');
}

/* ------------------------------------------------------------------
 * Debt & Lending (Arca).
 * ------------------------------------------------------------------ */
function bfLoans_(rowsOrIdx){
  const items={},effective=bfIndex_(rowsOrIdx).effective;
  effective.forEach(function(r){
    if(r.kind==='LoanBorrow'||r.kind==='LoanLend'){
      bfAssert_(!items[r.id],'Duplikat ID pinjaman: '+r.id);
      bfAssert_(bfPositive_(r.amount),'Nominal pinjaman harus positif.');
      const peer=bfClean_(r.meta.person||'');
      bfAssert_(bfValidName_(peer),'Nama pemberi/penerima pinjaman tidak valid.');
      items[r.id]={id:r.id,kind:r.kind,person:peer,original:r.amount,paid:0,remaining:r.amount,
        due:r.meta.due||'',at:r.at,account:r.account,description:r.desc};
    }
  });
  effective.forEach(function(r){
    if(r.kind==='LoanRepay'||r.kind==='LoanCollect'){
      const loan=items[String(r.meta.ref)];
      bfAssert_(!!loan,'Pelunasan mengacu ke ID pinjaman yang tidak ada/terhapus: '+r.meta.ref);
      bfAssert_(r.kind===(loan.kind==='LoanBorrow'?'LoanRepay':'LoanCollect'),'Jenis pelunasan tidak cocok dengan pinjaman.');
      bfAssert_(bfPositive_(r.amount),'Nilai pelunasan harus positif.');
      loan.paid+=r.amount;loan.remaining=loan.original-loan.paid;
      bfAssert_(loan.remaining>=0,'Pembayaran melebihi sisa pinjaman #'+loan.id);
    }
    if(r.kind==='LoanDue'){
      const loan=items[String(r.meta.ref)];
      bfAssert_(!!loan,'Pinjaman untuk perubahan jatuh tempo tidak ditemukan.');
      loan.due=r.meta.due||'';
    }
  });
  const active=Object.keys(items).map(function(k){return items[k];}).filter(function(x){return x.remaining>0;});
  return {items:items,active:active,
    payable:active.filter(function(x){return x.kind==='LoanBorrow';}).reduce(function(n,x){return n+x.remaining;},0),
    receivable:active.filter(function(x){return x.kind==='LoanLend';}).reduce(function(n,x){return n+x.remaining;},0)};
}
function bfLoanDate_(text){
  const raw=bfClean_(text).toLowerCase();
  if(/^\d{4}-\d{2}-\d{2}$/.test(raw)){
    bfAssert_(bfValidIsoDate_(raw),'Tanggal tempo tidak valid.');return raw;
  }
  if(raw==='besok'){
    const d=bfDateFromISO_(bfDate_());d.setDate(d.getDate()+1);return bfDate_(d);
  }
  const m=raw.match(/^(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?$/);
  bfAssert_(!!m&&BF_MONTHS[m[2]],'Gunakan tempo YYYY-MM-DD, besok, atau 25 okt.');
  const now=bfDate_(),year=Number(m[3]||now.slice(0,4));
  let iso=year+'-'+String(BF_MONTHS[m[2]]).padStart(2,'0')+'-'+String(Number(m[1])).padStart(2,'0');
  if(!m[3]&&iso<now)iso=(year+1)+iso.slice(4);
  bfAssert_(bfValidIsoDate_(iso),'Tanggal tempo tidak valid.');
  return iso;
}
function bfLoanOpen_(kind,person,amount,due,rows,account){
  const peer=bfClean_(person),acct=bfName_(account||BF.defaultAccount),s=bfAccounts_(rows);
  bfAssert_(bfValidName_(peer),'Nama teman tidak valid (maksimal 60 karakter).');
  bfAssert_(!BF_AMOUNT_IN_TEXT.test(peer),'Nama tidak boleh berisi nominal ("'+peer+'"). '+bfLoanHint_());
  bfAssert_(bfPositive_(amount),'Nominal harus positif.');
  bfAssert_(s.hasOpening,'Atur /saldoawal terlebih dahulu supaya kas akurat.');
  bfAssert_(Object.prototype.hasOwnProperty.call(s.byAccount,acct),'Akun tidak ditemukan: '+acct);
  const event=bfNew_(kind,(kind==='LoanBorrow'?'Pinjam dari ':'Dipinjamkan ke ')+peer,amount,
    {account:acct,category:'Loan',at:bfDate_(),meta:{person:peer,due:due||''}});
  return bfResult_([event],rows, '<b>'+(kind==='LoanBorrow'?'Utang dicatat':'Piutang dicatat')+'</b>'+
    '\n'+bfHtml_(bfCap_(peer))+' · <b>'+bfRp_(amount)+'</b>'+
    (due?'\nTempo '+bfHtml_(due):''));
}
function bfLoanResolve_(rows,ref,direction){
  const all=bfLoans_(rows),key=String(ref||'').replace(/^#/,''),active=all.active.filter(function(x){return !direction||x.kind===direction;});
  if(all.items[key]){
    const loan=all.items[key];
    bfAssert_(loan.remaining>0,'Pinjaman #'+key+' sudah lunas. Lihat /hutang.');
    bfAssert_(!direction||loan.kind===direction,'Jenis pembayaran salah: #'+key+' adalah '+(loan.kind==='LoanBorrow'?'utangmu (pakai bayar)':'piutangmu (pakai terima)')+'.');
    return loan;
  }
  const matches=active.filter(function(x){return bfName_(x.person)===bfName_(key);});
  bfAssert_(matches.length>0,/^\d+$/.test(key)?'Pinjaman #'+key+' tidak ditemukan. Lihat /hutang.':'Tidak ada pinjaman aktif atas nama '+ref+'. Ketik /hutang untuk melihat daftar.');
  bfAssert_(matches.length===1,'Ada '+matches.length+' pinjaman aktif atas nama '+ref+'. Pakai ID dari /hutang.');
  return matches[0];
}
function bfLoanPay_(rows,loan,amount,account){
  const s=bfAccounts_(rows),acct=bfName_(account||BF.defaultAccount);
  bfAssert_(bfPositive_(amount)&&amount<=loan.remaining,'Nominal harus positif dan tidak melebihi sisa '+bfRp_(loan.remaining)+'.');
  bfAssert_(Object.prototype.hasOwnProperty.call(s.byAccount,acct),'Akun belum ada.');
  const kind=loan.kind==='LoanBorrow'?'LoanRepay':'LoanCollect';
  const rem=loan.remaining-amount;
  const event=bfNew_(kind,(kind==='LoanRepay'?'Bayar ke ':'Diterima dari ')+loan.person,amount,
    {category:'Loan',account:acct,meta:{ref:loan.id,person:loan.person}});
  return bfResult_([event],rows,'<b>'+(kind==='LoanRepay'?'Utang dibayar':'Piutang kembali')+'</b>\n'+
    bfHtml_(bfCap_(loan.person))+' · <b>'+bfRp_(amount)+'</b>\n'+(rem===0?'Lunas':'Sisa '+bfRp_(rem)));
}
function bfLoanCommand_(params,rows,chat){
  const p=bfClean_(params),props=PropertiesService.getScriptProperties();
  if(!p||/^list$/i.test(p))return {text:bfRenderLoans_(rows)};
  if(/^batal$/i.test(p)){props.deleteProperty('BF_LOAN_PENDING_'+chat);return {text:'Form pinjaman dibatalkan.'};}
  if(/^pengingat\s+(on|off)$/i.test(p)){
    const enabled=/on$/i.test(p);props.setProperty('BF_LOAN_REMINDERS',enabled?'on':'off');
    return {text:'Pengingat utang '+(enabled?'aktif.':'mati.')};
  }
  let m=p.match(/^tempo\s+(.+?)\s+(\d{4}-\d\d-\d\d|besok|hapus|tanpa|\d{1,2}\s+[a-z]+(?:\s+\d{4})?)$/i);
  if(m){const loan=bfLoanResolve_(rows,m[1],'');
    const due=/^(hapus|tanpa)$/i.test(m[2])?'':bfLoanDate_(m[2]);
    return bfResult_([bfNew_('LoanDue','Ubah jatuh tempo #'+loan.id,0,{category:'Loan',meta:{ref:loan.id,due:due}})],rows,
      '<b>Tempo diperbarui</b>\n'+bfHtml_(bfCap_(loan.person))+' · '+(due?bfHtml_(due):'tanpa tempo'));
  }
  m=p.match(/^lunas\s+(.+)$/i);
  if(m){
    const ref=m[1].trim();
    bfAssert_(/^#?\d+$/.test(ref)||!/\s(?:rp\.?\s*)?(?:\d+(?:[.,]\d+)?\s*(?:k|rb|ribu|jt|juta)|\d{1,3}(?:[.,]\d{3})+|\d{4,})$/i.test(' '+ref),
      '/hutang lunas tidak memakai nominal. Untuk bayar sebagian: balikin 10k iqbal atau iqbal balikin 10k.');
    const loan=bfLoanResolve_(rows,ref,'');
    return bfLoanPay_(rows,loan,loan.remaining);
  }
  m=p.match(/^(bayar|terima)\s+(.+?)\s+((?:rp\.?\s*)?[\d.,]+\s*(?:k|rb|ribu|jt|juta)?)$/i);
  bfAssert_(!!m,'Gunakan /hutang, /hutang lunas Iqbal, atau /hutang tempo Iqbal 25 nov.');
  const kind=m[1].toLowerCase();
  const loan=bfLoanResolve_(rows,m[2],kind==='bayar'?'LoanBorrow':'LoanLend');
  return bfLoanPay_(rows,loan,bfMoneyInput_(m[3]));
}
function bfLoanMessage_(input,rows,chat){
  const text=bfClean_(input),key='BF_LOAN_PENDING_'+chat,props=PropertiesService.getScriptProperties();
  const account=bfName_(BF.defaultAccount);
  const pending=bfObject_(props.getProperty(key));
  const pattern='((?:rp\\.?\\s*)?[\\d.,]+\\s*(?:k|rb|ribu|jt|juta)?)';
  const reservedLead=/^(kemarin|hari ini|besok|dipinjem|dipinjam|bayar|tarik|beli|alokasi|tabung|target|hapus|tutup|invest|investasi)$/i;

  // 1. "pinjem 10k iqbal" (LoanBorrow) / "dipinjem 10k iqbal" (LoanLend) — preposisi dari/sama/oleh/ke opsional
  let open=text.match(new RegExp('^(pinjem|pinjam|dipinjem|dipinjam)\\s+'+pattern+'(?:\\s+(?:(?:dari|sama|oleh|ke)\\s+)?(.+?))?(?:\\s+tempo\\s+(.+))?$','i'));
  if(open){
    const kind=/^di/i.test(open[1])?'LoanLend':'LoanBorrow',amount=bfMoney_(open[2]);
    bfAssert_(bfPositive_(amount),'Nominal pinjaman tidak valid.');
    const name=bfClean_(open[3]||''),due=open[4]?bfLoanDate_(open[4]):'';
    if(!name){props.setProperty(key,bfJson_({kind:kind,amount:amount,due:due,account:account,ts:Date.now()}));
      return {text:kind==='LoanBorrow'?'Dari siapa kamu pinjam '+bfRp_(amount)+'? Balas nama atau <code>/hutang batal</code>.':
        'Siapa yang pinjam '+bfRp_(amount)+'? Balas nama atau <code>/hutang batal</code>.'};
    }
    props.deleteProperty(key);
    return bfLoanOpen_(kind,name,amount,due,rows,account);
  }
  // 2. "iqbal pinjem 10k" (LoanLend — teman pinjam uang kita)
  let lend=text.match(new RegExp('^(.+?)\\s+(?:pinjem|pinjam)\\s+'+pattern+'(?:\\s+tempo\\s+(.+))?$','i'));
  if(lend){
    const name=bfClean_(lend[1]);
    if(bfValidName_(name)&&!/\d/.test(name)&&!reservedLead.test(name)){
      const amount=bfMoney_(lend[2]);
      bfAssert_(bfPositive_(amount),'Nominal pinjaman tidak valid.');
      const due=lend[3]?bfLoanDate_(lend[3]):'';
      props.deleteProperty(key);
      return bfLoanOpen_('LoanLend',name,amount,due,rows,account);
    }
  }
  // 3. "balikin 10k iqbal" / "bayar utang iqbal 10k" (LoanRepay — kita bayar utang)
  let m=text.match(new RegExp('^(?:balikin|balikin\\s+uang|ngembaliin)\\s+'+pattern+'\\s+(?:(?:ke|sama|pada)\\s+)?(.+?)$','i'));
  if(m)return bfLoanPay_(rows,bfLoanResolve_(rows,m[2],'LoanBorrow'),bfMoneyInput_(m[1]),account);
  m=text.match(new RegExp('^bayar\\s+utang\\s+(.+?)\\s+'+pattern+'$','i'));
  if(m)return bfLoanPay_(rows,bfLoanResolve_(rows,m[1],'LoanBorrow'),bfMoneyInput_(m[2]),account);
  // 4. "iqbal balikin 10k" (LoanCollect — teman bayar piutang)
  m=text.match(new RegExp('^(.+?)\\s+(?:balikin|balikin uang|ngembaliin|bayar piutang)\\s+'+pattern+'$','i'));
  if(m)return bfLoanPay_(rows,bfLoanResolve_(rows,m[1],'LoanLend'),bfMoneyInput_(m[2]),account);
  if(pending.kind&&Date.now()-Number(pending.ts)<10*60*1000){
    if(/^(batal|cancel|gak jadi|ga jadi|gajadi|gk jadi|nggak jadi|ngga jadi|enggak jadi|tidak jadi|ndak jadi)$/i.test(text)){
      props.deleteProperty(key);return {text:'Form pinjaman dibatalkan.'};
    }
    const answer=text.replace(/^(?:dari|sama|oleh|ke)\s+/i,'');
    if(bfValidName_(answer)&&!/\d/.test(answer)){
      props.deleteProperty(key);
      return bfLoanOpen_(pending.kind,answer,pending.amount,pending.due,rows,pending.account);
    }
  }
  if(pending.kind&&Date.now()-Number(pending.ts)>=10*60*1000)props.deleteProperty(key);
  return null;
}
function bfRenderLoans_(rows){
  const loans=bfLoans_(rows),today=bfDate_();
  const display=function(kind){const l=loans.active.filter(function(x){return x.kind===kind;}).sort(function(a,b){return (a.due||'9999').localeCompare(b.due||'9999');});
    return l.length?l.map(function(x){return '• <b>'+bfHtml_(bfCap_(x.person))+'</b> · '+bfRp_(x.remaining)+
      (x.due?' · <i>'+(x.due<today?'terlambat ':'tempo ')+x.due+'</i>':'');}).join('\n'):'Tidak ada.';};
  return '<b>Utang &amp; Piutang</b>\n\n'+
    '<b>Utang</b> · '+bfRp_(loans.payable)+'\n'+display('LoanBorrow')+'\n\n'+
    '<b>Piutang</b> · '+bfRp_(loans.receivable)+'\n'+display('LoanLend')+'\n\n'+
    '<i>Pengingat: '+(PropertiesService.getScriptProperties().getProperty('BF_LOAN_REMINDERS')==='off'?'off':'on')+'</i>';
}
function bfDailyLoanReminder_(rows,chat,props){
  if(props.getProperty('BF_LOAN_REMINDERS')==='off')return;
  const day=bfDate_(),key='BF_LOAN_REMINDER_SENT_'+day;
  if(props.getProperty(key))return;
  const active=bfLoans_(rows).active;
  if(!active.length)return;
  const lines=active.slice(0,25).map(function(x){return (x.kind==='LoanBorrow'?'Bayar ':'Tagih ')+bfHtml_(bfCap_(x.person))+' · '+bfRp_(x.remaining)+
    (x.due?(x.due<day?' · terlambat':x.due===day?' · hari ini':' · '+x.due):'');});
  bfSend_(chat,'<b>Pengingat utang &amp; piutang</b>\n\n'+lines.join('\n')+
    (active.length>25?'\n…dan '+(active.length-25)+' lainnya.':''));
  props.setProperty(key,'1');
}
function bfLoansSheet_(){
  const ss=bfSS_();let sh=ss.getSheetByName('Loans');
  if(sh){
    const h=String(sh.getRange('A1').getValue());
    if(h!=='ARCA / LOANS'&&h!=='BINBIN FINANCE / LOANS')
      throw new Error('Sheet Loans sudah ada tetapi bukan milik Arca. Ubah namanya dulu.');
  }
  if(!sh){sh=ss.insertSheet('Loans');sh.getRange('A1').setValue('ARCA / LOANS');}
  return sh;
}
function bfRefreshLoans_(rows){
  const sh=bfLoansSheet_(),C=BF.palette,loans=bfLoans_(rows);
  sh.getRange(1,1,Math.max(1000,sh.getLastRow()),8).clearContent();
  sh.getRange('A1').setValue('ARCA / LOANS').setFontWeight('bold').setFontSize(16).setFontColor(C.navy);
  const headers=['ID','Jenis','Nama','Nominal awal (Rp)','Sudah dibayar (Rp)','Sisa (Rp)','Tempo','Status'];
  sh.getRange(3,1,1,8).setValues([headers]).setBackground(C.navy).setFontColor(C.white).setFontWeight('bold');
  const data=Object.keys(loans.items).map(function(k){const x=loans.items[k];return [x.id,x.kind==='LoanBorrow'?'Utang':'Piutang',x.person,x.original,x.paid,x.remaining,x.due,x.remaining===0?'LUNAS':x.due&&x.due<bfDate_()?'TERLAMBAT':'AKTIF'];});
  if(data.length)sh.getRange(4,1,data.length,8).setValues(data);
  sh.getRange('D4:F').setNumberFormat(bfMoneyFmt_());sh.setFrozenRows(3);sh.setTabColor(C.gold);
  [170,100,190,160,170,160,125,125].forEach(function(w,i){sh.setColumnWidth(i+1,w);});
}


/* ------------------------------------------------------------------
 * Auto-Baca Email Transaksi Gmail (Arca v2.1.0) -> Konfirmasi 1-Tap Telegram.
 * Mendukung: Bank Jago, wondr by BNI, BSI, Flip, dan deposit Rupiah ke Pluang.
 * Pembelian saham/ETF USD di Pluang diabaikan agar tidak double-count dengan deposit bank.
 * ------------------------------------------------------------------ */
const BF_GMAIL_LABEL='Arca/Processed';
const BF_GMAIL_QUERY='newer_than:2d -label:Arca/Processed (jago OR "wondr by BNI" OR "Bank Syariah Indonesia" OR flip.id OR from:bankbsi.co.id OR from:bni.co.id OR from:jago.com OR from:flip.id OR from:pluang.com)';
const BF_ALL_MONTHS=Object.assign({},BF_MONTHS,{
  january:1,february:2,march:3,april:4,may:5,june:6,july:7,august:8,aug:8,september:9,october:10,oct:10,november:11,december:12,dec:12
});

function bfParseBankMoney_(raw){
  if(raw===undefined||raw===null)return null;
  let s=String(raw).trim().replace(/^rp\.?\s*/i,'').replace(/^(?:idr\s*)/i,'').replace(/\s+/g,'');
  if(!s||/^\$/.test(s))return null;
  // US format with comma thousands & optional .00 decimals: 900,000.00 / 1,250,000
  let n=null;
  if(/^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(s)){
    n=Math.round(Number(s.replace(/,/g,'')));
  } else if(/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(s)){
    // ID format with dot thousands & optional ,00 decimals: 10.000 / 1.500.000,00
    n=Math.round(Number(s.replace(/\./g,'').replace(/,/,'.')));
  } else if(/^\d+(?:[.,]\d{1,2})?$/.test(s)){
    n=Math.round(Number(s.replace(/,/,'.')));
  }
  return Number.isSafeInteger(n)&&n>0&&n<=10000000000?n:null;
}
function bfParseBankDate_(text,fallbackDate){
  const s=String(text||'');
  let m=s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if(m&&bfValidIsoDate_(m[0]))return m[0];
  m=s.match(/\b(\d{1,2})[\s\-/]([a-zA-Z]{3,9})[\s\-/](\d{2,4})\b/);
  if(m){
    const mo=BF_ALL_MONTHS[m[2].toLowerCase()];
    if(mo){
      const y=m[3].length===2?(2000+Number(m[3])):Number(m[3]);
      const iso=y+'-'+String(mo).padStart(2,'0')+'-'+String(Number(m[1])).padStart(2,'0');
      if(bfValidIsoDate_(iso))return iso;
    }
  }
  m=s.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if(m){
    const iso=m[3]+'-'+String(Number(m[2])).padStart(2,'0')+'-'+String(Number(m[1])).padStart(2,'0');
    if(bfValidIsoDate_(iso))return iso;
  }
  return bfDate_(fallbackDate||bfClock_());
}
function bfCleanMerchant_(raw){
  let s=String(raw||'').replace(/\.\.\.+$/,'').replace(/…$/,'').trim();
  // Strip trailing city after comma for uppercase QRIS merchant strings like "KEDAI CIREMAI 003, DEPOK"
  if(s===s.toUpperCase()&&s.indexOf(',')>0)s=s.split(',')[0].trim();
  s=bfClean_(s);
  // Strip trailing branch number like "003" or "#02" while keeping "Apotek K24" / "212 Mart"
  const stripped=s.replace(/\s+#?\d{2,4}$/,'').trim();
  if(stripped)s=stripped;
  if(!s)return 'Transaksi Bank';
  if(s===s.toUpperCase()&&/[A-Z]{3,}/.test(s)){
    s=s.toLowerCase().replace(/\b([a-z])/g,function(c){return c.toUpperCase();});
  }
  return bfShort_(s,80);
}
function bfFormatMerchantTitle_(merchant,sub){
  const m=bfClean_(merchant||'');
  if(!m)return 'Transaksi Bank';
  if(sub==='Food & Drink'){
    if(/^(makan|kopi|minum|sarapan|jajan|snack|boba|es\s|nasi|bakso|mie|soto|sate|ayam|bubur|roti|martabak|dimsum|sushi|ramen|gelato)\b/i.test(m))return bfShort_(m,80);
    if(/\b(starbucks|fore|janji jiwa|tuku|point coffee|cafe|kafe|coffee)\b/i.test(m))return bfShort_('Kopi · '+m,80);
    if(/\b(mixue|chatime|boba)\b/i.test(m))return bfShort_('Minum · '+m,80);
    return bfShort_('Makan · '+m,80);
  }
  if(sub==='Transport'){
    if(/\b(spbu|pertamina|shell|vivo|bp)\b/i.test(m)&&!/^bensin\b/i.test(m))return bfShort_('Bensin · '+m,80);
    if(/\bparkir/i.test(m)&&!/^parkir\b/i.test(m))return bfShort_('Parkir · '+m,80);
  }
  if(sub==='Health'&&/\b(apotek|kimia farma|k24|guardian|watsons)\b/i.test(m)&&!/^obat\b/i.test(m))return bfShort_('Obat · '+m,80);
  if(sub==='Personal'){
    if(/\b(barber|pangkas|cukur)\b/i.test(m)&&!/^(cukur|potong)\b/i.test(m))return bfShort_('Cukur · '+m,80);
    if(/\blaundry\b/i.test(m)&&!/^laundry\b/i.test(m))return bfShort_('Laundry · '+m,80);
  }
  if(sub==='Entertainment'&&/\b(xxi|cgv|cinepolis|bioskop)\b/i.test(m)&&!/^(bioskop|nonton)\b/i.test(m))return bfShort_('Bioskop · '+m,80);
  return bfShort_(m,80);
}
function bfStripHtml_(html){
  return String(html||'')
    .replace(/<style[\s\S]*?<\/style>/gi,' ')
    .replace(/<script[\s\S]*?<\/script>/gi,' ')
    .replace(/<br\s*\/?>/gi,'\n')
    .replace(/<\/(?:p|div|tr|li|h[1-6]|td|th)>/gi,'\n')
    .replace(/<[^>]+>/g,' ')
    .replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&quot;/gi,'"').replace(/&#39;/gi,"'");
}
function bfFieldAfter_(lines,labelRe,lookahead){
  const max=lookahead||3;
  for(let i=0;i<lines.length;i++){
    const line=lines[i];
    const m=line.match(labelRe);
    if(!m)continue;
    const tail=line.slice(m[0].length).replace(/^[\s:：\-]+/,'').trim();
    if(tail)return tail;
    for(let j=1;j<=max&&i+j<lines.length;j++){
      const next=lines[i+j].trim();
      if(next)return next;
    }
  }
  return '';
}
function bfIsSelfTransfer_(target){
  return /\b(top\s*up|topup|gopay|ovo|dana|shopeepay|linkaja|bintang berlian)\b/i.test(String(target||''));
}
function bfParseBankEmail_(msg){
  const from=String(msg&&msg.from||''),subject=String(msg&&msg.subject||'');
  const rawBody=String(msg&&msg.body||'');
  const body=/<[a-z][\s\S]*>/i.test(rawBody)?bfStripHtml_(rawBody):rawBody;
  const text=body.replace(/\r\n/g,'\n');
  const lines=text.split('\n').map(function(l){return l.replace(/\s+/g,' ').trim();}).filter(Boolean);
  const metaAll=from+' '+subject+' '+text;
  const fallbackDate=msg&&msg.date?new Date(msg.date):bfClock_();

  // Ignore Pluang stock/ETF USD purchase confirmations (already counted when depositing Rp from bank)
  if(/pluang/i.test(from+' '+subject+' '+text)&&(/saham sudah terkonfirmasi|nilai pembelian\s*[:\s]*\$|tipe order\s*[:\s]*market/i.test(text))){
    return {ignore:true,reason:'pluang_asset_buy'};
  }
  // Ignore failed/pending/expired/OTP notifications
  const hasSuccess=/\b(successful|berhasil|success|selesai)\b/i.test(subject+' '+text);
  if(/\b(kode otp|verification code|otp\b|kadaluarsa|expired|gagal|failed|unsuccessful|dibatalkan|cancelled|menunggu pembayaran)\b/i.test(subject+' '+text)&&!hasSuccess){
    return {ignore:true,reason:'non_completed'};
  }

  let source='',kind='Expense',amount=null,target='',dateStr='',desc='';

  // 1. Bank Jago
  if(/\bjago\b|jago\.com/i.test(from+' '+subject)||/thank you for trusting jago/i.test(text)){
    if(!/successful|berhasil|made a payment|received/i.test(subject+' '+text))return {ignore:true,reason:'jago_not_success'};
    source='Jago';
    amount=bfParseBankMoney_(bfFieldAfter_(lines,/^(?:Amount|Nominal)\b/i,2));
    target=bfFieldAfter_(lines,/^(?:To|Kepada|Tujuan)\b/i,3);
    if(/^\d{6,}$/.test(target)){target='';}
    dateStr=bfFieldAfter_(lines,/^(?:Transaction Date|Tanggal Transaksi|Tanggal)\b/i,2);
    const incoming=/received|menerima|uang masuk|incoming/i.test(subject+' '+text);
    if(incoming){
      kind='Income';
      const sender=bfFieldAfter_(lines,/^(?:From|Dari)\b/i,2);
      desc=sender&&!/^\d{6,}$/.test(sender)?bfCleanMerchant_(sender):'Transfer masuk Jago';
    } else if(/\bpluang\b/i.test(target)){
      kind='InvestmentBuy';desc='Setor investasi (Pluang)';
    } else {
      kind='Expense';desc=target?bfCleanMerchant_(target):'Transaksi Jago';
    }
  }
  // 2. wondr by BNI
  else if(/wondr|bni\.co\.id/i.test(from+' '+subject)||/wondr by bni/i.test(text)){
    source='wondr';
    const totRaw=bfFieldAfter_(lines,/^Total\b/i,2)||bfFieldAfter_(lines,/^Nominal\b/i,2);
    amount=bfParseBankMoney_(totRaw);
    const incoming=/menerima|uang masuk|transfer masuk|dana masuk/i.test(subject+' '+text);
    target=incoming?bfFieldAfter_(lines,/^(?:Pengirim|Dari)\b/i,2):bfFieldAfter_(lines,/^(?:Penerima|Tujuan|Merchant)\b/i,2);
    dateStr=bfFieldAfter_(lines,/^(?:Tanggal(?:\s*&\s*waktu transaksi)?)\b/i,3);
    if(dateStr&&/^tanggal$/i.test(dateStr))dateStr=bfFieldAfter_(lines,/^Tanggal$/i,2);
    if(incoming){kind='Income';desc=target?bfCleanMerchant_(target):'Transfer masuk wondr';}
    else if(/\bpluang\b/i.test(target)){kind='InvestmentBuy';desc='Setor investasi (Pluang)';}
    else {kind='Expense';desc=target?bfCleanMerchant_(target):'Transaksi wondr';}
  }
  // 3. Bank Syariah Indonesia (BSI)
  else if(/bank syariah indonesia|bankbsi|\bbsi\b/i.test(from+' '+subject+' '+text.slice(0,500))){
    source='BSI';
    amount=bfParseBankMoney_(bfFieldAfter_(lines,/^(?:Nominal|Total|Amount)\b/i,2));
    dateStr=bfFieldAfter_(lines,/^(?:Tanggal Pembayaran|Tanggal Transaksi|Tanggal)\b/i,2);
    const jenis=bfFieldAfter_(lines,/^Jenis Transaksi\b/i,2);
    const subjField=bfFieldAfter_(lines,/^Subject\b/i,2);
    const sender=bfFieldAfter_(lines,/^(?:Rekening Pengirim|Pengirim)\b/i,2);
    target=bfFieldAfter_(lines,/^(?:Penerima|Tujuan|Rekening Tujuan)\b/i,2)||jenis||subjField;
    const incoming=/menerima transfer|dana masuk|uang masuk|payroll|kredit/i.test(subject+' '+text);
    if(incoming){
      kind='Income';
      desc=/payroll/i.test(jenis+' '+subjField+' '+subject)?'Gajian BSI':bfCleanMerchant_(jenis||sender||'Transfer masuk BSI');
    } else if(/\bpluang\b/i.test(target+' '+subjField)){
      kind='InvestmentBuy';desc='Setor investasi (Pluang)';
    } else {
      kind='Expense';desc=target?bfCleanMerchant_(target):'Transaksi BSI';
    }
  }
  // 4. Flip
  else if(/flip\.id|\bflip\b/i.test(from+' '+subject)||/\bflip\b/i.test(metaAll)){
    if(!/berhasil|sukses|success/i.test(subject+' '+text))return {ignore:true,reason:'flip_not_success'};
    source='Flip';
    amount=bfParseBankMoney_(bfFieldAfter_(lines,/^(?:Total Transfer|Nominal Transfer|Total|Nominal)\b/i,2));
    target=bfFieldAfter_(lines,/^(?:Penerima|Tujuan|Nama Penerima)\b/i,2);
    dateStr=bfFieldAfter_(lines,/^(?:Tanggal(?:\s+Transaksi)?|Waktu)\b/i,2);
    if(/refund|uang masuk/i.test(subject+' '+text)){kind='Income';desc=target?bfCleanMerchant_(target):'Refund Flip';}
    else if(/\bpluang\b/i.test(target)){kind='InvestmentBuy';desc='Setor investasi (Pluang)';}
    else {kind='Expense';desc=target?bfCleanMerchant_(target):'Transfer Flip';}
  } else {
    return {ignore:true,reason:'unknown_sender'};
  }

  if(!bfPositive_(amount))return {ignore:true,reason:'no_amount'};
  const at=bfParseBankDate_(dateStr,fallbackDate);
  // IMPORTANT: Check selfTransfer ONLY against extracted target/desc/subject (never Acquirer Name!)
  const selfTransfer=(kind==='Expense')&&bfIsSelfTransfer_(target+' '+desc);
  return {
    ignore:false,
    gmailId:String(msg&&msg.id||''),
    source:source,
    kind:kind,
    amount:amount,
    desc:desc,
    merchantKey:kind==='Expense'?bfRuleKey_(desc):'',
    at:at,
    selfTransfer:selfTransfer
  };
}

function bfResolveGmailSuggestion_(parsed,rules){
  if(parsed.kind!=='Expense'){
    return {
      displayDesc:parsed.desc,
      sub:parsed.kind==='Income'?'Income':'',
      cat:parsed.kind==='Income'?'Income':'Investment',
      matchedRule:null
    };
  }
  const map=rules||{};
  const rule=(parsed.merchantKey&&bfRuleFor_(map,parsed.merchantKey))||bfRuleFor_(map,parsed.desc)||null;
  const sub=(rule&&rule.subcategory)||bfSub_(parsed.desc);
  const cat=(rule&&rule.category)||bfCat_(parsed.desc);
  const displayDesc=(rule&&rule.alias)?rule.alias:bfFormatMerchantTitle_(parsed.desc,sub);
  return {displayDesc:displayDesc,sub:sub,cat:cat,matchedRule:rule};
}
function bfPutGmailPending_(parsed){
  const props=PropertiesService.getScriptProperties();
  const tok=Utilities.getUuid().replace(/-/g,'').slice(0,8);
  try{
    const all=props.getProperties(),now=Date.now(),maxAge=7*24*3600*1000;
    Object.keys(all).forEach(function(k){
      if(k.indexOf('BF_GM_')===0||k.indexOf('BF_GMSG_')===0){
        const v=bfObject_(all[k]);
        if(!v.ts||now-Number(v.ts)>maxAge)props.deleteProperty(k);
      }
    });
  }catch(_){}
  props.setProperty('BF_GM_'+tok,bfJson_(Object.assign({ts:Date.now()},parsed)));
  return tok;
}
function bfLinkGmailMessage_(tok,msgId){
  if(!tok||!msgId)return;
  const props=PropertiesService.getScriptProperties(),key='BF_GM_'+tok;
  const data=bfObject_(props.getProperty(key));
  if(!data.ts)return;
  data.msgId=String(msgId);
  props.setProperty(key,bfJson_(data));
  props.setProperty('BF_GMSG_'+String(msgId),bfJson_({tok:tok,ts:Date.now()}));
}
function bfPeekGmailByMsgId_(msgId){
  if(!msgId)return null;
  const props=PropertiesService.getScriptProperties();
  const linkKey='BF_GMSG_'+String(msgId);
  const link=bfObject_(props.getProperty(linkKey));
  if(!link.tok||!link.ts)return null;
  const maxAge=7*24*3600*1000;
  if(Date.now()-Number(link.ts)>maxAge){
    props.deleteProperty(linkKey);
    props.deleteProperty('BF_GM_'+link.tok);
    return null;
  }
  const pend=bfObject_(props.getProperty('BF_GM_'+link.tok));
  if(!pend.ts||Date.now()-Number(pend.ts)>maxAge){
    props.deleteProperty(linkKey);
    if(pend.ts)props.deleteProperty('BF_GM_'+link.tok);
    return null;
  }
  return {tok:link.tok,pend:pend};
}
function bfTakeGmailPending_(tok){
  if(!/^[a-f0-9]{6,16}$/i.test(String(tok||'')))return null;
  const props=PropertiesService.getScriptProperties(),key='BF_GM_'+tok;
  const data=bfObject_(props.getProperty(key));
  if(!data.ts)return null;
  props.deleteProperty(key);
  if(data.msgId)props.deleteProperty('BF_GMSG_'+String(data.msgId));
  if(Date.now()-Number(data.ts)>7*24*3600*1000)throw new Error('Kartu mutasi sudah kedaluwarsa (>7 hari).');
  return data;
}
function bfSendGmailCard_(chat,parsed,rules){
  const sug=bfResolveGmailSuggestion_(parsed,rules||{});
  const stored=Object.assign({},parsed,{displayDesc:sug.displayDesc,suggestedSub:sug.sub,suggestedCat:sug.cat});
  const tok=bfPutGmailPending_(stored);
  const metaParts=[];
  if(parsed.kind==='Expense'&&sug.sub)metaParts.push(bfHtml_(sug.sub));
  metaParts.push(bfHtml_(parsed.at));
  if(parsed.kind==='Expense'&&sug.sub==='Other')metaParts.push('balas untuk ubah');
  const hint=parsed.selfTransfer?'\n<i>Kemungkinan top-up / transfer sendiri</i>':'';
  const text='<b>Mutasi '+bfHtml_(bfCap_(parsed.source))+'</b>\n'+
    bfHtml_(sug.displayDesc)+' · <b>'+bfRp_(parsed.amount)+'</b>\n'+
    '<i>'+metaParts.join(' · ')+'</i>'+hint;
  let keyboard;
  if(parsed.kind==='InvestmentBuy'){
    keyboard=[
      [{text:'Setor Investasi',callback_data:'g:'+tok+':v'},{text:'Needs',callback_data:'g:'+tok+':n'},{text:'Wants',callback_data:'g:'+tok+':w'}],
      [{text:'Abaikan',callback_data:'g:'+tok+':x'}]
    ];
  } else if(parsed.kind==='Income'){
    keyboard=[[{text:'Catat Pemasukan',callback_data:'g:'+tok+':i'},{text:'Abaikan',callback_data:'g:'+tok+':x'}]];
  } else if(parsed.selfTransfer){
    keyboard=[
      [{text:'Abaikan (Transfer Sendiri)',callback_data:'g:'+tok+':x'}],
      [{text:'Needs',callback_data:'g:'+tok+':n'},{text:'Wants',callback_data:'g:'+tok+':w'}]
    ];
  } else {
    keyboard=[
      [{text:'Needs',callback_data:'g:'+tok+':n'},{text:'Wants',callback_data:'g:'+tok+':w'}],
      [{text:'Pemasukan',callback_data:'g:'+tok+':i'},{text:'Abaikan',callback_data:'g:'+tok+':x'}]
    ];
  }
  const sent=bfSend_(chat,text,{inline_keyboard:keyboard});
  if(sent&&sent.result&&sent.result.message_id)bfLinkGmailMessage_(tok,sent.result.message_id);
  return tok;
}
function bfGmailButton_(rows,tok,act){
  const pend=bfTakeGmailPending_(tok);
  if(act==='x')return {events:[],toast:'Diabaikan.',label:'Diabaikan'};
  bfAssert_(!!pend,'Kartu mutasi sudah diproses atau kedaluwarsa.');
  const state=bfAccounts_(rows);
  if(act==='n'||act==='w'){
    const cat=act==='n'?'Needs':'Wants';
    const desc=pend.displayDesc||pend.desc;
    const rules=bfRules_(rows),rule=(pend.merchantKey&&bfRuleFor_(rules,pend.merchantKey))||bfRuleFor_(rules,pend.desc);
    const sub=(rule&&rule.subcategory)||pend.suggestedSub||bfSub_(pend.desc);
    const meta={gmailId:pend.gmailId,source:pend.source};
    if(pend.merchantKey){
      meta.merchantKey=pend.merchantKey;
      meta.rule={key:pend.merchantKey,category:cat,subcategory:sub!=='Other'?sub:''};
    }
    const ev=bfNew_('Expense',desc,pend.amount,{category:cat,subcategory:sub,at:pend.at,meta:meta});
    return {events:[ev],toast:'Dicatat · '+cat+(sub&&sub!=='Other'?' · '+sub:''),label:'Dicatat · '+cat};
  }
  if(act==='i'){
    const alloc=bfBudgetParts_(pend.amount,bfRatioAt_(rows,pend.at));
    const ev=bfNew_('Income',pend.desc,pend.amount,{category:'Income',subcategory:'Income',at:pend.at,meta:{allocation:alloc,gmailId:pend.gmailId,source:pend.source}});
    return {events:[ev],toast:'Pemasukan dicatat',label:'Dicatat · Pemasukan'};
  }
  if(act==='v'){
    const evs=bfInvestBuyEvents_(state,pend.amount,pend.at,{gmailId:pend.gmailId,source:pend.source});
    return {events:evs,toast:'Setoran investasi dicatat',label:'Dicatat · Investasi'};
  }
  throw new Error('Aksi tombol tidak dikenali.');
}
function bfParseGmailReply_(rawText,pend){
  const raw=bfClean_(rawText||'');
  if(!raw)return null;
  if(/^(abaikan|batal|skip)$/i.test(raw))return {ignore:true};
  if(/^(needs|wants)$/i.test(raw)){
    const catOnly=raw.toLowerCase()==='needs'?'Needs':'Wants';
    const subOnly=(pend.suggestedSub&&pend.suggestedSub!=='Other')?pend.suggestedSub:bfSub_(pend.desc);
    return {ignore:false,desc:pend.displayDesc||pend.desc,cat:catOnly,sub:subOnly||'Other'};
  }
  const ov=bfOverride_(raw);
  let rem=ov.text,explicitCat=ov.category,explicitSub='';
  if(!explicitCat){
    const trailingCat=rem.match(/^(.*?)\s+(needs|wants)$/i);
    if(trailingCat&&trailingCat[1].trim()){
      rem=trailingCat[1].trim();
      explicitCat=trailingCat[2].toLowerCase()==='needs'?'Needs':'Wants';
    }
  }
  const sortedSubs=BF.subcategories.slice().sort(function(a,b){return b.length-a.length;});
  for(let i=0;i<sortedSubs.length;i++){
    const sc=sortedSubs[i],escaped=sc.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const subRe=new RegExp('^(.*?)(?:\\s*[·/|]\\s*|\\s+)'+escaped+'$','i');
    const sm=rem.match(subRe);
    if(sm&&sm[1].trim()){
      rem=sm[1].trim();
      explicitSub=sc;
      break;
    }
  }
  rem=bfClean_(rem.replace(/[·/|]+$/,''));
  bfAssert_(!!rem&&rem.length<=120,'Nama transaksi harus 1-120 karakter.');
  const customDesc=bfCap_(rem);
  const sub=explicitSub||(bfSub_(customDesc)!=='Other'?bfSub_(customDesc):'')||((pend.suggestedSub&&pend.suggestedSub!=='Other')?pend.suggestedSub:'')||'Other';
  const cat=explicitCat||(bfCat_(customDesc)!=='Uncategorized'?bfCat_(customDesc):'')||((pend.suggestedCat&&pend.suggestedCat!=='Uncategorized')?pend.suggestedCat:'')||'Uncategorized';
  return {ignore:false,desc:customDesc,cat:cat,sub:sub};
}
function bfGmailReplyMessage_(msg,rows,updateId){
  const replyTo=msg&&msg.reply_to_message;
  if(!replyTo||!replyTo.message_id)return null;
  const hit=bfPeekGmailByMsgId_(replyTo.message_id);
  if(!hit)return null;
  const parsed=bfParseGmailReply_(msg.text,hit.pend);
  if(!parsed)return null;
  if(parsed.ignore){
    return {events:[],text:'Diabaikan.',gmailCard:{tok:hit.tok,msgId:replyTo.message_id,label:'Diabaikan'}};
  }
  const pend=hit.pend;
  const meta={gmailId:pend.gmailId,source:pend.source};
  if(pend.merchantKey){
    meta.merchantKey=pend.merchantKey;
    meta.rule={
      key:pend.merchantKey,
      alias:parsed.desc,
      category:(parsed.cat==='Needs'||parsed.cat==='Wants')?parsed.cat:'',
      subcategory:parsed.sub&&parsed.sub!=='Other'?parsed.sub:''
    };
  }
  const ev=bfNew_('Expense',parsed.desc,pend.amount,{category:parsed.cat,subcategory:parsed.sub,at:pend.at,meta:meta});
  const markup=parsed.cat==='Uncategorized'?bfCategoryKeyboard_([ev],updateId):null;
  const info=(parsed.cat==='Uncategorized'?'belum berkategori':parsed.cat)+(parsed.sub&&parsed.sub!=='Other'?' · '+bfHtml_(parsed.sub):'');
  return {
    events:[ev],
    text:'<b>Tercatat</b>\n'+bfHtml_(parsed.desc)+' · <b>−'+bfRp_(pend.amount)+'</b> · <i>'+info+'</i>',
    markup:markup,
    gmailCard:{tok:hit.tok,msgId:replyTo.message_id,label:'Dicatat'+(parsed.cat!=='Uncategorized'?' · '+parsed.cat:'')}
  };
}
function bfGetOrCreateGmailLabel_(name){
  return GmailApp.getUserLabelByName(name)||GmailApp.createLabel(name);
}
function bfSyncGmail_(){
  const chat=bfProp_('ALLOWED_CHAT_ID',true);
  const props=PropertiesService.getScriptProperties();
  const label=bfGetOrCreateGmailLabel_(BF_GMAIL_LABEL);
  let since=Number(props.getProperty('BF_GMAIL_SINCE')||0);
  if(!since){since=Date.now();props.setProperty('BF_GMAIL_SINCE',String(since));}
  const seenArr=bfObject_(props.getProperty('BF_GMAIL_SEEN'));
  const seen=Array.isArray(seenArr)?seenArr:[];
  const seenMap={};seen.forEach(function(id){seenMap[id]=true;});
  const threads=GmailApp.search(BF_GMAIL_QUERY,0,20);
  const rules=threads.length?bfRules_(bfAll_()):{};
  let checked=0,sent=0,ignored=0;
  threads.forEach(function(thread){
    const msgs=thread.getMessages();
    let allHandled=true;
    msgs.forEach(function(m){
      const id=String(m.getId());
      if(seenMap[id])return;
      const ts=m.getDate().getTime();
      if(ts<since){seenMap[id]=true;seen.push(id);return;}
      checked++;
      try{
        const parsed=bfParseBankEmail_({id:id,from:m.getFrom(),subject:m.getSubject(),body:m.getPlainBody()||m.getBody(),date:m.getDate()});
        if(parsed&&!parsed.ignore){bfSendGmailCard_(chat,parsed,rules);sent++;}
        else ignored++;
        seenMap[id]=true;seen.push(id);
      }catch(e){
        allHandled=false;
        console.error('Gmail parse '+id+': '+bfRedact_(e&&e.message||e));
      }
    });
    if(allHandled){try{thread.addLabel(label);}catch(_){}}
  });
  props.setProperty('BF_GMAIL_SEEN',bfJson_(seen.slice(-150)));
  try{bfAutoClosing_(chat,props);}catch(e){console.error('Auto closing via syncGmail: '+bfRedact_(e&&e.message||e));}
  return {checked:checked,sent:sent,ignored:ignored};
}
function syncGmail(){const r=bfSyncGmail_();console.log('syncGmail:',JSON.stringify(r));return r;}
function setupGmailSync(){
  bfGetOrCreateGmailLabel_(BF_GMAIL_LABEL);
  const props=PropertiesService.getScriptProperties();
  if(!props.getProperty('BF_GMAIL_SINCE'))props.setProperty('BF_GMAIL_SINCE',String(Date.now()));
  ScriptApp.getProjectTriggers().forEach(function(t){
    if(t.getHandlerFunction()==='syncGmail')ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('syncGmail').timeBased().everyMinutes(10).create();
  console.log('Gmail auto-sync aktif tiap 10 menit (label: '+BF_GMAIL_LABEL+').');
}
function disableGmailSync(){
  ScriptApp.getProjectTriggers().forEach(function(t){
    if(t.getHandlerFunction()==='syncGmail')ScriptApp.deleteTrigger(t);
  });
  console.log('Gmail auto-sync dimatikan.');
}
