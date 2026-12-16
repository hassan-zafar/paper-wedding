# Paper Wedding

An animated, mobile-first wedding invitation you can host on a static website.
Open the wax seal, watch the names appear, scroll through paper arches and scratch the gold foil to reveal the date.

<p>
  <img src="docs/envelope.png" width="30%" alt="A paper envelope with a heart stamped in red wax">
  <img src="docs/invitation.png" width="30%" alt="The invitation card with editable partner names">
  <img src="docs/arches.png" width="30%" alt="Layered paper arches, lanterns and flowers">
</p>

The template supports one or two events, individual guest links, a countdown, directions, Google Calendar links and a private sharing page.
It uses plain JavaScript, CSS, SVG, Canvas and synthesized Web Audio.
The build uses only Node.js standard modules.

## Try the demo

Use Node.js 20 or newer.
From the project folder, run `npm start` and open [the local preview](http://127.0.0.1:4173/).
No dependency installation or account is required.
Set `PORT` to choose another local port.
Restart the preview after editing the files.

## Make it yours

Copy the sample settings into the ignored `private` folder.

```sh
mkdir -p private
cp examples/invitation.json private/invitation.json
```

Edit `private/invitation.json`.
The example names, dates and venues are placeholders.

| Field | What to enter |
| --- | --- |
| `partners` | Two names, in the order they should appear on the card |
| `location` | A short city or region label |
| `opening`, `closing` | The introduction and sign-off |
| `subtitle` | Optional second line, such as names in another script |
| `generalPage` | Use `true` to show all events at the root or `false` to show a personal-link reminder |
| `events` | A day scene, a night scene, or both in that order |
| `baseUrl` | Optional public HTTPS address ending in a slash, such as `https://example.org/invite/` |

Each event takes a label, start and end timestamps, a venue, address, description and schedule.
Use ISO timestamps with seconds and a UTC offset, such as `2030-06-15T11:00:00+01:00`.
The card uses the venue date, while the countdown and calendar use the exact instant.
Schedule rows are display text, so check them against the start time.
The same template works for two events on one date.

## Personal invitations

Copy `examples/guests.json` to `private/guests.json` and edit the copy.
Each guest needs a unique, stable `id`, a display name and an array of invited scenes.
Use `["night"]` for a reception-only invitation or `["day", "night"]` for both events.

Run `npm run build`.
Open `private/share.html` locally to search guests and preview their invitations.
Set `baseUrl` and rebuild to enable copy and WhatsApp actions.
Choose the correct contact and review the draft before sending.

Keep these files private.

- `private/links.json` lists the current paths relative to your site.
- `private/link-keys.json` keeps random paths stable across name corrections and rebuilds.
- `private/share.html` contains the full guest list and messages.

Back up the private folder and never reuse an ID for another guest.
Removing a guest removes their page from the next build.
Publish with a host that removes obsolete files and check the old URL after deployment.

## Publish

Run `npm test` and `npm run build`.
Upload **only the contents of `dist/`** to a static host that serves directory indexes.
The build replaces its previous output, so keep edits in the source files.
For a site under a subdirectory, include that subdirectory in `baseUrl`.

Anyone with a personal link can read and forward that invitation.
Random links and indexing directives do not provide authentication.
If event details should be limited to specific guests, turn off the general page and use a host with access controls.
Check that the host has directory listing disabled.

The invitation loads display fonts from Google Fonts and uses system fallbacks if unavailable.
Directions and calendar buttons open Google services when selected.
The sharing page passes a draft to WhatsApp only when you use its WhatsApp button.
The template contains no tracking scripts, guest database or automatic messaging service.

## Customize the design

- `src/template.html` and `src/invitation.css` define the paper layers, layout and typography.
- `src/render.mjs` validates settings and builds event-specific markup.
- `src/invitation.js` draws the scenes and controls the opening, optional scroll hint, scratch card and countdown.
- `src/paper.js` generates textures and `src/sound.js` generates short sound effects.
- `src/sharing.html` supplies the private message selector.

The invitation respects reduced motion and includes a keyboard-accessible alternative to scratching.

## License

[MIT](LICENSE)
