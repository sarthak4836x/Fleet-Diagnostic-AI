import { build } from "esbuild";
import fs from "fs";
import path from "path";

const root = process.cwd();
const out = path.join(root, ".vercel", "output");
const funcDir = path.join(out, "functions", "api.func");

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(funcDir, { recursive: true });

fs.cpSync(path.join(root, "dist"), path.join(out, "static"), { recursive: true });

await build({
  entryPoints: [path.join(root, "server", "vercelHandler.ts")],
  outfile: path.join(funcDir, "index.cjs"),
  bundle: true,
  platform: "node",
  target: "node20",
  format: "cjs",
  sourcemap: false,
  minify: false,
  external: ["vite"],
  logLevel: "warning",
});

fs.writeFileSync(
  path.join(funcDir, ".vc-config.json"),
  JSON.stringify(
    {
      runtime: "nodejs22.x",
      handler: "index.cjs",
      launcherType: "Nodejs",
      shouldAddHelpers: false,
      maxDuration: 30,
    },
    null,
    2
  )
);

fs.writeFileSync(
  path.join(out, "config.json"),
  JSON.stringify(
    {
      version: 3,
      routes: [
        {
          src: "^/(.*)$",
          headers: {
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "SAMEORIGIN",
            "Referrer-Policy": "strict-origin-when-cross-origin",
            "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
            "Permissions-Policy": "accelerometer=(), camera=(), microphone=(), payment=()",
          },
          continue: true,
        },
        { src: "^/sw\\.js$", headers: { "cache-control": "public, max-age=0, must-revalidate" }, continue: true },
        { src: "^/assets/(.*)$", headers: { "cache-control": "public, max-age=31536000, immutable" }, continue: true },
        { handle: "filesystem" },
        { src: "^/api/(.*)$", dest: "/api?__path=$1" },
        { src: "^/(.*)$", dest: "/index.html" },
      ],
    },
    null,
    2
  )
);

console.log("[build-vercel] Wrote .vercel/output (static + api function)");
