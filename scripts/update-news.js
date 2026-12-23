const fs = require('fs');
const path = require('path');
const Parser = require('rss-parser');

const parser = new Parser();

/**
 * 번역은 사이트 문구와 **같은 엔진·같은 용어집**을 쓴다 (scripts/translate-engines/).
 * 예전에는 비공식 패키지(google-translate-api-x)로 무료 구글 번역 웹 엔드포인트를
 * 긁어 썼는데, 회사명을 "Qtis Bio" 로 쪼개거나 문장을 중간에서 자르는 일이 잦아
 * 되돌리는 코드가 여럿 붙어 있었다. 용어집을 지시할 수 있는 엔진으로 옮기면서 걷어냈다.
 *
 * 로컬에서는 `.env.local`, GitHub Actions 에서는 저장소 시크릿에서 키를 읽는다.
 */
const TRANSLATE_ENGINE = process.env.TRANSLATE_ENGINE || 'openai';

// Google News is searched once per topic, always paired with the company name, and the
// results are merged. Searching the company name alone pulled in unrelated pharma and
// cosmetics coverage; these four pairs keep the newsroom on the indigo business.
const NEWS_COMPANY = '큐티스바이오';
const NEWS_TOPICS = ['인디고', '염료', '데님', '패션'];
// 사이트의 7개 언어와 같은 Google 뉴스 언어판. 중국어는 사이트처럼 간체판이다.
const EDITIONS = {
  ko: 'hl=ko&gl=KR&ceid=KR:ko',
  en: 'hl=en-US&gl=US&ceid=US:en',
  ja: 'hl=ja&gl=JP&ceid=JP:ja',
  zh: 'hl=zh-CN&gl=CN&ceid=CN:zh-Hans',
  fr: 'hl=fr&gl=FR&ceid=FR:fr',
  it: 'hl=it&gl=IT&ceid=IT:it',
  tr: 'hl=tr&gl=TR&ceid=TR:tr',
};
const feed = (label, lang, query) => ({
  label,
  lang,
  url: `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&${EDITIONS[lang]}`,
});
const COMPANY_OR_BRAND = '"CutisBio" OR "Cutis Bio" OR "Blugene"';

/*
 * 해외 기사도 찾는다. 영어판은 2026-11, 나머지 언어판과 '바이오 인디고' 검색은 2026-12 에
 * 더했다. 영어 기사는 회사를 CutisBio 와 Cutis Bio 두 가지로 쓴다. 영어판에서 'Blugene'
 * 만으로 찾으면 같은 이름의 금관 5중주단 기사가 걸려서 인디고 · 염료 · 데님과 짝지었다.
 *
 * '바이오 인디고' 검색은 회사명 없는 업계 기사(경쟁사 포함)를 가져온다. 회사명이 없으니
 * 자동으로 실리지 않고 승인 대기 후보로만 간다. 언어판마다 검색어를 실제로 돌려 보고 골랐다
 * (2026-12-03): 이탈리아어 · 튀르키예어판은 '바이오 인디고'에 해당하는 말로 0건이었고,
 * 넓힌 검색어는 잡음뿐이었다 — 이탈리아어 '인디고 + 세균 · 발효'는 9건 중 5건이 관광 ·
 * 광고 기사, 튀르키예어 'indigo' 는 같은 이름의 잡지(İndigo Dergisi) 건강 기사였다.
 * 그래서 두 언어는 회사 · 브랜드명으로만 찾는다.
 * `lang` 은 원문 언어다. 외국어 기사를 한국어 목록에 싣는 방법은 아래 koreanizeForeign 참고.
 */
const FEEDS = [
  ...NEWS_TOPICS.map((topic) => feed(`${NEWS_COMPANY} ${topic}`, 'ko', `${NEWS_COMPANY} ${topic}`)),
  feed('Blugene (ko)', 'ko', '"Blugene"'),
  feed('바이오 인디고 (ko)', 'ko', '"바이오 인디고" OR "바이오 기반 인디고"'),
  feed('CutisBio (en)', 'en', '"CutisBio" OR "Cutis Bio"'),
  feed('Blugene indigo/dye/denim (en)', 'en', '"Blugene" (indigo OR dye OR denim)'),
  feed('biobased indigo (en)', 'en', '"biobased indigo" OR "bio-based indigo"'),
  feed('CutisBio/Blugene/バイオインディゴ (ja)', 'ja', `${COMPANY_OR_BRAND} OR "バイオインディゴ"`),
  feed('CutisBio/Blugene/生物靛蓝 (zh)', 'zh', `${COMPANY_OR_BRAND} OR "生物靛蓝" OR "生物合成靛蓝"`),
  feed('CutisBio/Blugene/indigo biosourcé (fr)', 'fr', `${COMPANY_OR_BRAND} OR "indigo biosourcé"`),
  feed('CutisBio/Blugene (it)', 'it', COMPANY_OR_BRAND),
  feed('CutisBio/Blugene (tr)', 'tr', COMPANY_OR_BRAND),
];

// An article is published automatically only when the company is named in it. Everything
// else goes to content/news-candidates.json for a human to approve.
//
// Why it is split this way: Google News RSS carries no real summary — contentSnippet is the
// headline plus the outlet name — and its links are javascript-gated news.google.com stubs,
// so the article body cannot be read either. Requiring the company AND a subject word in the
// text therefore reduces to "both must be in the headline", which matched 0 of 19 live items
// and 1 of 49 published ones: real coverage names the partner brand (르캐시미어, 코오롱FnC)
// rather than CutisBio. So the machine publishes what it can verify, and a person decides
// the rest. See docs/blugene-운영-메모.md §4.
//
// English coverage writes the company as "CutisBio" or "Cutis Bio"; the leading \b keeps
// "Arcutis Bio…" out. The brand name alone is not enough ("The Blugene Brass Quintet"), so
// Blugene counts only next to a subject word. Subject words cover every edition searched
// above (indaco, teinture, インディゴ, 靛蓝 …) so the reviewer's on-topic filter works for them.
const COMPANY_RE = /큐티스바이오|\bcutis\s?bio\b/i;
const BRAND_RE = /blugene/i;
const TOPIC_RE =
  /인디고|염료|데님|염색|indigo|\bdye|denim|indaco|teinture|tintura|colorant|\bboya|インディゴ|藍染|デニム|染料|染色|靛|牛仔/i;
const namesCompany = (text) => COMPANY_RE.test(text) || (BRAND_RE.test(text) && TOPIC_RE.test(text));
// 원문에 없던 '큐티스바이오'가 번역문에 생기면 그 번역은 쓰지 않는다. 지시문의 'CutisBio →
// 큐티스바이오' 규칙을 모델이 다른 회사 이름에까지 적용한 적이 있다 (2026-12-03: 중국 기사의
// 道生生物 → 큐티스바이오). 경쟁사 소식이 우리 회사 소식으로 실리는 것을 막는다.
const inventsCompany = (translated, original) =>
  /큐티스바이오/.test(translated || '') && !COMPANY_RE.test(original || '');
// 이름이 비슷한 미국 제약사(Arcutis Biotherapeutics) 기사는 수집 단계에서 버린다
const ARCUTIS_RE = /아르큐티스|arcutis/i;
const CANDIDATES_PATH = path.join(__dirname, '../content/news-candidates.json');

/** `--dry-run` 이면 수집 결과만 출력하고 messages/*.json 을 건드리지 않는다 */
const DRY_RUN = process.argv.includes('--dry-run');

const locales = ['ko', 'ja', 'en', 'fr', 'it', 'zh', 'tr'];

/*
 * RSS 로 잡히지 않는 기사만 손으로 적어 둔다. RSS 에도 있는 사건을 여기 다른 날짜로 적으면
 * 같은 날(±1일) 묶음에 걸리지 않아 중복으로 실린다 — 2026-11 에 대웅 협약(06-20 ↔ 06-27),
 * 카카오헬스케어·로레알 MOU(07-25 ↔ 07-03), 이뮤노바이옴(12-19 ↔ 12-05)이 그렇게 겹쳐 있었고,
 * 세 링크 모두 없는 기사이거나 다른 기사로 열려 지웠다. 링크는 직접 열어 본 것만 쓴다.
 */
const hardcodedNews = [
  {
    date: "2024-08-12",
    category: "제품출시",
    title: "큐티스바이오, 친환경 바이오 인디고 염색법 '아쿠아인디고' 개발",
    summary: "합성생물학 기술을 활용해 미생물 발효로 인디고 염색법을 구현한 '아쿠아인디고(AquaIndigo)'를 개발하여 친환경 패션 소재 시장에 진출했습니다.",
    thumbnailAlt: "AquaIndigo thumbnail",
    link: "https://www.tinnews.co.kr/26601"
  },
  {
    date: "2026-11-26",
    category: "행사",
    title: "큐티스바이오 최원우 대표, Première Vision Denim 토크 'REDEFINING BLUE' 연사로 참여",
    summary: "11월 26일 오후 2시~2시 45분(현지 시각) Première Vision Denim 토크 구역에서 열리는 'REDEFINING BLUE: Beyond Indigo. Rethinking Colour at Its Source.'에 Li Li(Chloris 최고 브랜드·전략 책임자), Pierre-Yves Bolle(PILI 창업자)와 함께 연사로 참여합니다. 바이오 기반 대안과 새로운 색 생산 방식이 기존 인디고를 넘어 세계 데님 산업에 자리 잡으려면 무엇이 필요한지 논의합니다. 토크는 영어로 진행됩니다.",
    thumbnailAlt: "News thumbnail",
    link: "https://denim.premierevision.com/en/session/f09cf203-44d8-f111-bf5b-000d3a2087ae/redefining-blue-beyond-indigo-rethinking-colour-at-its-source-",
    source: "Première Vision Denim"
  }
];

// 번역이 하나라도 실패하면 CI 가 조용히 반쪽짜리를 배포하지 않도록 표시해 둔다.
let translationFailed = false;

/**
 * 분류 배지는 정해진 몇 개뿐이라 **번역시키지 않고 표로 고정한다.**
 * 매번 번역에 맡겼더니 같은 `보도자료` 가 벵골어에서 세 가지로 갈렸다
 * (`প্রেস বিজ্ঞপ্তি` 9건 · `প্রেস রিলিজ` 9건 · 절반만 번역된 것 1건).
 * 같은 화면에서 배지 문구가 제각각이면 안 되고, 번역 토큰도 아낀다.
 *
 * 여기 없는 분류를 `hardcodedNews` 에 새로 쓰면 그때만 번역에 맡긴다.
 */
const CATEGORY_LABELS = {
  보도자료: {
    en: 'Press release', ja: 'プレスリリース', zh: '新闻稿',
    fr: 'Communiqué de presse', it: 'Comunicato stampa', tr: 'Basın bülteni',
  },
  제품출시: {
    en: 'Product launch', ja: '製品発表', zh: '产品发布',
    fr: 'Lancement de produit', it: 'Lancio di prodotto', tr: 'Ürün lansmanı',
  },
  업무협약: {
    // 이전 자동 번역이 業務条約(국가 간 조약)으로 잘못 나왔다 — 業務提携가 맞다.
    en: 'Partnership agreement', ja: '業務提携', zh: '业务合作协议',
    fr: 'Accord de partenariat', it: 'Accordo di partnership', tr: 'İş birliği anlaşması',
  },
  공동연구: {
    en: 'Joint research', ja: '共同研究', zh: '联合研究',
    fr: 'Recherche conjointe', it: 'Ricerca congiunta', tr: 'Ortak araştırma',
  },
  행사: {
    en: 'Event', ja: 'イベント', zh: '活动',
    fr: 'Événement', it: 'Evento', tr: 'Etkinlik',
  },
};

/**
 * Google News RSS 는 요약을 주지 않는다. `contentSnippet` 이 본문이 아니라
 * "제목 + 매체명" 이다 (22건 중 19건). 그대로 두면 화면에 제목이 두 번 나오고,
 * 매체명이 한국어라 다른 언어 파일에 한글이 남아 검사에서 걸린다
 * (예: 튀르키예어 요약 끝에 "한국섬유신문").
 *
 * 그래서 요약이 제목의 반복이면 **비운다.** 화면은 요약이 없으면 그 줄을 그리지 않는다.
 * 제대로 된 요약이 필요한 기사는 `hardcodedNews` 에 직접 써 넣으면 된다.
 */
function normalizeSummary(article) {
  const title = (article.title || '').trim();
  const summary = (article.summary || '').trim();
  if (!summary || !title) return article;

  // "제목  매체명" 또는 "제목..." 형태면 알맹이가 없다
  const tail = summary.startsWith(title) ? summary.slice(title.length).trim() : null;
  const isEcho = tail !== null && tail.length <= 30; // 매체명 정도의 길이만 허용
  return isEcho ? { ...article, summary: '' } : article;
}

/** 엔진 어댑터와 용어집을 불러온다 (ESM 이라 동적 import 를 쓴다) */
async function loadTranslator() {
  const lib = await import('./translate-lib.mjs');
  lib.loadEnvLocal();
  const engine = await lib.loadEngine(TRANSLATE_ENGINE);
  if (!process.env[engine.envKey]) {
    const error = new Error(
      `${engine.envKey} 가 없습니다. 로컬은 .env.local, GitHub Actions 는 저장소 시크릿에 넣어 주세요.`
    );
    error.code = 'NO_TRANSLATION_KEY';
    throw error;
  }
  const glossary = lib.readJson(lib.GLOSSARY_PATH);
  console.log(`Translating with ${engine.label} (${engine.model()})`);
  return { engine, glossary };
}

/*
 * Google 뉴스는 검색을 몰아서 보내면 429 로 막는다 (2026-12-03 시험 실행: 15건 중 1건).
 * 검색 사이를 띄우고, 막히면 한 번만 쉬었다가 다시 묻는다.
 */
const FEED_GAP_MS = 1500;
const RETRY_AFTER_429_MS = 30_000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function fetchFeed(url) {
  try {
    return await parser.parseURL(url);
  } catch (err) {
    if (!/\b429\b/.test(err.message)) throw err;
    await sleep(RETRY_AFTER_429_MS);
    return parser.parseURL(url);
  }
}

async function updateNews() {
  // Fetch every topic feed. One failing feed must not lose the others, and if all of them
  // fail we simply keep whatever is already published (see the merge step below).
  const rssItems = [];
  let feedFailures = 0;
  for (const [index, { label, lang, url }] of FEEDS.entries()) {
    if (index > 0) await sleep(FEED_GAP_MS);
    try {
      const result = await fetchFeed(url);
      const items = result.items || [];
      console.log(`Fetched "${label}": ${items.length} items`);
      rssItems.push(...items.map((item) => ({ ...item, lang })));
    } catch (err) {
      feedFailures++;
      console.error(`Error fetching "${label}":`, err.message);
    }
  }
  if (feedFailures === FEEDS.length) {
    console.error('All news searches failed; keeping the previously published articles.');
    process.exitCode = 1;
  }

  let newKoArticles = [];

  for (let item of rssItems) {
    // Google News 붙이는 "제목 - 매체명" 꺼리에서 매체명은 버리지 않고 `source` 로 따로 보관한다.
    // 요약이 비어 있는 기사가 대부분이라, 목록에서 "누가 쓴 기사인가"를 말해 주는 유일한 줄이다.
    const titleMatch = item.title.lastIndexOf(' - ');
    const cleanTitle = titleMatch > -1 ? item.title.substring(0, titleMatch) : item.title;
    const source = titleMatch > -1 ? item.title.substring(titleMatch + 3).trim() : '';
    
    // Filter out articles about "아르큐티스" (Arcutis)
    if (ARCUTIS_RE.test(cleanTitle) || (item.contentSnippet && ARCUTIS_RE.test(item.contentSnippet))) {
      continue;
    }

    // Filter out Daewoong exclusive articles (mentions Daewoong Bio/Pharm but not CutisBio in title)
    if ((cleanTitle.includes('대웅바이오') || cleanTitle.includes('대웅제약')) && !cleanTitle.includes('큐티스바이오')) {
      continue;
    }


    const pubDate = new Date(item.pubDate);
    const dateStr = pubDate.toISOString().split('T')[0];

    // Use the actual rss snippet if available, up to 120 characters to keep it brief.
    // 외국어 기사에는 한국어 안내문을 넣지 않는다 — 요약 자리가 원문 그대로 남기 때문이다.
    const fallback = item.lang === 'ko' ? "상세 내용은 원문 기사를 확인해 주세요." : '';
    let snippet = item.contentSnippet || item.content || fallback;
    if (snippet.length > 130) {
      snippet = snippet.substring(0, 130) + "...";
    }

    newKoArticles.push({
      date: dateStr,
      category: "보도자료",
      title: cleanTitle,
      summary: snippet,
      thumbnailAlt: "News thumbnail",
      link: item.link,
      source,
      // 외국어 기사만 표시한다. 이 단계의 title · summary 는 아직 원문이다.
      ...(item.lang !== 'ko' ? { lang: item.lang } : {}),
    });
  }

  // Load previously collected Korean articles so that items no longer in the
  // RSS feed (Google News only returns the most recent ~20-100 results) are
  // not silently dropped from the site.
  const koFilePath = path.join(__dirname, '../messages/ko.json');
  let existingKoArticles = [];
  try {
    const koJson = JSON.parse(fs.readFileSync(koFilePath, 'utf8'));
    existingKoArticles = (koJson.News && koJson.News.articles) || [];
  } catch (e) {
    console.error('Could not read existing ko.json articles:', e.message);
  }

  // Merge: published articles first (refreshed from the feed when the link matches), then
  // new RSS items, then candidates still awaiting review, then hardcoded history.
  // De-duplicate by link or title.
  const mergedArticles = [];
  const normTitle = (t) => (t || '').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');

  /*
   * 같은 사건을 매체마다 다른 제목으로 쓴 기사를 하나로 묶는다.
   *
   * 링크·제목 완전 일치만 보던 때에는 하루에 같은 협약 기사가 네 줄까지 이어졌다
   * (2023-07-03 로레알 MOU 4건, 2022-06-27 대웅제약 협약 3건 …). 요약을 비운 뒤로는
   * 제목만 남아 그 되풀이가 더 도드라진다.
   *
   * 판별은 "같은 날(±1일) + 제목에서 뽑은 기관명 토큰 2개 이상 겹침"이다. 매체마다
   * 주체를 늘어놓는 자리가 달라(쉼표 앞·뒤가 뒤바뀐다) 제목 전체에서 토큰을 뽑되,
   * 어느 기사에나 나오는 일반 명사(협약 · 체결 · 개발 …)는 빼야 서로 다른 두 협약이
   * 한 건으로 합쳐지지 않는다. 날짜 폭 ±1일은 매체별 송고 시각이 자정을 넘기는 경우 때문이다.
   *
   * 현재 실린 22건에 돌리면 8건이 접혀 14건이 된다(로레알 4→1 · 대웅 3→1 ·
   * 에스스킨/코오롱FnC/르캐시미어 각 2→1). 잘못 묶이면 먼저 들어온 한 건만 남으므로,
   * 접힌 기사는 아래에서 로그로 남긴다.
   */
  const ORG_STOPWORDS = new Set([
    'mou', '업무협약', '협약', '체결', '개발', '공동연구', '연구', '협력', '협업', '사업화',
    '상업화', '출시', '진출', '참가', '공개', '선정', '수상', '맺어', '그룹', '기반',
    '손잡고', '가속', '행보', '눈길', '투자', '유치', '공급', '설립', '계약', '파트너십',
    '맞손', '소재', '기술', '기업', '대표', '최초', '국내', '바이오', '올해',
    // 영어 기사: 관사 · 전치사와 보도 기사에 늘 나오는 동사 · 명사 (위 한국어 목록과 같은 이유)
    'the', 'an', 'and', 'or', 'of', 'for', 'to', 'in', 'on', 'at', 'by', 'with', 'from', 'as',
    'its', 'into', 'is', 'are', 'be', 'will', 'has', 'new', 'how', 'why', 'says', 'announces',
    'launches', 'launch', 'unveils', 'signs', 'partners', 'partner', 'partnership', 'agreement',
    'deal', 'collaboration', 'develops', 'development', 'joint', 'research', 'company', 'startup',
    'korean', 'korea', 'south', 'first', 'global', 'sustainable', 'eco', 'friendly', 'based',
    // 영어 기사는 거의 모두 회사명과 이 주제어를 함께 쓴다. 남겨 두면 '회사명 + indigo' 두 개만으로
    // 이웃한 날의 서로 다른 기사가 한 건으로 접힌다 (시험: 리바이스 시범 사업 ↔ 프리미에르 비종 공개)
    'bio', 'indigo', 'dye', 'dyes', 'dyeing', 'denim', 'fashion', 'textile', 'textiles',
  ]);
  const orgTokens = (title) =>
    new Set(
      String(title || '')
        // ㈜ · (주) 는 같은 회사를 다르게 적은 것뿐이라 이름에서 떼어 낸다
        .replace(/㈜|\(주\)|\(株\)/g, ' ')
        // 영어 기사는 회사명을 띄어 쓰기도 한다 — 한 토큰으로 모아야 두 토큰으로 세지 않는다
        .replace(/\bcutis\s+bio\b/gi, 'CutisBio')
        // 제목에서 기관을 잇는 기호는 매체마다 제각각이다 (A×B · A-B · A‧‧‧B)
        .split(/[\s,，.·ㆍ‧・×✕&\/\-–—…‥]+/)
        .map((w) => w.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase())
        .filter((w) => w.length >= 2 && !ORG_STOPWORDS.has(w))
    );
  const ONE_DAY = 24 * 60 * 60 * 1000;
  // 불용어를 갖춘 언어끼리만 토큰으로 묶는다. 프랑스어 · 이탈리아어 제목은 de · la · di 같은
  // 말이 겹쳐 다른 기사가 접히고, 일본어 · 중국어 제목은 띄어쓰기가 없어 토큰이 나뉘지 않는다.
  // 그 언어들은 링크 · 제목 일치로만 중복을 거른다.
  const TOKENIZED_LANGS = new Set(['ko', 'en']);
  const sameEvent = (a, b) => {
    if (!TOKENIZED_LANGS.has(a.lang || 'ko') || !TOKENIZED_LANGS.has(b.lang || 'ko')) return false;
    const gap = Math.abs(new Date(a.date) - new Date(b.date));
    if (!(gap <= ONE_DAY)) return false;
    // 이미 실린 영어 기사는 title 이 한국어 번역이다. 번역문에는 '인디고' 처럼 매번 들어가는
    // 말이 남아 서로 다른 기사가 접히므로, 영어 원문(위 영어 불용어가 걸리는 쪽)으로 비교한다.
    const tokens = orgTokens(a.originalTitle || a.title);
    let shared = 0;
    for (const token of orgTokens(b.originalTitle || b.title)) {
      if (tokens.has(token)) shared++;
    }
    return shared >= 2;
  };

  const pushUnique = (article) => {
    const key = normTitle(article.title);
    const dup = mergedArticles.find(
      (a) => a.link === article.link || normTitle(a.title) === key || sameEvent(a, article)
    );
    if (dup) {
      // 무엇이 접혔는지 사람이 확인할 수 있어야 한다 — 잘못 묶였으면 여기서 드러난다.
      if (dup.link !== article.link) console.log(`  = merged duplicate: ${article.date} ${article.title}`);
      return;
    }
    mergedArticles.push(article);
  };
  // Previously reviewed candidates. `approved: true` publishes the article; the flag is the
  // only thing a person edits, so it must survive every run.
  let previousCandidates = [];
  try {
    previousCandidates = JSON.parse(fs.readFileSync(CANDIDATES_PATH, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') console.error('Could not read news-candidates.json:', e.message);
  }
  const approvedByLink = new Map(previousCandidates.map((c) => [c.link, c.approved === true]));
  // 검토용 한국어 풀이(아래 glossCandidates). 원문 제목이 그대로면 다시 번역하지 않는다.
  const previousGloss = new Map(
    previousCandidates.filter((c) => c.reviewTitleKo).map((c) => [c.link, { title: c.title, ko: c.reviewTitleKo }])
  );

  // 이미 실린 기사를 새 검색 결과보다 먼저 넣는다. 같은 사건의 새 기사가 먼저 들어가면
  // 실린 기사가 중복으로 버려지는데, 새 기사는 승인 전 후보라 실리지 않아 승인한 기사가
  // 사이트에서 사라진다 (2026-11-11 시험 실행: 승인한 2024-08-20 르캐시미어 기사).
  // 링크가 같은 검색 결과는 매체명 같은 최신 정보를 담고 있어 그 자리에 대신 넣는다.
  const feedByLink = new Map(newKoArticles.map((a) => [a.link, a]));
  existingKoArticles.forEach((a) => pushUnique(feedByLink.get(a.link) ?? a));
  newKoArticles.forEach(pushUnique);
  // 승인을 기다리는 후보도 실린 기사와 같은 이유로 다시 넣는다. 피드에서 밀려난 후보를
  // 여기서 빼면 장부에서 지워져, 사람이 보기도 전에 사라진다 (2026-11 코오롱FnC 2023-09-08 기사).
  previousCandidates.forEach(
    ({ approved: _approved, onTopic: _onTopic, reviewTitleKo: _gloss, ...article }) => pushUnique(article)
  );
  hardcodedNews.forEach(pushUnique);

  // Filter out any articles before June 2020 and sort by date
  mergedArticles.sort((a, b) => new Date(b.date) - new Date(a.date));
  const datedArticles = mergedArticles
    .filter(a => new Date(a.date) >= new Date('2020-06-01'))
    .map(normalizeSummary);

  // Two lanes: the company is named -> publish automatically. Everything else is written to
  // the candidates ledger and published only while its `approved` flag is true. Approved
  // entries stay in the ledger — dropping them would lose the flag and unpublish the article
  // on the next run. Nothing is ever deleted, so any article can be brought back.
  const finalArticles = [];
  const candidates = [];
  let approvedCount = 0;
  for (const article of datedArticles) {
    // 이미 실린 외국어 기사는 title 이 한국어 번역이라 원문도 함께 본다
    const text = `${article.originalTitle || ''} ${article.title} ${article.summary || ''}`;
    if (namesCompany(text)) {
      finalArticles.push(article);
      continue;
    }
    const approved = approvedByLink.get(article.link) === true;
    if (approved) {
      finalArticles.push(article);
      approvedCount++;
    }
    const gloss = previousGloss.get(article.link);
    candidates.push({
      ...article,
      approved,
      // Written for the reviewer: true means it is about indigo/dyeing but the headline
      // names a partner brand instead of CutisBio — usually worth approving.
      onTopic: TOPIC_RE.test(text),
      ...(gloss && gloss.title === article.title ? { reviewTitleKo: gloss.ko } : {}),
    });
  }
  candidates.sort(
    (a, b) =>
      Number(b.approved) - Number(a.approved) ||
      Number(b.onTopic) - Number(a.onTopic) ||
      b.date.localeCompare(a.date)
  );

  console.log(
    `Publishing ${finalArticles.length} articles ` +
      `(${finalArticles.length - approvedCount} name the company, ${approvedCount} approved by hand); ` +
      `${candidates.length - approvedCount} waiting for review ` +
      `(${candidates.filter((c) => !c.approved && c.onTopic).length} on topic).`
  );

  // `node scripts/update-news.js --dry-run` shows what would be published without touching
  // messages/*.json or content/news-candidates.json, and without calling the translation API.
  if (DRY_RUN) {
    const existingLinks = new Set(existingKoArticles.map((a) => a.link));
    const added = finalArticles.filter((a) => !existingLinks.has(a.link));
    console.log(`\n[dry-run] 수집 ${newKoArticles.length}건 · 기존 ${existingKoArticles.length}건`);
    console.log(`[dry-run] 노출 ${finalArticles.length}건 · 승인 대기 ${candidates.length}건`);
    console.log(`[dry-run] 이번에 새로 노출될 기사 ${added.length}건`);
    for (const a of added) console.log(`   + ${a.date}  ${a.title}`);
    const freshCandidates = candidates.filter((c) => !c.approved && !approvedByLink.has(c.link));
    console.log(`[dry-run] 새로 후보에 오르는 기사 ${freshCandidates.length}건`);
    for (const c of freshCandidates) console.log(`   ? ${c.onTopic ? '[주제O]' : '[주제X]'} ${c.date}  ${c.title}`);
    console.log('[dry-run] 파일을 쓰지 않고 종료합니다.');
    return;
  }

  // 번역 엔진은 실제로 쓸 때만 준비한다. 키가 없으면 기사 번역에서 멈추고,
  // 이미 실린 기사는 그대로 남는다 (한국어가 다른 언어 파일에 새지 않는다).
  let engine;
  let glossary;

  /*
   * 외국어 후보는 원문 제목으로 쌓여 관리자 화면에서 읽기 어렵다. 검토용으로 제목만 한국어로
   * 옮겨 `reviewTitleKo` 에 둔다. 사이트에는 쓰지 않는다 — 승인하면 koreanizeForeign 이
   * 제대로 번역해 싣는다. 풀이는 검토를 돕는 덤이라, 키가 없거나 번역이 실패해도 실행을
   * 멈추지 않고 다음 실행에서 다시 시도한다.
   */
  const glossCandidates = async () => {
    const needed = candidates.filter(
      (c) => !c.approved && c.lang && c.lang !== 'ko' && !c.reviewTitleKo && !/[가-힣]/.test(c.title)
    );
    if (!needed.length) return;
    try {
      if (!engine) ({ engine, glossary } = await loadTranslator());
    } catch (e) {
      console.error(`Review glosses skipped: ${e.message}`);
      return;
    }
    const byLang = new Map();
    for (const c of needed) {
      if (!byLang.has(c.lang)) byLang.set(c.lang, []);
      byLang.get(c.lang).push(c);
    }
    let glossed = 0;
    for (const [from, list] of byLang) {
      for (let i = 0; i < list.length; i += 20) {
        const group = list.slice(i, i + 20);
        try {
          const { translations } = await engine.translate({
            strings: group.map((c) => c.title),
            locale: 'ko',
            glossary,
            from,
          });
          group.forEach((c, index) => {
            if (inventsCompany(translations[index], c.title)) {
              console.error(`  -> review gloss rejected (company name not in source): "${c.title}"`);
              return;
            }
            c.reviewTitleKo = translations[index];
            glossed++;
          });
        } catch (e) {
          console.error(`Review gloss error for ${from} -> ko:`, e.message);
        }
      }
    }
    console.log(`Glossed ${glossed} candidate title(s) into Korean for review.`);
  };
  await glossCandidates();

  fs.mkdirSync(path.dirname(CANDIDATES_PATH), { recursive: true });
  fs.writeFileSync(CANDIDATES_PATH, JSON.stringify(candidates, null, 2) + '\n');

  /*
   * 외국어 기사는 한국어 목록(ko.json)에 **한국어로 옮겨** 싣고, 원문은
   * originalTitle · originalSummary 에 남긴다. 원문 언어의 페이지(일본어 기사면 일본어
   * 페이지)는 번역하지 않고 이 원문을 그대로 쓴다. 다른 언어는 한국어 기사와 똑같이
   * 한국어에서 옮긴다 (아래 루프).
   *
   * 원문이 지난번과 같으면 지난번 한국어를 다시 쓴다 — 매달 번역 문구가 흔들리면
   * 그 기사의 다른 언어 번역까지 모두 다시 돈다. 번역에 실패한 새 기사는 이번에는
   * 모든 언어에서 뺀다: 한국어 목록에 외국어가 섞이지 않고, 언어별 기사 수도 맞는다.
   */
  const koreanizeForeign = async () => {
    const previousKo = new Map(existingKoArticles.filter((a) => a.link).map((a) => [a.link, a]));
    const pendingByLang = new Map();
    for (const article of finalArticles) {
      if (!article.lang || article.lang === 'ko') continue;
      // 새로 수집한 기사는 title 이 원문이고, 이미 실린 기사는 originalTitle 에 원문이 있다
      article.originalTitle = article.originalTitle ?? article.title;
      article.originalSummary = article.originalSummary ?? article.summary ?? '';
      const prev = previousKo.get(article.link);
      if (
        prev &&
        prev.originalTitle === article.originalTitle &&
        (prev.originalSummary ?? '') === article.originalSummary
      ) {
        article.title = prev.title;
        article.summary = prev.summary;
      } else {
        if (!pendingByLang.has(article.lang)) pendingByLang.set(article.lang, []);
        pendingByLang.get(article.lang).push({ article, prev });
      }
    }
    if (!pendingByLang.size) return;

    if (!engine) ({ engine, glossary } = await loadTranslator());
    const dropped = new Set();
    for (const [from, pending] of pendingByLang) {
      for (let i = 0; i < pending.length; i += 10) {
        const group = pending.slice(i, i + 10);
        console.log(`Translating ${group.length} ${from} article(s) into Korean...`);
        const strings = group.flatMap(({ article }) =>
          article.originalSummary ? [article.originalTitle, article.originalSummary] : [article.originalTitle]
        );
        try {
          const { translations } = await engine.translate({ strings, locale: 'ko', glossary, from });
          let index = 0;
          for (const { article, prev } of group) {
            const title = translations[index++];
            const summary = article.originalSummary ? translations[index++] : '';
            if (inventsCompany(title, article.originalTitle) || inventsCompany(summary, article.originalSummary)) {
              // 실패로 다룬다 — 지난번 한국어가 있으면 그대로 두고, 없으면 이번에는 싣지 않는다
              console.error(`Translation rejected for ${from} -> ko (company name not in source): "${article.originalTitle}"`);
              translationFailed = true;
              if (prev) {
                article.title = prev.title;
                article.summary = prev.summary;
              } else {
                dropped.add(article);
              }
              continue;
            }
            article.title = title;
            article.summary = summary;
          }
        } catch (e) {
          console.error(`Translation error for ${from} -> ko:`, e.message);
          translationFailed = true;
          for (const { article, prev } of group) {
            if (prev) {
              // 원문이 바뀌었지만 번역에 실패했다 — 지난번 한국어를 그대로 둔다
              article.title = prev.title;
              article.summary = prev.summary;
            } else {
              console.error(`  -> skipping "${article.originalTitle}" (no Korean translation yet)`);
              dropped.add(article);
            }
          }
        }
      }
    }
    if (dropped.size) {
      const kept = finalArticles.filter((a) => !dropped.has(a));
      finalArticles.length = 0;
      finalArticles.push(...kept);
    }
  };
  await koreanizeForeign();

  /*
   * 언어 파일은 모든 언어의 번역이 끝난 뒤 한꺼번에 쓴다.
   *
   * 언어마다 바로 쓰던 때에는 번역 키가 없으면(관리자 화면을 키 없는 컴퓨터에서 누를 때)
   * ko.json 만 새 기사로 바뀐 채 다음 언어에서 멈췄다. 그 상태를 커밋하면 언어별 기사 수가
   * 어긋난다 (2026-11-02: ko 15건 · 나머지 11건). 키가 없어 멈추면 이제 어떤 언어 파일도
   * 바뀌지 않는다. 승인 표시가 든 후보 장부는 위에서 이미 저장했다.
   */
  const outputs = [];
  const { fixSpacing } = await import('./translate-lib.mjs');

  // Update logic for all locales
  for (const locale of locales) {
    console.log(`Processing locale: ${locale}`);
    const filePath = path.join(__dirname, `../messages/${locale}.json`);
    let fileJson;
    try {
      fileJson = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch {
      console.error(`Missing ${locale}.json`);
      continue;
    }

    if (locale === 'ko') {
      fileJson.News.articles = finalArticles;
    } else {
      // Reuse translations that already exist for this locale (keyed by link) so only
      // new or changed articles hit the translation API.
      const existingByLink = new Map();
      for (const a of ((fileJson.News && fileJson.News.articles) || [])) {
        if (a.link) existingByLink.set(a.link, a);
      }

      /*
       * 매체명은 고유명사라 **번역하지 않고** 한국어 원문을 그대로 복사한다.
       * (아래 FIELDS 에 넣지 않는 이유이기도 하다.)
       *
       * ⚠ scripts/check-blugene-data.mjs 의 한국어 잔류 검사는 이 필드만 면제한다
       *   (`isNewsOutlet` — 뉴스 기사의 `.source` 에 한정. 전체 키로 넓히면 다른 '.source'
       *   키까지 검사에서 빠진다). 한쪽만 바꾸면 매달 자동 수집이 검사 단계에서 멈춘다.
       */
      const withSource = (entry, article) => {
        const next = { ...entry };
        if (article.source) next.source = article.source;
        else delete next.source;
        return next;
      };

      // 1단계: 이미 번역된 것과 새로 번역할 것을 가른다.
      // 재사용 조건은 **한국어 원문이 그대로일 때**뿐이다. 원문을 sourceTitle/sourceSummary 에
      // 함께 저장해 두어, 나중에 한국어를 고치면 그 기사만 다시 번역된다.
      const slots = [];
      const pending = [];
      for (const article of finalArticles) {
        const prev = existingByLink.get(article.link);
        // 외국어 기사의 원문 언어 페이지는 번역하지 않고 원문을 그대로 싣는다 (띄어쓰기 종류만 맞춘다)
        if (article.lang && article.lang === locale) {
          slots.push(withSource({
            date: article.date,
            category: CATEGORY_LABELS[article.category]?.[locale] || article.category,
            title: fixSpacing(article.originalTitle, locale),
            summary: fixSpacing(article.originalSummary, locale),
            thumbnailAlt: article.thumbnailAlt,
            link: article.link,
            sourceTitle: article.title,
            sourceSummary: article.summary,
          }, article));
          continue;
        }
        const sourceUnchanged =
          prev &&
          prev.sourceTitle === article.title &&
          prev.sourceSummary === article.summary;
        if (sourceUnchanged) {
          slots.push(withSource({ ...prev, date: article.date }, article));
        } else {
          slots.push(null);
          pending.push({ slot: slots.length - 1, article, prev });
        }
      }

      // 2단계: 남은 것을 묶어서 번역한다. 기사당 4개 필드를 한 번에 보내고,
      // 기사 10건씩 나눠 호출한다 (한 번에 너무 많이 넣으면 응답이 잘린다).
      const FIELDS = ['category', 'title', 'summary', 'thumbnailAlt'];
      if (pending.length && !engine) {
        ({ engine, glossary } = await loadTranslator());
      }
      for (let i = 0; i < pending.length; i += 10) {
        const group = pending.slice(i, i + 10);
        console.log(`Translating ${group.length} article(s) for ${locale}...`);
        // 빈 값은 보내지 않는다 — 요약이 비어 있는 기사가 많고, 빈 문자열을 번역시키면
        // 엔진이 엉뚱한 말을 채워 넣을 수 있다.
        const refs = [];
        const strings = [];
        for (const { slot, article } of group) {
          for (const field of FIELDS) {
            const value = (article[field] || '').trim();
            if (!value) continue;
            // 표에 있는 분류는 번역시키지 않는다 (위 CATEGORY_LABELS 주석 참고)
            if (field === 'category' && CATEGORY_LABELS[value]?.[locale]) continue;
            refs.push({ slot, field });
            strings.push(value);
          }
        }

        try {
          const { translations } = strings.length
            ? await engine.translate({ strings, locale, glossary })
            : { translations: [] };

          const bySlot = new Map();
          refs.forEach((ref, index) => {
            if (!bySlot.has(ref.slot)) bySlot.set(ref.slot, {});
            bySlot.get(ref.slot)[ref.field] = translations[index];
          });

          for (const { slot, article } of group) {
            const fields = bySlot.get(slot) || {};
            slots[slot] = withSource({
              date: article.date,
              category: CATEGORY_LABELS[article.category]?.[locale] || fields.category || '',
              title: fields.title || '',
              summary: fields.summary || '',
              thumbnailAlt: fields.thumbnailAlt || '',
              link: article.link,
              sourceTitle: article.title,
              sourceSummary: article.summary,
            }, article);
          }
        } catch (e) {
          console.error(`Translation error for ${locale}:`, e.message);
          translationFailed = true;
          for (const { slot, article, prev } of group) {
            if (prev) {
              // 이전 번역을 유지한다 — 한국어로 되돌리지 않는다.
              slots[slot] = withSource({ ...prev, date: article.date }, article);
            } else {
              // 비한국어 파일에 한국어를 쓰지 않는다: 이번에는 그 기사를 빼고,
              // 다음 실행에서 다시 시도한다. (언어별 기사 수가 어긋나면
              // check:blugene 이 오류로 잡는다.)
              console.error(`  -> skipping "${article.title}" in ${locale}.json (no previous translation)`);
            }
          }
        }
      }

      fileJson.News.articles = slots.filter(Boolean);
    }

    outputs.push({ locale, filePath, fileJson });
  }

  for (const { locale, filePath, fileJson } of outputs) {
    fs.writeFileSync(filePath, JSON.stringify(fileJson, null, 2) + "\n");
    console.log(`Updated ${locale}.json`);
  }
}

updateNews()
  .then(() => {
    if (translationFailed) {
      console.error('Some articles could not be translated. Existing translations were kept and untranslated articles were skipped.');
      process.exitCode = 1;
    } else {
      console.log('Done!');
    }
  })
  .catch((e) => {
    // 관리자 화면이 이 줄을 알아보고 "키가 없어 반영하지 못했다"고 안내한다
    if (e.code === 'NO_TRANSLATION_KEY') {
      console.error(`Translation key missing: ${e.message} (messages/*.json left unchanged)`);
    } else {
      console.error(e);
    }
    process.exitCode = 1;
  });
