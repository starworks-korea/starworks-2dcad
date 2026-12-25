// 스타웍스: 웹판 한글 입력 (starworks addition, GPL-3.0)
//
// The app draws on a <canvas> and reads its keydown events. A canvas is not
// editable, so the browser never opens the Korean input method for it. A small
// transparent <textarea> takes the focus instead: plain keys are passed on to
// the canvas as they are, and the text the input method commits is passed on
// one character at a time.
(() => {
  const start = (canvas) => {
    const box = document.createElement("textarea");
    box.id = "sw-ime";
    for (const [k, v] of Object.entries({ autocomplete: "off", autocapitalize: "off", spellcheck: "false", "aria-label": "명령·문자 입력", tabindex: "-1" })) box.setAttribute(k, v);
    box.style.cssText =
      "position:fixed;left:0;top:0;width:12em;height:1.5em;padding:2px 6px;margin:0;border:0;outline:0;resize:none;overflow:hidden;" +
      "font:16px system-ui,sans-serif;color:#fff;background:#1c6fd1;border-radius:4px;opacity:0;pointer-events:none;z-index:9000";
    document.body.appendChild(box);

    let composing = false;
    const show = (on) => { box.style.opacity = on ? "1" : "0"; };
    // Show the syllable being composed next to the last place clicked or pointed at.
    window.addEventListener("pointermove", (e) => {
      if (composing) return;
      box.style.left = Math.min(e.clientX + 14, innerWidth - 220) + "px";
      box.style.top = Math.min(e.clientY + 18, innerHeight - 40) + "px";
    }, { passive: true, capture: true });

    const send = (type, init) => canvas.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init }));
    const press = (key, code = "") => { send("keydown", { key, code }); send("keyup", { key, code }); };
    const flush = () => {
      const text = box.value;
      box.value = "";
      for (const ch of text) ch === "\n" ? press("Enter", "Enter") : press(ch, ch === " " ? "Space" : "");
    };

    const relay = (e) => {
      e.stopPropagation();
      if (e.isComposing || composing || e.keyCode === 229) return;
      const passed = send(e.type, {
        key: e.key, code: e.code, location: e.location, repeat: e.repeat,
        ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey,
      });
      if (!passed) e.preventDefault();
    };
    box.addEventListener("keydown", relay);
    box.addEventListener("keyup", relay);
    box.addEventListener("compositionstart", () => { composing = true; show(true); });
    box.addEventListener("compositionend", () => { composing = false; show(false); flush(); });
    box.addEventListener("input", (e) => { if (!composing && !e.isComposing) flush(); });

    // The canvas must not learn that it lost the focus to the box.
    for (const type of ["blur", "focusout"]) {
      window.addEventListener(type, (e) => {
        if (e.target === canvas && e.relatedTarget === box) e.stopImmediatePropagation();
      }, true);
    }
    // Really leaving the page does reach the app.
    box.addEventListener("blur", (e) => {
      composing = false; show(false); box.value = "";
      if (e.relatedTarget !== canvas) canvas.dispatchEvent(new FocusEvent("blur"));
    });
    const take = () => { if (document.activeElement !== box) box.focus({ preventScroll: true }); };
    canvas.addEventListener("focus", () => queueMicrotask(take));
    canvas.addEventListener("pointerup", () => setTimeout(take, 0));
    if (document.activeElement === canvas || document.activeElement === document.body) { canvas.focus({ preventScroll: true }); take(); }
  };

  const found = document.querySelector("canvas");
  if (found) return start(found);
  const wait = new MutationObserver(() => {
    const canvas = document.querySelector("canvas");
    if (canvas) { wait.disconnect(); start(canvas); }
  });
  wait.observe(document.body, { childList: true, subtree: true });
})();
