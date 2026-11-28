import { defineConfig } from "wxt";
import {
  cpSync,
  existsSync,
  writeFileSync,
  readdirSync,
  readFileSync,
} from "node:fs";

export default defineConfig({
  modules: ["@wxt-dev/module-svelte"],
  manifest: ({ browser }) => ({
    name: "classy-client",
    action: {},
    permissions: ["identity", "tabs"],
    icons: {
         16: 'icons/icon16.png',
         32: 'icons/icon32.png',
         48: 'icons/icon48.png',
         128: 'icons/icon128.png',
       },
    ...(browser === "chrome" && {
      oauth2: {
        client_id:
          "<client_id>.apps.googleusercontent.com",
        scopes: [
          "https://www.googleapis.com/auth/classroom.courses.readonly",
          "https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly",
          "https://www.googleapis.com/auth/classroom.coursework.me.readonly",
          "https://www.googleapis.com/auth/classroom.rosters.readonly",
          "https://www.googleapis.com/auth/drive.readonly",
          "https://www.googleapis.com/auth/classroom.topics.readonly",
          "email",
        ],
      },
    }),
    ...(browser === "firefox" && {
      browser_specific_settings: {
        gecko: {
          id: "classy@jawad.com",
          strict_min_version: "140.0",
          data_collection_permissions: {
            required: ["none"],
          },
        },
      },
    }),
  }),
  hooks: {
    "build:done": (wxt) => {
      const outDir = wxt.config.outDir;
      if (existsSync("build-sk")) {
        cpSync("build-sk", outDir, { recursive: true });
      }

      for (const file of readdirSync(outDir)) {
        if (!file.endsWith(".html")) continue;

        const htmlPath = `${outDir}/${file}`;
        let html = readFileSync(htmlPath, "utf-8");
        const inlineScripts: string[] = [];

        html = html.replace(
          /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi,
          (_, code) => {
            inlineScripts.push(code.trim());
            return "";
          },
        );

        if (inlineScripts.length > 0) {
          const jsName = `${file.replace(".html", "")}-boot.js`;
          writeFileSync(`${outDir}/${jsName}`, inlineScripts.join("\n"));
          html = html.replace(
            "</body>",
            `<script src="/${jsName}"></script>\n</body>`,
          );
          writeFileSync(htmlPath, html);
        }
      }

      // Ensure Firefox manifest never ships with background.service_worker
      if (wxt.config.browser === "firefox") {
        const manifestPath = `${outDir}/manifest.json`;
        const manifest = JSON.parse(readFileSync(manifestPath, "utf-8"));

        if (manifest.background?.service_worker) {
          manifest.background = {
            scripts: [manifest.background.service_worker],
            ...(manifest.background.type && { type: manifest.background.type }),
          };
          writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
        }
      }
    },
  },

});
