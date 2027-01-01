import { mergeConfig } from "vite";
import postcss, { type AtRule, type Plugin } from "postcss";
import base from "./vite.config";

const SCOPE = ".tw-bench";

/** Keeps the app's styles inside the element it is mounted in, and above the host page's own layers. */
function scopeStyles(): Plugin {
  return {
    postcssPlugin: "scope-styles",
    OnceExit(root) {
      const keyframes = new Set<string>();
      root.walkAtRules("keyframes", (rule) => {
        keyframes.add(rule.params);
        rule.params = `tw-bench-${rule.params}`;
      });
      const inKeyframes = (node: { parent?: unknown }) => (node.parent as AtRule | undefined)?.name === "keyframes";
      root.walkRules((rule) => {
        if (inKeyframes(rule) || rule.parent?.type === "rule") return;
        const selectors = rule.selectors.map((selector) =>
          /^(:root|:host|html|body)$/.test(selector)
            ? SCOPE
            : /^\[data-theme=[^\]]+\]$/.test(selector)
              ? SCOPE + selector
              : `${SCOPE} ${selector}`
        );
        rule.selectors = [...new Set(selectors)];
      });
      root.walkDecls(/^(animation(-name)?|--animate-.*)$/, (decl) => {
        decl.value = decl.value.replace(/[\w-]+/g, (word) => (keyframes.has(word) ? `tw-bench-${word}` : word));
      });
      const layer = postcss.atRule({ name: "layer", params: "tw-bench" });
      const global = (node: { type: string; name?: string }) => node.type === "atrule" && /^(property|keyframes|charset)$/.test(node.name ?? "");
      layer.append(root.nodes.filter((node) => !global(node as AtRule)));
      root.append(layer);
    },
  };
}

// The app for typewhisper.com (src/embed.ts). Only benchmark.js keeps its name between deploys.
export default mergeConfig(base, {
  // Absolute, because the page that loads it is on another address. Set for local tests.
  base: process.env.EMBED_BASE ?? "https://typewhisper.github.io/typewhisper-benchmark/",
  publicDir: false,
  css: { postcss: { plugins: [scopeStyles()] } },
  build: {
    outDir: "dist",
    emptyOutDir: false,
    assetsDir: "embed",
    rollupOptions: {
      input: { benchmark: "src/embed.ts" },
      preserveEntrySignatures: "strict",
      output: { entryFileNames: "embed/[name].js" },
    },
  },
});
