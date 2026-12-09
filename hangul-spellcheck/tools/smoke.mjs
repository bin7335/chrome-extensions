// 확장을 로드한 Chromium으로 나이스 유사 페이지(입력칸, iframe 입력칸, 편집기, 일반 본문)를 검사합니다.
// 실행: node tools/smoke.mjs  (Playwright는 ../youtube-classroom/node_modules 것을 빌려 씀)
// SHOT_DIR 환경변수로 스크린샷 저장 폴더 지정 가능.
import { createRequire } from "node:module";
import http from "node:http";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(ROOT, "..", "..", "youtube-classroom", "package.json"));
const { chromium } = require("playwright");
const SHOT_DIR = process.env.SHOT_DIR || os.tmpdir();

const SAMPLE = "친구와  잘 지냄..성실함 .아버지가방에들어가심";
const PAGE = `<!doctype html><meta charset="utf-8"><body style="font:16px sans-serif;padding:20px">
<textarea id="ta" rows="3" cols="60">${SAMPLE}</textarea>
<div id="ce" contenteditable="true" style="border:1px solid #999;margin:10px 0;padding:6px">${SAMPLE}</div>
<p id="pg">${SAMPLE}</p>
<textarea id="ro" readonly rows="2" cols="60">${SAMPLE}</textarea>
<iframe id="fr" src="/frame" style="width:700px;height:500px"></iframe></body>`;
const FRAME = `<!doctype html><meta charset="utf-8"><body style="padding:10px"><textarea id="ta" rows="3" cols="60">${SAMPLE}</textarea></body>`;

const server = http.createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(req.url === "/frame" ? FRAME : PAGE);
}).listen(0);
const BASE = `http://127.0.0.1:${server.address().port}`;

const userDir = fs.mkdtempSync(path.join(os.tmpdir(), "hs-smoke-"));
const ctx = await chromium.launchPersistentContext(userDir, {
  channel: process.env.SMOKE_CHANNEL || "chromium",
  headless: true, locale: "ko-KR", viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${ROOT}`, `--load-extension=${ROOT}`],
});

// LOCAL_ONLY=1: 외부 맞춤법 검사기 접속을 막고 확장 내부 동작(읽기·치환·바이트)만 검사
const LOCAL_ONLY = process.env.LOCAL_ONLY === "1";
if (LOCAL_ONLY) await ctx.route(/nara-speller\.co\.kr|naver\.com/, (r) => r.abort());

const results = [];
const log = (name, ok, detail = "") => { results.push({ name, ok }); console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`); };

// 선택 영역을 만들고 mouseup을 보냅니다. target: 'input' | 'ce' | 'page'
async function selectIn(frame, kind) {
  await frame.evaluate((kind) => {
    if (kind === "input" || kind === "ro") { const t = document.getElementById(kind === "ro" ? "ro" : "ta"); t.focus(); t.setSelectionRange(0, t.value.length); }
    else {
      const node = document.getElementById(kind === "ce" ? "ce" : "pg");
      if (kind === "ce") node.focus();
      const r = document.createRange(); r.selectNodeContents(node);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    }
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, clientX: 60, clientY: 40 }));
  }, kind);
}

async function runCase(frame, kind, label, expectReplace) {
  await selectIn(frame, kind);
  const icon = frame.locator("[data-hangul-spellcheck] .icon");
  await icon.waitFor({ timeout: 5000 });
  log(`${label}: ✓ 아이콘 표시`, true, await icon.textContent());
  await icon.click();
  const panel = frame.locator("[data-hangul-spellcheck] .panel");
  await panel.waitFor({ timeout: 5000 });
  // 외부 검사 결과 대기 (최대 30초)
  await frame.waitForFunction(() => {
    const p = document.querySelector("[data-hangul-spellcheck]")?.shadowRoot?.querySelector(".panel");
    return p && !p.textContent.includes("검사 중…");
  }, null, { timeout: 30000 }).catch(() => {});
  const text = await panel.innerText();
  await panel.screenshot({ path: path.join(SHOT_DIR, `hs-${label}.png`) }).catch(() => {});
  if (kind !== "input" || label === "본문") {
    // 외부 검사기 결과는 첫 케이스에서만 상세 출력
  }
  if (label === "입력칸") console.log("---- 패널 내용 ----\n" + text + "\n-------------------");
  await panel.locator("button", { hasText: "규칙 수정 적용" }).click();
  const status = await panel.locator(".diag").last().innerText();
  const value = await frame.evaluate((kind) => kind === "input" || kind === "ro" ? document.getElementById(kind === "ro" ? "ro" : "ta").value
    : document.getElementById(kind === "ce" ? "ce" : "pg").innerText, kind);
  const replaced = value.startsWith("친구와 잘 지냄. 성실함.");
  log(`${label}: 치환 ${expectReplace ? "성공" : "불가 안내"}`, expectReplace ? replaced : !replaced, `${status} | 값="${value}"`);
  return text;
}

try {
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent("serviceworker", { timeout: 10000 });
  log("확장 로드", true, sw.url());

  const page = await ctx.newPage();
  await page.goto(BASE);
  await page.frameLocator("#fr").locator("#ta").waitFor();

  const panelText = await runCase(page.mainFrame(), "input", "입력칸", true);
  if (!LOCAL_ONLY) {
    log("부산대 호출", /② 부산대[\s\S]*동작함/.test(panelText));
    log("네이버 호출", /③ 네이버[\s\S]*동작함/.test(panelText));
  }
  await page.keyboard.press("Escape");
  await runCase(page.mainFrame(), "ce", "편집기", true);
  await page.keyboard.press("Escape");
  await runCase(page.mainFrame(), "page", "본문", false);
  await page.keyboard.press("Escape");
  await runCase(page.mainFrame(), "ro", "읽기전용칸", false);
  await page.keyboard.press("Escape");
  const frame = page.frames().find((f) => f.url().endsWith("/frame"));
  await runCase(frame, "input", "iframe입력칸", true);
} catch (e) {
  log("실행 오류", false, String(e).split("\n")[0]);
} finally {
  await ctx.close();
  server.close();
  const fail = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - fail}/${results.length} 통과 · 스크린샷: ${SHOT_DIR}`);
  process.exitCode = fail ? 1 : 0;
}
