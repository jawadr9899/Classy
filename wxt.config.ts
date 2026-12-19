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
    name: "Classy",
    action: {},
    "permissions": ["downloads", "identity", "storage","tabs"] ,
    icons: {
         16: 'icons/icon16.png',
         32: 'icons/icon32.png',
         48: 'icons/icon48.png',
         128: 'icons/icon128.png',
       },
    ...(browser === "chrome" && {
      key:"MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAj+YWU4xevjNoLI1UmvJ54R56/6e9YX9L8cQxZeNArMXZCjloD/SJ2IOn7uyH4lWcMyn5Ls4Bo0KVF1wMR67AxT/5o0VWSUU9rq3TGkoKfTEzGd5nnsdBmTqbcsdrF9X1SGMqCtb+wJucEr1I+h2SKsGwhyz15JveW7dFzuKS8bsfh5NxTtWj3g+EkHfu48uk3GcC8rVr9WOIirlsSoMfxMl91iwzO6FfhFqGgfK9tPtiBunse1S+t/ezhnuRTh4MVFflJ2yjpW2UhDlbl8DJHq90PsN0V3gzMg2xm2tBETt+BE61af43ynGp89PbXoQShIF3J0USwUicEYE3VqDTYQIDAQAB",
      oauth2: {
        client_id:
          "344776308434-f3ao4a4gg97iqi7ofj21mfga482u4400.apps.googleusercontent.com",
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
