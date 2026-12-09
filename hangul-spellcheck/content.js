// 드래그 → ✓ 아이콘 → 클릭 시 검사 패널. 시제품이라 진단 정보(프레임, 요소 종류, 치환 성공 여부)를 함께 보여 줍니다.
(() => {
  if (window.__hsLoaded) return;
  window.__hsLoaded = true;

  let sel = null; // { kind: 'input'|'ce'|'page', el, start, end, range, text }
  let host = null, root = null, icon = null, panel = null;
  let lastXY = { x: 0, y: 0 };

  const CSS = `
    :host { all: initial; }
    .icon { position: fixed; z-index: 2147483647; background: #2563eb; color: #fff; font: 600 12px/1 sans-serif;
      padding: 5px 7px; border-radius: 12px; cursor: pointer; box-shadow: 0 2px 6px rgba(0,0,0,.3); user-select: none; }
    .icon.warn { background: #ea580c; }
    .panel { position: fixed; z-index: 2147483647; width: 380px; max-height: 60vh; overflow: auto; background: #fff; color: #111;
      font: 13px/1.5 "Malgun Gothic", sans-serif; border: 1px solid #ccc; border-radius: 8px; box-shadow: 0 6px 20px rgba(0,0,0,.25); padding: 10px 12px; }
    h4 { margin: 10px 0 4px; font-size: 13px; }
    .diag { font-size: 11px; color: #555; background: #f4f4f5; padding: 6px; border-radius: 4px; white-space: pre-wrap; }
    ul { margin: 0; padding-left: 18px; }
    li { margin: 2px 0; }
    del { color: #b91c1c; } ins { color: #15803d; text-decoration: none; font-weight: 600; }
    .help { color: #666; font-size: 11px; }
    .ok { color: #15803d; } .err { color: #b91c1c; }
    button { font: 12px sans-serif; margin: 6px 4px 0 0; padding: 4px 8px; border: 1px solid #999; border-radius: 4px; background: #fafafa; cursor: pointer; }
    .pre { white-space: pre-wrap; background: #f0fdf4; padding: 6px; border-radius: 4px; }
  `;

  function ensureHost() {
    if (host && host.isConnected) return;
    host = document.createElement("div");
    host.setAttribute("data-hangul-spellcheck", "");
    root = host.attachShadow({ mode: "open" });
    const st = document.createElement("style");
    st.textContent = CSS;
    root.appendChild(st);
    document.documentElement.appendChild(host);
  }

  function el(tag, props = {}, ...kids) {
    const e = document.createElement(tag);
    Object.assign(e, props);
    for (const k of kids) e.append(k);
    return e;
  }

  function captureSelection() {
    const a = document.activeElement;
    if (a && (a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && /^(text|search|)$/i.test(a.type || ""))) &&
        a.selectionStart !== a.selectionEnd) {
      const text = a.value.slice(a.selectionStart, a.selectionEnd);
      // 읽기 전용·비활성 칸은 고치면 안 되므로 일반 본문처럼 표시만 합니다.
      if (a.readOnly || a.disabled) return { kind: "page", el: a, text, readonly: true };
      return { kind: "input", el: a, start: a.selectionStart, end: a.selectionEnd, text: a.value.slice(a.selectionStart, a.selectionEnd) };
    }
    const s = window.getSelection();
    if (!s || s.isCollapsed || !s.rangeCount) return null;
    const text = s.toString();
    const node = s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement);
    if (node && node.isContentEditable) {
      let edit = node;
      while (edit.parentElement && edit.parentElement.isContentEditable) edit = edit.parentElement;
      return { kind: "ce", el: edit, range: s.getRangeAt(0).cloneRange(), text };
    }
    return { kind: "page", text };
  }

  function hideAll() {
    icon?.remove(); icon = null;
    panel?.remove(); panel = null;
  }

  function showIcon(x, y) {
    ensureHost();
    icon?.remove();
    const n = HSRules.check(sel.text).length;
    icon = el("div", { className: "icon" + (n ? " warn" : ""), textContent: n ? `✓ ${n}` : "✓", title: "맞춤법 검사 (Alt+Shift+K)" });
    icon.style.left = Math.min(x + 8, innerWidth - 50) + "px";
    icon.style.top = Math.min(y + 12, innerHeight - 30) + "px";
    icon.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); });
    icon.addEventListener("click", (e) => { e.stopPropagation(); openPanel(); });
    root.appendChild(icon);
  }

  function replaceSelection(newText) {
    if (!sel) return { ok: false, msg: "선택 정보 없음" };
    if (sel.kind === "page") return { ok: false, msg: sel.readonly ? "읽기 전용 칸이라 고칠 수 없음 → [결과 복사] 사용" : "입력칸이 아님 → [결과 복사] 사용" };
    try {
      if (sel.kind === "input") {
        const t = sel.el;
        t.focus();
        t.setSelectionRange(sel.start, sel.end);
        let how = "execCommand";
        const done = document.execCommand("insertText", false, newText);
        if (!done || t.value.slice(sel.start, sel.start + newText.length) !== newText) {
          how = "setRangeText";
          t.setSelectionRange(sel.start, sel.end);
          t.setRangeText(newText, sel.start, sel.end, "select");
          t.dispatchEvent(new Event("input", { bubbles: true }));
          t.dispatchEvent(new Event("change", { bubbles: true }));
        }
        const ok = t.value.slice(sel.start, sel.start + newText.length) === newText;
        sel.end = sel.start + newText.length; sel.text = newText;
        return { ok, msg: ok ? `치환 성공 (${how})` : "치환 후 값 확인 실패" };
      }
      // contenteditable
      sel.el.focus();
      const s = window.getSelection();
      s.removeAllRanges(); s.addRange(sel.range);
      const done = document.execCommand("insertText", false, newText);
      sel.text = newText;
      return { ok: done, msg: done ? "치환 성공 (contenteditable)" : "execCommand 실패" };
    } catch (e) {
      return { ok: false, msg: "오류: " + e };
    }
  }

  async function copyText(t) {
    try { await navigator.clipboard.writeText(t); return true; }
    catch { return false; }
  }

  // 공백을 ␣로 보여 줘야 "두 칸 → 한 칸" 같은 변경이 눈에 보입니다.
  const vis = (s) => (s === "" ? "(삭제)" : s.replace(/ /g, "␣").replace(/\n/g, "↵"));
  function diffLine(orig, rep, msg) {
    return el("li", {}, el("del", { textContent: orig === "" ? "(빈칸 없음)" : vis(orig) }), " → ",
      el("ins", { textContent: rep === null ? "(표시만)" : rep === " " && orig === "" ? "␣ 추가" : vis(rep) }), " ", el("span", { className: "help", textContent: msg }));
  }

  function openPanel() {
    if (!sel) return;
    ensureHost();
    panel?.remove();
    const text = sel.text;
    const rules = HSRules.check(text);
    const status = el("div", { className: "diag" });
    const setStatus = (m) => { status.textContent = m; };

    const frameInfo = window === window.top ? "최상위 페이지" : "iframe 내부";
    const diag = el("div", { className: "diag", textContent:
      `[진단] ${location.host} · ${frameInfo} · 요소: ${sel.kind}${sel.el ? " <" + sel.el.tagName.toLowerCase() + ">" : ""}\n` +
      `글자 ${text.length}자 · ${HSRules.neisBytes(text, 1)}byte (엔터 1B 기준) / ${HSRules.neisBytes(text, 2)}byte (엔터 2B 기준)` });

    const ruleList = el("ul");
    rules.forEach((r) => ruleList.append(diffLine(r.original, r.replacement, r.msg)));
    if (!rules.length) ruleList.append(el("li", { className: "ok", textContent: "규칙 위반 없음" }));

    const naraBox = el("div", { textContent: "검사 중…" });
    const naverBox = el("div", { textContent: "검사 중…" });

    const btnRules = el("button", { textContent: "규칙 수정 적용" });
    btnRules.onclick = () => setStatus(replaceSelection(HSRules.applyAll(sel.text)).msg);
    const btnClose = el("button", { textContent: "닫기" });
    btnClose.onclick = hideAll;

    panel = el("div", { className: "panel" },
      diag,
      el("h4", { textContent: `① 규칙 검사 (${rules.length}건)` }), ruleList, btnRules,
      el("h4", { textContent: "② 부산대(바른한글)" }), naraBox,
      el("h4", { textContent: "③ 네이버" }), naverBox,
      el("h4", { textContent: "결과" }), status, btnClose);
    panel.style.left = Math.max(4, Math.min(lastXY.x, innerWidth - 390)) + "px";
    panel.style.top = Math.max(4, Math.min(lastXY.y + 20, innerHeight - 200)) + "px";
    panel.addEventListener("mousedown", (e) => { if (e.target.tagName === "BUTTON") e.preventDefault(); e.stopPropagation(); });
    root.appendChild(panel);
    icon?.remove(); icon = null;

    chrome.runtime.sendMessage({ type: "check", text }, (res) => {
      if (chrome.runtime.lastError || !res) {
        naraBox.textContent = naverBox.textContent = "확장 통신 실패: " + (chrome.runtime.lastError?.message || "응답 없음");
        return;
      }
      renderNara(naraBox, res.nara, text, setStatus);
      renderNaver(naverBox, res.naver, setStatus);
    });
  }

  function meta(r) {
    return el("div", { className: "help", textContent: `${r.via || ""} ${r.status ? "HTTP " + r.status : ""} · ${r.ms ?? "?"}ms${r.firstTry ? " · 1차 실패: " + r.firstTry : ""}` });
  }

  function renderNara(box, r, text, setStatus) {
    box.textContent = "";
    if (!r.ok) {
      box.append(el("div", { className: "err", textContent: "실패: " + r.error }), meta(r));
      if (r.snippet) box.append(el("div", { className: "help", textContent: r.snippet }));
      return;
    }
    box.append(el("div", { className: "ok", textContent: `동작함 · ${r.items.length}건` }), meta(r));
    const ul = el("ul");
    r.items.forEach((it) => ul.append(diffLine(it.original, it.replacement, it.help.slice(0, 80))));
    box.append(ul);
    if (r.items.length) {
      const b = el("button", { textContent: "부산대 수정 모두 적용" });
      b.onclick = () => {
        let t = sel.text;
        for (const it of r.items) if (it.replacement) t = t.replace(it.original, it.replacement);
        setStatus(replaceSelection(t).msg);
      };
      box.append(b);
    }
  }

  function renderNaver(box, r, setStatus) {
    box.textContent = "";
    if (!r.ok) { box.append(el("div", { className: "err", textContent: "실패: " + r.error }), meta(r)); return; }
    box.append(el("div", { className: "ok", textContent: `동작함 · ${r.count}건${r.clipped ? " (앞 500자만)" : ""}` }), meta(r),
      el("div", { className: "pre", textContent: r.corrected }));
    const b1 = el("button", { textContent: "네이버 결과로 바꾸기" });
    b1.onclick = () => setStatus(replaceSelection(r.corrected).msg);
    const b2 = el("button", { textContent: "결과 복사" });
    b2.onclick = async () => setStatus((await copyText(r.corrected)) ? "복사됨" : "복사 실패");
    box.append(b1, b2);
  }

  function onSelectEnd(e) {
    if (host && e.composedPath().includes(host)) return;
    setTimeout(() => {
      const s = captureSelection();
      if (!s || s.text.trim().length < 2) { if (!panel) hideAll(); return; }
      sel = s;
      lastXY = { x: e.clientX ?? 100, y: e.clientY ?? 100 };
      showIcon(lastXY.x, lastXY.y);
    }, 10);
  }

  document.addEventListener("mouseup", onSelectEnd, true);
  document.addEventListener("keyup", (e) => { if (e.shiftKey && e.key.startsWith("Arrow")) onSelectEnd(e); }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") hideAll();
    if (e.altKey && e.shiftKey && (e.key === "K" || e.key === "k" || e.code === "KeyK")) {
      const s = captureSelection();
      if (s && s.text.trim()) { sel = s; e.preventDefault(); openPanel(); }
    }
  }, true);
  document.addEventListener("mousedown", (e) => {
    if (host && e.composedPath().includes(host)) return;
    if (panel) hideAll();
  }, true);
})();
