"use strict";
/* =====================================================================
   FOURTEB SCHOOL FRONTEND  (plain JavaScript, no libraries)
   1) CONFIG  2) HELPERS  3) API  4) UI KIT  5) PAGES  6) ROUTER
   ===================================================================== */

/* ---------- 1) CONFIG ---------- */
const API_BASE_URL = "https://fourteb.onrender.com/fourteb/school";

/* Field names sent to / read from the backend. If your backend uses
   different names, change them HERE only. */
const FIELDS = {
  token: ["token", "accessToken", "jwt"],      // where the JWT is in the login response
  role: "role",
  login: { user: "email", pass: "password" },
  student: { first: "firstName", last: "lastName", other: "otherNames", gender: "gender", dob: "dateOfBirth", cls: "currentClass",
             gName: "guardianName", gPhone: "guardianPhone", gEmail: "guardianEmail", session: "academicSession", photo: "studentPhoto" },
  guardian: { first: "firstName", last: "lastName", phone: "phone", email: "email", address: "address", rel: "relationship" },
  staff: { first: "firstName", last: "lastName", email: "email", phone: "phone", role: "role", pass: "password" },
  session: { name: "name", start: "startDate", end: "endDate" },
  attendance: { student: "studentId", status: "status", date: "date", cls: "className" },
  link: { guardian: "guardianId", student: "studentId" },
  promote: { cls: "newClass", session: "academicSession" }
};
const CLASSES = ["Creche", "Nursery 1", "Nursery 2", "Primary 1", "Primary 2", "Primary 3", "Primary 4", "Primary 5"];
const STATUSES = ["Present", "Absent", "Late", "Excused"];
const S = FIELDS.student, G = FIELDS.guardian, T = FIELDS.staff, N = FIELDS.session, A = FIELDS.attendance;

/* ---------- 2) HELPERS ---------- */
const $ = s => document.querySelector(s);
/* Safe DOM builder: text is always inserted as text (no raw innerHTML). */
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k === "class" ? "class" : k, v === true ? "" : v);
  }
  kids.flat(2).forEach(x => e.append(x instanceof Node ? x : document.createTextNode(x ?? "")));
  return e;
};
const get = (o, p) => p.split(".").reduce((a, k) => a?.[k], o);
const fmt = v => (typeof v === "string" && /^\d{4}-\d\d-\d\dT/.test(v)) ? v.slice(0, 10) : v;
const val = (o, ...keys) => {
  for (const k of keys) { const v = get(o, k); if (v != null && v !== "") return typeof v === "object" ? (v.name || v.className || v._id || "") : fmt(v); }
  return "";
};
const idOf = o => o?._id ?? o?.id;
const pretty = k => String(k).replace(/([A-Z])/g, " $1").replace(/[_-]/g, " ").replace(/^./, c => c.toUpperCase());
const nm = o => val(o, "fullName", "name") || [val(o, S.first), val(o, S.last)].filter(Boolean).join(" ") || val(o, "email") || "Unnamed";
const isOn = o => o.isActive !== false && o.active !== false && !/inactive|deactivated/i.test(o.status || "");
const photoOf = o => { const p = o.photo || o.photoUrl || o.studentPhoto || o.image; return typeof p === "string" ? p : (p?.url || p?.secure_url || ""); };
/* Read arrays/objects from unknown response wrappers */
function list(r) {
  if (Array.isArray(r)) return r;
  for (const s of [r, r?.data]) {
    if (Array.isArray(s)) return s;
    if (s && typeof s === "object") for (const k in s) if (Array.isArray(s[k])) return s[k];
  }
  return [];
}
const obj = r => r?.data ?? r;
const nums = (o, p = "") => Object.entries(o || {}).flatMap(([k, v]) =>
  typeof v === "number" ? [[p + k, v]] : (v && typeof v === "object" && !Array.isArray(v)) ? nums(v, k + " ") : []);
/* GET /<resource>/:id  -> detail popup (uses the single-item endpoints) */
const detail = r => { const d = obj(r); if (d && idOf(d)) return d; return Object.values(d || {}).find(v => v && typeof v === "object" && !Array.isArray(v) && idOf(v)) || d; };
const viewById = async (path, o, title) => { try { showDetails(detail(await api(`${path}/${idOf(o)}`)), title || nm(o)); } catch (e) { toast(e.message, "err"); } };
const btn = (t, fn, cls = "") => h("button", { class: "btn sm " + cls, type: "button", onclick: fn }, t);

/* ---------- 3) API ---------- */
class ApiError extends Error { constructor(m, s) { super(m); this.status = s; } }
const token = () => localStorage.getItem("fb_token");
const user = () => { try { return JSON.parse(localStorage.getItem("fb_user")) || {}; } catch { return {}; } };

async function api(path, { method = "GET", body, form } = {}) {
  const ctl = new AbortController();
  const kill = setTimeout(() => ctl.abort(), 60000);                 // 60-second timeout
  const wake = setTimeout(() => $("#wake").hidden = false, 5000);    // Render free tier wake-up message
  const headers = {};
  if (token()) headers.Authorization = "Bearer " + token();
  let payload;
  if (form) payload = form;                                          // FormData: browser sets the boundary
  else if (body) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
  try {
    const res = await fetch(API_BASE_URL + path, { method, headers, body: payload, signal: ctl.signal });
    let data = null; try { data = await res.json(); } catch { /* no body */ }
    if (!res.ok) {
      if (res.status === 401 && path !== "/auth/login") { logout("Session expired. Please sign in again."); throw new ApiError("Session expired", 401); }
      if (res.status === 403) throw new ApiError("You don't have permission to do that.", 403);
      throw new ApiError(data?.message || (res.status >= 500 ? "Something went wrong on the server. Please try again." : "Request failed (" + res.status + ")"), res.status);
    }
    return data;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(e.name === "AbortError" ? "The request timed out. Please retry." : "Network problem. Check your connection and retry.");
  } finally { clearTimeout(kill); clearTimeout(wake); $("#wake").hidden = true; }
}

/* ---------- 4) UI KIT ---------- */
function toast(msg, type = "") {
  const t = h("div", { class: "toast " + type, role: "status" }, msg);
  $("#toasts").append(t); setTimeout(() => t.remove(), 4000);
}
/* Show spinner, run fn(box), show error + Retry on failure */
async function guard(box, fn) {
  box.replaceChildren(h("div", { class: "spin", role: "status", "aria-label": "Loading" }));
  try { await fn(box); }
  catch (e) { box.replaceChildren(h("div", { class: "err" }, h("p", {}, e.message), h("button", { class: "btn", onclick: () => guard(box, fn) }, "Retry"))); }
}
async function act(fn, okMsg, after) {
  try { await fn(); if (okMsg) toast(okMsg); after && after(); } catch (e) { toast(e.message, "err"); }
}
function modal(title, ...content) {
  const m = $("#modal");
  m.replaceChildren(h("div", { class: "mbox", role: "dialog", "aria-modal": "true", "aria-label": title },
    h("div", { class: "mh" }, h("h3", {}, title), h("button", { class: "x", "aria-label": "Close", onclick: closeModal }, "×")),
    h("div", { class: "mb" }, content)));
  m.hidden = false;
  (m.querySelector("input,select") || m.querySelector(".x")).focus();
}
const closeModal = () => { $("#modal").hidden = true; $("#modal").replaceChildren(); };
function confirmBox(msg) {
  return new Promise(res => {
    const c = $("#confirm"), done = v => { c.hidden = true; c.replaceChildren(); res(v); };
    c.replaceChildren(h("div", { class: "mbox", role: "alertdialog", "aria-modal": "true" },
      h("div", { class: "mb" }, h("p", {}, msg), h("div", { class: "row" }, btn("Yes, continue", () => done(true)), btn("Cancel", () => done(false), "ghost")))));
    c.hidden = false; c.querySelector("button").focus();
  });
}
document.addEventListener("keydown", e => { if (e.key === "Escape") { $("#confirm").hidden ? closeModal() : $("#confirm button.ghost")?.click(); } });
$("#modal").addEventListener("mousedown", e => { if (e.target.id === "modal") closeModal(); });

/* Form modal: fields = [{n,l,t,o,r}] ; validates, then calls onSubmit(dataOrFormData) */
function formModal({ title, fields, values = {}, multipart, submit = "Save changes" }, onSubmit) {
  const form = h("form", { novalidate: true });
  fields.forEach(f => {
    const id = "f_" + f.n;
    const inp = f.t === "select"
      ? h("select", { id, name: f.n }, h("option", { value: "" }, "Select…"), f.o.map(x => h("option", { value: x }, x)))
      : h("input", { id, name: f.n, type: f.t || "text", accept: f.t === "file" ? "image/jpeg,image/png" : null, autocomplete: "off" });
    const v = values[f.n];
    const field = f.t === "password" ? pwWrap(inp) : inp;
    if (f.t !== "file" && f.t !== "password" && v != null && typeof v !== "object") inp.value = f.t === "date" ? String(v).slice(0, 10) : v;
    const lab = h("label", { for: id, class: "fld" }, f.l + (f.r ? " *" : ""), field, h("small", { class: "fe" }));
    if (f.t === "file") {
      const pv = h("img", { class: "pv", alt: "Photo preview", hidden: true });
      inp.onchange = () => { const file = inp.files[0]; pv.hidden = !file; if (file) pv.src = URL.createObjectURL(file); };
      lab.append(pv);
    }
    form.append(lab);
  });
  const sb = h("button", { class: "btn", type: "submit" }, submit);
  form.append(sb);
  form.onsubmit = async e => {
    e.preventDefault();
    let ok = true; const data = {}, fd = new FormData();
    fields.forEach(f => {
      const inp = form.elements[f.n], fe = inp.closest("label").querySelector(".fe");
      const v = f.t === "file" ? inp.files[0] : inp.value.trim();
      let msg = "";
      if (f.r && !v) msg = "This field is required.";
      else if (f.t === "email" && v && !/^\S+@\S+\.\S+$/.test(v)) msg = "Enter a valid email address.";
      else if (f.t === "file" && v) { if (!/^image\/(jpeg|png)$/.test(v.type)) msg = "Choose a JPG or PNG image."; else if (v.size > 5 * 1048576) msg = "Image must be under 5 MB."; }
      fe.textContent = msg; if (msg) ok = false; else if (v) { data[f.n] = v; fd.append(f.n, v); }
    });
    if (!ok) return;
    sb.disabled = true;
    try { await onSubmit(multipart ? fd : data); closeModal(); } catch (err) { toast(err.message, "err"); sb.disabled = false; }
  };
  modal(title, form);
}

/* Password field with a show/hide (eye) button */
const EYE = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
function pwWrap(inp) {
  const w = h("span", { class: "pw" });
  if (inp.parentNode) inp.replaceWith(w);
  const b = h("button", { type: "button", class: "eye", "aria-label": "Show password", "aria-pressed": "false" });
  b.innerHTML = EYE;                                   // static icon markup only, never API data
  b.onclick = () => {
    const show = inp.type === "password";
    inp.type = show ? "text" : "password";
    b.innerHTML = show ? EYE_OFF : EYE;
    b.setAttribute("aria-label", show ? "Hide password" : "Show password"); b.setAttribute("aria-pressed", String(show));
  };
  w.append(inp, b); return w;
}
function kv(o) {
  return h("dl", { class: "kv" }, Object.entries(o || {}).filter(([, v]) => v !== null && typeof v !== "object")
    .map(([k, v]) => [h("dt", {}, pretty(k)), h("dd", {}, String(fmt(v)))]));
}
function showDetails(o, title) {
  const p = photoOf(o);
  modal(title || nm(o), p ? h("img", { class: "pv", src: p, alt: "Photo of " + nm(o) }) : "", kv(o));
}
/* Searchable, paginated table. cols = [[label, fn(o) -> text|Node]] */
function listView(rows, cols, actions, per = 10) {
  const q = h("input", { type: "search", class: "search", placeholder: "Search…", "aria-label": "Search" });
  const tb = h("div", { class: "tw" }), pg = h("div", { class: "pager" });
  let page = 0, f = rows;
  const draw = () => {
    const pages = Math.max(1, Math.ceil(f.length / per));
    const t = h("table", {},
      h("thead", {}, h("tr", {}, cols.map(c => h("th", { scope: "col" }, c[0])), actions ? h("th", { scope: "col" }, "Actions") : "")),
      h("tbody", {}, f.slice(page * per, page * per + per).map(o => h("tr", {},
        cols.map(c => { const v = c[1](o); return h("td", { "data-l": c[0] }, v instanceof Node ? v : String(v ?? "")); }),
        actions ? h("td", { "data-l": "Actions", class: "acts" }, actions(o)) : ""))));
    tb.replaceChildren(f.length ? t : h("p", { class: "empty" }, rows.length ? "No matches. Try a different search." : "Nothing here yet."));
    pg.replaceChildren(
      h("button", { class: "btn sm ghost", disabled: page === 0, onclick: () => { page--; draw(); } }, "Previous"),
      h("span", {}, `Page ${page + 1} of ${pages} (${f.length})`),
      h("button", { class: "btn sm ghost", disabled: page >= pages - 1, onclick: () => { page++; draw(); } }, "Next"));
  };
  q.oninput = () => { const s = q.value.toLowerCase(); f = rows.filter(o => JSON.stringify(o).toLowerCase().includes(s)); page = 0; draw(); };
  draw();
  return h("div", {}, q, tb, pg);
}
function bars(d) {
  let items = Array.isArray(d) ? d : list(d);
  let pairs = items.length ? items.map(i => [String(val(i, "className", "name", "_id", "class", "label")), Number(val(i, "totalStudents", "count", "total", "students", "studentCount")) || 0])
    : Object.entries(d || {}).filter(([, v]) => typeof v === "number");
  const max = Math.max(1, ...pairs.map(p => p[1]));
  return pairs.length ? h("div", {}, pairs.map(([l, c]) => h("div", { class: "bar-row" }, h("span", {}, l), h("i", { style: `width:${Math.max(3, c / max * 100)}%` }), h("b", {}, c))))
    : h("p", { class: "empty" }, "No data yet.");
}
const statusSel = v => h("select", { "aria-label": "Status" }, STATUSES.map(s => h("option", { value: s, selected: s === v }, s)));

/* ---------- 5) PAGES ---------- */
const pages = {};

pages.dashboard = box => {
  const cards = h("div", { class: "grid" }), dist = h("div", { class: "card" }), att = h("div", { class: "card" });
  const rs = h("div", { class: "card" }), rt = h("div", { class: "card" });
  box.append(h("h2", {}, "Dashboard"), cards, h("div", { class: "two", style: "margin-top:1rem" }, dist, att), h("div", { class: "two", style: "margin-top:1rem" }, rs, rt));
  guard(cards, async c => c.replaceChildren(...nums(obj(await api("/dashboard/overview"))).map(([k, v]) => h("div", { class: "card stat" }, h("b", {}, v), h("span", {}, pretty(k))))));
  guard(dist, async d => d.replaceChildren(h("h3", {}, "Students by class"), bars(obj(await api("/dashboard/class-distribution")))));
  guard(att, async d => { const n = nums(obj(await api("/dashboard/attendance-today")));
    d.replaceChildren(h("h3", {}, "Attendance today"), ...(n.length ? n.map(([k, v]) => h("span", { class: "chip" }, pretty(k) + ": " + v)) : [h("p", { class: "empty" }, "No attendance marked yet today.")])); });
  const recent = (box, title, path) => guard(box, async d => { const r = list(await api(path));
    d.replaceChildren(h("h3", {}, title), r.length ? h("ul", { class: "ul" }, r.map(o => h("li", {}, h("b", {}, nm(o)), " ", val(o, S.cls, T.role)))) : h("p", { class: "empty" }, "Nothing here yet.")); });
  recent(rs, "Recent students", "/dashboard/recent-students");
  recent(rt, "Recent staff", "/dashboard/recent-staff");
};

/* Generic add/edit forms for a resource */
const crud = (path, fields, single, multipart) => ({
  add: rl => formModal({ title: "Add " + single, fields, multipart, submit: "Save " + single },
    d => api(path, d instanceof FormData ? { method: "POST", form: d } : { method: "POST", body: d }).then(() => { toast("Saved"); rl(); })),
  edit: (o, rl) => formModal({ title: "Edit " + single, fields: fields.filter(f => !f.noEdit && f.t !== "file"), values: o },
    d => api(`${path}/${idOf(o)}`, { method: "PUT", body: d }).then(() => {
      toast("Updated");
      if (path === "/staff" && String(idOf(o)) === String(user().id ?? user()._id)) { localStorage.setItem("fb_user", JSON.stringify({ ...user(), ...d })); $("#who").textContent = nm(user()); }
      rl(); }))
});
const toggleBtn = (path, o, rl, deleteOff) => isOn(o)
  ? btn("Deactivate", async () => { if (await confirmBox("Deactivate " + nm(o) + "?")) act(() => api(`${path}/${idOf(o)}` + (deleteOff ? "" : "/deactivate"), { method: deleteOff ? "DELETE" : "PATCH" }), "Deactivated", rl); }, "warn")
  : btn("Reactivate", () => act(() => api(`${path}/${idOf(o)}/reactivate`, { method: "PATCH" }), "Reactivated", rl));

function resource(R) {
  return box => {
    const body = h("div");
    const reload = () => guard(body, async b => b.replaceChildren(listView(list(await api(R.path + (R.q || ""))), R.cols, o => R.actions(o, reload))));
    box.append(h("div", { class: "bar" }, h("h2", {}, R.title), h("button", { class: "btn", onclick: () => R.add(reload) }, "Add " + R.single)), body);
    reload();
  };
}
const status = o => h("span", { class: "bd " + (isOn(o) ? "on" : "off") }, isOn(o) ? "Active" : "Inactive");

/* Students */
const studentFields = [
  { n: S.first, l: "First name", r: 1 }, { n: S.last, l: "Last name", r: 1 }, { n: S.other, l: "Other names" },
  { n: S.gender, l: "Gender", t: "select", o: ["Male", "Female"], r: 1 }, { n: S.dob, l: "Date of birth", t: "date", r: 1 },
  { n: S.cls, l: "Class", t: "select", o: CLASSES, r: 1, noEdit: 1 },
  { n: S.session, l: "Academic session (e.g. 2026/2027)", r: 1, noEdit: 1 },
  { n: S.gName, l: "Guardian name", r: 1 }, { n: S.gPhone, l: "Guardian phone", t: "tel", r: 1 }, { n: S.gEmail, l: "Guardian email", t: "email" },
  { n: S.photo, l: "Photo (JPG or PNG)", t: "file", r: 1 }];
const sCrud = crud("/students", studentFields, "student", true);
pages.students = resource({
  title: "Students", single: "student", path: "/students", q: "?limit=100", add: sCrud.add,
  cols: [["Photo", o => photoOf(o) ? h("img", { class: "av", src: photoOf(o), alt: "" }) : ""], ["Name", nm], ["Admission no.", o => val(o, "admissionNumber")], ["Class", o => val(o, S.cls)], ["Gender", o => val(o, S.gender)], ["Status", status]],
  actions: (o, rl) => [
    btn("View", () => viewById("/students", o)), btn("Guardians & PDF", () => studentRecord(o)), btn("Edit", () => sCrud.edit(o, rl)),
    btn("Promote", () => formModal({ title: "Promote " + nm(o), fields: [{ n: FIELDS.promote.cls, l: "New class", t: "select", o: CLASSES, r: 1 }, { n: FIELDS.promote.session, l: "Academic session (e.g. 2027/2028)", r: 1 }], submit: "Promote student" },
      d => api(`/students/${idOf(o)}/promote`, { method: "PATCH", body: d }).then(() => { toast("Promoted"); rl(); }))),
    btn("Photo", () => formModal({ title: "Change photo", fields: [{ n: S.photo, l: "New photo", t: "file", r: 1 }], multipart: true, submit: "Upload photo" },
      d => api(`/students/${idOf(o)}/photo`, { method: "PATCH", form: d }).then(() => { toast("Photo updated"); rl(); }))),
    toggleBtn("/students", o, rl)]
});

/* Guardians (with link / unlink) */
/* Link / unlink panel: POST /guardians/link-student and DELETE /guardians/unlink-student */
function linkPanel(box, c) {
  const draw = () => guard(box, async b => {
    const linked = list(await api(c.path)), all = list(await api(c.allPath));
    const sel = h("select", { "aria-label": c.pick }, h("option", { value: "" }, c.pick), all.map(x => h("option", { value: idOf(x) }, c.label(x))));
    const base = { [c.selfKey]: c.selfId };
    b.replaceChildren(
      linked.length ? h("ul", { class: "ul" }, linked.map(x => h("li", {}, c.label(x), " ",
        btn("Unlink", () => act(() => api("/guardians/unlink-student", { method: "DELETE", body: { ...base, [c.otherKey]: idOf(x) } }), "Unlinked", draw), "warn")))) : h("p", { class: "empty" }, c.none),
      h("div", { class: "row" }, sel, btn("Link", () => sel.value
        ? act(() => api("/guardians/link-student", { method: "POST", body: { ...base, [c.otherKey]: sel.value } }), "Linked", draw)
        : toast("Select one first.", "err"))));
  });
  draw();
}
function guardianStudents(g) {
  const box = h("div"); modal("Students of " + nm(g), box);
  linkPanel(box, { path: `/guardians/${idOf(g)}/students`, allPath: "/students?limit=100", selfId: idOf(g), selfKey: FIELDS.link.guardian, otherKey: FIELDS.link.student,
    label: x => nm(x) + (val(x, S.cls) ? " (" + val(x, S.cls) + ")" : ""), pick: "Select a student to link…", none: "No linked students yet." });
}
/* Student PDF record + guardians: POST /students/:id/generate-pdf, GET /students/:id/download-pdf, GET /students/:id/guardians */
async function downloadPdf(st) {
  try {
    const res = await fetch(`${API_BASE_URL}/students/${idOf(st)}/download-pdf`, { headers: { Authorization: "Bearer " + token() } });
    if (res.status === 404) { let m = "No PDF yet. Generate it first."; try { m = (await res.json()).message || m; } catch { /* ignore */ } throw new ApiError(m, 404); }
    if (!res.ok) throw new Error("download failed");
    const a = h("a", { href: URL.createObjectURL(await res.blob()), download: "student-" + nm(st).replace(/\s+/g, "-") + ".pdf" });
    document.body.append(a); a.click(); a.remove(); toast("Download started");
  } catch (e) {
    if (e instanceof ApiError) return toast(e.message, "err");
    const u = st.studentPDF?.url;                       // fall back to the stored Cloudinary link
    if (u) window.open(u, "_blank", "noopener"); else toast("Could not download the PDF. Generate it first.", "err");
  }
}
function studentRecord(st) {
  const pdfBox = h("div"), gBox = h("div");
  modal("Record: " + nm(st), h("h3", {}, "PDF record"), pdfBox, h("h3", { style: "margin-top:1rem" }, "Guardians"), gBox);
  const pdfDraw = () => pdfBox.replaceChildren(
    h("p", { class: "mut" }, st.studentPDF?.generatedAt ? "Last generated: " + fmt(st.studentPDF.generatedAt) : "No PDF generated yet."),
    h("div", { class: "row" },
      btn("Generate PDF", async () => { try { const r = obj(await api(`/students/${idOf(st)}/generate-pdf`, { method: "POST" })); st.studentPDF = { url: r.pdfUrl, generatedAt: r.generatedAt }; toast("PDF generated"); pdfDraw(); } catch (e) { toast(e.message, "err"); } }),
      btn("Download PDF", () => downloadPdf(st), "ghost")));
  pdfDraw();
  linkPanel(gBox, { path: `/students/${idOf(st)}/guardians`, allPath: "/guardians", selfId: idOf(st), selfKey: FIELDS.link.student, otherKey: FIELDS.link.guardian,
    label: x => nm(x), pick: "Select a guardian to link…", none: "No linked guardians yet." });
}
const gFields = [{ n: G.first, l: "First name", r: 1 }, { n: G.last, l: "Last name", r: 1 }, { n: G.phone, l: "Phone", t: "tel", r: 1 }, { n: G.email, l: "Email", t: "email" }, { n: G.address, l: "Address" },
  { n: G.rel, l: "Relationship to child", t: "select", o: ["Father", "Mother", "Uncle", "Aunt", "Grandfather", "Grandmother", "Other"], r: 1 }];
const gCrud = crud("/guardians", gFields, "guardian");
pages.guardians = resource({
  title: "Guardians", single: "guardian", path: "/guardians", add: gCrud.add,
  cols: [["Name", nm], ["Phone", o => val(o, G.phone)], ["Email", o => val(o, G.email)], ["Status", status]],
  actions: (o, rl) => [btn("View", () => viewById("/guardians", o)), btn("Students", () => guardianStudents(o)), btn("Edit", () => gCrud.edit(o, rl)), toggleBtn("/guardians", o, rl)]
});

/* Staff */
const tCrud = crud("/staff", [{ n: T.first, l: "First name", r: 1 }, { n: T.last, l: "Last name", r: 1 }, { n: T.email, l: "Email", t: "email", r: 1 }, { n: T.phone, l: "Phone", t: "tel" },
  { n: T.role, l: "Role", t: "select", o: ["admin", "registrar", "teacher", "accountant"], r: 1, noEdit: 1 },
  { n: T.pass, l: "Password (min 8 characters)", t: "password", r: 1, noEdit: 1 }], "staff member");
pages.staff = resource({
  title: "Staff", single: "staff member", path: "/staff", q: "?limit=100", add: tCrud.add,
  cols: [["Name", nm], ["Email", o => val(o, T.email)], ["Role", o => val(o, T.role)], ["Status", status]],
  actions: (o, rl) => [btn("View", () => viewById("/staff", o)), btn("Edit", () => tCrud.edit(o, rl)), toggleBtn("/staff", o, rl, true)]
});

/* Academic sessions */
const sesCrud = crud("/academic-sessions", [{ n: N.name, l: "Session name (e.g. 2026/2027)", r: 1 }, { n: N.start, l: "Start date", t: "date", r: 1 }, { n: N.end, l: "End date", t: "date", r: 1 }], "session");
pages.sessions = resource({
  title: "Academic sessions", single: "session", path: "/academic-sessions", add: sesCrud.add,
  cols: [["Session", o => val(o, N.name, "name")], ["Start", o => val(o, N.start)], ["End", o => val(o, N.end)], ["Current", o => (o.isCurrent || o.current) ? "Yes" : "No"], ["Status", status]],
  actions: (o, rl) => [btn("View", () => viewById("/academic-sessions", o, val(o, N.name, "name"))), btn("Edit", () => sesCrud.edit(o, rl)),
    btn("Set current", () => act(() => api(`/academic-sessions/${idOf(o)}/set-current`, { method: "PATCH" }), "Current session updated", rl), "ghost"),
    toggleBtn("/academic-sessions", o, rl)]
});

/* Classes */
pages.classes = box => {
  const grid = h("div", { class: "grid" }), det = h("div", { class: "card", style: "margin-top:1rem", hidden: true }), sum = h("div", { class: "card", style: "margin-top:1rem" });
  box.append(h("h2", {}, "Classes"), grid, det, sum);
  guard(grid, async g => {
    const rows = list(await api("/classes"));
    const cards = (rows.length ? rows : CLASSES.map(c => ({ className: c }))).map(c => {
      const name = String(val(c, "className", "name", "_id", "class")), count = val(c, "totalStudents", "count", "total", "studentCount", "students");
      return h("button", { class: "card cls", type: "button", onclick: () => { det.hidden = false;
        guard(det, async d => d.replaceChildren(h("h3", {}, name + " students"), listView(list(await api("/classes/" + encodeURIComponent(name) + "/students")), [["Name", nm], ["Gender", o => val(o, S.gender)], ["Status", status]]))); } },
        h("b", {}, count === "" ? "–" : count), name);
    });
    g.replaceChildren(...cards);
  });
  guard(sum, async s => s.replaceChildren(h("h3", {}, "Class summary"), bars(obj(await api("/classes/summary")))));
};

/* Attendance */
async function records(s) {
  const box = h("div");
  modal("Attendance: " + nm(s), box);
  const draw = () => guard(box, async b => {
    const [r, sm] = await Promise.all([api("/attendance/student/" + idOf(s)), api("/attendance/student/" + idOf(s) + "/summary")]);
    const rows = list(r), chips = nums(obj(sm));
    b.replaceChildren(h("div", {}, chips.map(([k, v]) => h("span", { class: "chip" }, pretty(k) + ": " + v))),
      rows.length ? h("ul", { class: "ul" }, rows.map(a => { const sel = statusSel(val(a, A.status));
        return h("li", {}, h("b", {}, val(a, A.date, "createdAt")), sel,
          btn("Update", () => act(() => api("/attendance/" + idOf(a), { method: "PUT", body: { [A.status]: sel.value } }), "Updated")),
          role() === "teacher" ? "" : btn("Delete", async () => { if (await confirmBox("Delete this attendance record?")) act(() => api("/attendance/" + idOf(a), { method: "DELETE" }), "Deleted", draw); }, "warn")); }))
        : h("p", { class: "empty" }, "No attendance records yet."));
  });
  draw();
}
pages.attendance = box => {
  const cls = h("select", { "aria-label": "Class" }, CLASSES.map(c => h("option", { value: c }, c)));
  const dt = h("input", { type: "date", value: new Date().toISOString().slice(0, 10), "aria-label": "Date" }), area = h("div");
  const load = () => guard(area, async a => {
    const st = list(await api("/classes/" + encodeURIComponent(cls.value) + "/students"));
    if (!st.length) { a.replaceChildren(h("p", { class: "empty" }, "No students in " + cls.value + " yet.")); return; }
    const sels = st.map(() => statusSel("Present"));
    try {   // GET /attendance/class : show what is already saved for this class and date
      const saved = list(await api(`/attendance/class?${A.cls}=${encodeURIComponent(cls.value)}&${A.date}=${dt.value}`));
      saved.forEach(rec => {
        const sv = get(rec, A.student) ?? rec.student, sid = (sv && typeof sv === "object") ? idOf(sv) : sv;
        const i = st.findIndex(x => String(idOf(x)) === String(sid)), v = val(rec, A.status);
        if (i > -1 && STATUSES.includes(v)) sels[i].value = v;
      });
    } catch { /* nothing saved yet, or no access */ }
    const save = async () => {
      if (!dt.value) return toast("Choose a date.", "err");
      let ok = 0, fail = 0;
      for (let i = 0; i < st.length; i++) {
        try { await api("/attendance", { method: "POST", body: { [A.student]: idOf(st[i]), [A.status]: sels[i].value, [A.date]: dt.value, [A.cls]: cls.value } }); ok++; }
        catch (e) { fail++; if (fail === 1) toast(nm(st[i]) + ": " + e.message, "err"); }
      }
      if (ok) toast(`Saved attendance for ${ok} student${ok > 1 ? "s" : ""}`);
    };
    a.replaceChildren(h("div", { class: "tw" }, h("table", {}, h("thead", {}, h("tr", {}, ["Student", "Status", "History"].map(x => h("th", { scope: "col" }, x)))),
      h("tbody", {}, st.map((s, i) => h("tr", {}, h("td", { "data-l": "Student" }, nm(s)), h("td", { "data-l": "Status" }, sels[i]), h("td", { "data-l": "History" }, btn("Records", () => records(s), "ghost"))))))),
      h("div", { class: "row" }, h("button", { class: "btn", onclick: save }, "Save attendance")));
  });
  box.append(h("h2", {}, "Attendance"), h("div", { class: "row" }, cls, dt, h("button", { class: "btn", onclick: load }, "Load class")), area);
};

/* API check: calls every read-only (GET) endpoint from the documentation and reports status, count and field names.
   It never creates, edits or deletes anything. */
pages.apicheck = box => {
  const out = h("div"), run = h("button", { class: "btn", onclick: go }, "Run check");
  box.append(h("h2", {}, "API check"),
    h("p", { class: "mut" }, "Calls every read-only (GET) endpoint in the API documentation and shows the result and the real field names. Nothing is changed. Admin only."), run, out);
  const up = h("input", { type: "file", accept: "image/jpeg,image/png", "aria-label": "Photo to test" }), upOut = h("div");
  box.append(h("div", { class: "card", style: "margin-top:1.2rem" }, h("h3", {}, "Photo upload test"),
    h("p", { class: "mut" }, "Calls POST /upload-test to confirm photos reach Cloudinary. This uploads one image to your Cloudinary account."),
    h("div", { class: "row" }, up, btn("Upload test photo", async () => {
      const f = up.files[0];
      if (!f) return toast("Choose a JPG or PNG first.", "err");
      if (!/^image\/(jpeg|png)$/.test(f.type) || f.size > 5 * 1048576) return toast("Use a JPG or PNG under 5 MB.", "err");
      const fd = new FormData(); fd.append(S.photo, f);
      try { const d = obj(await api("/upload-test", { method: "POST", form: fd })); toast("Upload works");
        upOut.replaceChildren(h("p", { class: "mut" }, "Uploaded: " + (d.imageUrl || "")), d.imageUrl ? h("img", { class: "pv", src: d.imageUrl, alt: "Uploaded test photo" }) : ""); }
      catch (e) { toast(e.message, "err"); }
    })), upOut));
  async function go() {
    run.disabled = true; const rows = [], today = new Date().toISOString().slice(0, 10);
    const draw = () => out.replaceChildren(listView(rows, [["Endpoint", o => "GET " + o.p], ["Result", o => h("span", { class: "bd " + (o.ok ? "on" : "off") }, o.ok ? "OK" : "Failed")], ["Time", o => o.ms + " ms"], ["Details", o => o.info]], null, 100));
    const chk = async p => {
      const t = performance.now(); let r = null, ok = true, info = "";
      try {
        r = await api(p); const l = list(r), d = obj(r);
        info = l.length ? `${l.length} item(s). Fields: ${Object.keys(l[0]).slice(0, 14).join(", ")}`
          : (d && typeof d === "object" ? "Fields: " + Object.keys(d).slice(0, 14).join(", ") : String(d ?? ""));
      } catch (e) { ok = false; info = e.message; }
      rows.push({ p, ok, ms: Math.round(performance.now() - t), info }); draw(); return r;
    };
    const first = r => idOf(list(r)[0]);
    await chk("/");
    for (const p of ["/test/protected", "/test/admin", "/test/registration"]) await chk(p);          // development routes
    const staff = await chk("/staff"), stu = await chk("/students"), guard1 = await chk("/guardians"), ses = await chk("/academic-sessions");
    await chk("/classes"); await chk("/classes/summary"); await chk("/classes/Primary%201/students");
    for (const p of ["overview", "class-distribution", "recent-students", "recent-staff", "attendance-today"]) await chk("/dashboard/" + p);
    await chk(`/attendance/class?${A.cls}=Primary%201&${A.date}=${today}`);
    if (first(staff)) await chk("/staff/" + first(staff));
    if (first(stu)) { const id = first(stu); await chk("/students/" + id); await chk(`/students/${id}/guardians`); await chk("/attendance/student/" + id); await chk(`/attendance/student/${id}/summary`); }
    if (first(guard1)) { const id = first(guard1); await chk("/guardians/" + id); await chk(`/guardians/${id}/students`); }
    if (first(ses)) await chk("/academic-sessions/" + first(ses));
    const bad = rows.filter(r => !r.ok).length;
    toast(bad ? bad + " endpoint(s) failed. See the table." : "All " + rows.length + " endpoints responded OK", bad ? "err" : "");
    run.disabled = false; run.textContent = "Run again";
  }
};

/* ---------- 6) ROUTER / AUTH / THEME ---------- */
/* Access follows the backend README: dashboard/staff/sessions = admin; students/classes/guardians = admin + registrar;
   attendance = admin + registrar + teacher. */
const NAV = [["dashboard", "Dashboard", ["admin"]], ["students", "Students", ["admin", "registrar"]], ["classes", "Classes", ["admin", "registrar"]],
  ["guardians", "Guardians", ["admin", "registrar"]], ["attendance", "Attendance", ["admin", "registrar", "teacher"]],
  ["staff", "Staff", ["admin"]], ["sessions", "Academic sessions", ["admin"]], ["apicheck", "API check", ["admin"]]];
const role = () => String(user()[FIELDS.role] || "").toLowerCase();
const allowed = r => !r || !role() || r.includes(role());
const home = () => (NAV.find(n => allowed(n[2])) || NAV[0])[0];   // first page this role may open

function logout(msg) {
  localStorage.removeItem("fb_token"); localStorage.removeItem("fb_user");
  location.hash = "#/login"; if (msg) toast(msg, "err"); route();
}
function route() {
  const hash = location.hash;
  if (!hash.startsWith("#/")) {                    // public website
    $("#site").hidden = false; $("#portal").hidden = true;
    if (hash.length > 1) try { $(hash)?.scrollIntoView(); } catch { /* ignore */ }
    return;
  }
  $("#site").hidden = true; $("#portal").hidden = false; window.scrollTo(0, 0);
  const page = hash.slice(2).split("?")[0] || (token() ? home() : "login");
  if (!token()) {                                   // protected: show login
    $("#appView").hidden = true; $("#loginView").hidden = false;
    if (page !== "login") location.hash = "#/login";
    return;
  }
  if (page === "login") { location.hash = "#/" + home(); return; }
  $("#loginView").hidden = true; $("#appView").hidden = false; $("#side").classList.remove("open");
  const u = user(); $("#who").textContent = nm(u) !== "Unnamed" ? nm(u) : ""; $("#who").title = role();
  $("#pnav").replaceChildren(...NAV.filter(n => allowed(n[2])).map(n => h("a", { href: "#/" + n[0], class: n[0] === page ? "on" : "", "aria-current": n[0] === page ? "page" : null }, n[1])));
  const view = $("#view"), def = NAV.find(n => n[0] === page);
  view.replaceChildren();
  if (!def || !pages[page]) view.append(h("h2", {}, "Page not found"), h("p", {}, "That page doesn't exist."), h("a", { class: "btn", href: "#/" + home() }, "Go back"));
  else if (!allowed(def[2])) {
    const first = NAV.find(n => allowed(n[2]));                 // send the user to a page their role can open
    if (first) { location.hash = "#/" + first[0]; return; }
    view.append(h("h2", {}, "No access"), h("p", {}, "Your role (" + role() + ") has no pages in this portal yet."));
  }
  else pages[page](view);
  view.focus();
}

/* Login */
$("#loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  const u = $("#lUser"), p = $("#lPass"), b = e.target.querySelector("button");
  const check = (i, m) => { i.nextElementSibling.textContent = i.value.trim() ? "" : m; return !!i.value.trim(); };
  if (![check(u, "Enter your email."), check(p, "Enter your password.")].every(Boolean)) return;
  b.disabled = true; b.textContent = "Signing in…";
  try {
    const r = await api("/auth/login", { method: "POST", body: { [FIELDS.login.user]: u.value.trim(), [FIELDS.login.pass]: p.value } });
    const d = obj(r) || {};
    const tk = FIELDS.token.map(k => r?.[k] || d?.[k]).find(Boolean);
    if (!tk) throw new ApiError("Signed in, but no token was returned. Check FIELDS.token in app.js.");
    localStorage.setItem("fb_token", tk);
    localStorage.setItem("fb_user", JSON.stringify(r?.user || d?.user || d || {}));
    p.value = ""; toast("Welcome back"); location.hash = "#/" + home(); route();
  } catch (err) { toast(err.message, "err"); }
  b.disabled = false; b.textContent = "Sign in";
});
$("#logoutBtn").onclick = () => logout();
pwWrap($("#lPass"));                                   // eye button on the login password

/* Theme, menus, start-up */
const setTheme = t => { document.documentElement.dataset.theme = t; try { localStorage.setItem("fb_theme", t); } catch { /* ignore */ } };
try { setTheme(localStorage.getItem("fb_theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")); } catch { setTheme("light"); }
document.querySelectorAll(".tg").forEach(b => b.onclick = () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));
$("#menuBtn").onclick = () => { const o = $("#nav").classList.toggle("open"); $("#menuBtn").setAttribute("aria-expanded", o); };
$("#nav").addEventListener("click", e => { if (e.target.closest("a")) $("#nav").classList.remove("open"); });
$("#pMenu").onclick = () => $("#side").classList.toggle("open");
$("#yr").textContent = new Date().getFullYear();
window.addEventListener("hashchange", route);
route();
/* Health check (wakes the free server early) */
api("/").then(r => $("#apiStatus").textContent = "Server: " + (r?.message || "online"))
  .catch(() => $("#apiStatus").textContent = "Server not reachable yet. You can still try to sign in.");
