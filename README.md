# Event check-in

Ticket scanning for the door of an event. It runs in a phone browser, works with no internet, and refuses fake or reused tickets.

![Door screen and printed tickets](docs/screens.png)

## Why I built it

I worked as a steward at New Year's Eve in London, concerts and football matches. At the door you need three things fast: is this ticket real, has it been used, and how many people are inside? Venue wifi often fails just when the queue is longest, so this needs no connection at all.

## What it does

**For the organiser** (`tickets.html`)

- Turns a guest list into tickets, each with its own QR code.
- Prints the tickets, or exports the codes to send by email.
- Makes one small event file to load on the door phones.

**At the door** (`index.html`)

- Scans a QR code with the phone camera, or accepts a typed code.
- Shows a full-colour answer you can read at arm's length: green for in, red for stop.
- Refuses a ticket that was already used, and shows when it was scanned.
- Counts people inside and stops entry when the venue is full.
- Finds a guest by name if they lost their ticket.
- Has an undo for mistakes, and a downloadable attendance list at the end.
- Keeps the scans if the page is closed or the phone restarts.

## Try it

**Live demo:** https://kaisnabti.github.io/event-checkin/ (press **Try it with a demo event**)

Or run it yourself through any web server:

```bash
python -m http.server 8000
# then open http://localhost:8000
```

The camera only works on `https://` or `localhost`. That is a browser rule.

## How fake tickets are stopped

A ticket code looks like this:

```
DOOR1.K7Q2M4.X3F9A2B7C5D8E6G4
prefix . ticket id . signature
```

The signature is an HMAC-SHA256 of the event and ticket id, made with a secret key that only the organiser's event file contains. The door phone recalculates it for every scan. Change one character of the ticket id and the signature no longer matches, so nobody can invent a working code without the key. The check uses the browser's built-in Web Crypto, so it needs no server.

## Tests

```bash
npm test
```

Ten tests, no installs needed (Node 20 or newer). They cover forged and edited codes, reuse, capacity, undo, CSV reading, and one full round trip: make a ticket, draw its QR code as an image, read the image back and verify it.

I also checked camera scanning in Chrome with a simulated camera showing a ticket.

## Limits

- **One phone per door list.** Two phones do not share scans, so a ticket could get in once at each door. For several doors, give each door its own guest list, or add a shared server.
- **The event file contains the secret key.** Anyone who has the file can make tickets, so only share it with door staff.
- Scans are stored in the browser. Clearing the browser data erases them, so download the attendance list at the end.

## Built with

Plain HTML, CSS and JavaScript, with no build step. Two small libraries are included in `vendor/` so it works offline: jsQR (reads QR codes) and qrcode-generator (draws them).

## Licence

MIT. Licences for the two libraries are in `vendor/`.
