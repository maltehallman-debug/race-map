#!/bin/sh
# Packs src/recorder.js into the bookmark on index.html. Needs Node.
set -e
cd "$(dirname "$0")"
${TERSER:-npx --yes terser} src/recorder.js -c -m -o /tmp/race-map.min.js
node -e '
const fs=require("fs");
const code="javascript:"+encodeURIComponent(fs.readFileSync("/tmp/race-map.min.js","utf8")).replace(/\x27/g,"%27");
fs.writeFileSync("index.html",fs.readFileSync("src/page.html","utf8").replace("__CODE__",()=>code));
console.log("bookmark:",code.length,"characters");'
