// Making and checking ticket codes.
//
// A code looks like  DOOR1.K7Q2M4.X3F9A2B7C5D8E6G4
//                    prefix . ticket id . signature
// The signature is an HMAC-SHA256 of "event|id" made with the event's secret
// key, cut to 80 bits. Without the key nobody can invent a code that passes,
// so a photo-edited ticket fails at the door even with no internet.

const ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789"; // no 0/O or 1/I/L, easier to read aloud
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const PREFIX = "DOOR1";

const enc = new TextEncoder();

function base32(bytes) {
  let bits = "";
  for (const b of bytes) bits += b.toString(2).padStart(8, "0");
  let out = "";
  for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}

async function sign(secret, eventId, ticketId) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(eventId + "|" + ticketId));
  return base32(new Uint8Array(mac).slice(0, 10)); // 80 bits -> 16 characters
}

export function newTicketId(length = 6) {
  const limit = 256 - (256 % ALPHABET.length); // avoid bias towards the first letters
  let id = "";
  while (id.length < length) {
    for (const b of crypto.getRandomValues(new Uint8Array(length))) {
      if (b < limit && id.length < length) id += ALPHABET[b % ALPHABET.length];
    }
  }
  return id;
}

export async function makeCode(secret, eventId, ticketId) {
  return `${PREFIX}.${ticketId}.${await sign(secret, eventId, ticketId)}`;
}

// Returns the ticket id if the code is genuine for this event, otherwise null.
export async function verifyCode(secret, eventId, code) {
  const parts = String(code).trim().toUpperCase().split(".");
  if (parts.length !== 3 || parts[0] !== PREFIX) return null;
  const [, ticketId, signature] = parts;
  const expected = await sign(secret, eventId, ticketId);
  if (signature.length !== expected.length) return null;
  // compare every character so timing does not leak how much matched
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= signature.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0 ? ticketId : null;
}

// Guest list as CSV text: name,email,type  ->  list of guests with ids and codes.
export async function issueTickets(secret, eventId, csvText) {
  const guests = [];
  const used = new Set();
  for (const row of parseCsv(csvText)) {
    const name = (row.name || "").trim();
    if (!name) continue;
    let id = newTicketId();
    while (used.has(id)) id = newTicketId();
    used.add(id);
    guests.push({ id, name, email: (row.email || "").trim(), type: (row.type || "General").trim(), code: await makeCode(secret, eventId, id) });
  }
  return guests;
}

// Small CSV reader: first line is the header, quotes are supported.
export function parseCsv(text) {
  const rows = [];
  let cell = "", row = [], quoted = false;
  const pushCell = () => { row.push(cell); cell = ""; };
  const pushRow = () => { pushCell(); if (row.some((c) => c.trim() !== "")) rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") pushCell();
    else if (ch === "\n") pushRow();
    else if (ch !== "\r") cell += ch;
  }
  pushRow();
  if (!rows.length) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  return rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""])));
}

export function toCsv(rows, columns) {
  const quote = (v) => {
    let s = String(v ?? "");
    // stop spreadsheet apps from running a cell as a formula
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return [columns.join(","), ...rows.map((r) => columns.map((c) => quote(r[c])).join(","))].join("\n");
}
