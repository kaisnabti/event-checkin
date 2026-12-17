// What happens at the door. No page or camera code in here, so it can be tested.
import { verifyCode } from "./ticket.js";

export class Door {
  // guests: [{id, name, type}],  entries: {ticketId: time string} from earlier scans
  constructor({ secret, eventId, guests = [], capacity = 0, entries = {} }) {
    this.secret = secret;
    this.eventId = eventId;
    this.capacity = capacity;
    this.guests = new Map(guests.map((g) => [g.id, g]));
    this.entries = { ...entries };
    this.log = [];
  }

  get inside() { return Object.keys(this.entries).length; }
  get full() { return this.capacity > 0 && this.inside >= this.capacity; }

  // Returns {status, title, detail}. status is "ok", "warn" or "stop".
  async scan(code, now = new Date()) {
    const id = await verifyCode(this.secret, this.eventId, code);
    let result;
    if (!id) {
      result = { status: "stop", title: "Not a valid ticket", detail: "This code was not issued for this event." };
    } else if (this.entries[id]) {
      const guest = this.guests.get(id);
      result = { status: "stop", title: "Already used", detail: `${guest ? guest.name + ", s" : "S"}canned at ${this.entries[id]}.`, id };
    } else if (this.guests.size && !this.guests.has(id)) {
      result = { status: "stop", title: "Not on the list", detail: "Genuine code, but this ticket was cancelled or is missing from the list. Call a supervisor.", id };
    } else if (this.full) {
      result = { status: "stop", title: "Venue is full", detail: `${this.inside} of ${this.capacity} inside. Hold the queue.`, id };
    } else {
      const guest = this.guests.get(id) || { name: "Guest", type: "" };
      this.entries[id] = now.toTimeString().slice(0, 5);
      const left = this.capacity ? this.capacity - this.inside : null;
      result = {
        // amber when the last few places are going, so the door can warn the queue
        status: left !== null && left <= Math.min(5, Math.ceil(this.capacity * 0.1)) ? "warn" : "ok",
        title: guest.name,
        detail: [guest.type, left !== null ? `${left} ${left === 1 ? "place" : "places"} left` : ""].filter(Boolean).join(" · "),
        id,
      };
    }
    this.log.unshift({ time: now.toTimeString().slice(0, 8), code: String(code).trim().slice(0, 40), ...result });
    return result;
  }

  // For mistakes: someone scanned at the wrong door, or left before entering.
  undo(id) {
    if (!this.entries[id]) return false;
    delete this.entries[id];
    return true;
  }

  // Manual search for a guest who lost their ticket.
  search(text) {
    const q = text.trim().toLowerCase();
    if (q.length < 2) return [];
    return [...this.guests.values()].filter((g) => g.name.toLowerCase().includes(q)).slice(0, 8)
      .map((g) => ({ ...g, inside: this.entries[g.id] || null }));
  }

  report() {
    return [...this.guests.values()].map((g) => ({ id: g.id, name: g.name, type: g.type, entered: this.entries[g.id] || "" }));
  }
}
