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
    if (!elements.has(id)) elements.set(id, {style:{}, classList:{add(){}, remove(){}}});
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
  ['2026-12-13','',false], ['2026-12-14','',true], ['2026-12-13','26.12.13',true]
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

test('기존 열린 근무일은 바로 시작하고 지난 근무일은 계기판과 수락률을 함께 표시', () => app(6)(`
  startVisual = startInterval = () => {};
  workDay.openDate = currentWorkDayStr();
  handleTimerClick();
  assert.equal(timerState.workDate, currentWorkDayStr());
  timerState = null;
  workDay.openDate = '26.12.13';
  handleTimerClick();
  assert.equal(closeThenStart, currentWorkDayStr());
  assert.equal(closeField('closeKm').style.display, '');
  assert.equal(closeField('acceptanceFields').hidden, false);
  assert.ok(!timerState?.running);
`));
