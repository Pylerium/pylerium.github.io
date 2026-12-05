// Visitor analytics for the site: one small beacon per page view, plus download / buy / outbound clicks and the time a
// page was in view. No cookies, no fingerprinting, no third parties: beacons go to the studio's own Cloudflare service
// (the email & ratings service, 1.2+), which keeps only a daily-changing keyed hash of the visitor.
// Visit the site once with ?notrack to stop counting your own visits on that browser (?notrack=0 turns it back on).
(() => {
  const me = document.currentScript;
  const api = me?.dataset.api;
  if (!api) return;
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch {} return null; };
  const q = new URLSearchParams(location.search);
  if (q.has('notrack')) store('pv:ignore', q.get('notrack') === '0' ? null : '1');
  if (store('pv:ignore') === '1') return;
  if (me.dataset.dnt === '1' && (navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl)) return;
  if (location.protocol === 'file:' || /^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|\[::1\])/.test(location.hostname)) return;

  let pages = {};
  try { pages = JSON.parse(me.dataset.pages || '{}'); } catch {}
  const pathApp = (location.pathname.match(/\/apps\/([\w-]+)\/?/) || [])[1]
    || Object.entries(pages).find(([p]) => location.pathname === p || location.pathname.startsWith(p.replace(/\/?$/, '/')))?.[1] || '';
  const send = (k, extra = {}) => {
    const body = JSON.stringify({ k, p: location.pathname, a: pathApp, ...extra });
    try { if (navigator.sendBeacon && navigator.sendBeacon(api + '/hit', new Blob([body], { type: 'text/plain' }))) return; } catch {}
    fetch(api + '/hit', { method: 'POST', body, keepalive: true, mode: 'no-cors', headers: { 'Content-Type': 'text/plain' } }).catch(() => {});
  };

  // the page view, with where the visitor came from
  const utm = { us: q.get('utm_source') || q.get('ref') || q.get('source') || '', um: q.get('utm_medium') || '', uc: q.get('utm_campaign') || '' };
  let fresh;
  if (me.dataset.ret === '1') { fresh = store('pv:seen') ? 0 : 1; store('pv:seen', '1'); }
  send('view', { r: document.referrer || '', ...utm, l: navigator.language || '', w: innerWidth, ...(fresh === undefined ? {} : { n: fresh }) });

  // how long the page was actually in view (sent once, when the visitor leaves or switches away)
  let shownAt = document.hidden ? 0 : Date.now(), seen = 0, timed = false;
  const flush = () => {
    if (shownAt) { seen += Date.now() - shownAt; shownAt = 0; }
    if (!timed && seen >= 1000) { timed = true; send('time', { s: Math.round(seen / 1000) }); }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); else if (!timed) shownAt = Date.now(); });
  addEventListener('pagehide', flush);

  // what visitors click: downloads, purchases and links out
  const FILE = /\.(zip|exe|msi|msix|dmg|pkg|apk|aab|appimage|deb|rpm|7z|rar|gz|xz|xpi|crx|jar|iso)$/i;
  const STORE = /chromewebstore\.google\.com|chrome\.google\.com\/webstore|addons\.mozilla\.org|microsoftedge\.microsoft\.com|apps\.microsoft\.com|play\.google\.com|apps\.apple\.com|itch\.io|store\.steampowered\.com|\/releases(\/latest|\/download|\/tag)?(\/|$)/i;
  const BUY = /buy\.stripe\.com|checkout\.stripe\.com|gumroad\.com|lemonsqueezy\.com|ko-fi\.com|patreon\.com|paypal\.(com|me)|buymeacoffee\.com/i;
  document.addEventListener('click', e => {
    const el = e.target.closest?.('a,button');
    if (!el) return;
    const app = el.dataset.app || el.dataset.gate || el.closest('[data-app]')?.dataset.app || el.closest('article.pcard[data-id]')?.dataset.id || pathApp;
    if (el.dataset.gate) return send('download', { a: el.dataset.gate, t: 'email download' });
    if (el.dataset.share) return send('share', { a: el.dataset.share });
    if (el.dataset.yt || el.closest('[data-yt],[data-short]')) return send('video', { a: app, t: el.dataset.yt || el.closest('[data-yt],[data-short]')?.dataset.yt || '' });
    if (!el.href) return;
    let u; try { u = new URL(el.href, location.href); } catch { return; }
    if (!/^https?:$/.test(u.protocol)) return;
    const file = u.pathname.split('/').pop();
    if (BUY.test(u.href)) return send('buy', { a: app, t: u.hostname });
    if (FILE.test(u.pathname) || el.hasAttribute('download')) return send('download', { a: app, t: `${u.hostname}/${file}` });
    if (STORE.test(u.href) || (el.classList.contains('btn-acc') && app)) return send('download', { a: app, t: u.hostname + (u.origin === location.origin ? u.pathname : '') });
    if (u.origin !== location.origin) send('outbound', { a: app, t: u.hostname });
  }, true);
})();
