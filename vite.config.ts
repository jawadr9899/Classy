import adapter from "@sveltejs/adapter-static";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    sveltekit({
      adapter: adapter({
        pages: 'build-sk',
        assets: 'build-sk',
        fallback: "index.html"
      }),
      appDir: "app",
      router: { type: "hash" },
    }),
  ],
});



