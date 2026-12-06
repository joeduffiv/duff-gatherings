// Tiny Supabase REST client — no libraries needed.
(function () {
  const cfg = window.DG_CONFIG;
  const headers = { apikey: cfg.publishableKey, 'Content-Type': 'application/json' };

  async function handle(res) {
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const msg = (data && (data.message || data.hint)) || ('Request failed (' + res.status + ')');
      throw new Error(msg);
    }
    return data;
  }

  window.DG_API = {
    get(path) {
      return fetch(cfg.supabaseUrl + '/rest/v1/' + path, { headers }).then(handle);
    },
    rpc(fn, args) {
      return fetch(cfg.supabaseUrl + '/rest/v1/rpc/' + fn, {
        method: 'POST', headers, body: JSON.stringify(args || {})
      }).then(handle);
    }
  };

  // Shared helpers
  window.DG_UTIL = {
    el(tag, attrs, ...kids) {
      const n = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs || {})) {
        if (v == null || v === false) continue;
        if (k === 'class') n.className = v;
        else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
        else n.setAttribute(k, v === true ? '' : v);
      }
      for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid.nodeType ? kid : String(kid));
      return n;
    },
    initials(name) {
      const words = String(name).replace(/^the\s+/i, '').split(/[\s&,+]+/).filter(Boolean);
      return (words.slice(0, 2).map(w => w[0]).join('') || '?').toUpperCase();
    },
    party(a, k) {
      const parts = [];
      if (a) parts.push(a + (a === 1 ? ' adult' : ' adults'));
      if (k) parts.push(k + (k === 1 ? ' kid' : ' kids'));
      return parts.join(', ');
    },
    toast(msg) {
      const t = document.createElement('div');
      t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
      document.body.append(t);
      setTimeout(() => t.remove(), 2800);
    }
  };
})();
