# Race map

A bookmark for Livelox. Open a race you have run, click the bookmark, and it saves:

- **Picture**: the map with the course and your route in solid red, made with Livelox's own "Download map" function.
- **Video**: the replay following you, without menus, recorded from your own window until the finish.

Install it from the project page (`index.html`). It works on the race you have open, one at a time.

- `src/recorder.js` is the bookmark's code, `src/page.html` the page around it. Run `./build.sh` after changing them.
- `manual/` is a separate page for races that are not on Livelox. It needs a map file and a GPX file.

Maps belong to the organisers. Not made by or connected to Livelox.
