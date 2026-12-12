// Vercel Build Output API v3. Deploy one Node function alongside the Vite assets.
import { cp, mkdir, writeFile } from "node:fs/promises";
import { build } from "esbuild";
const root = ".vercel/output";
const fn = root + "/functions/service.func";
await mkdir(fn, { recursive: true });
await cp("apps/web/dist", root + "/static", { recursive: true });
await build({
  entryPoints: ["server/src/vercel.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node24",
  outfile: fn + "/service.cjs",
  legalComments: "eof",
});
await writeFile(
  fn + "/index.cjs",
  'module.exports = require("./service.cjs").handler;\n',
);
await writeFile(
  fn + "/.vc-config.json",
  JSON.stringify({
    runtime: "nodejs24.x",
    handler: "index.cjs",
    launcherType: "Nodejs",
    shouldAddHelpers: false,
  }),
);
await writeFile(
  root + "/config.json",
  JSON.stringify({
    version: 3,
    routes: [
      { src: "/api/v1/(.*)", dest: "/service?__atharvPath=$1" },
      { handle: "filesystem" },
    ],
  }),
);
