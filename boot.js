'use strict';
/* 天机阁 · 手机那头的壳：拿钥匙，取回加密的页面和数据，在手机里解开，交给页面。
   这个文件是公开的，里面没有任何数字。钥匙只在网址的 # 后面和这台手机里，不会发给任何服务器。 */
(() => {
  const $ = id => document.getElementById(id);
  const LSK = 'tjg-key', AAD = new TextEncoder().encode('tjg1'), AAD_IN = new TextEncoder().encode('tjg1-in');
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const unb64 = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - t.length % 4) % 4)), c => c.charCodeAt(0));
  const keyIn = t => { const m = /(?:[#&?]k=|^)([A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])/.exec(String(t || '').trim()); return m ? m[1] : ''; };
  const say = (title, text, form) => {
    $('lockT').textContent = title; $('lockS').textContent = text || '';
    $('lockF').hidden = form !== 'key'; $('lockR').hidden = form !== 'retry';
    $('lock').className = text ? '' : 'busy'; $('lock').hidden = false;
  };

  let keyText = keyIn(location.hash);
  const fromLink = !!keyText;
  try { if (keyText) localStorage.setItem(LSK, keyText); else keyText = localStorage.getItem(LSK) || ''; } catch (e) { /* 存不了：每次都要带着钥匙打开 */ }
  // 苹果手机“添加到主屏幕”存的是现在这个网址：钥匙留在网址里，主屏幕上的图标打开时才带着钥匙。别的情况把它从网址里拿掉。
  if (fromLink && !(ios && !standalone)) { try { history.replaceState(null, '', location.pathname); } catch (e) { /* 不要紧 */ } }
  if (!ios) { const l = document.createElement('link'); l.rel = 'manifest'; l.href = 'manifest.webmanifest'; document.head.append(l); }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* 没有也能用 */ });

  $('lockF').addEventListener('submit', e => {
    e.preventDefault();
    const k = keyIn($('lockI').value);
    if (!k) { $('lockS').textContent = '这不像钥匙。在电脑的天机阁里点“手机上看 → 显示二维码”，把二维码下面那一行整行粘过来。'; return; }
    try { localStorage.setItem(LSK, k); } catch (e2) { /* 不要紧 */ }
    location.hash = 'k=' + k;
    location.reload();
  });
  $('lockR').addEventListener('submit', e => { e.preventDefault(); location.reload(); });

  const getJson = async name => { const r = await fetch(name + '?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
  async function open(key, name) {
    const res = await fetch(name + '?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const buf = new Uint8Array(await res.arrayBuffer());
    let plain;
    try { plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.subarray(0, 12), additionalData: AAD }, key, buf.subarray(12)); }
    catch (e) { const err = new Error('bad key'); err.badKey = true; throw err; }
    return JSON.parse(new TextDecoder().decode(plain));
  }
  async function main() {
    if (!keyText) return say('需要钥匙', '在电脑上打开天机阁，点“手机上看 → 显示二维码”，用这台手机扫一下。', 'key');
    if (!window.crypto || !crypto.subtle) return say('这个浏览器打不开', '换一个新一点的浏览器：Safari、Chrome、Edge 都行。');
    say('天机阁', '');
    let key, ver, app, data;
    try {
      key = await crypto.subtle.importKey('raw', unb64(keyText), 'AES-GCM', false, ['decrypt', 'encrypt']);
      ver = await getJson('ver.json');
      [app, data] = await Promise.all([open(key, 'app.bin'), open(key, 'data.bin')]);
    } catch (e) {
      if (e.badKey) { try { localStorage.removeItem(LSK); } catch (e2) { /* 不要紧 */ } return say('钥匙不对', '电脑上换过钥匙了。在电脑的天机阁里点“手机上看 → 显示二维码”，重新扫一次。', 'key'); }
      return say('没连上', '这次没连上 GitHub。等一下再试；一直不行，开着翻墙软件再试。', 'retry');
    }
    window.TJG_REMOTE = {
      first: data,
      async load() {                               // 页面每分钟来问一次：有新的才取，没有返回 null
        if (this.first) { const d = this.first; this.first = null; return d; }
        const v = await getJson('ver.json');
        if (v.app !== ver.app) { location.reload(); return null; }
        if (v.data === ver.data) return null;
        const d = await open(key, 'data.bin');
        ver = v;
        return d;
      },
      /* 发截图：几张图包成一包，用同一把钥匙加密，放进仓库里“收件”的分支。电脑取走以后会从仓库里删掉。
         up 是电脑随数据一起加密带过来的（往哪个仓库放、用哪个令牌）。files: [{name, bytes: Uint8Array}] */
      async send(up, files) {
        const enc = new TextEncoder(), p2 = n => String(n).padStart(2, '0');
        const now = new Date(Date.now() + (new Date().getTimezoneOffset() + 480) * 60000);      // 北京时间
        const stamp = '' + now.getFullYear() + p2(now.getMonth() + 1) + p2(now.getDate()) + p2(now.getHours()) + p2(now.getMinutes()) + p2(now.getSeconds());
        const id = stamp + '-' + Array.from(crypto.getRandomValues(new Uint8Array(4)), b => b.toString(16).padStart(2, '0')).join('');
        const head = enc.encode(JSON.stringify({ v: 1, at: stamp, files: files.map(f => ({ name: String(f.name || '').slice(0, 80), size: f.bytes.length })) }));
        const plain = new Uint8Array(4 + head.length + files.reduce((a, f) => a + f.bytes.length, 0));
        new DataView(plain.buffer).setUint32(0, head.length);
        plain.set(head, 4);
        let at = 4 + head.length;
        for (const f of files) { plain.set(f.bytes, at); at += f.bytes.length; }
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: AAD_IN }, key, plain));
        const all = new Uint8Array(12 + ct.length);
        all.set(iv); all.set(ct, 12);
        let b64 = '';
        for (let i = 0; i < all.length; i += 0x8000) b64 += String.fromCharCode.apply(null, all.subarray(i, i + 0x8000));
        const who = { name: 'sync', email: 'sync@example.invalid' };
        let res;
        try {
          res = await fetch(`${up.api || 'https://api.github.com'}/repos/${up.owner}/${up.repo}/contents/in/${id}.bin`, { method: 'PUT',
            headers: { Authorization: 'Bearer ' + up.tok, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: 'in', content: btoa(b64), branch: up.branch, author: who, committer: who }) });
        } catch (e) { return { ok: false, why: 'net' }; }
        if (res.status === 201) return { ok: true, id, n: files.length };
        return { ok: false, why: res.status === 401 ? 'token' : res.status === 403 || res.status === 404 ? 'denied' : 'http', status: res.status };
      } };
    $('app').innerHTML = app.html;                 // 这段是用你的钥匙解开、验过没被改动的
    const st = document.createElement('style');
    st.textContent = app.css;
    document.head.append(st);
    const sc = document.createElement('script');
    sc.src = URL.createObjectURL(new Blob([app.js], { type: 'text/javascript' }));
    sc.onload = () => { $('lock').hidden = true; };
    sc.onerror = () => say('页面没装上', '把这一页关掉，再打开一次。', 'retry');
    document.body.append(sc);
  }
  main();
})();
