// 毎月のメンバーシップ限定パスワード記事をnoteに投稿する。
// 本文は先月の記事（https://note.com/naobillion/n/nbb9a1f8bee01）が正本で、
// 年月とパスワードのみ差し替える。認証は既存ワークフローと同じ NOTE_COOKIE。
// サムネイルは ChatGPT 生成画像 autopost/password_eyecatch.jpg を使う（なければ既存 eyecatch.jpg）。
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const API = 'https://note.com/api';
const PLAN_KEY = 'b62c08521a39'; // メンバーシップ「予想 見放題」
const STATE = path.join(__dirname, 'state', 'password_posted.json');
const mode = process.argv[2] || 'draft';
if (!['draft', 'publish'].includes(mode)) throw new Error('mode は draft または publish');

const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Tokyo' }));
const year = now.getFullYear(), month = now.getMonth() + 1;
const ym = `${year}-${String(month).padStart(2, '0')}`;
const title = `${year}年　${month}月パスワード`;
const memberId = process.env.MEMBER_ID || 'member';
const memberPassword = process.env.MEMBER_PASSWORD || '';
if (!memberPassword) { console.error('MEMBER_PASSWORD がありません。投稿しません。'); process.exit(1); }

const raw = (process.env.NOTE_COOKIE || '').trim();
const cookie = raw && !raw.includes('=') ? `_note_session_v5=${raw}` : raw;
if (!cookie) { console.error('NOTE_COOKIE が設定されていません'); process.exit(1); }
const xsrf = decodeURIComponent((cookie.match(/XSRF-TOKEN=([^;]+)/) || [])[1] || '');

async function api(method, p, body) {
  const headers = {
    Cookie: cookie,
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36',
    ...(xsrf ? { 'X-XSRF-TOKEN': xsrf } : {}),
  };
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(API + p, { method, headers, body: payload });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = null; }
  if (!res.ok || (json && json.error)) throw new Error(`${method} ${p} → HTTP ${res.status}: ${text.slice(0, 300)}`);
  return json ? json.data : text;
}

// 先月記事の本文（無料部分）。年月・パスワード以外は変更しない。
const FREE_LINES = [
  'こんにちは　宝くじ予想している　NAOKIです', '',
  '私が作成した　宝くじ予想に役立つデータページ', '',
  'NAOKIの宝くじ予想 | データ集計×AIで宝くじを楽しむ', '',
  '基本的に直近24回のデータをまとめています',
  '色々なコンテンツ　追加する可能性もあります',
  '私の購入理論',
  '私は基本　SAB数字',
  '（Sが5回以上出現している数字　Aが3〜4回　Bがそれ以外）',
  'バランスを見ながら',
  'パターンやゾーンを決めてそこに当てはめる購入方法をしています',
  '今はAIが利用できるので　このパターンにこの数字からこういう割合で予想数字出してください',
  '例えば、ロト6で',
  'ZONE 3-2-1',
  '（1〜13）　ここから3個',
  '（14〜28）ここから2個',
  '（29〜43）ここから1個',
  '当てはめる数字は',
  '1の位：2, 3, 4, 5, 6, 7, 8, 9',
  '10の位：10, 12, 13, 14, 17, 19',
  '20の位：20, 21, 22, 25, 26, 27, 28',
  '30の位：30, 32, 35, 36, 37, 40, 41, 42, 43',
  'ルール',
  '前回と同じ数字（5　9　10　19　26　35）から2個以上選択しない',
  '連続数字を一つ入れる　例　20,21　の様',
  '1の位　同数を一つ入れる　例：12,32',
  'SA数字の割合　(S3 A3 )(S4 A2)( S2A4 )(S2A3B1 )',
  'ひっぱりが来ない前提で前回と同じ数字（5　9　10　19　26　35）を除く',
  'パターンを今度は',
  '定義',
  '「1の位（1〜9）10の位（10〜19）20の位（20〜29）30の位（30〜43）」',
  '1-1-10-10-20-30',
  '1-1-1-20-30-30',
  'などで選択して購入してみてください', '',
  'NAO LOTO 会員限定ページ',
];
const PAY_LINES = [
  `会員限定ページの${month}月のパスワードです。`,
  `ID: ${memberId}`,
  `パスワード:${memberPassword}`,
  'パスワードは毎月更新します',
];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function toHtml(lines) {
  return lines.map((line) => {
    const id = crypto.randomUUID();
    return { id, html: `<p name="${id}" id="${id}">${esc(line) || '<br>'}</p>` };
  });
}

(async () => {
  const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : {};
  if (mode === 'publish' && state[ym]) { console.log(`${ym} は投稿済み: ${state[ym].url}`); return; }
  if (mode === 'publish') {
    const res = await fetch('https://note.com/api/v2/creators/naobillion/contents?kind=note&page=1');
    if (!res.ok) throw new Error('公開済み記事の確認に失敗');
    const list = await res.json();
    if (list.data?.contents?.some(n => n.name === title && n.status === 'published')) {
      console.log('同じタイトルの記事が公開済みです'); return;
    }
  }
  const me = await api('GET', '/v2/current_user');
  if (me.urlname !== 'naobillion') throw new Error(`想定外のアカウントです: ${me.urlname}`);

  const free = toHtml(FREE_LINES), pay = toHtml(PAY_LINES);
  const sepId = free[free.length - 1].id;
  const body = [...free, ...pay].map(x => x.html).join('');
  const freeBody = free.map(x => x.html).join('');
  const payBody = pay.map(x => x.html).join('');
  const bodyLength = [...FREE_LINES, ...PAY_LINES].join('').length;

  const created = await api('POST', '/v1/text_notes', { template_key: null });
  const { id, key } = created;
  try {
    await api('POST', `/v1/text_notes/draft_save?id=${id}&is_temp_saved=true`, {
      body, body_length: bodyLength, name: title, separator: sepId, index: false, is_lead_form: false,
    });
    const eyecatch = fs.existsSync(path.join(__dirname, 'password_eyecatch.jpg'))
      ? path.join(__dirname, 'password_eyecatch.jpg') : path.join(__dirname, 'eyecatch.jpg');
    try {
      const fd = new FormData();
      fd.append('note_id', String(id));
      fd.append('file', new Blob([fs.readFileSync(eyecatch)], { type: 'image/jpeg' }), 'eyecatch.jpg');
      fd.append('width', '1280'); fd.append('height', '670');
      await api('POST', '/v1/image_upload/note_eyecatch', fd);
      console.log('見出し画像を設定');
    } catch (e) { console.warn(`見出し画像の設定に失敗（本文は続行）: ${e.message}`); }

    if (mode !== 'publish') {
      const d = await api('GET', `/v3/notes/${key}?draft=true&draft_reedit=false&ts=${Date.now()}`);
      console.log(`下書き確認: ${d.name} / 画像${d.eyecatch ? 'あり' : 'なし'}`);
      return;
    }
    await api('PUT', `/v1/text_notes/${id}`, {
      author_ids: [], body_length: bodyLength, disable_comment: false, exclude_from_creator_top: false,
      exclude_ai_learning_reward: false, free_body: freeBody, hashtags: [], image_keys: [], index: false,
      is_refund: false, limited: false, magazine_ids: [], magazine_keys: [], name: title,
      pay_body: payBody, price: 0, send_notifications_flag: true, separator: sepId, status: 'published',
      circle_permissions: [{ kind: 'circle_plan', keys: [PLAN_KEY] }],
      lead_form: null, line_add_friend: null, pro_coupon_keys: [],
    });
    fs.mkdirSync(path.dirname(STATE), { recursive: true });
    state[ym] = { key, url: `https://note.com/naobillion/n/${key}`, title };
    fs.writeFileSync(STATE, JSON.stringify(state, null, 2));
    const n = await api('GET', `/v3/notes/${key}`);
    const ok = n.status === 'published' && JSON.stringify(n.circle_plans || []).includes(PLAN_KEY);
    console.log(`確認: status=${n.status} plan=${ok} url=${n.note_url}`);
    if (!ok) throw new Error('公開後の設定確認に失敗しました');
    state[ym] = { key, url: n.note_url, title };
    fs.writeFileSync(STATE, JSON.stringify(state, null, 2));
  } finally {
    if (mode !== 'publish') {
      await api('DELETE', `/v1/text_notes/draft_delete?id=${id}`).catch(() => {});
      console.log('テスト用の下書きを削除');
    }
  }
})().catch((e) => { console.error(e.message || e); process.exit(1); });
