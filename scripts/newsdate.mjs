// 구글 뉴스가 알려 준 날짜가 진짜인지 기사 원문에서 확인해요.
// 구글이 옛날 기사를 새로 발견하면 '발견한 날'을 기사 날짜로 적는 일이 있어요 (예: 2016년 기사가 이번 달 기사로 나옴).
// 이런 기사는 정확한 시각이 없어서 미국 태평양 시간 0시(= 07:00Z 또는 08:00Z)로 찍혀요.
const GN = process.env.NEWS_ARTICLE_URL || 'https://news.google.com';
const UA = { 'User-Agent': 'Mozilla/5.0 (news-bot)' };
const get = (u, o = {}) => fetch(u, { ...o, headers: { ...UA, ...o.headers }, signal: AbortSignal.timeout(15000) });

export const isVague = iso => /T0[78]:00:00\.000Z$/.test(iso);

// 원문 페이지에서 처음 발행한 날짜 찾기. 시간대가 없으면 한국 시간으로 봐요.
export function publishedAt(html) {
  const metas = html.match(/<meta\b[^>]*>/gi) || [];
  const m = metas.find(x => /["'](article:published_time|og:article:published_time|datePublished)["']/i.test(x));
  const raw = (m && m.match(/content\s*=\s*["']([^"']+)["']/i)?.[1]) || html.match(/"datePublished"\s*:\s*"([^"]+)"/i)?.[1];
  const d = raw?.trim().match(/^(\d{4})[-.\/](\d{2})[-.\/](\d{2})(?:[T\s]+(\d{2}:\d{2})(:\d{2})?(?:\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})?)?/i);
  if (!d) return null;
  const zone = (d[6] || '+09:00').toUpperCase().replace(/^([+-]\d{2})(\d{2})$/, '$1:$2');
  const t = new Date(`${d[1]}-${d[2]}-${d[3]}T${d[4] || '00:00'}${d[5] || ':00'}${zone}`);
  return isNaN(t) ? null : t.toISOString();
}

// 구글 뉴스 주소 → 언론사 원문 주소
async function originalUrl(link) {
  const id = new URL(link).pathname.split('/').pop();
  const page = await (await get(`${GN}/rss/articles/${id}`)).text();
  const sg = page.match(/data-n-a-sg="([^"]+)"/)?.[1], ts = page.match(/data-n-a-ts="(\d+)"/)?.[1];
  if (!sg || !ts) throw new Error('구글 뉴스 주소를 풀지 못했어요');
  const ctx = ['X', 'X', ['X', 'X'], null, null, 1, 1, 'KR:ko', null, 1, null, null, null, null, null, 0, 1];
  const req = JSON.stringify(['garturlreq', [ctx, 'X', 'X', 1, [1, 1, 1], 1, 1, null, 0, 0, null, 0], id, +ts, sg]);
  const r = await get(`${GN}/_/DotsSplashUi/data/batchexecute`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: new URLSearchParams({ 'f.req': JSON.stringify([[['Fbv4je', req, null, 'generic']]]) }),
  });
  const u = (await r.text()).match(/\\"garturlres\\",\\"(https?:.*?)\\"/)?.[1];
  if (!u) throw new Error('원문 주소가 없어요');
  return u.replace(/\\\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\/g, '');
}

// 진짜 발행일을 돌려줘요. 확인하지 못하면 null
export async function realDate(link) {
  try {
    const r = await get(await originalUrl(link));
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const p = publishedAt(await r.text());
    if (!p) throw new Error('원문에 날짜가 없어요');
    return p;
  } catch (e) { console.log(`  날짜 확인 실패: ${e.message}`); return null; }
}
