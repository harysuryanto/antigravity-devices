import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import * as esbuild from "esbuild";

function escapeInline(code, tag) {
  return code.replace(new RegExp(`</${tag}`, "gi"), `<\\/${tag}`);
}

export async function bundlePanelHtml(root) {
  const htmlTemplate = readFileSync(join(root, "src/ui/index.html"), "utf8");
  const cssResult = await esbuild.build({
    entryPoints: [join(root, "src/ui/styles/picker.css")],
    bundle: true,
    write: false,
    minify: false
  });
  const jsResult = await esbuild.build({
    entryPoints: [join(root, "src/ui/main.js")],
    bundle: true,
    format: "iife",
    target: ["es2022"],
    write: false,
    minify: false
  });

  const css = escapeInline(cssResult.outputFiles[0].text.trim(), "style");
  const js = escapeInline(jsResult.outputFiles[0].text.trim(), "script");

  const linkTag = '<link rel="stylesheet" href="./styles/picker.css">';
  const scriptTag = '<script type="module" src="./main.js"></script>';
  if (!htmlTemplate.includes(linkTag) || !htmlTemplate.includes(scriptTag)) {
    throw new Error("Expected stylesheet and module script tags in src/ui/index.html");
  }

  return htmlTemplate.replace(linkTag, `<style>\n${css}\n</style>`).replace(scriptTag, `<script>\n${js}\n</script>`);
}

export async function bundleIosClientHtml(root) {
  const cssResult = await esbuild.build({
    entryPoints: [join(root, "src/devices/ios/client/compact.css")],
    bundle: true,
    write: false,
    minify: false
  });
  const jsResult = await esbuild.build({
    entryPoints: [join(root, "src/devices/ios/client/shell.js")],
    bundle: true,
    format: "iife",
    target: ["es2022"],
    write: false,
    minify: false
  });

  const css = escapeInline(cssResult.outputFiles[0].text.trim(), "style");
  const js = escapeInline(jsResult.outputFiles[0].text.trim(), "script");

  return `\n<style id="ag-ios-compact-style">\n${css}\n</style>\n<script id="ag-ios-compact-script">\n${js}\n</script>\n`;
}

export async function writeUiBundles({ root, stageDir }) {
  const panelOut = join(stageDir, "src/ui/preview.html");
  mkdirSync(dirname(panelOut), { recursive: true });
  writeFileSync(panelOut, await bundlePanelHtml(root));

  const iosClientOut = join(stageDir, "src/devices/ios/client.bundle.html");
  mkdirSync(dirname(iosClientOut), { recursive: true });
  writeFileSync(iosClientOut, await bundleIosClientHtml(root));
}
