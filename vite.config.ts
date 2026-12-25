import { defineConfig, type Plugin } from 'vite';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/**
 * Phone build: the page is laid out larger than the screen and scaled to fit (src/core/viewport.ts),
 * so sizes that follow the window (vw, vh, max-width queries) must follow <body> instead.
 */
function mobilePage(): Plugin {
  return {
    name: 'mobile-page',
    enforce: 'pre',
    transform(code, id) {
      if (!/\/src\/styles\/.*\.css$/.test(id.split('?')[0])) return null;
      return { code: code.replace(/(\d)vw\b/g, '$1cqw').replace(/(\d)vh\b/g, '$1cqh').replace(/@media \((max|min)-width/g, '@container ($1-width'), map: null };
    },
    transformIndexHtml(html) {
      return html
        .replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*>/, '')
        .replace('initial-scale=1.0"', 'initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover"')
        .replace(
          '<title>',
          `<meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="theme-color" content="#140b1c" />
    <link rel="manifest" href="./manifest.webmanifest" />
    <link rel="apple-touch-icon" href="./icon-512.png" />
    <title>`,
        );
    },
  };
}

// base './' so the built index.html works when loaded from file:// inside Electron.
export default defineConfig(({ mode }) => {
  const mobile = mode === 'mobile';
  return {
    base: './',
    // The game shows its own version on the title screen.
    define: { __APP_VERSION__: JSON.stringify(pkg.version), __MOBILE__: JSON.stringify(mobile) },
    // Web app manifest, icon and offline worker of the phone version.
    publicDir: mobile ? 'mobile' : false,
    plugins: mobile ? [mobilePage()] : [],
    build: {
      outDir: mobile ? 'dist-mobile' : 'dist',
      target: 'es2022',
      chunkSizeWarningLimit: 8000,
      assetsInlineLimit: 0,
    },
    server: { port: 5173 },
  };
});
