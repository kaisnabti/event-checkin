// The organiser page: turns a guest list into signed tickets with QR codes.
import { issueTickets, toCsv } from "./ticket.js";

const $ = (id) => document.getElementById(id);
let made = null;

function randomSecret() {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");
}
$("secret").value = randomSecret();

function slug(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "event";
}

function download(name, text, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

function qrImage(text) {
  const qr = window.qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const img = document.createElement("img");
  img.src = qr.createDataURL(6, 12);
  img.alt = "QR code for ticket " + text.split(".")[1];
  return img;
}

$("csv").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (file) $("list").value = await file.text();
});

$("make").addEventListener("click", async () => {
  $("error").textContent = "";
  const name = $("name").value.trim() || "Event";
  const secret = $("secret").value.trim();
  if (secret.length < 16) { $("error").textContent = "The secret key needs at least 16 characters."; return; }
  let text = $("list").value.trim();
  if (!/^name\s*(,|$)/im.test(text.split("\n")[0])) text = "name,email,type\n" + text; // header is optional
  const eventId = slug(name) + "-" + new Date().toISOString().slice(0, 10);
  const guests = await issueTickets(secret, eventId, text);
  if (!guests.length) { $("error").textContent = "No guests found. Put one name on each line."; return; }
  made = { name, eventId, secret, capacity: Math.max(0, parseInt($("capacity").value, 10) || 0), guests };

  const box = $("tickets");
  box.replaceChildren();
  for (const g of guests) {
    const card = document.createElement("div");
    card.className = "ticket";
    const ev = document.createElement("div"); ev.className = "muted"; ev.textContent = name;
    const n = document.createElement("div"); n.className = "n"; n.textContent = g.name;
    const t = document.createElement("div"); t.className = "muted"; t.textContent = g.type;
    const c = document.createElement("code"); c.textContent = g.code;
    card.append(ev, n, t, qrImage(g.code), c);
    box.append(card);
  }
  $("summary").textContent = `${guests.length} tickets made for ${name}. Send each guest their own code or printed ticket.`;
  $("out").hidden = false;
});

$("eventFile").addEventListener("click", () => {
  // the door only needs names and types, so emails are left out
  const file = { ...made, guests: made.guests.map(({ id, name, type }) => ({ id, name, type })) };
  download(`${made.eventId}-door.json`, JSON.stringify(file, null, 1), "application/json");
});
$("codes").addEventListener("click", () => download(`${made.eventId}-codes.csv`, toCsv(made.guests, ["name", "email", "type", "code"]), "text/csv"));
$("print").addEventListener("click", () => window.print());
