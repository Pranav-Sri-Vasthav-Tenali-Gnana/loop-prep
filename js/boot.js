// Sign-in gate. All content ships only as AES-256-GCM ciphertext (data.enc.json); the key is derived in the browser
// from user ID + password (PBKDF2-SHA-256), so the repository alone reveals nothing. Same login as Prep Kit.
const $ = s => document.querySelector(s);
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const KEYSTORE = 'hub:key';
document.documentElement.dataset.theme = localStorage.getItem('loop:theme') || 'dark';

async function deriveKey(user, pass, salt, iter) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(`${user.trim().toLowerCase()}\n${pass}`), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
}
async function decrypt(blob, key) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(blob.iv) }, key, b64(blob.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}
async function start(data, signOut = true) {
  globalThis.LOOP = data;
  const lo = $('#logoutBtn'); lo.hidden = !signOut;
  lo.onclick = () => { localStorage.removeItem(KEYSTORE); sessionStorage.removeItem(KEYSTORE); location.hash = ''; location.reload(); };
  await import('./app.js');
}
function loginForm(blob) {
  document.body.classList.add('signin');
  $('#view').innerHTML = `<div class="page" style="max-width:440px;margin:8vh auto 0">
    <form class="card" id="lf" style="padding:24px;display:flex;flex-direction:column;gap:10px"><h1 style="font-size:26px;margin:0">Sign in</h1>
      <p class="note" style="margin:0 0 6px">This practice app is private. Its content is encrypted and opens only with the right user ID and password.</p>
      <input id="u" class="inp" placeholder="User ID" autocomplete="username" required aria-label="User ID">
      <input id="p" class="inp" type="password" placeholder="Password" autocomplete="current-password" required aria-label="Password">
      <label class="note"><input type="checkbox" id="rem" checked> Remember me on this device</label>
      <button class="btn primary" id="go" type="submit" style="justify-content:center">Unlock</button>
      <div id="msg" class="note" role="status"></div></form></div>`;
  $('#lf').onsubmit = async e => {
    e.preventDefault(); $('#go').disabled = true; $('#msg').style.color = 'var(--muted)'; $('#msg').textContent = 'Unlocking…';
    try {
      const key = await deriveKey($('#u').value, $('#p').value, b64(blob.salt), blob.iter);
      const data = await decrypt(blob, key);
      const raw = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('raw', key))));
      ($('#rem').checked ? localStorage : sessionStorage).setItem(KEYSTORE, `${blob.salt}:${raw}`);
      document.body.classList.remove('signin');
      await start(data);
    } catch { $('#go').disabled = false; $('#msg').style.color = 'var(--bad)'; $('#msg').textContent = 'Wrong user ID or password.'; }
  };
}
(async () => {
  // Local development only: tools/serve.mjs (run without a dir) serves the plain sources here. GitHub Pages never has this path.
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
    try { const r = await fetch('/__dev/data.json', { cache: 'no-store' }); if (r.ok) return start(await r.json(), false); } catch { /* built site */ }
  }
  let blob;
  try { blob = await (await fetch('data.enc.json', { cache: 'no-store' })).json(); }
  catch { $('#view').innerHTML = '<div class="page"><p class="note">Could not load the app data.</p></div>'; return; }
  const saved = localStorage.getItem(KEYSTORE) || sessionStorage.getItem(KEYSTORE);
  if (saved && saved.startsWith(blob.salt + ':')) {
    try { const key = await crypto.subtle.importKey('raw', b64(saved.split(':')[1]), 'AES-GCM', false, ['decrypt']); return await start(await decrypt(blob, key)); }
    catch { /* stale key: ask again */ }
  }
  loginForm(blob);
})();
