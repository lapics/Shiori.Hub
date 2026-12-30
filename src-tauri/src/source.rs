//! Where the video comes from: dubs and episodes of a title from Kodik by its MyAnimeList id, the
//! stream itself from AniBoom (up to 1080p, through AnimeGO) or Kodik (up to 720p), and how many
//! people watch each dub from Anixart. How the sites answer is known thanks to AnimeParsers (MIT).
use base64::{alphabet, engine::{general_purpose::GeneralPurpose, DecodePaddingMode, GeneralPurposeConfig}, Engine};
use scraper::{ElementRef, Html, Selector};
use serde_json::{json, Map, Value};
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use crate::media;

type Result<T> = std::result::Result<T, String>;

const BROWSER: &str = "Mozilla/5.0 (X11; Linux x86_64; rv:125.0) Gecko/20100101 Firefox/125.0";
const TOKENS: &str = "https://raw.githubusercontent.com/YaNesyTortiK/AnimeParsers/refs/heads/main/kdk_tokns/tokens.json";
const KODIK: &str = "https://kodikplayer.com";
const ANIMEGO: &str = "https://animego.org";
/// Among equally complete dubs the best known studios go first.
const POPULAR: [&str; 8] = ["anilibria", "dreamcast", "anidub", "studioband", "shiza", "jam", "anistar", "animevost"];

// ---------- requests ----------

fn agent() -> ureq::Agent {
    ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(20))).build().into()
}

fn get(url: &str, headers: &[(&str, &str)]) -> Result<String> {
    let mut request = agent().get(url).header("User-Agent", BROWSER);
    for (name, value) in headers {
        request = request.header(*name, *value);
    }
    request.call().map_err(|e| e.to_string())?.body_mut().read_to_string().map_err(|e| e.to_string())
}

fn post_form(url: &str, form: &[(&str, &str)]) -> Result<Value> {
    let mut response = agent().post(url).header("User-Agent", BROWSER)
        .config().http_status_as_error(false).build() // refusals carry their reason in the body
        .send_form(form.iter().copied()).map_err(|e| e.to_string())?;
    let status = response.status();
    let text = response.body_mut().read_to_string().map_err(|e| e.to_string())?;
    serde_json::from_str(&text).map_err(|_| format!("сервер відповів {status}"))
}

/// Base64 with or without the padding.
fn decode64(text: &str) -> Option<String> {
    const LOOSE: GeneralPurpose = GeneralPurpose::new(&alphabet::STANDARD,
        GeneralPurposeConfig::new().with_decode_padding_mode(DecodePaddingMode::Indifferent).with_decode_allow_trailing_bits(true));
    String::from_utf8(LOOSE.decode(text).ok()?).ok()
}

fn between<'a>(text: &'a str, start: &str, end: &str) -> Option<&'a str> {
    let rest = &text[text.find(start)? + start.len()..];
    Some(&rest[..rest.find(end)?])
}

fn select(css: &str) -> Selector {
    Selector::parse(css).expect("a valid selector")
}

fn text_of(e: ElementRef) -> String {
    e.text().collect::<String>().trim().to_string()
}

/// Names are compared without case, punctuation and spaces.
fn plain(text: &str) -> String {
    text.to_lowercase().replace(".tv", "").replace('ё', "е").chars().filter(|c| c.is_alphanumeric()).collect()
}

fn without_brackets(text: &str) -> String {
    let mut out = String::new();
    let mut rest = text;
    while let Some(open) = rest.find('[') {
        let Some(close) = rest[open..].find(']') else { break };
        out.push_str(&rest[..open]);
        rest = &rest[open + close + 1..];
    }
    out + rest
}

// ---------- dubs and episodes ----------

struct Dub {
    id: String,
    label: String,
    kind: String,
    links: BTreeMap<u32, String>,
}

struct Title {
    at: Instant,
    dubs: Vec<Dub>,
    orig: String,
    year: Option<i64>,
    names: HashSet<String>,
}

static TOKEN: Mutex<Option<String>> = Mutex::new(None);
static TITLES: Mutex<Option<HashMap<u64, Arc<Title>>>> = Mutex::new(None);

fn tokens() -> Result<Vec<String>> {
    let list: Value = serde_json::from_str(&get(TOKENS, &[])?).map_err(|e| e.to_string())?;
    let decode = |t: &str| -> Option<String> {
        let half = t.len() / 2;
        let part = |s: &str| decode64(&s.chars().rev().collect::<String>());
        Some(part(t.get(half..)?)? + &part(t.get(..half)?)?)
    };
    let found: Vec<String> = ["stable", "unstable", "legacy"].iter()
        .flat_map(|kind| list[kind].as_array().cloned().unwrap_or_default())
        .filter_map(|t| decode(t["tokn"].as_str()?)).collect();
    if found.is_empty() { Err("немає ключа до Kodik".into()) } else { Ok(found) }
}

/// Every Kodik release of one title, looked up by MyAnimeList id, so no name matching.
fn kodik_search(mal_id: u64) -> Result<Vec<Value>> {
    let ask = |token: &str| post_form("https://kodik-api.com/search",
        &[("token", token), ("shikimori_id", &mal_id.to_string()), ("with_episodes", "true"), ("limit", "100")]);
    let mut remembered = TOKEN.lock().map_err(|e| e.to_string())?;
    let mut last = String::new();
    // The public token rotates: when ours is refused, take a fresh list.
    let known = remembered.take();
    for fresh in [false, true] {
        for token in if fresh { tokens()? } else { known.clone().into_iter().collect() } {
            let answer = ask(&token)?;
            if let Some(error) = answer["error"].as_str() {
                last = error.to_string();
                continue;
            }
            *remembered = Some(token);
            let results = answer["results"].as_array().cloned().unwrap_or_default();
            return if results.is_empty() { Err("цього тайтлу немає в Kodik".into()) } else { Ok(results) };
        }
    }
    Err(format!("Kodik: {last}"))
}

fn load(mal_id: u64) -> Result<Arc<Title>> {
    // Held while loading: the page and the player often ask for the same title at once.
    let mut guard = TITLES.lock().unwrap_or_else(|e| e.into_inner());
    let cache = guard.get_or_insert_with(HashMap::new);
    if let Some(hit) = cache.get(&mal_id).filter(|t| t.at.elapsed() < Duration::from_secs(600)) {
        return Ok(hit.clone());
    }
    let title = Arc::new(collect(&kodik_search(mal_id)?));
    cache.insert(mal_id, title.clone());
    Ok(title)
}

fn collect(results: &[Value]) -> Title {
    let mut title = Title { at: Instant::now(), dubs: vec![], orig: String::new(), year: None, names: HashSet::new() };
    for r in results {
        let tr = &r["translation"];
        let id = tr["id"].as_i64().map(|n| n.to_string()).unwrap_or_else(|| tr["id"].as_str().unwrap_or("").to_string());
        let at = title.dubs.iter().position(|d| d.id == id).unwrap_or_else(|| {
            title.dubs.push(Dub { id, label: tr["title"].as_str().unwrap_or("").into(), kind: tr["type"].as_str().unwrap_or("").into(), links: BTreeMap::new() });
            title.dubs.len() - 1
        });
        let links = &mut title.dubs[at].links;
        match r["seasons"].as_object().filter(|s| !s.is_empty()) {
            Some(seasons) => for (season, data) in seasons {
                if season == "0" && seasons.len() > 1 {
                    continue; // specials
                }
                for (num, link) in data["episodes"].as_object().into_iter().flatten() {
                    if let (Ok(num @ 1..), Some(link)) = (num.parse::<u32>(), link.as_str()) {
                        links.insert(num, link.into());
                    }
                }
            },
            None => if let Some(link) = r["link"].as_str() {
                links.insert(1, link.into()); // a film
            },
        }
        title.orig = r["title_orig"].as_str().unwrap_or("").into();
        title.year = r["year"].as_i64();
        title.names = std::iter::once(r["title"].as_str().unwrap_or("")).chain(r["other_title"].as_str().unwrap_or("").split(" / "))
            .map(|n| plain(&without_brackets(n))).filter(|n| !n.is_empty()).collect();
    }
    title.dubs.retain(|d| !d.links.is_empty());
    title.dubs.sort_by_cached_key(|d| {
        let name = plain(&d.label);
        let rank = POPULAR.iter().position(|p| name.contains(p)).unwrap_or(POPULAR.len());
        (d.kind != "voice", usize::MAX - d.links.len(), rank, d.label.to_lowercase())
    });
    title
}

pub fn sources(mal_id: u64) -> Result<Value> {
    Ok(load(mal_id)?.dubs.iter()
        .map(|d| json!({ "id": d.id, "label": d.label, "type": d.kind, "episodes": d.links.keys().collect::<Vec<_>>() }))
        .collect())
}

// ---------- the stream ----------

pub fn resolve(mal_id: u64, dub_id: &str, episode: u32) -> Result<Value> {
    let title = load(mal_id)?;
    let dub = title.dubs.iter().find(|d| d.id == dub_id).ok_or("цієї серії немає в обраній озвучці")?;
    let link = dub.links.get(&episode).ok_or("цієї серії немає в обраній озвучці")?;
    // Both are asked at once, so that a title AniBoom lacks does not wait for its answer first.
    let (better, usual) = std::thread::scope(|s| {
        let kodik = s.spawn(|| kodik_stream(link));
        let better = aniboom_stream(&title, &dub.label, episode);
        (better, kodik.join().unwrap_or_else(|_| Err("kodik".into())))
    });
    if let Ok(stream) = better {
        return Ok(stream);
    }
    usual.map_err(|_| "немає відтворюваного потоку для цієї озвучки".into())
}

fn stream(url: &str, player: &str) -> Value {
    let path = url.split(['?', '#']).next().unwrap_or(url).to_lowercase();
    let kind = [("m3u8", "hls"), ("mpd", "dash"), ("mp4", "mp4")].iter().find(|(ext, _)| path.ends_with(&format!(".{ext}"))).map_or("unknown", |k| k.1);
    json!({ "url": media::proxied(url), "kind": kind, "player": player })
}

/// Letters of the link are shifted by a number that changes from time to time, then it is base64.
fn unshift(text: &str) -> Option<String> {
    (0..26u8).find_map(|by| {
        let shifted: String = text.chars().map(|c| match c {
            'a'..='z' => ((c as u8 - b'a' + by) % 26 + b'a') as char,
            'A'..='Z' => ((c as u8 - b'A' + by) % 26 + b'A') as char,
            _ => c,
        }).collect();
        decode64(&shifted).filter(|url| url.contains("mp4:hls:manifest"))
    })
}

fn kodik_stream(link: &str) -> Result<Value> {
    let absolute = |url: &str| if url.starts_with("//") { format!("https:{url}") } else { url.to_string() };
    let page = get(&absolute(link), &[])?;
    let changed = || "сторінка Kodik змінилася".to_string();
    let params: Value = serde_json::from_str(between(&page, "urlParams = '", "';").ok_or_else(changed)?).map_err(|e| e.to_string())?;
    let field = |name: &str| between(&page, &format!(".{name} = '"), "'").ok_or_else(changed);
    let (kind, hash, id) = (field("type")?, field("hash")?, field("id")?);
    let script = {
        let html = Html::parse_document(&page);
        let src = html.select(&select("script")).nth(1).and_then(|s| s.attr("src")).ok_or_else(changed)?;
        get(&format!("{KODIK}{src}"), &[])?
    };
    // The address to ask is base64 inside the player's own request.
    let start = script.find("$.ajax").ok_or_else(changed)? + 30;
    let end = script.find("cache:!1").ok_or_else(changed)?.saturating_sub(3);
    let address = script.get(start..end).and_then(decode64).ok_or_else(changed)?;
    let p = |name: &str| params[name].as_str().map(String::from).unwrap_or_else(|| params[name].to_string());
    let (d, d_sign, pd, pd_sign, ref_sign) = (p("d"), p("d_sign"), p("pd"), p("pd_sign"), p("ref_sign"));
    let answer = post_form(&format!("{KODIK}{address}"), &[
        ("hash", hash), ("id", id), ("type", kind), ("d", &d), ("d_sign", &d_sign), ("pd", &pd), ("pd_sign", &pd_sign),
        ("ref", ""), ("ref_sign", &ref_sign), ("bad_user", "true"), ("cdn_is_working", "true")])?;
    let src = answer["links"]["360"][0]["src"].as_str().ok_or_else(changed)?;
    let url = if src.contains("mp4:hls:manifest") { src.to_string() } else { unshift(src).ok_or_else(changed)? };
    let url = absolute(&url);
    let top = answer["links"].as_object().into_iter().flatten().filter_map(|(q, _)| q.parse::<u32>().ok()).max().unwrap_or(360);
    let base = url.rsplit_once('/').ok_or_else(changed)?.0;

    // Each quality is its own playlist; a master playlist lets the player switch.
    // Some old uploads are listed but their files are gone: offer only what answers.
    let alive: Vec<String> = std::thread::scope(|s| {
        [(360, 640, 800_000), (480, 854, 1_400_000), (720, 1280, 2_800_000)].into_iter().filter(|(q, ..)| *q <= top)
            .map(|(q, width, rate)| s.spawn(move || {
                let variant = format!("{base}/{q}.mp4:hls:manifest.m3u8");
                get(&variant, &[]).ok().filter(|text| text.contains("#EXTINF"))
                    .map(|_| format!("#EXT-X-STREAM-INF:BANDWIDTH={rate},RESOLUTION={width}x{q}\n{}", media::proxied(&variant)))
            })).collect::<Vec<_>>().into_iter().filter_map(|t| t.join().ok().flatten()).collect()
    });
    if alive.is_empty() {
        return Err("у джерелі немає файлів цієї серії".into());
    }
    Ok(json!({ "url": media::playlist(format!("#EXTM3U\n{}", alive.join("\n"))), "kind": "hls", "player": "Kodik" }))
}

const FROM_ANIMEGO: [(&str, &str); 3] = [("X-Requested-With", "XMLHttpRequest"), ("Referer", "https://animego.org/"), ("Accept-Language", "ru-RU,ru;q=0.9")];

fn animego_player(path: &str) -> Result<Html> {
    let answer: Value = serde_json::from_str(&get(&format!("{ANIMEGO}/player/{path}"), &FROM_ANIMEGO)?).map_err(|e| e.to_string())?;
    Ok(Html::parse_fragment(answer["data"]["content"].as_str().ok_or("AnimeGO не дав плеєра")?))
}

/// AniBoom goes up to 1080p where Kodik stops at 720p. Used only on an exact title and year match.
fn aniboom_stream(title: &Title, label: &str, episode: u32) -> Result<Value> {
    if episode > 100 || title.orig.is_empty() {
        return Err("AnimeGO не показує стільки серій".into());
    }
    let query: String = title.orig.bytes().map(|b| format!("%{b:02X}")).collect();
    let id = {
        let page = Html::parse_document(&get(&format!("{ANIMEGO}/search/anime?q={query}"), &[])?);
        let (name, extra) = (select("div.ani-grid__item-title a"), select("span.ani-grid__item-genres__link"));
        page.select(&select("div.ani-grid__item")).find_map(|item| {
            let link = item.select(&name).next()?;
            let year = item.select(&extra).filter_map(|e| text_of(e).parse::<i64>().ok()).last();
            (title.names.contains(&plain(&text_of(link))) && year.is_some() && year == title.year)
                .then(|| link.attr("href").and_then(|h| h.trim_end_matches('/').rsplit_once('-')).map(|(_, id)| id.to_string())).flatten()
        }).filter(|id| id.chars().all(|c| c.is_ascii_digit())).ok_or("немає на AnimeGO")?
    };
    let embed = {
        let mut player = animego_player(&id)?;
        if episode != 1 {
            let of = player.select(&select("[data-episode][data-episode-number]"))
                .find(|e| e.attr("data-episode-number").and_then(|n| n.trim().parse().ok()) == Some(episode))
                .and_then(|e| e.attr("data-episode")).ok_or("немає серії на AnimeGO")?.to_string();
            player = animego_player(&format!("videos/{of}"))?;
        }
        let found = player.select(&select("#provider button")).find(|b| {
            b.attr("data-provider-title") == Some("AniBoom")
                && b.attr("data-translation-title").is_some_and(|t| plain(&t.replace(" (ошибка)", "")) == plain(label))
        }).and_then(|b| b.attr("data-player")).ok_or("немає озвучки на AniBoom")?;
        format!("https:{found}")
    };
    let page = get(&embed, &FROM_ANIMEGO[1..])?;
    let mut params: Value = Html::parse_document(&page).select(&select("video#video")).next()
        .and_then(|v| v.attr("data-parameters")).and_then(|p| serde_json::from_str(p).ok()).ok_or("сторінка AniBoom змінилася")?;
    // The links used to be on the page itself; now the player asks for them separately.
    if let Some(endpoint) = params["sourceEndpoint"].as_str() {
        params = agent().post(endpoint).header("User-Agent", BROWSER).header("Referer", &embed).header("Accept", "application/json")
            .send_empty().map_err(|e| e.to_string())?.body_mut().read_json().map_err(|e| e.to_string())?;
    }
    let src = |kind: &str| -> Option<String> {
        let link = match params[kind].as_str() {
            Some(text) => serde_json::from_str(text).ok()?,
            None => params[kind].clone(),
        };
        link["src"].as_str().map(String::from)
    };
    if let Some(url) = src("dash") {
        get(&url, &media::REFERER)?; // listed is not yet alive
        return Ok(stream(&url, "AniBoom"));
    }
    Ok(stream(&src("hls").ok_or("AniBoom без відео")?, "AniBoom"))
}

// ---------- popularity ----------

fn anixart(path: &str, body: Option<Value>) -> Result<Value> {
    let url = format!("https://api.anixart.tv/{path}");
    let headers = |name: &str| if name == "User-Agent" { "Shiori.Hub" } else { "application/json" };
    let mut response = match body {
        Some(body) => agent().post(&url).header("User-Agent", headers("User-Agent")).header("Accept", headers("Accept")).send_json(body),
        None => agent().get(&url).header("User-Agent", headers("User-Agent")).header("Accept", headers("Accept")).call(),
    }.map_err(|e| e.to_string())?;
    response.body_mut().read_json().map_err(|e| e.to_string())
}

/// {dub id: views in Anixart}, for the dubs we offer. Empty unless the title matches by name and year.
pub fn popularity(mal_id: u64) -> Result<Value> {
    let title = load(mal_id)?;
    let mut out = Map::new();
    if title.orig.is_empty() {
        return Ok(Value::Object(out));
    }
    let found = anixart("search/releases/0", Some(json!({ "query": title.orig, "searchBy": 0 })))?;
    let known = |name: &Value| {
        let name = plain(name.as_str().unwrap_or(""));
        !name.is_empty() && (title.names.contains(&name) || name == plain(&title.orig))
    };
    let same_year = |year: &Value| {
        let year = year.as_i64().or_else(|| year.as_str()?.trim().parse().ok());
        year.is_some() && year == title.year
    };
    let hit = found["content"].as_array().into_iter().flatten()
        .find(|c| same_year(&c["year"]) && ["title_ru", "title_original", "title_alt"].iter().any(|k| known(&c[k])));
    let Some(id) = hit.and_then(|c| c["id"].as_i64()) else { return Ok(Value::Object(out)) };
    let mut types: Vec<(String, bool, i64)> = anixart(&format!("episode/{id}"), None)?["types"].as_array().into_iter().flatten()
        .map(|t| (plain(t["name"].as_str().unwrap_or("")), t["is_sub"].as_bool().unwrap_or(false), t["view_count"].as_i64().unwrap_or(0))).collect();
    // Exact names first, so that "AniDUB" does not take the views of "AniDUB Online".
    for exact in [true, false] {
        for dub in &title.dubs {
            let label = plain(&dub.label);
            let same = |name: &str| if exact { name == label } else {
                name.chars().count().min(label.chars().count()) >= 6 && (name.contains(&label) || label.contains(name))
            };
            if out.contains_key(&dub.id) {
                continue;
            }
            if let Some(at) = types.iter().position(|(name, sub, _)| *sub == (dub.kind != "voice") && same(name)) {
                out.insert(dub.id.clone(), json!(types.remove(at).2));
            }
        }
    }
    Ok(Value::Object(out))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_and_links() {
        assert_eq!(plain("AniLibria.TV"), "anilibria");
        assert_eq!(plain(&without_brackets("Ещё одна [ТВ-1] — история")), "ещеоднаистория".replace('ё', "е"));
        // "https://x/720.mp4:hls:manifest.m3u8" in base64, letters moved back by 3.
        let shifted: String = "aHR0cHM6Ly94LzcyMC5tcDQ6aGxzOm1hbmlmZXN0Lm0zdTg".chars().map(|c| match c {
            'a'..='z' => ((c as u8 - b'a' + 23) % 26 + b'a') as char,
            'A'..='Z' => ((c as u8 - b'A' + 23) % 26 + b'A') as char,
            _ => c,
        }).collect();
        assert_eq!(unshift(&shifted).as_deref(), Some("https://x/720.mp4:hls:manifest.m3u8"));
    }

    /// Network. Prints what each title gives: `TITLES=23273:1,1735:58 cargo test dump -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn dump() {
        let list = std::env::var("TITLES").unwrap();
        std::thread::scope(|s| for item in list.split(',') {
            s.spawn(move || {
                let (mal, episode) = item.split_once(':').unwrap();
                let (mal, episode): (u64, u32) = (mal.parse().unwrap(), episode.parse().unwrap());
                let sources = sources(mal);
                let dub = sources.as_ref().ok().and_then(|v| v.as_array()?.iter().find(|d| d["episodes"].as_array().unwrap().contains(&json!(episode))).cloned());
                let started = Instant::now();
                let stream = dub.as_ref().map(|d| resolve(mal, d["id"].as_str().unwrap(), episode));
                let seconds = started.elapsed().as_secs_f32();
                let first = stream.as_ref().and_then(|s| s.as_ref().ok()).map(|s| media::probe(s["url"].as_str().unwrap()));
                println!("DUMP {}", json!({ "mal": mal, "sources": sources, "popularity": popularity(mal), "stream": stream, "seconds": seconds, "probe": first }));
            });
        });
    }
}
