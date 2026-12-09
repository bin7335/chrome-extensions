// 외부 맞춤법 검사기 호출. 부산대(바른한글) 우선, 실패 시 네이버.
// 둘 다 비공식 경로라 응답 형식이 바뀌면 깨질 수 있어 방어적으로 파싱합니다.

const NARA_URL = "https://nara-speller.co.kr/old_speller/results";
const NARA_RULE_ID = 1;

importScripts("rules.js");
const { stripTags, decodeEntities } = self.HSRules;

// HTML 안의 `data = [ ... ]` 배열을 괄호 균형으로 잘라냅니다.
function extractDataArray(html) {
  const m = /data\s*=\s*\[/.exec(html);
  if (!m) return null;
  let i = m.index + m[0].length - 1, depth = 0, inStr = null;
  const start = i;
  for (; i < html.length; i++) {
    const c = html[i];
    if (inStr) {
      if (c === "\\") i++;
      else if (c === inStr) inStr = null;
    } else if (c === '"' || c === "'") inStr = c;
    else if (c === "[") depth++;
    else if (c === "]" && --depth === 0) return html.slice(start, i + 1);
  }
  return null;
}

async function setNaraHeaders(on) {
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [NARA_RULE_ID],
    addRules: on ? [{
      id: NARA_RULE_ID, priority: 1,
      action: { type: "modifyHeaders", requestHeaders: [
        { header: "origin", operation: "set", value: "https://nara-speller.co.kr" },
        { header: "referer", operation: "set", value: "https://nara-speller.co.kr/old_speller/" },
      ] },
      condition: { requestDomains: ["nara-speller.co.kr"], resourceTypes: ["xmlhttprequest"] },
    }] : [],
  });
}

async function naraOnce(text) {
  // 부산대 서버는 줄바꿈을 \r\n으로 받아야 줄을 구분합니다(\n만 보내면 앞뒤 줄이 붙음).
  const body = new URLSearchParams({ text1: text.replace(/\r?\n/g, "\r\n") });
  const r = await fetch(NARA_URL, { method: "POST", body });
  const html = await r.text();
  if (!r.ok) return { ok: false, status: r.status, error: `HTTP ${r.status}`, snippet: stripTags(html).slice(0, 200) };
  const raw = extractDataArray(html);
  if (!raw) {
    const noErr = /오류를 찾지 못했|맞춤법과 문법 오류를 찾지/.test(html);
    return noErr ? { ok: true, status: r.status, items: [] }
      : { ok: false, status: r.status, error: "응답에서 data 배열을 못 찾음", snippet: stripTags(html).slice(0, 300) };
  }
  const data = JSON.parse(raw);
  const items = data.flatMap((d) => d.errInfo || []).map((e) => ({
    original: decodeEntities(e.orgStr).replace(/\r\n/g, "\n"),
    replacement: decodeEntities(String(e.candWord || "").split("|")[0]),
    candidates: decodeEntities(e.candWord || "").split("|").filter(Boolean),
    help: stripTags(e.help),
  }))
    // 원문에 그대로 없는 지적(줄이 붙어 생긴 오탐 등)은 버립니다.
    .filter((it) => it.original && text.includes(it.original));
  return { ok: true, status: r.status, items };
}

async function checkNara(text) {
  const t0 = Date.now();
  try {
    await setNaraHeaders(false);
    let res = await naraOnce(text);
    res.via = "기본 요청";
    if (!res.ok) {
      await setNaraHeaders(true);
      const res2 = await naraOnce(text);
      res2.via = "헤더 보정 요청";
      res2.firstTry = res.error;
      res = res2;
    }
    res.ms = Date.now() - t0;
    return res;
  } catch (e) {
    return { ok: false, error: String(e), ms: Date.now() - t0 };
  }
}

let naverKey = null;
async function fetchNaverKey() {
  const r = await fetch("https://search.naver.com/search.naver?where=nexearch&sm=top_hty&fbm=0&ie=utf8&query=" + encodeURIComponent("맞춤법검사기"));
  const html = await r.text();
  const m = /passportKey=([0-9a-zA-Z]+)/.exec(html) || /"passportKey"\s*:\s*"([^"]+)"/.exec(html);
  naverKey = m ? m[1] : null;
  return naverKey;
}

async function naverOnce(text) {
  const url = "https://m.search.naver.com/p/csearch/ocontent/util/SpellerProxy?passportKey=" + naverKey +
    "&color_blindness=0&where=nexearch&_callback=cb&q=" + encodeURIComponent(text);
  const r = await fetch(url);
  const body = await r.text();
  const json = JSON.parse(body.replace(/^[^(]*\(/, "").replace(/\);?\s*$/, ""));
  return { status: r.status, msg: json.message || {} };
}

async function checkNaver(text) {
  const t0 = Date.now();
  try {
    const clipped = text.length > 500;
    if (!naverKey && !(await fetchNaverKey())) return { ok: false, error: "passportKey를 못 찾음", ms: Date.now() - t0 };
    let { status, msg } = await naverOnce(text.slice(0, 500));
    if (msg.error) { await fetchNaverKey(); ({ status, msg } = await naverOnce(text.slice(0, 500))); }
    if (msg.error || !msg.result) return { ok: false, status, error: msg.error || "result 없음", ms: Date.now() - t0 };
    return {
      ok: true, status, clipped, ms: Date.now() - t0,
      count: msg.result.errata_count,
      corrected: stripTags(msg.result.notag_html),
    };
  } catch (e) {
    return { ok: false, error: String(e), ms: Date.now() - t0 };
  }
}

chrome.runtime.onMessage.addListener((req, _sender, send) => {
  if (req.type !== "check") return;
  // 시제품: 두 검사기를 모두 호출해 각각 동작 여부를 확인합니다.
  Promise.all([checkNara(req.text), checkNaver(req.text)]).then(([nara, naver]) => send({ nara, naver }));
  return true;
});
