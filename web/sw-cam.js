// 스타웍스: CAM 옆 창 (starworks addition, GPL-3.0)
//
// Shows the separate CAM web page (/tools/cam/) over or beside the drawing.
// The two programs only exchange messages: this file sends the drawing as a DXF
// copy and the handles that are selected, and opens drawings the CAM page hands
// back. Messages: starcad-cam-{draw,select,none,key,mode,error} go to the CAM page;
// starcad-cam-{ready,load,mode,sync} come from it (sync is answered with synced
// once the current drawing has been sent).
(() => {
  if (new URLSearchParams(location.search).get("embed") === "1") return;
  const CAM = "/tools/cam/?cad=1";
  // The same keys as in the CAM page, held with Alt because plain letters type commands here.
  const KEYS = /^(Key[A-Z]|Digit[0-9]|Enter|NumpadEnter|Slash|Comma|Period|Semicolon|Quote|BracketLeft|BracketRight)$/;
  const css = document.createElement("style");
  css.textContent = `
#sw-cam-btn{position:fixed;left:604px;top:4px;z-index:20;height:23px;padding:0 14px;border:0;border-bottom:2px solid #e07a2c;border-radius:3px 3px 0 0;background:#3a2c22;color:#ffb27a;font:600 13px system-ui,sans-serif;cursor:pointer}
#sw-cam-btn:hover,#sw-cam-btn:focus-visible{background:#c8570a;color:#fff}
#sw-cam{position:fixed;inset:0;background:#1e1e1e;z-index:30}
#sw-cam iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
#sw-cam-grip{display:none;position:absolute;left:0;top:0;bottom:0;width:6px;cursor:ew-resize;background:#3a3a3a;touch-action:none}
#sw-cam-grip:hover,#sw-cam-grip:focus-visible{background:#c8570a}
#sw-cam.drag iframe{pointer-events:none}
.sw-cam-split #sw-cam{left:auto;width:var(--sw-cam)}
.sw-cam-split #sw-cam iframe{left:6px;width:calc(100% - 6px)}
.sw-cam-split #sw-cam-grip{display:block}
.sw-cam-split canvas{width:calc(100% - var(--sw-cam))!important}
.sw-cam-split #sw-cam-btn{display:none}
@media(max-width:900px){#sw-cam-btn{left:auto;right:8px;top:30px}}`;
  document.head.append(css);

  const root = document.documentElement;
  const button = document.createElement("button");
  button.id = "sw-cam-btn";
  button.textContent = "CAM";
  button.title = "CAM 화면으로 바꿉니다 (Alt+Q)";
  let panel = null, frame = null, ready = false, on = false, mode = "cad", waiting = [];
  let width = 0;
  try { width = +localStorage.getItem("starworks.cam.width"); } catch {}
  const setWidth = (w) => {
    width = Math.round(Math.min(innerWidth - 480, Math.max(420, w || innerWidth * 0.42)));
    root.style.setProperty("--sw-cam", width + "px");
  };
  const post = (m, move) => frame.contentWindow.postMessage(m, location.origin, move);
  const focusCad = () => document.querySelector("canvas")?.focus({ preventScroll: true });

  function build() {
    panel = document.createElement("div");
    panel.id = "sw-cam";
    const grip = document.createElement("div");
    grip.id = "sw-cam-grip";
    grip.title = "끌어서 너비 바꾸기";
    grip.tabIndex = 0;
    grip.setAttribute("role", "separator");
    grip.setAttribute("aria-label", "CAM 창 너비");
    frame = document.createElement("iframe");
    frame.title = "CAM";
    frame.src = CAM;
    panel.append(grip, frame);
    document.body.append(panel);
    const keep = () => { try { localStorage.setItem("starworks.cam.width", width); } catch {} };
    grip.addEventListener("pointerdown", (e) => { grip.setPointerCapture(e.pointerId); panel.classList.add("drag"); });
    grip.addEventListener("pointermove", (e) => { if (panel.classList.contains("drag")) setWidth(innerWidth - e.clientX); });
    for (const t of ["pointerup", "pointercancel"]) grip.addEventListener(t, () => { panel.classList.remove("drag"); keep(); });
    grip.addEventListener("keydown", (e) => { const d = { ArrowLeft: 40, ArrowRight: -40 }[e.key]; if (d) { e.preventDefault(); setWidth(width + d); keep(); } });
  }
  // mode: "cad" 도면만, "cam" CAM 만, "split" 왼쪽 도면 · 오른쪽 CAM
  function show(want) {
    if (want === "split" && innerWidth <= 900) want = "cam";
    if (want === mode) return;
    mode = want;
    on = mode !== "cad";
    if (on && !panel) build();
    if (panel) panel.style.display = on ? "" : "none";
    setWidth(width);
    root.classList.toggle("sw-cam-split", mode === "split");
    if (ready) post({ type: "starcad-cam-mode", mode });
    if (on) watch();
    if (mode === "cam") frame.focus(); else focusCad();
  }

  // ── 도면과 고른 선 보내기 ──
  let count = 0, sent = "", selected = "", pause = 0, running = false;
  const ask = (q) => window.ocsControl.request({ request_id: `swcam${++count}-${Date.now()}`, ...q }, { timeoutMs: 60000, pollMs: 15 });
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

  // 한 번에 하나씩 본다
  let turn = Promise.resolve();
  const look = () => (turn = turn.then(lookNow, lookNow));
  async function lookNow() {
    const s = await ask({ op: "state" });
    const doc = s.documents?.find((d) => d.id === s.document_id);
    if (!doc) return;
    if (doc.start) {
      if (sent !== "none") { sent = "none"; selected = ""; post({ type: "starcad-cam-none" }); }
      return;
    }
    // 명령을 쓰는 중에는 기다렸다가 끝난 도면을 보낸다
    if (s.command || s.modal || s.text_editor || s.mtext_editor || s.operation) return;
    const key = `${doc.id}:${doc.revision}`;
    if (key !== sent && performance.now() >= pause) {
      const t = performance.now();
      const r = await ask({ op: "save", name: "cam.dxf", target_format: "dxf", target_version: "AC1032", allow_lossy: true, keep_dirty: true, document_id: doc.id });
      // 큰 도면은 쉬는 시간을 늘려 작도가 느려지지 않게 한다
      pause = performance.now() + 3 * (performance.now() - t);
      sent = key;
      if (!r.ok) { post({ type: "starcad-cam-error", text: r.error || "" }); return; }
      const data = bytes(r.result.data_base64);
      const name = (doc.path?.split(/[\\/]/).pop() || doc.title || "도면").replace(/^\*|\*$/g, "").replace(/\.(dwg|dxf)$/i, "") + ".dxf";
      selected = "";
      post({ type: "starcad-cam-draw", doc: `${s.session_id}:${doc.id}`, name, bytes: data }, [data.buffer]);
    }
    const now = JSON.stringify(s.selection || []);
    if (now !== selected) { selected = now; post({ type: "starcad-cam-select", handles: s.selection || [] }); }
  }
  async function watch() {
    if (running) return;
    running = true;
    await window.ocsControl.ready;
    while (on) {
      if (ready && !document.hidden) await look().catch((e) => console.warn("cam:", e));
      await sleep(200);
    }
    running = false;
  }

  window.addEventListener("message", async (e) => {
    if (!frame || e.source !== frame.contentWindow || e.origin !== location.origin) return;
    const m = e.data;
    if (m?.type === "starcad-cam-ready") {
      ready = true; sent = "";
      post({ type: "starcad-cam-mode", mode });
      for (const code of waiting.splice(0)) post({ type: "starcad-cam-key", code });
    } else if (m?.type === "starcad-cam-sync") {
      pause = 0;
      let text = "";
      try { await turn.catch(() => {}); pause = 0; await look(); const s = await ask({ op: "state" }); if (s.command || s.modal) text = "busy"; } catch (x) { text = String(x); }
      post({ type: "starcad-cam-synced", id: m.id, text });
    } else if (m?.type === "starcad-cam-mode" && ["cad", "cam", "split"].includes(m.mode)) show(m.mode);
    else if (m?.type === "starcad-cam-load") {
      const u = new Uint8Array(m.bytes);
      let text = "";
      for (let i = 0; i < u.length; i += 32768) text += String.fromCharCode(...u.subarray(i, i + 32768));
      const r = await ask({ op: "open", name: String(m.name), data_base64: btoa(text) }).catch((x) => ({ error: String(x) }));
      if (!r.ok) return post({ type: "starcad-cam-error", text: r.error || "", load: true });
      const s = await ask({ op: "state" });
      await ask({ op: "run", cmd: "ZOOM E", document_id: s.document_id }).catch(() => {});
    }
  });

  window.addEventListener("keydown", (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
    if (e.code !== "KeyQ" && e.code !== "KeyB" && !(mode === "split" && KEYS.test(e.code))) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (e.code === "KeyQ") return show(on ? "cad" : "cam");
    if (e.code === "KeyB") return show(mode === "split" ? "cad" : "split");
    ready ? post({ type: "starcad-cam-key", code: e.code }) : waiting.push(e.code);
  }, true);
  button.addEventListener("click", () => show("cam"));
  window.addEventListener("resize", () => { if (mode === "split") innerWidth <= 900 ? show("cam") : setWidth(width); });
  window.ocsControl.ready.then(() => document.body.append(button));
  const first = { 1: "cam", cam: "cam", split: "split" }[new URLSearchParams(location.search).get("cam")];
  if (first) window.ocsControl.ready.then(() => show(first));
  window.starworksCam = { show, get mode() { return mode; } };
})();
