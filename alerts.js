// In-app alerts. They appear when the app is open; a web app cannot schedule notifications while closed.
import {L, settings, today, nowTime, month, addMonths, sum, money, ftime} from './util.js';

export function financeAlerts(txs) {
  const out = [], t = today();
  const at = settings.remindAt || '18:00';
  if (settings.remindFinance !== false && nowTime() >= at && !txs.some(x => x.date === t))
    out.push({tone:'rose', ico:'📝', text:L('لم تسجل أي دخل أو مصروف اليوم. اضغط للتسجيل.','No income or expense recorded today. Tap to add.')});
  const result = (m, when) => {
    const r = txs.filter(x => month(x.date) === m);
    if (!r.length) return;
    const net = sum(r.filter(x => x.kind === 'income'), x => x.amount) - sum(r.filter(x => x.kind === 'expense'), x => x.amount);
    out.push({tone:net < 0 ? 'rose' : 'green', ico:net < 0 ? '📉' : '📈',
      text:net < 0 ? L(`${when[0]}: خسارة ${money(-net)}`, `${when[1]}: loss of ${money(-net)}`)
        : net > 0 ? L(`${when[0]}: مكسب ${money(net)}`, `${when[1]}: profit of ${money(net)}`)
        : L(`${when[0]}: لا مكسب ولا خسارة`, `${when[1]}: break-even`)});
  };
  result(month(t), ['هذا الشهر حتى الآن', 'This month so far']);
  if (+t.slice(8) <= 7) result(month(addMonths(t.slice(0,8) + '01', -1)), ['الشهر الماضي', 'Last month']);
  return out.map(a => ({...a, href:'#finance'}));
}
