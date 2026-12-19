const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');

const script = readFileSync(join(__dirname, '../index.html'), 'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
function app(hour) {
  const now = new Date(2026, 11, 14, hour);
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {style:{}, classList:{add(){this.shown=true}, remove(){this.shown=false}, contains(){return !!this.shown}}, hidden:true});
    return elements.get(id);
  };
  const storage = new Map();
  const context = vm.createContext({
    Date:class extends Date { constructor(...args) { super(...(args.length ? args : [now])); } },
    crypto:require('node:crypto').webcrypto, assert,
    document:{getElementById:element, querySelector:element, querySelectorAll:()=>[], addEventListener(){}},
    window:{addEventListener(){}}, localStorage:{getItem:k=>storage.get(k), setItem:(k,v)=>storage.set(k,v)}
  });
  vm.runInContext(script, context);
  return body => vm.runInContext('(async () => {' + body + '})()', context);
}

for (const [hour, expected] of [[1,'2026-12-13'], [6,'2026-12-14']]) {
  test(hour+'시 회차와 확인일', () => app(hour)(`
    let sent;
    workRequest = async data => { sent = data; return {}; };
    renderPointRound = () => {};
    await refreshPointRound();
    assert.equal(sent.pointDate, '${expected}');
    assert.equal(sent.startDate, '2026-12-14');
  `));
}
for (const [published, next, completed] of [
  ['2026-12-13','',true], ['2026-12-14','',false], ['2026-12-13','26.12.13',true]
]) {
  test((next || '수동')+' 입력 '+published, () => app(1)(`
    renderWork = syncWorkRecords = startWorkSession = () => {};
    openAcceptance('${next}');
    closeField('publishedDate').value = '${published}';
    closeField('asOfDate').value = '2026-12-12';
    closeField('officialPercent').value = '63';
    confirmWorkClose();
    assert.equal(workDay.pendingAcceptances.length, 1);
    assert.equal((workDay.acceptanceDays || []).includes('26.12.13'), ${completed});
  `));
}

test('수락률 실패 뒤 세션 통계 갱신과 재요청 처리', () => app(1)(`
  let refreshed = 0, calls = [];
  renderWork = () => {};
  refreshPointRound = () => refreshed++;
  storeWorkRecords([{date:'26.12.13',sessionId:'s',pending:true,baemin_count:1}]);
  workDay.pendingCloses = [{closeId:'c'}];
  workDay.pendingAcceptances = [{acceptanceId:'bad'}, {acceptanceId:'good'}];
  workRequest = async data => {
    const id = data.acceptanceId || data.sessionId || data.closeId;
    calls.push(id);
    if (id === 'bad') {
      workDay.pendingAcceptances = [...workDay.pendingAcceptances, {acceptanceId:'later'}];
      await syncWorkRecords();
      throw Error('unknown action');
    }
    return {...data,saved:true};
  };
  await syncWorkRecords();
  assert.equal(calls.join(','), 's,c,bad,good,later');
  assert.equal(refreshed, 3);
  assert.equal(workDay.pendingAcceptances.map(e=>e.acceptanceId).join(','), 'bad');
  assert.equal(readWorkRecords()[0].pending, false);
  assert.match(closeField('sheetSyncStatus').textContent, /수락률 전송 대기 1건/);
  workRequest = async data => ({...data,saved:true});
  await syncWorkRecords();
  assert.equal(workDay.pendingAcceptances.length, 0);
`));

test('첫 세션 취소·건너뛰기와 같은 날 재시작, 다음 근무일 시작', () => app(1)(`
  renderWork = syncWorkRecords = startVisual = startInterval = () => {};
  const day = currentWorkDayStr();
  handleTimerClick();
  assert.equal(closeThenStart, day);
  assert.equal(closeField('acceptanceFields').hidden, false);
  cancelWorkClose();
  assert.ok(!timerState?.running);
  handleTimerClick();
  confirmWorkClose(true);
  assert.equal(timerState.workDate, day);
  assert.equal(JSON.parse(localStorage.getItem('delivery_work_day')).acceptanceDays.includes(day), true);
  assert.equal((workDay.pendingAcceptances || []).length, 0);
  timerState = null;
  requestWorkStart(day);
  assert.equal(timerState.workDate, day);
  timerState = null;
  requestWorkStart('26.12.14');
  assert.equal(closeThenStart, '26.12.14');
  assert.ok(!timerState?.running);
`));

test('새벽 1시 통계 입력은 전날 근무일 기준이고 확인일 변경도 반영', () => app(1)(`
  openAcceptance();
  assert.equal(closeField('publishedDate').value, '2026-12-13');
  assert.equal(closeField('asOfDate').value, '2026-12-12');
  closeField('publishedDate').value = '2026-01-01';
  defaultAsOfDate();
  assert.equal(closeField('asOfDate').value, '2025-12-31');
`));

for (const open of [true, false]) {
  const setup = `
    renderWork = syncWorkRecords = startVisual = startInterval = () => {};
    const previous = '26.12.13';
    const today = currentWorkDayStr();
    workDay = ${open ? "{openDate:previous}" : "{lastClosed:{date:previous}}"};
    handleTimerClick();
    assert.ok(closeField('startWorkOv').classList.shown);
    assert.ok(!closeField('closeWorkOv').classList.shown);
    assert.equal(closeField('continueClosedBtn').textContent, '12/13 근무에 ${open ? "이어서" : "추가"}');
    assert.equal(closeField('startTodayBtn').textContent, '12/14 새 근무');
  `;
  const status = open ? '미마감' : '마감';
  test(status+' 당일은 바로 시작', () => app(1)(`
    startVisual = startInterval = () => {};
    const day = currentWorkDayStr();
    workDay = ${open ? "{openDate:day}" : "{lastClosed:{date:day}}"};
    handleTimerClick();
    assert.equal(timerState.workDate, day);
    assert.ok(!closeField('startWorkOv').classList.shown);
    assert.ok(!closeField('closeWorkOv').classList.shown);
  `));
  test(status+' 지난 근무일 선택은 바로 시작', () => app(6)(setup + `
    closeField('continueClosedBtn').onclick();
    assert.equal(timerState.workDate, previous);
    assert.ok(!closeField('closeWorkOv').classList.shown);
  `));
  test(status+' 새 근무 선택과 취소, 건너뛰기', () => app(6)(setup + `
    closeField('startTodayBtn').onclick();
    assert.ok(!closeField('startWorkOv').classList.shown);
    assert.ok(closeField('closeWorkOv').classList.shown);
    assert.equal(closeField('closeKm').style.display, '${open ? "" : "none"}');
    assert.equal(closeField('acceptanceFields').hidden, false);
    assert.equal(closeField('publishedDate').value, '2026-12-14');
    assert.equal(closeField('asOfDate').value, '2026-12-13');
    cancelWorkClose();
    assert.ok(!timerState?.running);
    assert.ok(!closeField('closeWorkOv').classList.shown);
    handleTimerClick();
    closeField('startTodayBtn').onclick();
    confirmWorkClose(true);
    assert.equal(timerState.workDate, today);
    assert.equal(needsAcceptance(today), false);
    assert.equal((workDay.pendingCloses || []).length, ${Number(open)});
  `));
}

test('일반 마감과 새 근무일 수락률 입력 완료 후 마감에는 계기판만 표시', () => app(6)(`
  workDay = {openDate:'26.12.13'};
  closeWorkDay();
  assert.equal(closeField('acceptanceFields').hidden, true);
  cancelWorkClose();
  workDay.acceptanceDays = [currentWorkDayStr()];
  handleTimerClick();
  closeField('startTodayBtn').onclick();
  assert.equal(closeField('acceptanceFields').hidden, true);
  assert.equal(closeField('closeKm').style.display, '');
`));

const paySetup = `
  const date = workDay.openDate = '26.12.14';
  renderPointRound = () => {};
  const first = {date, sessionId:'a', startTime:'10:00', duration:'1:30', totalCount:7,
    baemin_basic:24000, baemin_promo:3000, coupang_basic:8000, coupang_promo:1000, totalPay:36000};
  const second = {date, sessionId:'b', startTime:'14:00', duration:'2:30', totalCount:10,
    baemin_basic:52000, baemin_promo:9200, totalPay:61200};
  const value = id => document.getElementById(id).textContent;
  function display(records) {
    storeWorkRecords(records);
    updateTopbar();
    showResult(records[0]);
    return workDayTotals(date);
  }
`;

test('두 세션의 프로모션 포함·제외 수입과 근무시간 기준 시급', () => app(18)(paySetup + `
  const t = display([first, second]);
  assert.equal(t.mins, 240);
  assert.equal(t.income, 97200);
  assert.equal(t.promo, 13200);
  assert.equal(t.delivery, 84000);
  assert.equal(value('statDelivery'), '프로모션 제외 84,000원');
  assert.equal(value('statHourly'), '시급 24,300원 · 제외 21,000원');
  assert.equal(value('res-per-count'), '5,143원');
  assert.equal(value('res-per-count-delivery'), '4,571원');
  assert.equal(value('res-per-hour'), '24,000원');
  assert.equal(value('res-per-hour-delivery'), '21,333원');
  assert.equal(value('res-today-total-delivery'), '84,000원');
  assert.equal(value('res-today-hour'), '24,300원');
  assert.equal(value('res-today-hour-delivery'), '21,000원');
`));

test('총액만 있는 세션은 근무일 제외 금액과 시급을 일부 미입력으로 표시', () => app(18)(paySetup + `
  const t = display([{...second, baemin_basic:null, baemin_promo:''}, first]);
  assert.equal(t.delivery, null);
  assert.equal(t.promo, null);
  assert.equal(value('statDelivery'), '프로모션 제외 일부 미입력');
  assert.equal(value('statHourly'), '시급 24,300원 · 제외 일부 미입력');
  assert.equal(value('res-per-hour-delivery'), '—');
  assert.equal(value('res-today-total-delivery'), '일부 미입력');
  assert.equal(value('res-today-hour-delivery'), '일부 미입력');
`));

test('근무시간과 배달 건수가 0이면 포함·제외 단가를 표시하지 않음', () => app(18)(paySetup + `
  display([{...first, duration:'0:00', totalCount:0}]);
  assert.equal(value('statHourly'), '시급 — · 제외 —');
  for (const key of ['per-count','per-hour','today-hour']) {
    assert.equal(value('res-'+key), '—');
    assert.equal(value('res-'+key+'-delivery'), '—');
  }
`));

for (const [name, hour, active, open, closed, recordDate, label, income] of [
  ['진행 중 세션 우선', 8, '26.12.14', '26.12.13', '', '', '12/14 근무일', '0원'],
  ['열린 근무일 우선', 8, '', '26.12.13', '', '26.12.14', '12/13 근무일', '0원'],
  ['새 근무일 기록이 없으면 마지막 마감일 유지', 6, '', '', '26.12.13', '26.12.13', '12/13 근무일 · 마감', '36,000원'],
  ['새 근무일 기록이 있으면 해당 날짜 표시', 6, '', '', '26.12.13', '26.12.14', '12/14 근무일', '36,000원'],
  ['기록 없는 새벽은 전날 근무일 표시', 1, '', '', '', '', '12/13 근무일', '0원']
]) {
  test('상단 요약 · ' + name, () => app(hour)(paySetup + `
    timerState = '${active}' ? {running:true, workDate:'${active}'} : null;
    workDay.openDate = '${open}';
    workDay.lastClosed = '${closed}' ? {date:'${closed}'} : null;
    if ('${recordDate}') storeWorkRecords([{...first, date:'${recordDate}'}]);
    updateTopbar();
    assert.equal(value('statWorkDayLabel'), '${label}');
    assert.equal(value('statToday'), '${income}');
  `));
}

test('자정 이후 6시 전 마감한 근무일의 두 세션 합계 유지', () => app(1)(paySetup + `
  workDay.openDate = '';
  workDay.lastClosed = {date:'26.12.13'};
  storeWorkRecords([{...first, date:'26.12.13', points:80}, {...second, date:'26.12.13', points:120}]);
  updateTopbar();
  assert.equal(value('statWorkDayLabel'), '12/13 근무일 · 마감');
  assert.equal(value('statToday'), '97,200원');
  assert.equal(value('statDayPoints'), '200P');
  assert.equal(value('statWorkTime'), '근무 4시간 0분');
  assert.equal(value('statWorkCount'), '배달 17건');
  assert.equal(value('statHourly'), '시급 24,300원 · 제외 21,000원');
`));

const blankRow = `
  const blank = date => ({date, startTime:'00000', endTime:'00000', duration:'', baemin_basic:'', baemin_count:'',
    baemin_promo:'', baemin_rejected:null, baemin_daily_rejected:null, coupang_basic:'', coupang_count:'',
    coupang_promo:'', totalPay:'', totalCount:'', sessionId:'', startDate:'', endDate:'', points:null,
    pointCumulative:null, pointDate:'', awaitingResults:false, pending:false});
`;

test('시트에서 지운 줄은 새로고침하면 사라지고 미전송·기간 밖 기록은 남음', () => app(18)(paySetup + blankRow + `
  renderWork = syncWorkRecords = refreshPointRound = () => {};
  const at = (sessionId, date, pending) => ({...first, sessionId, date, pending});
  // 예전 버전이 저장해 둔 사본처럼 합치기 과정을 거치지 않고 넣는다.
  localStorage.setItem('work_recs', JSON.stringify([
    at('deleted','26.12.13',false), {...at('','26.12.12',false), startTime:'09:00'},
    at('unsent','26.12.13',true), at('old','26.10.01',false), blank('26.12.28'), blank('26.12.14')
  ]));
  workRequest = async () => ({records:[{...second, sessionId:'sheet'}]});
  await refreshWork();
  assert.equal(readWorkRecords().map(r => r.sessionId).join(','), 'sheet,unsent,old');
`));

test('불러오는 중 전송이 끝난 세션은 남고, 연결 실패 때는 기기 기록을 유지', () => app(18)(paySetup + `
  renderWork = syncWorkRecords = refreshPointRound = () => {};
  storeWorkRecords([{...first, pending:true}]);
  workRequest = async () => {
    storeWorkRecords([{...first, pending:false}]);
    roundRecordChanges.push({...first, pending:false});
    return {records:[]};
  };
  await refreshWork();
  assert.equal(readWorkRecords().length, 1);
  workRequest = async () => { throw Error('offline'); };
  await refreshWork();
  assert.equal(readWorkRecords().length, 1);
`));

test('시트에 날짜만 있는 줄이 있어도 목록·세션 수·미입력 계산에서 제외', () => app(18)(paySetup + blankRow + `
  renderWork = syncWorkRecords = refreshPointRound = () => {};
  const midnight = {...blank(date), sessionId:'draft', startTime:'00:00', endTime:'00:00', awaitingResults:true};
  workRequest = async () => ({records:[blank('26.12.28'), blank(date), first, second, midnight]});
  await refreshWork();
  assert.equal(readWorkRecords().length, 3);
  assert.equal(roundRecords.length, 3);
  workRequest = async () => ({records:[blank(date), first, second]});
  await refreshWork();
  const t = workDayTotals(date);
  assert.equal(t.sessions, 2);
  assert.equal(t.delivery, 84000);
  updateTopbar();
  assert.equal(value('statDelivery'), '프로모션 제외 84,000원');
`));
