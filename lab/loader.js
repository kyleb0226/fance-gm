/*
 * Loads one Pocket GM game's engine headlessly (same trick as each game's tools/simtest.js):
 * pull the <script type="text/babel-src" id="app-src"> block out of index.html, transpile it
 * with the game's vendored Babel, run it in a vm with a minimal browser shim, and publish the
 * names asked for. Nothing is rendered.
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

function loadGame(gameDir, exportsList, opts = {}) {
  const html = fs.readFileSync(path.join(gameDir, "index.html"), "utf8");
  const m = html.match(/<script type="text\/babel-src" id="app-src">([\s\S]*?)<\/script>/);
  if (!m) throw new Error("couldn't find the app-src block in " + gameDir);
  const babelSandbox = { window: {}, self: {}, console, process, setTimeout, clearTimeout };
  babelSandbox.global = babelSandbox;
  vm.createContext(babelSandbox);
  vm.runInContext(fs.readFileSync(path.join(gameDir, "vendor/babel.min.js"), "utf8"), babelSandbox);
  const Babel = babelSandbox.Babel || babelSandbox.window.Babel;
  let code = Babel.transform(m[1], { presets: [["react", { runtime: "classic" }]] }).code;
  code += `\n;globalThis.__APP__ = {${exportsList.map((n) => `${n}: typeof ${n} !== "undefined" ? ${n} : undefined`).join(", ")}};`;
  const noop = () => {};
  const store = new Map();
  const quiet = opts.quiet ? { ...console, log: noop, info: noop, warn: noop, error: noop } : console;
  const sandbox = {
    console: quiet, setTimeout, clearTimeout, setInterval, clearInterval, Math, Date, JSON,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      key: (i) => Array.from(store.keys())[i] ?? null,
      get length() { return store.size; },
    },
    indexedDB: undefined,
    document: { getElementById: () => null, addEventListener: noop, removeEventListener: noop, visibilityState: "visible" },
    navigator: { userAgent: "node" },
    location: { reload: noop },
    React: {
      createElement: (...a) => ({ _el: a }),
      useState: (v) => [typeof v === "function" ? v() : v, noop],
      useEffect: noop, useRef: (v) => ({ current: v }), useMemo: (f) => f(),
      useCallback: (f) => f, useContext: () => noop,
      createContext: () => ({ Provider: noop, Consumer: noop }),
      Fragment: "fragment",
      Component: class { constructor(p) { this.props = p; this.state = null; } setState() {} },
    },
    ReactDOM: { createRoot: () => ({ render: noop }) },
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: path.basename(gameDir) + "-app.js" });
  const A = sandbox.__APP__;
  const missing = exportsList.filter((n) => A[n] === undefined);
  if (missing.length) throw new Error("not exported from " + gameDir + ": " + missing.join(", "));
  return A;
}
module.exports = { loadGame };
