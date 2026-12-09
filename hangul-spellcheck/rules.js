// 로컬 규칙 엔진: 외부 전송 없이 즉시 검사. content script와 Node 테스트에서 함께 사용합니다.
(function (g) {
  const RULES = [
    {
      id: "double-space",
      msg: "띄어쓰기 두 번 이상",
      re: / {2,}/g,
      fix: () => " ",
    },
    {
      id: "dup-punct",
      msg: "기호 중복",
      re: /\.{2,}|,{2,}|!{2,}|\?{2,}/g,
      skip: (m) => m === "...",
      fix: (m) => m[0],
    },
    {
      id: "space-before-punct",
      msg: "문장부호 앞 공백",
      re: /(?<=\S) +(?=[.,!?])/g,
      fix: () => "",
    },
    {
      id: "no-space-after-punct",
      msg: "문장부호 뒤 띄어쓰기 누락",
      re: /(?<=[가-힣)] *[.,!?]+)(?=[가-힣A-Za-z(])/g,
      fix: () => " ",
    },
    {
      id: "edge-space",
      msg: "줄 앞뒤 공백",
      re: /^[ \t]+|[ \t]+$/gm,
      fix: () => "",
    },
  ];

  const PAIRS = { "(": ")", "[": "]", "{": "}", "「": "」", "『": "』", "“": "”", "‘": "’" };
  const CLOSERS = Object.fromEntries(Object.entries(PAIRS).map(([o, c]) => [c, o]));

  function bracketIssues(text) {
    const issues = [];
    const stack = [];
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (PAIRS[ch]) stack.push({ ch, i });
      else if (CLOSERS[ch]) {
        if (stack.length && stack[stack.length - 1].ch === CLOSERS[ch]) stack.pop();
        else issues.push({ rule: "bracket", msg: `짝 없는 닫는 기호 ${ch}`, start: i, end: i + 1, original: ch, replacement: null });
      }
    }
    for (const s of stack) issues.push({ rule: "bracket", msg: `짝 없는 여는 기호 ${s.ch}`, start: s.i, end: s.i + 1, original: s.ch, replacement: null });
    const dq = (text.match(/"/g) || []).length;
    if (dq % 2) issues.push({ rule: "bracket", msg: '큰따옴표(") 개수가 홀수', start: text.lastIndexOf('"'), end: text.lastIndexOf('"') + 1, original: '"', replacement: null });
    return issues;
  }

  function check(text) {
    const issues = [];
    for (const r of RULES) {
      for (const m of text.matchAll(r.re)) {
        if (r.skip && r.skip(m[0])) continue;
        issues.push({ rule: r.id, msg: r.msg, start: m.index, end: m.index + m[0].length, original: m[0], replacement: r.fix(m[0]) });
      }
    }
    issues.push(...bracketIssues(text));
    return issues.sort((a, b) => a.start - b.start);
  }

  function applyAll(text) {
    let out = text;
    for (const r of RULES) out = out.replace(r.re, (m) => (r.skip && r.skip(m) ? m : r.fix(m)));
    return out;
  }

  // 나이스 바이트 계산 (2026 초등 기재요령 p.150): 한글 3byte, 영문·숫자 1byte, 엔터 1byte.
  // 공백·특수문자는 명시 없음 → ASCII 1byte, 그 외 3byte로 추정. 실제 나이스와 대조 필요.
  function neisBytes(text, nl = 1) {
    let n = 0;
    const t = text.replace(/\r\n/g, "\n");
    for (const ch of t) {
      if (ch === "\n") n += nl;
      else n += ch.charCodeAt(0) < 128 ? 1 : 3;
    }
    return n;
  }

  // 검사기 응답의 HTML 엔티티 해독. &amp;apos; 처럼 이중 인코딩된 경우가 있어 변화가 없을 때까지 반복합니다.
  const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  function decodeEntities(s) {
    let prev, out = String(s || "");
    for (let i = 0; i < 3 && out !== prev; i++) {
      prev = out;
      out = out.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
        if (e[0] === "#") return String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : +e.slice(1));
        return NAMED[e.toLowerCase()] ?? m;
      });
    }
    return out;
  }

  function stripTags(s) {
    return decodeEntities(String(s || "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""));
  }

  g.HSRules = { check, applyAll, neisBytes, decodeEntities, stripTags };
})(typeof globalThis !== "undefined" ? globalThis : this);
