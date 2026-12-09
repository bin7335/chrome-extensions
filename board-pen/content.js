// 칠판펜: 웹페이지 위 판서 오버레이. 다시 주입되면(아이콘 재클릭) 꺼집니다.
(() => {
  if (window.__boardPen) { window.__boardPen.destroy(); return; }

  const COLORS = ["#e53935", "#1e63d6", "#111111", "#16a34a", "#f5c400", "#ffffff"];
  const SIZES = [4, 8, 16];
  const BOARDS = [
    { key: "none", label: "웹", bg: "transparent" },
    { key: "white", label: "흰판", bg: "#ffffff" },
    { key: "green", label: "녹판", bg: "#1f4d3a" },
    { key: "black", label: "검판", bg: "#141414" },
  ];

  const state = {
    tool: "pen",          // pen | hl | eraser | mouse
    color: COLORS[0],
    size: SIZES[1],
    board: 0,
    strokes: [],          // 확정된 획 (문서 좌표)
    blurs: [],            // 블러 상자 {x,y,w,h,auto} (문서 좌표)
    undo: [],             // {type:'add'|'remove', strokes:[...]}
    active: new Map(),    // pointerId → 그리는 중인 획
  };

  // ---------- DOM ----------
  const host = document.createElement("div");
  host.setAttribute("data-board-pen", "");
  host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `
<style>
  * { box-sizing: border-box; font-family: "Pretendard","Malgun Gothic",system-ui,sans-serif; }
  .layer { position: fixed; inset: 0; width: 100vw; height: 100vh; touch-action: none; }
  #bg { pointer-events: none; transition: background .15s; }
  #main, #live { pointer-events: none; }
  #blurs { position: fixed; left: 0; top: 0; width: 0; height: 0; pointer-events: none; }
  #blurs.off { display: none; }
  .bl { position: absolute; border-radius: 6px; background: rgba(180,180,190,.35);
    -webkit-backdrop-filter: blur(9px); backdrop-filter: blur(9px); }
  .bl.auto { background: rgba(160,160,175,.45); }
  #live.on { pointer-events: auto; cursor: crosshair; }
  #live.eraser { cursor: cell; }
  .bar {
    position: fixed; top: 50%; right: 12px; transform: translateY(-50%);
    width: 128px; padding: 6px; border-radius: 18px;
    background: rgba(30,32,38,.92); box-shadow: 0 6px 24px rgba(0,0,0,.35);
    display: grid; grid-template-columns: 1fr 1fr; gap: 6px;
    pointer-events: auto; user-select: none; touch-action: pan-y; color: #fff;
    max-height: calc(100vh - 16px); overflow-y: auto; scrollbar-width: none;
  }
  .grip { grid-column: 1 / -1; height: 22px; touch-action: none; border-radius: 10px; cursor: grab;
    display: flex; align-items: center; justify-content: center; gap: 4px; color: #9aa; font-size: 12px; }
  .grip:active { cursor: grabbing; }
  .grip i { width: 22px; height: 4px; border-radius: 2px; background: #667; }
  button {
    all: unset; height: 52px; border-radius: 12px; background: #3a3d46; color: #fff;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
    font-size: 12px; cursor: pointer; -webkit-tap-highlight-color: transparent;
  }
  button:active { transform: scale(.94); }
  button svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  button.sel { background: #fff; color: #111; }
  .sw { height: 40px; }
  .sw span { width: 26px; height: 26px; border-radius: 50%; border: 2px solid rgba(255,255,255,.5); }
  .sw.sel { background: #fff; }
  .sw.sel span { border-color: #111; }
  .sz span { border-radius: 50%; background: currentColor; }
  .sizes { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(3,1fr); gap: 6px; }
  .sizes button { height: 40px; }
  .wide { grid-column: 1 / -1; }
  .clear { height: 64px; background: #e53935; font-size: 17px; font-weight: 700; flex-direction: row; gap: 6px; }
  .clear svg { width: 24px; height: 24px; }
  .close { background: #22242a; color: #bbb; }
  .toast { position: fixed; left: 50%; bottom: 40px; transform: translateX(-50%);
    background: rgba(20,20,20,.88); color: #fff; padding: 10px 18px; border-radius: 999px;
    font-size: 15px; pointer-events: none; opacity: 0; transition: opacity .2s; }
  .toast.show { opacity: 1; }
</style>
<div id="bg" class="layer"></div>
<div id="blurs"></div>
<canvas id="main" class="layer"></canvas>
<canvas id="live" class="layer on"></canvas>
<div class="bar" id="bar">
  <div class="grip" id="grip" title="끌어서 옮기기"><i></i><i></i></div>
  <button data-tool="pen" title="펜 (1)"><svg viewBox="0 0 24 24"><path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/></svg>펜</button>
  <button data-tool="hl" title="형광펜 (2)"><svg viewBox="0 0 24 24"><path d="M9 15l-4 5h6l1-2"/><path d="M9 15l3 3 8-8-3-3z"/></svg>형광펜</button>
  <button data-tool="eraser" title="지우개: 획을 문지르면 지워짐 (3)"><svg viewBox="0 0 24 24"><path d="M7 20h12"/><path d="M4 15l9-9 6 6-7 7H8z"/></svg>지우개</button>
  <button data-tool="mouse" title="마우스: 페이지 클릭·스크롤 (4)"><svg viewBox="0 0 24 24"><path d="M6 3l12 9-6 1-3 6z"/></svg>마우스</button>
  <button data-tool="blur" title="블러: 끌어서 가릴 영역 지정 (5)"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2" stroke-dasharray="3 3"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/></svg>블러</button>
  <button id="auto" title="개인정보 자동 블러 (P)"><svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/></svg>자동블러</button>
  ${COLORS.map((c, i) => `<button class="sw" data-color="${i}" title="색"><span style="background:${c}"></span></button>`).join("")}
  <div class="sizes">${SIZES.map((s, i) => `<button class="sz" data-size="${i}" title="굵기"><span style="width:${4 + i * 6}px;height:${4 + i * 6}px"></span></button>`).join("")}</div>
  <button id="board" title="배경 바꾸기 (B)"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="12" rx="1"/><path d="M8 21l4-4 4 4"/></svg><b id="boardLabel">웹</b></button>
  <button id="undo" title="되돌리기 (Ctrl+Z)"><svg viewBox="0 0 24 24"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/></svg>되돌리기</button>
  <button id="clear" class="wide clear" title="전체 지우기 (Delete)"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>전체 지우기</button>
  <button id="close" class="wide close" style="height:40px" title="끄기 (Esc)">닫기</button>
</div>
<div class="toast" id="toast"></div>`;
  (document.documentElement || document.body).appendChild(host);

  const $ = (s) => root.querySelector(s);
  const bgEl = $("#bg"), main = $("#main"), live = $("#live"), bar = $("#bar");
  const mctx = main.getContext("2d"), lctx = live.getContext("2d");
  let dpr = 1, W = 0, H = 0;

  // 개인정보 자동 인식: 주민번호, 전화번호, 생년월일, 이메일, 이름(라벨·호칭·명단표)
  const SURN = "김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구민진나지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용봉예경";
  const NAME_LABEL = "이름|성명|학생명|아동명|보호자|학부모|담임|작성자|신청자|성\\s명";
  const PII = [
    /\d{6}\s?-\s?[1-4][\d*]{6}/g,                                                   // 주민등록번호
    /(?<!\d)01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}(?!\d)/g,                           // 휴대전화
    /(?<!\d)0(?:2|[3-6][1-5]|70)[-.)\s]\s?\d{3,4}[-.\s]\d{4}(?!\d)/g,              // 일반전화
    /(?<!\d)(?:19\d\d|20[01]\d|202[01])\s?[.\-/년]\s?(?:0?[1-9]|1[0-2])\s?[.\-/월]\s?(?:0?[1-9]|[12]\d|3[01])\s?일?(?!\d)/g, // 생년월일(2021년 이전)
    /(?<=생년월일|생일|출생일)\s*[:：]?\s*[\d.\-/년월일\s]{6,14}\d일?/g,               // 라벨 붙은 생년월일
    /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,                                                  // 이메일
    new RegExp(`(?<=(?:${NAME_LABEL})\\s*[:：]?\\s*)(?!(?:${NAME_LABEL}))[${SURN}][가-힣]{1,3}(?![가-힣])`, "g"), // 이름: 홍길동
    new RegExp(`(?<![가-힣])[${SURN}][가-힣]{2}(?=\\s?(?:학생|선생님|님|어린이|어머님|아버님|학부모|(?:군|양|씨)(?![가-힣])))`, "g"), // 홍길동 학생(의)
  ];
  // 세 글자 이름: 성씨 + 이름에 흔한 글자 2개, 뒤에 조사(이/가/는/의…)만 허용
  const GIVEN = "늘민서지현준우윤은수하연예도유영진호원재시아주혜나정승성태동혁경희선미소다채린율온건훈석규빈찬한결솔별람슬인상용철기광남대종명숙자순옥향란화애효래리름봄담겸환후안강범웅열일형학국식완욱운률언엽휘근길세송신오중창탁필해헌홍비설쇄란령루로라록륜모무문백병보복봉부빈산새섭순실심양억엄엔엘여옥원월위율익임작장전제조좌지찬천청초춘충칠탄평표풍한함항혁협혜호화황회효훈흔흠희";
  const NOT_NAME = new Set(("이상은 이상한 이상인 이상이 한국인 한국은 한국이 주소지 여자인 남자인 정도로 정상인 정상이 유지는 " +
    "강의실 강아지 조사는 조사이 안정이 안전이 이유가 이유는 이유이 정리는 정리가 정리를 정보가 정보는 지원이 지원은 " +
    "지도가 지도는 지역은 지역이 장소는 장소가 시간이 시간은 기간이 기간은 기준이 기준은 기본이 성장이 성장은 성적이 " +
    "도서관 문화가 문화는 방학은 방학이 주제는 주제가 연수는 연수가 연구는 연구가 원격은 하루는 상장은 상장이 상황이 " +
    "전화가 전화는 전학이 고민이 서명이 서비스 신청이 신청은 운영이 운영은 우리가 우리는 우리의 이번은 남은 소리가 진행이 진행은 신청서 도서실 주시기 정해진 정보화 조회수 주세요 유치원 전학생 안내문 공지문 가정통신 담당자 관리자 사용자 교장님 교감님 학부모 보호자 연락처 연락망 연수원 이메일 주소록").split(" "));
  const NAME3 = new RegExp(`(?<![가-힣])[${SURN}][${GIVEN}]{2}(?=(?:이가|이는|이의|이도|이랑|에게|이|가|은|는|을|를|의|도|와|과|랑|아|야|께)?(?![가-힣]))`, "g");
  PII.push(NAME3);
  const HONOR = PII[7]; // "홍길동 학생" 규칙
  const LABELED = PII[6]; // "이름: 홍길동" 규칙
  const NAME_CELL = new RegExp(`^\\s*[${SURN}][가-힣]{1,3}\\s*$`);
  const PAD = 3;

  // ---------- 스크롤 추적 ----------
  // 사이트마다 스크롤되는 곳이 다름(창 전체, 안쪽 상자, 프레임).
  // 판서: 시작 지점의 "스크롤 사슬"(안쪽 상자 → … → 창)을 기억해 스크롤한 만큼 옮김
  // 블러: 글자(Range)·요소 자체에 붙여 매 화면마다 위치를 다시 잼
  const boardOn = () => state.board !== 0;
  const isHost = (e) => e === host || host.contains(e);

  function frameOffset(win) {
    let x = 0, y = 0;
    try {
      while (win && win !== window && win.frameElement) {
        const f = win.frameElement, r = f.getBoundingClientRect();
        x += r.left + f.clientLeft; y += r.top + f.clientTop;
        win = f.ownerDocument.defaultView;
      }
    } catch (_) {}
    return { x, y };
  }
  function topRect(el) {
    const r = el.getBoundingClientRect(), o = frameOffset(el.ownerDocument.defaultView);
    return { left: r.left + o.x, top: r.top + o.y, width: r.width, height: r.height };
  }
  // 화면 좌표 아래의 실제 페이지 요소 (같은 출처 프레임 안까지 들어감)
  function deepAt(x, y) {
    let doc = document, el = null, ox = 0, oy = 0;
    for (let guard = 0; guard < 8; guard++) {
      const hit = doc.elementsFromPoint(x - ox, y - oy).find((e) => !isHost(e));
      if (!hit) break;
      el = hit;
      if (hit.tagName === "IFRAME" || hit.tagName === "FRAME") {
        let d = null; try { d = hit.contentDocument; } catch (_) {}
        if (d) {
          const r = hit.getBoundingClientRect();
          ox += r.left + hit.clientLeft; oy += r.top + hit.clientTop; doc = d; continue;
        }
      }
      break;
    }
    return el;
  }
  const canScroll = (e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1;
  function scrollChain(el) {
    const chain = [];
    while (el) {
      const doc = el.ownerDocument, win = doc.defaultView;
      let fixed = false;
      for (let e = el; e && e !== doc.documentElement && e !== doc.body; e = e.parentElement) {
        const cs = win.getComputedStyle(e);
        if (cs.position === "fixed") { fixed = true; break; }
        if (/(auto|scroll|overlay)/.test(cs.overflowY + cs.overflowX) && canScroll(e)) chain.push(e);
      }
      if (!fixed) chain.push(doc.scrollingElement || doc.documentElement);
      let fe = null; try { fe = win.frameElement; } catch (_) {}
      el = fe;
    }
    return chain;
  }
  function sumScroll(chain) {
    let x = 0, y = 0;
    for (const e of chain) { x += e.scrollLeft; y += e.scrollTop; }
    return [x, y];
  }
  // 이 획(또는 블러 상자 미리보기)이 시작된 뒤 스크롤된 양
  function offOf(s) {
    if (!s.chain || !s.chain.length) return [0, 0];
    const [x, y] = sumScroll(s.chain);
    return [x - s.o0[0], y - s.o0[1]];
  }
  function startChain(cx, cy) {
    if (boardOn()) return { chain: [], o0: [0, 0], clips: [] };
    const el = deepAt(cx, cy);
    const chain = el ? scrollChain(el) : [];
    return { chain, o0: sumScroll(chain), clips: el ? clipAncestors(el) : [] };
  }
  // 블러가 잘려야 하는 바깥 상자들 (안쪽 스크롤 상자·프레임 밖으로 삐져나오지 않게)
  function clipAncestors(node) {
    const out = [];
    let el = node.nodeType === 1 ? node : node.parentElement;
    // 시작 요소 자신이 스크롤 상자면 그것도 기준 (예: 상자 여백에서 펜 시작)
    if (el && el.nodeType === 1 && el !== el.ownerDocument.documentElement && el !== el.ownerDocument.body) {
      const cs = el.ownerDocument.defaultView.getComputedStyle(el);
      if (/(auto|scroll|overlay)/.test(cs.overflowY + cs.overflowX) && canScroll(el)) out.push(el);
    }
    while (el) {
      const doc = el.ownerDocument, win = doc.defaultView;
      for (let e = el.parentElement; e && e !== doc.documentElement && e !== doc.body; e = e.parentElement) {
        const cs = win.getComputedStyle(e);
        if (cs.display !== "inline" && (cs.overflowX !== "visible" || cs.overflowY !== "visible")) out.push(e);
        if (cs.position === "fixed") break;
      }
      let fe = null; try { fe = win.frameElement; } catch (_) {}
      if (fe) out.push(fe);
      el = fe;
    }
    return out;
  }
  function clipRect(clips) {
    const c = { l: 0, t: 0, r: window.innerWidth, b: window.innerHeight };
    for (const e of clips) {
      if (!e.isConnected) continue;
      const R = topRect(e), l = R.left + e.clientLeft, t = R.top + e.clientTop;
      c.l = Math.max(c.l, l); c.t = Math.max(c.t, t);
      c.r = Math.min(c.r, l + e.clientWidth); c.b = Math.min(c.b, t + e.clientHeight);
    }
    return c;
  }

  function resize() {
    dpr = window.devicePixelRatio || 1;
    W = window.innerWidth; H = window.innerHeight;
    for (const c of [main, live]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    redrawMain(); redrawLive();
  }

  // ---------- 그리기 ----------
  function drawStroke(ctx, s) {
    const p = s.pts, [ox, oy] = offOf(s);
    ctx.save();
    if (s.clips && s.clips.length) { // 안쪽 스크롤 상자 밖으로는 안 보이게
      const c = clipRect(s.clips);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.beginPath(); ctx.rect(c.l, c.t, Math.max(0, c.r - c.l), Math.max(0, c.b - c.t)); ctx.clip();
    }
    ctx.setTransform(dpr, 0, 0, dpr, -ox * dpr, -oy * dpr);
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.strokeStyle = s.color; ctx.fillStyle = s.color;
    ctx.lineWidth = s.size;
    ctx.globalAlpha = s.hl ? 0.38 : 1;
    if (p.length === 1) {
      ctx.beginPath(); ctx.arc(p[0][0], p[0][1], s.size / 2, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]);
      for (let i = 1; i < p.length - 1; i++) {
        const mx = (p[i][0] + p[i + 1][0]) / 2, my = (p[i][1] + p[i + 1][1]) / 2;
        ctx.quadraticCurveTo(p[i][0], p[i][1], mx, my);
      }
      const l = p[p.length - 1]; ctx.lineTo(l[0], l[1]);
      ctx.stroke();
    }
    ctx.restore();
  }
  function visibleStrokes() { return state.strokes.filter((s) => s.board === state.board); }
  function redrawMain() {
    mctx.setTransform(1, 0, 0, 1, 0, 0);
    mctx.clearRect(0, 0, main.width, main.height);
    for (const s of visibleStrokes()) drawStroke(mctx, s);
  }
  function redrawLive() {
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.clearRect(0, 0, live.width, live.height);
    for (const s of state.active.values()) {
      if (s.pts) drawStroke(lctx, s);
      else if (s.rect) {
        const r = normRect(s), [ox, oy] = offOf(s);
        lctx.setTransform(dpr, 0, 0, dpr, -ox * dpr, -oy * dpr);
        lctx.fillStyle = "rgba(30,99,214,.15)"; lctx.fillRect(r.x, r.y, r.w, r.h);
        lctx.setLineDash([6, 4]); lctx.lineWidth = 2; lctx.strokeStyle = "#1e63d6";
        lctx.strokeRect(r.x, r.y, r.w, r.h); lctx.setLineDash([]);
      }
    }
  }
  let liveQueued = false;
  const queueLive = () => { if (!liveQueued) { liveQueued = true; requestAnimationFrame(() => { liveQueued = false; redrawLive(); }); } };

  // ---------- 블러 ----------
  // 블러 종류: {kind:'range', range} 글자에 붙음 / {kind:'el', anchor, dx, dy, w, h} 요소에 붙음
  const blurEl = $("#blurs");
  const pool = [];
  const normRect = (s) => ({ x: Math.min(s.x0, s.x1), y: Math.min(s.y0, s.y1), w: Math.abs(s.x1 - s.x0), h: Math.abs(s.y1 - s.y0) });

  function blurRects(b) {
    let raw;
    if (b.kind === "range") {
      const c = b.range.startContainer;
      if (!c.isConnected) return b._rects || []; // 페이지가 다시 그려져도 가린 자리는 유지
      const o = frameOffset(c.ownerDocument.defaultView);
      raw = [...b.range.getClientRects()].filter((r) => r.width >= 2 && r.height >= 2)
        .map((r) => ({ l: r.left + o.x - PAD, t: r.top + o.y - PAD, r: r.right + o.x + PAD, b: r.bottom + o.y + PAD }));
    } else {
      if (!b.anchor.isConnected) return b._rects || [];
      const A = topRect(b.anchor);
      raw = [{ l: A.left + b.dx, t: A.top + b.dy, r: A.left + b.dx + b.w, b: A.top + b.dy + b.h }];
    }
    const c = clipRect(b.clips);
    return raw.map((r) => ({ l: Math.max(r.l, c.l), t: Math.max(r.t, c.t), r: Math.min(r.r, c.r), b: Math.min(r.b, c.b) }))
      .filter((r) => r.r - r.l > 1 && r.b - r.t > 1);
  }
  function updateBlurs() {
    blurEl.classList.toggle("off", boardOn());
    if (boardOn()) return;
    let i = 0;
    for (const b of state.blurs) {
      b._rects = blurRects(b);
      for (const r of b._rects) {
        let d = pool[i];
        if (!d) { d = document.createElement("div"); blurEl.appendChild(d); pool.push(d); }
        d.className = b.auto ? "bl auto" : "bl";
        d.style.cssText = `left:${r.l}px;top:${r.t}px;width:${r.r - r.l}px;height:${r.b - r.t}px`;
        i++;
      }
    }
    for (; i < pool.length; i++) pool[i].style.cssText = "display:none";
  }

  function collectDocs(doc, out = []) {
    out.push(doc);
    for (const f of doc.querySelectorAll("iframe,frame")) {
      let d = null; try { d = f.contentDocument; } catch (_) {}
      if (d && d.documentElement) collectDocs(d, out);
    }
    return out;
  }
  function scanDoc(doc, out) {
    const body = doc.body || doc.documentElement;
    if (!body) return;
    const walker = doc.createTreeWalker(body, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentElement;
        if (!p || isHost(p) || !n.nodeValue.trim() || /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|OPTION)$/.test(p.tagName)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    const addRange = (range, node) => out.push({ kind: "range", range, clips: clipAncestors(node), auto: true });
    for (let n; (n = walker.nextNode());) {
      const text = n.nodeValue;
      for (const re of PII) {
        re.lastIndex = 0;
        for (let m; (m = re.exec(text));) {
          if (!m[0].trim()) { re.lastIndex++; continue; }
          if ((re === HONOR || re === LABELED) && NOT_NAME.has(m[0])) continue;
          // "성실한·안전한"처럼 조사 없이 ~한 으로 끝나면 꾸밈말로 보고 건너뜀
          if (re === NAME3 && (NOT_NAME.has(m[0]) || (m[0].endsWith("한") && !/[가-힣]/.test(text[m.index + 3] || "")))) continue;
          const range = doc.createRange();
          range.setStart(n, m.index + (m[0].length - m[0].trimStart().length));
          range.setEnd(n, m.index + m[0].trimEnd().length);
          addRange(range, n);
        }
      }
    }
    // 명단 표: 머리글에 이름/성명이 있는 표의 이름 칸
    for (const table of doc.querySelectorAll("table")) {
      const head = (table.rows[0] && table.rows[0].innerText) || "";
      if (!new RegExp(NAME_LABEL).test(head)) continue;
      for (const cell of table.querySelectorAll("td")) {
        if (NAME_CELL.test(cell.innerText)) {
          const range = doc.createRange(); range.selectNodeContents(cell); addRange(range, cell);
        }
      }
    }
    // 입력칸에 적힌 값
    for (const el of doc.querySelectorAll("input:not([type=hidden]):not([type=password]),textarea")) {
      const v = el.value || "";
      if (v && PII.some((re) => { re.lastIndex = 0; return re.test(v); })) {
        const r = el.getBoundingClientRect();
        out.push({ kind: "el", anchor: el, dx: -PAD, dy: -PAD, w: r.width + PAD * 2, h: r.height + PAD * 2, clips: clipAncestors(el), auto: true });
      }
    }
  }
  function scanPII() {
    const out = [];
    for (const doc of collectDocs(document)) scanDoc(doc, out);
    // 여러 규칙이 같은 글자를 잡으면 하나만 남김 (화면에 안 보이는 것도 스크롤하면 보이므로 유지)
    const seen = new Set();
    return out.filter((b) => {
      const k = b.kind === "range"
        ? [b.range.startContainer, b.range.startOffset, b.range.endContainer, b.range.endOffset]
        : [b.anchor];
      const key = b.kind + k.map((x) => (typeof x === "object" ? (x.__bpId ||= Math.random()) : x)).join(",");
      return seen.has(key) ? false : (seen.add(key), true);
    });
  }
  function toggleAuto() {
    if (boardOn()) setBoard(0);
    const auto = state.blurs.filter((b) => b.auto);
    if (auto.length) {
      state.blurs = state.blurs.filter((b) => !b.auto);
      state.undo.push({ type: "removeBlur", blurs: auto });
      $("#auto").classList.remove("sel");
      toast("자동 블러 해제");
    } else {
      const found = scanPII();
      if (!found.length) { toast("찾은 개인정보 없음 · 블러 도구로 직접 가리세요"); return; }
      state.blurs.push(...found);
      state.undo.push({ type: "addBlur", blurs: found });
      $("#auto").classList.add("sel");
      toast(`개인정보 ${found.length}곳 블러 · 다시 누르면 해제`);
    }
    updateBlurs();
  }
  // 손으로 그린 상자 → 그 아래 요소에 붙임
  function makeManualBlur(r) {
    const anchor = deepAt(r.x + r.w / 2, r.y + r.h / 2) || document.documentElement;
    const A = topRect(anchor);
    return { kind: "el", anchor, dx: r.x - A.left, dy: r.y - A.top, w: r.w, h: r.h, clips: clipAncestors(anchor) };
  }

  // ---------- 지우개 (획·블러 단위, 화면 좌표) ----------
  function segDist(px, py, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len = dx * dx + dy * dy;
    let t = len ? ((px - a[0]) * dx + (py - a[1]) * dy) / len : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
  }
  function eraseAt(cx, cy, bucket) {
    const R = 14;
    if (!boardOn()) {
      const bh = state.blurs.filter((b) => (b._rects || []).some((r) => cx >= r.l && cx <= r.r && cy >= r.t && cy <= r.b));
      if (bh.length) {
        state.blurs = state.blurs.filter((b) => !bh.includes(b));
        bucket.push(...bh);
        $("#auto").classList.toggle("sel", state.blurs.some((b) => b.auto));
        updateBlurs();
      }
    }
    const hit = state.strokes.filter((s) => {
      if (s.board !== state.board) return false;
      const [ox, oy] = offOf(s), x = cx + ox, y = cy + oy;
      return s.pts.some((pt, i, arr) => segDist(x, y, pt, arr[i + 1] || pt) <= R + s.size / 2);
    });
    if (!hit.length) return;
    state.strokes = state.strokes.filter((s) => !hit.includes(s));
    bucket.push(...hit);
    redrawMain();
  }

  // ---------- 포인터 (멀티터치: 여러 명이 동시에 써도 됨) ----------
  live.addEventListener("pointerdown", (e) => {
    if (state.tool === "mouse" || e.button > 0) return;
    e.preventDefault();
    live.setPointerCapture(e.pointerId);
    const cx = e.clientX, cy = e.clientY;
    if (state.tool === "eraser") {
      const rec = { erase: true, removed: [] };
      state.active.set(e.pointerId, rec);
      eraseAt(cx, cy, rec.removed);
    } else if (state.tool === "blur") {
      state.active.set(e.pointerId, { rect: true, ...startChain(cx, cy), x0: cx, y0: cy, x1: cx, y1: cy });
    } else {
      const hl = state.tool === "hl";
      state.active.set(e.pointerId, {
        color: state.color, hl, board: state.board, ...startChain(cx, cy),
        size: hl ? state.size * 3 : state.size, pts: [[cx, cy]],
      });
      queueLive();
    }
  });
  live.addEventListener("pointermove", (e) => {
    const s = state.active.get(e.pointerId);
    if (!s) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    const [ox, oy] = s.erase ? [0, 0] : offOf(s);
    for (const ev of evs.length ? evs : [e]) {
      if (s.erase) { eraseAt(ev.clientX, ev.clientY, s.removed); continue; }
      const x = ev.clientX + ox, y = ev.clientY + oy;
      if (s.rect) { s.x1 = x; s.y1 = y; continue; }
      const l = s.pts[s.pts.length - 1];
      if (Math.abs(l[0] - x) + Math.abs(l[1] - y) >= 1.5) s.pts.push([x, y]);
    }
    if (!s.erase) queueLive();
  });
  const finish = (e) => {
    const s = state.active.get(e.pointerId);
    if (!s) return;
    state.active.delete(e.pointerId);
    if (s.erase) {
      if (s.removed.length) state.undo.push({
        type: "remove",
        strokes: s.removed.filter((o) => o.pts),
        blurs: s.removed.filter((o) => !o.pts),
      });
    } else if (s.rect) {
      const r = normRect(s), [ox, oy] = offOf(s);
      if (r.w > 8 && r.h > 8) {
        const b = makeManualBlur({ x: r.x - ox, y: r.y - oy, w: r.w, h: r.h });
        state.blurs.push(b);
        state.undo.push({ type: "addBlur", blurs: [b] });
        updateBlurs();
      }
    } else {
      state.strokes.push(s);
      state.undo.push({ type: "add", strokes: [s] });
      drawStroke(mctx, s);
    }
    redrawLive();
  };
  live.addEventListener("pointerup", finish);
  live.addEventListener("pointercancel", finish);
  live.addEventListener("contextmenu", (e) => e.preventDefault());
  // 펜 모드에서도 휠은 아래 페이지(안쪽 상자 포함)로 전달, 칠판 모드에서는 막음
  live.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (boardOn()) return;
    const k = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? window.innerHeight : 1;
    const dx = e.deltaX * k, dy = e.deltaY * k;
    const el = deepAt(e.clientX, e.clientY);
    if (!el) return;
    const target = scrollChain(el).find((s) =>
      (dy > 0 && s.scrollTop + s.clientHeight < s.scrollHeight - 1) || (dy < 0 && s.scrollTop > 0) ||
      (dx > 0 && s.scrollLeft + s.clientWidth < s.scrollWidth - 1) || (dx < 0 && s.scrollLeft > 0));
    if (target) target.scrollBy(dx, dy);
  }, { passive: false });

  // ---------- 동작 ----------
  function setTool(t) {
    if (t === "blur" && boardOn()) setBoard(0);
    state.tool = t;
    live.classList.toggle("on", t !== "mouse");
    live.classList.toggle("eraser", t === "eraser");
    root.querySelectorAll("[data-tool]").forEach((b) => b.classList.toggle("sel", b.dataset.tool === t));
  }
  function setColor(i) {
    state.color = COLORS[i];
    root.querySelectorAll("[data-color]").forEach((b) => b.classList.toggle("sel", +b.dataset.color === i));
    if (state.tool === "eraser" || state.tool === "mouse" || state.tool === "blur") setTool("pen");
  }
  function setSize(i) {
    state.size = SIZES[i];
    root.querySelectorAll("[data-size]").forEach((b) => b.classList.toggle("sel", +b.dataset.size === i));
    if (state.tool === "eraser" || state.tool === "mouse" || state.tool === "blur") setTool("pen");
  }
  function setBoard(i) {
    state.board = i;
    const b = BOARDS[i];
    bgEl.style.background = b.bg;
    $("#boardLabel").textContent = b.label;
    // 어두운 칠판에서 검정 펜이면 흰색으로, 흰판에서 흰 펜이면 검정으로 자동 전환
    const dark = b.key === "green" || b.key === "black";
    if (dark && state.color === "#111111") setColor(5);
    if (b.key === "white" && state.color === "#ffffff") setColor(2);
    if ((state.tool === "mouse" || state.tool === "blur") && i !== 0) setTool("pen");
    redrawMain(); updateBlurs();
  }
  function clearAll() {
    const vis = visibleStrokes();
    if (!vis.length) return;
    state.strokes = state.strokes.filter((s) => !vis.includes(s));
    state.undo.push({ type: "remove", strokes: vis });
    redrawMain();
    toast("전체 지움 · 되돌리기로 복구 가능");
  }
  function undo() {
    const a = state.undo.pop();
    if (!a) return;
    if (a.type === "add") state.strokes = state.strokes.filter((s) => !a.strokes.includes(s));
    else if (a.type === "addBlur") state.blurs = state.blurs.filter((b) => !a.blurs.includes(b));
    else if (a.type === "removeBlur") state.blurs.push(...a.blurs);
    else { state.strokes.push(...a.strokes); if (a.blurs) state.blurs.push(...a.blurs); }
    $("#auto").classList.toggle("sel", state.blurs.some((b) => b.auto));
    redrawMain(); updateBlurs();
  }
  let toastT;
  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 1600);
  }

  bar.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.tool) setTool(b.dataset.tool);
    else if (b.dataset.color) setColor(+b.dataset.color);
    else if (b.dataset.size) setSize(+b.dataset.size);
    else if (b.id === "board") setBoard((state.board + 1) % BOARDS.length);
    else if (b.id === "auto") toggleAuto();
    else if (b.id === "undo") undo();
    else if (b.id === "clear") clearAll();
    else if (b.id === "close") destroy();
  });

  // 도구막대 끌어서 옮기기
  const grip = $("#grip");
  grip.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    const r = bar.getBoundingClientRect();
    const dx = e.clientX - r.left, dy = e.clientY - r.top;
    const move = (ev) => {
      const x = Math.max(0, Math.min(window.innerWidth - r.width, ev.clientX - dx));
      const y = Math.max(0, Math.min(window.innerHeight - r.height, ev.clientY - dy));
      Object.assign(bar.style, { left: x + "px", top: y + "px", right: "auto", transform: "none" });
    };
    const up = () => { grip.removeEventListener("pointermove", move); grip.removeEventListener("pointerup", up); };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up);
  });

  // 키보드
  const onKey = (e) => {
    const tag = (e.composedPath()[0] || {}).tagName;
    if (state.tool === "mouse" && /INPUT|TEXTAREA|SELECT/.test(tag)) return;
    if (e.isContentEditable) return;
    let hit = true;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") undo();
    else if (e.ctrlKey || e.metaKey || e.altKey) hit = false;
    else if (e.key === "Delete" || e.key === "Backspace") clearAll();
    else if (e.key === "Escape") destroy();
    else if (e.key === "1") setTool("pen");
    else if (e.key === "2") setTool("hl");
    else if (e.key === "3") setTool("eraser");
    else if (e.key === "4") setTool("mouse");
    else if (e.key === "5") setTool("blur");
    else if (e.key.toLowerCase() === "p") toggleAuto();
    else if (e.key.toLowerCase() === "b") setBoard((state.board + 1) % BOARDS.length);
    else hit = false;
    if (hit) { e.preventDefault(); e.stopPropagation(); }
  };
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("resize", resize);

  // ---------- 매 화면 갱신: 어떤 스크롤·레이아웃 변화든 따라감 ----------
  let alive = true, lastKey = "";
  function tick() {
    if (!alive) return;
    if (!boardOn()) {
      const els = new Set();
      for (const s of state.strokes) if (s.chain) for (const e of s.chain) els.add(e);
      for (const s of state.active.values()) if (s.chain) for (const e of s.chain) els.add(e);
      let key = "";
      for (const e of els) key += e.scrollLeft + "," + e.scrollTop + "|";
      if (key !== lastKey) { lastKey = key; redrawMain(); redrawLive(); }
      if (state.blurs.length) updateBlurs();
    }
    requestAnimationFrame(tick);
  }

  function destroy() {
    alive = false;
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("resize", resize);
    host.remove();
    delete window.__boardPen;
  }
  window.__boardPen = { destroy, state };

  setTool("pen"); setColor(0); setSize(1); setBoard(0);
  resize();
  requestAnimationFrame(tick);
  toast("칠판펜 켜짐 · Esc 또는 아이콘으로 끄기");
})();
