// 大版本更新：三个书签和 SBGA DASHBOARD 共用这一份（书签运行时从 https://131a562.github.io/sbga-dashboard/src/version.js 加载）。
// 不依赖面板的其他部分，只看历史记录里的快照（snaps）和观测记录（obs）。
//
// 版本更新时游戏把上个版本的新曲移到 BEST 枠，新曲枠换成新版本的歌（还没打几首），Rating 会一下子掉很多。
// 正常的推分不会让 Rating 下降，所以两次相邻的快照之间：Rating 下降了，而且前一次 NEW 枠的歌出现在后一次的 BEST 枠里，
// 就当作这中间发生了大版本更新（只看 Rating 下降会把定数调整造成的小幅下降也算进去）。
// 在更新的时刻插入一个「转换快照」{ t, vu: 1, r0, r, best, news, … }（格式和普通快照一样，书签会把它存进历史记录）：
//   r0 = 旧版本结束时的 Rating（= 前一个快照的值），r = 转换后的 Rating；
//   best / news = 前一个快照的 B50 转换后的样子：NEW 枠里的歌如果后一个快照里已经不在 NEW 枠，就按单曲 Rating 并进 BEST 枠
//   （中二、音击的新曲枠只有新版本的歌，所以全部并进去；舞萌的新曲枠是两个版本，还在的那个版本的歌留在 NEW 枠）。
// 推分的推算以它为分界：之前的按旧版本的 B50 算，之后的从转换后的 B50 开始；Rating 的变化也在这里分段，不写成一次大幅下降。
// 更新的时刻：有定数表时 = 新版本的歌（后一个快照 NEW 枠里、前一个快照的 B50 里没有的歌）所在版本最早加入的日期 0:00；
// 没有定数表时 = 前一个快照之后第一次打新版本的歌那天的 0:00，没打的话用前一个快照之后的第一次游玩，再没有就用后一个快照的时刻。
// 都限定在两个快照之间。

// 各游戏的枠和账号 Rating 的算法。快照的行：中二 [键, 曲名, 分数, 单曲 Rating×100, 标记]；
// 舞萌 [键, 曲名, 达成率, 单曲 rating, FC/AP, 难度, DX/STD, 曲绘]；音击 [键, 曲名, TS, 单曲 Rating×1000, 标记, FB]，P-SCORE 的行 [键, 曲名, ☆, P-rate×100000]
const sum = (rows) => (rows || []).reduce((a, e) => a + (+e[3] || 0), 0);
export const RULES = {
  chunithm: { best: 30, news: 20, unit: 100, account: (s) => Math.floor((sum(s.best) + sum(s.news)) / 50) },
  maimai: { best: 35, news: 15, unit: 1, account: (s) => sum(s.best) + sum(s.news) },
  ongeki: { best: 50, news: 10, unit: 1000,
    account: (s) => Math.floor(sum(s.news) / 50) + Math.floor(sum(s.best) / 50) + Math.floor(sum(s.ps) / 5000) },
};

// 快照的 B50 只取枠内的曲：CHUNITHM Mate PLUS 起 Rating 页面在各枠下面列出候补曲，书签读进来的行可能多于枠的曲数
export const capSnap = (game, s) => {
  const R = RULES[game];
  if (!R || !s || ((s.best || []).length <= R.best && (s.news || []).length <= R.news)) return s;
  return { ...s, best: (s.best || []).slice(0, R.best), news: (s.news || []).slice(0, R.news) };
};

const hasRows = (s) => !!s && !!((s.best || []).length || (s.news || []).length);

// 各枠的平均 = 枠内单曲 Rating 的合计 ÷ 枠的曲数（不是 ÷ 读到的曲数）。枠还没满时（例如大版本更新后的 NEW 枠）空位按 0 算：
// 这样两个平均按曲数加权就是账号 Rating，打满之前也只会涨不会跌，不会出现两个平均都比 Rating 高的情况。
// 快照里的字段：中二 b30 / n20（0.0001），舞萌 b35 / n15（0.01），音击 b50 / n10（0.0001）
const avgOf = (rows, n, unit, dp) => Math.round(sum(rows) / n / unit * 10 ** dp) / 10 ** dp;
const averages = (game, best, news) => (
  game === 'chunithm' ? { b30: avgOf(best, 30, 100, 4), n20: avgOf(news, 20, 100, 4) }
    : game === 'maimai' ? { b35: avgOf(best, 35, 1, 2), n15: avgOf(news, 15, 1, 2) }
      : game === 'ongeki' ? { b50: avgOf(best, 50, 1000, 4), n10: avgOf(news, 10, 1000, 4) } : {});
// 以前的书签按读到的曲数平均：有 B50 行的快照按上面的算法重算（返回新对象，不改原来的）
export const withAverages = (game, s) => {
  if (!hasRows(s) || !RULES[game]) return s;
  const c = capSnap(game, s);
  return { ...s, ...averages(game, c.best || [], c.news || []) };
};
const keys = (rows) => new Set((rows || []).map((e) => e[0]));
const norm = (s) => String(s || '').normalize('NFKC').replace(/\s+/g, ' ').trim();

// a → b 之间有没有大版本更新：Rating 下降，而且 a 的 NEW 枠里有歌出现在 b 的 BEST 枠里
export function isVersionShift(game, a, b) {
  if (!hasRows(a) || !hasRows(b) || !(a.r > 0) || !(b.r > 0) || !(b.r < a.r)) return false;
  const bBest = keys(capSnap(game, b).best);
  return capSnap(game, a).news.some((e) => bBest.has(e[0]));
}

// 定数表（三个书签和面板用的同一份，SBGA TOOL 整理的格式）里每首歌所在版本最早加入的日期：曲名 → 'YYYY/MM/DD'
//   中二：version + date_added（YYYYMMDD）；舞萌：version（代码）+ date_added / release（YYMMDD）；音击：version + release（YYYY-MM-DD）
const ymd = (v) => {
  const d = String(v || '').replace(/\D/g, '');
  const x = d.length === 6 ? '20' + d : d;
  return x.length === 8 ? x.slice(0, 4) + '/' + x.slice(4, 6) + '/' + x.slice(6, 8) : '';
};
export function versionStartOf(db) {
  if (!Array.isArray(db) || !db.length) return null;
  const first = new Map(), verOf = new Map();
  db.forEach((m) => {
    // 舞萌的 version 是 5 位代码（版本内的小更新尾数不同），按 500 一档归到同一个版本
    const v = /^\d{5}$/.test(String(m.version)) ? String(Math.floor(m.version / 500) * 500) : String(m.version || '');
    const d = ymd(m.date_added || m.release);
    if (!v || !d) return;
    if (!first.has(v) || d < first.get(v)) first.set(v, d);
    if (!verOf.has(norm(m.title))) verOf.set(norm(m.title), v);
  });
  return (title) => first.get(verOf.get(norm(title))) || '';
}

// 转换快照。a：更新前最后一个快照，b：更新后第一个快照，obs：观测记录，db：定数表（可省略；用来找更新的时刻）
export function shiftSnap(game, a, b, obs, db) {
  const R = RULES[game];
  a = capSnap(game, a); b = capSnap(game, b);
  const stillNew = keys(b.news);
  const moved = a.news.filter((e) => !stillNew.has(e[0]));
  const byRating = (x, y) => (+y[3] || 0) - (+x[3] || 0);
  const best = [...a.best, ...moved].sort(byRating).slice(0, R.best);
  const news = a.news.filter((e) => stillNew.has(e[0])).sort(byRating).slice(0, R.news);
  const conv = { best, news, ps: a.ps };
  // 转换后的 Rating：前一个快照的游戏 Rating 加上「按行计算的值」的变化（行里的单曲 Rating 和游戏里的可能有一点出入，差值不变）
  const units = Math.round(a.r * R.unit) + R.account(conv) - R.account(a);
  const r = units / R.unit;
  // 更新的时刻
  const old = new Set([...a.best, ...a.news].map((e) => norm(e[1])));
  const fresh = new Set(b.news.map((e) => norm(e[1])).filter((n) => !old.has(n)));
  const after = (obs || []).filter((o) => o.src === 'p' && o.t > a.t && o.t <= b.t).sort((x, y) => (x.t < y.t ? -1 : x.t > y.t ? 1 : 0));
  const first = after.find((o) => fresh.has(norm(o.n))) || after[0];
  const startOf = versionStartOf(db);
  const start = startOf ? [...fresh].map(startOf).filter(Boolean).sort()[0] : '';
  let t = start ? start + ' 00:00' : first ? first.t.slice(0, 10) + ' 00:00' : b.t;
  if (t <= a.t) t = first && first.t > a.t ? first.t : b.t;
  if (t > b.t) t = b.t;
  const snap = { t, vu: 1, r0: a.r, r, best, news, ...averages(game, best, news) };
  if (game === 'maimai') Object.assign(snap, { c: r, parts: [sum(news), sum(best)] });
  if (game === 'ongeki') {
    const parts = [Math.floor(sum(news) / 50), Math.floor(sum(best) / 50), Math.floor(sum(a.ps) / 5000)];
    Object.assign(snap, { c: r, parts, p: parts[2] / 1000, ps: a.ps || [] });
  }
  return snap;
}

// 历史记录的快照里补上缺少的转换快照，返回按时间排好的新数组（不改原来的）。已经存在的转换快照照旧保留。
// 顺便按枠的曲数重算各快照的平均（withAverages）
export function withVersionShifts(game, snaps, obs, db) {
  if (!RULES[game]) return snaps || [];
  const list = (snaps || []).map((s) => withAverages(game, s)).sort((x, y) => (x.t < y.t ? -1 : x.t > y.t ? 1 : 0));
  const out = [];
  let prev = null; // 上一个带 B50 的普通快照
  let shifted = false; // prev 之后已经有转换快照
  for (const s of list) {
    // 两台设备各自推算的转换快照时刻可能不同，合并后同一次更新会有两个：两个普通快照之间只留最早的那个
    if (s.vu) { if (!shifted) out.push(s); shifted = true; continue; }
    if (hasRows(s)) {
      if (prev && !shifted && isVersionShift(game, prev, s)) out.push(shiftSnap(game, prev, s, obs, db));
      prev = s;
      shifted = false;
    }
    out.push(s);
  }
  return out.sort((x, y) => (x.t < y.t ? -1 : x.t > y.t ? 1 : x.vu ? -1 : y.vu ? 1 : 0));
}
