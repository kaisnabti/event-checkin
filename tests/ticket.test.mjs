import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { makeCode, verifyCode, issueTickets, parseCsv, toCsv, newTicketId } from "../js/ticket.js";
import { Door } from "../js/door.js";

const require = createRequire(import.meta.url);
const SECRET = "test-secret-do-not-use";
const EVENT = "nye-2026";

test("a genuine code verifies and returns its ticket id", async () => {
  const code = await makeCode(SECRET, EVENT, "K7Q2M4");
  assert.equal(await verifyCode(SECRET, EVENT, code), "K7Q2M4");
  assert.equal(await verifyCode(SECRET, EVENT, "  " + code.toLowerCase() + " "), "K7Q2M4");
});

test("forged, edited and wrong-event codes are rejected", async () => {
  const code = await makeCode(SECRET, EVENT, "K7Q2M4");
  const edited = code.replace("K7Q2M4", "K7Q2M5");
  assert.equal(await verifyCode(SECRET, EVENT, edited), null);
  assert.equal(await verifyCode(SECRET, "other-event", code), null);
  assert.equal(await verifyCode("another-secret", EVENT, code), null);
  assert.equal(await verifyCode(SECRET, EVENT, "hello"), null);
  assert.equal(await verifyCode(SECRET, EVENT, "DOOR1.K7Q2M4."), null);
});

test("ticket ids are unique enough and avoid confusing letters", () => {
  const ids = new Set(Array.from({ length: 2000 }, () => newTicketId()));
  assert.ok(ids.size > 1990);
  for (const id of ids) assert.match(id, /^[A-HJKMNP-TV-Z2-9]{6}$/);
});

test("csv with quotes and commas reads correctly", () => {
  const rows = parseCsv('name,email,type\n"Okafor, Dana",dana@example.com,VIP\r\nSam "Sammy" Taylor,,\n\n');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].name, "Okafor, Dana");
  assert.equal(rows[0].type, "VIP");
});

test("csv export defuses spreadsheet formulas", () => {
  const out = toCsv([{ name: "=HYPERLINK(1)", type: "a,b" }], ["name", "type"]);
  assert.equal(out, "name,type\n'=HYPERLINK(1),\"a,b\"");
});

async function setup(capacity = 0) {
  const guests = await issueTickets(SECRET, EVENT, "name,email,type\nAmira Haddad,,VIP\nBen Cole,,General\nChloe Diaz,,General\n");
  return { guests, door: new Door({ secret: SECRET, eventId: EVENT, guests, capacity }) };
}

test("first scan lets the guest in, second scan is refused", async () => {
  const { guests, door } = await setup();
  const first = await door.scan(guests[0].code, new Date(2026, 11, 31, 21, 4));
  assert.equal(first.status, "ok");
  assert.equal(first.title, "Amira Haddad");
  const again = await door.scan(guests[0].code);
  assert.equal(again.status, "stop");
  assert.match(again.detail, /21:04/);
  assert.equal(door.inside, 1);
});

test("a genuine code that is not on the list is stopped", async () => {
  const { door } = await setup();
  const stray = await makeCode(SECRET, EVENT, "ZZZZZZ");
  assert.equal((await door.scan(stray)).title, "Not on the list");
});

test("capacity is enforced and undo frees a place", async () => {
  const { guests, door } = await setup(2);
  await door.scan(guests[0].code);
  const second = await door.scan(guests[1].code);
  assert.equal(second.status, "warn"); // last place
  const third = await door.scan(guests[2].code);
  assert.equal(third.title, "Venue is full");
  assert.ok(door.undo(guests[0].id));
  assert.equal((await door.scan(guests[2].code)).status, "warn");
});

test("search finds a guest by part of their name", async () => {
  const { door } = await setup();
  assert.deepEqual(door.search("chl").map((g) => g.name), ["Chloe Diaz"]);
});

test("a printed QR code reads back to the same ticket", async () => {
  const qrcode = require("../vendor/qrcode.js");
  const jsQR = require("../vendor/jsQR.js");
  const code = await makeCode(SECRET, EVENT, "K7Q2M4");
  const qr = qrcode(0, "M");
  qr.addData(code);
  qr.make();
  // draw the code as an image, 8 pixels per module with a white border
  const n = qr.getModuleCount(), scale = 8, margin = 4, size = (n + margin * 2) * scale;
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const mx = Math.floor(x / scale) - margin, my = Math.floor(y / scale) - margin;
    if (mx >= 0 && my >= 0 && mx < n && my < n && qr.isDark(my, mx)) pixels.set([0, 0, 0, 255], (y * size + x) * 4);
  }
  const read = jsQR(pixels, size, size);
  assert.equal(read.data, code);
  assert.equal(await verifyCode(SECRET, EVENT, read.data), "K7Q2M4");
});
