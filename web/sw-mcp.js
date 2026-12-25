// 스타웍스: Claude 연결 (starworks addition, GPL-3.0)
//
// Lets the user's own AI app drive this page through the starcad-mcp program on
// the same computer. The shared link script (/tools/starcad-mcp/swlink.js on the
// home page, MIT) carries the messages and stays off until the user turns it on
// (?mcp=1); this file only translates its tool calls into window.ocsControl
// requests. Tools: draft_help, draft_run, draft_read, draft_request,
// draft_screenshot, draft_open, draft_save, draft_show_cam.
(() => {
  const param = new URLSearchParams(location.search);
  if (param.get("embed") === "1") return;
  // CAM 은 이 화면 안에 끼워지므로 함께 켜고 끈다
  try {
    if (param.get("mcp") === "1") localStorage.setItem("swlink.cam", "1");
    if (param.get("mcp") === "0") localStorage.removeItem("swlink.cam");
  } catch {}

  const HELP = `2D CAD guide (AutoCAD-style commands, mm, degrees)
draft_run takes complete one-line commands: the name, then the answers to its prompts, separated by spaces.
Points: x,y absolute; @dx,dy relative; @length<angle polar.
  RECTANG 0,0 120,80 | CIRCLE 60,40 15 | LINE 0,0 100,0 100,50 | PLINE 0,0 50,0 50,30 C | ARC 0,0 5,5 10,0 (3 points)
  -LAYER M HOLE (make and set current) | TEXT 10,10 5 0 words (point, height, angle, text)
  DIMLINEAR 0,0 120,0 60,-15 | ZOOM E | UNDO | ERASE, MOVE, COPY, OFFSET, FILLET, TRIM, HATCH ... : see draft_help with the command name
A command that ends early adds nothing: check "added" in the reply and read the entity back.
Exact editing by handle is easier with draft_request than with picks:
  {"op":"entities_create","entities":[{"type":"Circle","center":[60,40,0],"radius":15,"layer":"HOLE"}]}   types Line, Circle, Arc, LwPolyline(vertices, closed), Text, MText, Point, Insert, Hatch(boundary), Spline
  {"op":"entities_delete","handles":["87"]}   {"op":"entities_set","handles":["87"],"layer":"HOLE","color":1}
  {"op":"entities_transform","handles":["87"],"action":"move","vector":[10,0]}   copy; rotate center,angle_deg; scale center,factor; mirror axis; array rows,columns,row_spacing,column_spacing
  {"op":"new"} new drawing tab   {"op":"activate","document_id":2}   {"op":"undo"}   {"op":"redo"}
draft_read: op query with parameters type, layer, handles, bounds [x0,y0,x1,y1], near [x,y], limit, offset, detail summary|geometry|full; also state, layers, layouts, header, measure (handles), records, record_schema, audit, xrefs.
For machining: draw each outline as one closed polyline or touching lines and arcs, holes as circles, no duplicates; then use cam_info.
draft_help topic "commands" lists every command name.`;

  let count = 0;
  const ask = async (q, timeoutMs = 120000) => {
    const r = await window.ocsControl.request({ request_id: `swmcp${++count}-${Date.now()}`, ...q }, { timeoutMs, pollMs: 15 });
    return r;
  };
  const why = (r) => [r.code, r.error].filter(Boolean).join(": ") || "failed";
  const current = (s) => s.documents?.find((d) => d.id === s.document_id);
  const brief = (s) => ({
    document_id: s.document_id, documents: s.documents, layout: s.layout, selection: s.selection,
    command: s.command, dialog: s.modal, block_editor: s.block_editor, read_only: s.read_only, version: s.version,
  });
  const json = (v) => JSON.stringify(v);

  /** 고칠 수 있는 도면을 준비한다. 사용자가 하던 일이 있으면 건드리지 않는다 */
  async function drawing(create) {
    let s = await ask({ op: "state" });
    if (s.modal && current(s)?.start) { await ask({ op: "action", name: "close_modal" }); s = await ask({ op: "state" }); }
    if (s.modal) throw new Error(`A dialog is open in the 2D CAD (${json(s.modal)}). Ask the user to finish it, or close it with draft_request {"op":"action","name":"close_modal"} if they agree.`);
    if (s.command) throw new Error(`The user is in the middle of a command (${json(s.command).slice(0, 200)}). Wait, or ask the user to press Esc.`);
    if (s.text_editor || s.mtext_editor) throw new Error("The user is typing text in the drawing. Wait until it is finished.");
    if (current(s)?.start) {
      if (!create) throw new Error("No drawing is open. Draw with draft_run or open a file with draft_open.");
      const r = await ask({ op: "new" });
      if (!r.ok) throw new Error(why(r));
      s = await ask({ op: "state" });
    }
    return s;
  }

  const tools = {
    async draft_help({ topic } = {}) {
      if (!topic) return { text: HELP };
      if (topic === "commands") {
        const r = await ask({ op: "commands" });
        const names = (r.commands || []).map((c) => (typeof c === "string" ? c : c.name));
        return { text: names.join(" ") };
      }
      const r = await ask({ op: "commands", name: String(topic).toUpperCase() });
      if (!r.ok) throw new Error(why(r));
      return { text: JSON.stringify(r.command, null, 1) };
    },
    async draft_run({ commands }) {
      if (!Array.isArray(commands) || !commands.length) throw new Error("commands must be a list of text lines");
      const s = await drawing(true), out = [];
      let ok = true;
      for (const cmd of commands) {
        const r = await ask({ op: "run", cmd: String(cmd), document_id: s.document_id });
        const by = (k) => (r.changes || []).filter((c) => c.kind === k).map((c) => c.handle);
        const note = [["added", "Added"], ["changed", "Modified"], ["removed", "Removed"]].map(([n, k]) => [n, by(k)]).filter(([, v]) => v.length)
          .map(([n, v]) => `${n} ${v.slice(0, 20).join(",")}${v.length > 20 ? ` and ${v.length - 20} more` : ""}`).join("; ");
        ok = r.ok === true;
        out.push(`${ok ? "OK " : "ERR"} ${cmd}${ok ? (note ? " : " + note : "") : " : " + why(r)}`);
        if (r.state?.command) {
          await ask({ op: "cancel", document_id: s.document_id });
          if (ok) { ok = false; out.push("ERR the command was waiting for more input and was cancelled: " + json(r.state.command).slice(0, 300)); }
        }
        if (!ok) break;
      }
      if (out.length < commands.length && !ok) out.push(`Stopped: ${commands.length - out.filter((l) => !l.startsWith("ERR the")).length} command(s) not run.`);
      return { ok, text: out.join("\n"), ...(ok ? {} : { error: out.join("\n") }) };
    },
    async draft_read({ op = "query", parameters = {} } = {}) {
      if (op === "state") return { text: JSON.stringify(brief(await ask({ op: "state" })), null, 1) };
      const s = await ask({ op: "state" });
      if (current(s)?.start) return { text: "No drawing is open yet." };
      const r = await ask({ document_id: s.document_id, ...(op === "query" ? { detail: "geometry", limit: 200 } : {}), ...parameters, op });
      if (r.ok === false) throw new Error(why(r));
      delete r.state;
      // 도형마다 늘 같은 값은 빼서 짧게 돌려준다
      if (op === "query") for (const e of r.entities || []) { if (e.space === "*Model_Space") { delete e.space; delete e.owner; } if (!e.constraints?.length) delete e.constraints; if (e.display_type === e.type) delete e.display_type; }
      return { text: (r.entities || []).length ? `${json({ ...r, entities: undefined })}\n${r.entities.map(json).join("\n")}` : json(r) };
    },
    async draft_request({ request }) {
      if (!request?.op) throw new Error('request needs an "op"');
      if (request.op === "capture") throw new Error("Use draft_screenshot on this page.");
      const s = await ask({ op: "state" });
      const r = await ask({ document_id: s.document_id, ...request });
      if (r.ok === false) throw new Error(why(r));
      const { state, ...rest } = r;
      return { text: json({ ...rest, ...(state ? { document_id: state.document_id, dialog: state.modal, command: state.command } : {}) }) };
    },
    async draft_screenshot({ fit = true } = {}) {
      const s = await ask({ op: "state" });
      if (fit && !current(s)?.start && !s.command && !s.modal) await ask({ op: "run", cmd: "ZOOM E", document_id: s.document_id });
      return { image: await window.SWLink.grab(document.querySelector("canvas")), text: `Drawing: ${current(s)?.title || ""}` };
    },
    async draft_open({ name, data_base64 }) {
      if (!/\.(dwg|dxf)$/i.test(name || "")) throw new Error("The 2D CAD opens .dwg and .dxf files.");
      const b = await ask({ op: "state" });
      if (b.modal && current(b)?.start) await ask({ op: "action", name: "close_modal" });
      const r = await ask({ op: "open", name, data_base64 }, 540000);
      if (!r.ok) throw new Error(why(r));
      const s = await ask({ op: "state" });
      await ask({ op: "run", cmd: "ZOOM E", document_id: s.document_id }).catch(() => {});
      const q = await ask({ op: "query", detail: "summary", limit: 1, document_id: s.document_id });
      return { text: `Opened ${name}: ${q.count ?? "?"} entities.` };
    },
    async draft_save({ name, version }) {
      const s = await drawing(false), format = /\.dwg$/i.test(name) ? "dwg" : /\.dxf$/i.test(name) ? "dxf" : null;
      if (!format) throw new Error("The file name must end in .dxf or .dwg.");
      const q = { op: "save", name, target_format: format, target_version: version || "AC1032", document_id: s.document_id };
      let r = await ask(q, 540000), lost = "";
      if (!r.ok && /loss|drop/i.test(`${r.code} ${r.error}`)) {
        const first = why(r);
        r = await ask({ ...q, allow_lossy: true, keep_dirty: true }, 540000);
        lost = ` Some records cannot be kept in this format (${first}). The open drawing still has them.`;
      }
      if (!r.ok) throw new Error(why(r));
      return { file: { data_base64: r.result.data_base64 }, text: `${format.toUpperCase()} ${q.target_version}.${lost}` };
    },
    async draft_show_cam() {
      if (!window.starworksCam) throw new Error("This 2D CAD page has no CAM window.");
      try { localStorage.setItem("swlink.cam", "1"); } catch {}
      window.starworksCam.show("split");
      return { text: "The CAM is open beside the drawing." };
    },
  };

  const s = document.createElement("script");
  s.src = "/tools/starcad-mcp/swlink.js";
  s.onload = () => window.SWLink.serve("draft", (tool, args) => {
    if (!Object.hasOwn(tools, tool)) throw new Error("unknown tool " + tool);
    return tools[tool](args);
  }, { ready: window.ocsControl.ready, also: ["cam"] });
  document.head.append(s);
})();
