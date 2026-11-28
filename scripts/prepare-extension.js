
//


import { readFileSync, writeFileSync } from "node:fs";

const page = readFileSync("build/index.html", "utf8");
const inlineScript = /<script>([\s\S]*?)<\/script>/;
const match = page.match(inlineScript);

if (!match) {
  throw new Error("Couldn't find the inline <script> in build/index.html");
}

writeFileSync("build/start.js", match[1]);
writeFileSync("build/index.html", page.replace(inlineScript, '<script src="./start.js"></script>'));

console.log("Done. Load the build/ folder in chrome:
