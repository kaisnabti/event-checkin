// The door page: camera, buttons and saving. The rules live in door.js.
import { Door } from "./door.js";
import { issueTickets, toCsv } from "./ticket.js";

const $ = (id) => document.getElementById(id);
const KEY = "door-checkin-v1";
let door = null;
let event_ = null;

// Storage can be blocked (private mode) so every use is wrapped.
function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ event: event_, entries: door.entries })); } catch { /* keep working in memory */ }
}
function load() {
  try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; }
}

function start(ev, entries = {}) {
  if (!ev || !ev.secret || !ev.eventId || !Array.isArray(ev.guests)) throw new Error("This is not an event file.");
  event_ = ev;
  door = new Door({ ...ev, entries });
  $("eventName").textContent = ev.name || "Door check-in";
  $("setup").hidden = true;
  $("door").hidden = false;
  refresh();
  save();
}

function refresh() {
  $("inside").textContent = door.inside;
  $("left").textContent = door.capacity ? Math.max(0, door.capacity - door.inside) : "-";
  $("expected").textContent = door.guests.size;
  const log = $("log");
  log.replaceChildren();
  if (!door.log.length) {
    const li = document.createElement("li");
    li.className = "muted";
    li.textContent = "Nothing yet.";
    log.append(li);
  }
  for (const entry of door.log.slice(0, 12)) {
    const li = document.createElement("li");
    const text = document.createElement("span");
    text.textContent = `${entry.time}  ${entry.title}`;
    const tag = document.createElement("span");
    tag.className = "tag " + entry.status;
    tag.textContent = entry.status === "stop" ? "refused" : "in";
    li.append(text, tag);
    if (entry.status !== "stop" && door.entries[entry.id]) {
      const undo = document.createElement("button");
      undo.className = "plain";
      undo.textContent = "Undo";
      undo.addEventListener("click", () => { door.undo(entry.id); entry.title += " (undone)"; entry.status = "stop"; save(); refresh(); });
      li.append(undo);
    }
    log.append(li);
  }
}

function show(result) {
  const box = $("result");
  box.className = result.status;
  box.replaceChildren();
  const t = document.createElement("div"); t.className = "t"; t.textContent = result.title;
  const d = document.createElement("div"); d.className = "d"; d.textContent = result.detail;
  box.append(t, d);
  if (navigator.vibrate) navigator.vibrate(result.status === "stop" ? [120, 80, 120] : 60);
}

async function check(code) {
  const result = await door.scan(code);
  show(result);
  save();
  refresh();
}

// ---- camera ----
let stream = null;
let lastCode = "", lastTime = 0;
const canvas = document.createElement("canvas");

async function startCamera() {
  $("cameraError").textContent = "";
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
  } catch {
    $("cameraError").textContent = "The camera is not available. Allow camera access, or type the code instead.";
    return;
  }
  const video = $("video");
  video.srcObject = stream;
  video.hidden = false;
  await video.play();
  $("camera").textContent = "Stop camera";
  requestAnimationFrame(tick);
}

function stopCamera() {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
  $("video").hidden = true;
  $("camera").textContent = "Start camera";
}

function tick() {
  if (!stream) return;
  const video = $("video");
  if (video.readyState >= 2 && video.videoWidth) {
    // a smaller frame is plenty for a QR code and much faster to read
    const scale = Math.min(1, 640 / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const found = window.jsQR(frame.data, frame.width, frame.height, { inversionAttempts: "dontInvert" });
    const now = Date.now();
    // A ticket stays in front of the camera for a few seconds. Read it once,
    // and only accept the same code again after it has been out of view.
    if (found && found.data) {
      if (found.data !== lastCode) check(found.data);
      lastCode = found.data;
      lastTime = now;
    } else if (now - lastTime > 2000) {
      lastCode = "";
    }
  }
  setTimeout(() => requestAnimationFrame(tick), 120);
}

// ---- buttons ----
$("camera").addEventListener("click", () => (stream ? stopCamera() : startCamera()));

$("manual").addEventListener("submit", (e) => {
  e.preventDefault();
  const value = $("code").value.trim();
  if (value) check(value);
  $("code").value = "";
});

$("search").addEventListener("input", () => {
  const list = $("matches");
  list.replaceChildren();
  for (const g of door.search($("search").value)) {
    const li = document.createElement("li");
    const text = document.createElement("span");
    text.textContent = `${g.name} · ${g.type}`;
    li.append(text);
    if (g.inside) {
      const tag = document.createElement("span");
      tag.className = "tag stop";
      tag.textContent = "in at " + g.inside;
      li.append(tag);
    } else {
      // letting someone in by name skips the ticket, so it is logged as manual
      const b = document.createElement("button");
      b.className = "plain";
      b.textContent = "Let in after ID check";
      b.addEventListener("click", () => {
        if (door.full) { show({ status: "stop", title: "Venue is full", detail: "Hold the queue." }); return; }
        const time = new Date().toTimeString();
        door.entries[g.id] = time.slice(0, 5);
        door.log.unshift({ time: time.slice(0, 8), status: "ok", title: g.name + " (by name)", id: g.id });
        show({ status: "ok", title: g.name, detail: "Let in by name" });
        save(); refresh();
        $("search").value = ""; list.replaceChildren();
      });
      li.append(b);
    }
    list.append(li);
  }
});

$("export").addEventListener("click", () => {
  const blob = new Blob([toCsv(door.report(), ["id", "name", "type", "entered"])], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${event_.eventId}-attendance.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
});

// two taps instead of a pop-up, so a slip of the thumb cannot wipe the night
let armed = false;
$("reset").addEventListener("click", () => {
  if (!armed) {
    armed = true;
    $("reset").textContent = "Tap again to erase";
    $("resetNote").textContent = "This removes the event and all scans from this device. Download the attendance first.";
    setTimeout(() => { armed = false; $("reset").textContent = "Close this event"; $("resetNote").textContent = ""; }, 5000);
    return;
  }
  stopCamera();
  try { localStorage.removeItem(KEY); } catch { /* nothing stored */ }
  location.reload();
});

$("eventFile").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try { start(JSON.parse(await file.text())); }
  catch (err) { $("setupError").textContent = "Could not open that file. " + (err.message || ""); }
});

$("demo").addEventListener("click", async () => {
  const secret = "demo-secret-not-for-real-events";
  const eventId = "demo-night";
  const list = "name,email,type\nAmira Haddad,,VIP\nBen Cole,,General\nChloe Diaz,,General\nDev Patel,,Guest list\nElla Novak,,General\n";
  const guests = await issueTickets(secret, eventId, list);
  start({ name: "Demo night", eventId, secret, capacity: 4, guests: guests.map(({ id, name, type }) => ({ id, name, type })) });
  // show the demo codes so they can be typed or pasted
  const box = $("result");
  box.querySelector(".d").textContent = "Demo codes are listed under Last scans";
  const log = $("log");
  log.replaceChildren();
  for (const g of guests) {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.className = "plain";
    b.textContent = `Scan ${g.name}'s ticket`;
    b.addEventListener("click", () => check(g.code));
    li.append(b);
    log.append(li);
  }
});

// carry on after a refresh or a closed tab
const saved = load();
if (saved && saved.event) {
  try { start(saved.event, saved.entries || {}); } catch { /* bad saved data: show setup */ }
}
