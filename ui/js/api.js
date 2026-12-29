// Public metadata services: AniList (titles) and AniSkip (opening / ending timings).
const FIELDS = `id idMal title { romaji english } coverImage { large extraLarge } bannerImage
  description(asHtml: false) genres averageScore episodes duration seasonYear`;

async function anilist(query, variables) {
  const res = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(res.status === 429 ? 'Забагато запитів, зачекайте хвилину' : `AniList: помилка ${res.status}`);
  const page = (await res.json()).data.Page;
  const list = page.media.map((m) => ({
    anilist_id: m.id,
    mal_id: m.idMal,
    name: m.title.english || m.title.romaji,
    titles: [m.title.english, m.title.romaji],
    cover: m.coverImage.extraLarge || m.coverImage.large,
    banner: m.bannerImage,
    description: (m.description || '').replace(/<[^>]+>/g, ''),
    genres: JSON.stringify(m.genres),
    rating: m.averageScore,
    total: m.episodes,
    minutes: m.duration,
    year: m.seasonYear,
  }));
  list.hasNext = !!page.pageInfo?.hasNextPage;
  return list;
}

export const search = (text, p = 1) =>
  anilist(`query($s: String, $p: Int) { Page(page: $p, perPage: 50) { pageInfo { hasNextPage } media(search: $s, type: ANIME, isAdult: false, sort: SEARCH_MATCH) { ${FIELDS} } } }`, { s: text, p });

const SORTS = {
  TRENDING: 'TRENDING_DESC',
  SEASONAL: 'POPULARITY_DESC',
  POPULAR: 'POPULARITY_DESC',
  TOP: 'SCORE_DESC',
  NEWEST: 'START_DATE_DESC',
};

/** One catalog page of 50 titles (AniList's cap). TOP ends after 100. */
export async function discover({ sort = 'TRENDING', genre, year, page = 1 } = {}) {
  const season = sort === 'SEASONAL' ? currentSeason() : null;
  if (season) year = season.year;
  const filters = ['type: ANIME', 'isAdult: false', `sort: ${SORTS[sort]}`];
  const types = ['$p: Int'];
  if (genre) { filters.push('genre: $g'); types.push('$g: String'); }
  if (year) { filters.push('seasonYear: $y'); types.push('$y: Int'); }
  if (season) { filters.push('season: $sn'); types.push('$sn: MediaSeason'); }
  if (sort === 'NEWEST') filters.push('status_not: NOT_YET_RELEASED');
  const query = `query(${types.join(', ')}) { Page(page: $p, perPage: 50) { pageInfo { hasNextPage } media(${filters.join(', ')}) { ${FIELDS} } } }`;
  const list = await anilist(query, { p: page, g: genre, y: year, sn: season?.season });
  if (sort === 'TOP' && page >= 2) list.hasNext = false;
  return list;
}

const GENRES = [
  'Action', 'Adventure', 'Comedy', 'Drama', 'Ecchi', 'Fantasy', 'Horror', 'Mahou Shoujo',
  'Mecha', 'Music', 'Mystery', 'Psychological', 'Romance', 'Sci-Fi', 'Slice of Life',
  'Sports', 'Supernatural', 'Thriller',
];
export const genres = () => GENRES;

/** The anime season airing today: each one is a calendar quarter. */
export function currentSeason() {
  const now = new Date();
  return { season: ['WINTER', 'SPRING', 'SUMMER', 'FALL'][Math.floor(now.getMonth() / 3)], year: now.getFullYear() };
}

export async function skipTimes(malId, episode, duration) {
  if (!malId) return [];
  const res = await fetch(`https://api.aniskip.com/v2/skip-times/${malId}/${episode}?types[]=op&types[]=ed&episodeLength=${duration.toFixed(3)}`);
  if (!res.ok) return [];
  const data = await res.json();
  return (data.results || []).map((r) => ({ type: r.skipType, start: r.interval.startTime, end: r.interval.endTime }));
}

export const byId = async (id) =>
  (await anilist(`query($id: Int) { Page(perPage: 1) { media(id: $id, type: ANIME, isAdult: false) { ${FIELDS} } } }`, { id }))[0];

export async function byMalIds(ids) {
  const found = await anilist(`query($ids: [Int]) { Page(perPage: 30) { media(idMal_in: $ids, type: ANIME, isAdult: false) { ${FIELDS} } } }`, { ids });
  return found.sort((x, y) => ids.indexOf(x.mal_id) - ids.indexOf(y.mal_id));
}

/** Recognises the characters in a picture (AnimeTrace). Confident answers only; work titles are
 *  usually Japanese. It knows no episodes, so it only backs up trace.moe. */
export async function searchCharacter(blob) {
  const body = new FormData();
  body.append('file', blob, 'frame.jpg');
  body.append('is_multi', '1');
  const res = await fetch('https://api.animetrace.com/v1/search', { method: 'POST', body });
  if (!res.ok) throw new Error(`AnimeTrace: ${res.status}`);
  return ((await res.json()).data ?? [])
    .filter((d) => !d.not_confident && d.character?.length)
    .map((d) => d.character[0]);
}

/** Recognises an anime from a single frame (trace.moe). Best matches first, one per title. */
export async function searchFrame(blob) {
  const body = new FormData();
  body.append('image', blob);
  const res = await fetch('https://api.trace.moe/search?cutBorders&anilistInfo', { method: 'POST', body });
  if (!res.ok) throw new Error(res.status === 402 || res.status === 429 ? 'Вичерпано ліміт trace.moe, спробуйте пізніше' : `trace.moe: помилка ${res.status}`);
  return (await res.json()).result
    .filter((r) => !r.anilist.isAdult)
    .map((r) => ({ id: r.anilist.id, mal_id: r.anilist.idMal, name: r.anilist.title.english || r.anilist.title.romaji, titles: [r.anilist.title.english, r.anilist.title.romaji], episode: r.episode, at: r.from, similarity: r.similarity, image: r.image }));
}

/** Episodes of the given titles (AniList ids) that air between two moments, earliest first. */
export async function airing(ids, from, to) {
  const out = [];
  for (let page = 1; ids.length && page <= 5; page++) {
    const res = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        query: `query($ids: [Int], $from: Int, $to: Int, $page: Int) { Page(page: $page, perPage: 50) { pageInfo { hasNextPage }
          airingSchedules(mediaId_in: $ids, airingAt_greater: $from, airingAt_lesser: $to, sort: TIME) { mediaId episode airingAt } } }`,
        variables: { ids, from, to, page },
      }),
    });
    if (!res.ok) throw new Error(res.status === 429 ? 'Забагато запитів, зачекайте хвилину' : `AniList: помилка ${res.status}`);
    const data = (await res.json()).data.Page;
    out.push(...data.airingSchedules);
    if (!data.pageInfo.hasNextPage) break;
  }
  return out;
}

/** Parts of a franchise by AniList id, with their relations to each other. */
export async function franchiseNodes(ids) {
  const res = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      query: `query($ids: [Int]) { Page(perPage: 50) { media(id_in: $ids, type: ANIME) {
        id idMal isAdult format status episodes title { romaji english } coverImage { large } startDate { year month day }
        relations { edges { relationType(version: 2) node { id type } } } } } }`,
      variables: { ids },
    }),
  });
  if (!res.ok) throw new Error(res.status === 429 ? 'Забагато запитів, зачекайте хвилину' : `AniList: помилка ${res.status}`);
  return (await res.json()).data.Page.media;
}

/** Titles that AniList users recommend to those who liked this one, best first. */
export async function recommendations(id) {
  const res = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      query: `query($id: Int) { Media(id: $id) { recommendations(sort: RATING_DESC, perPage: 25) { nodes { rating mediaRecommendation {
        id idMal type isAdult averageScore title { romaji english } coverImage { large extraLarge } startDate { year } } } } } }`,
      variables: { id },
    }),
  });
  if (!res.ok) throw new Error(`AniList: помилка ${res.status}`);
  return (await res.json()).data.Media.recommendations.nodes
    .filter((n) => n.rating > 0 && n.mediaRecommendation?.type === 'ANIME' && !n.mediaRecommendation.isAdult)
    .map(({ mediaRecommendation: m }) => ({
      anilist_id: m.id, mal_id: m.idMal, name: m.title.english || m.title.romaji,
      cover: m.coverImage.extraLarge || m.coverImage.large, year: m.startDate.year, rating: m.averageScore,
    }));
}
