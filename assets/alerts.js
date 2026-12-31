// Duff Gatherings — phone alerts for hosts (web push) and installing the dashboard as an app.
(function () {
  const { el, toast } = window.DG_UTIL;
  const api = window.DG_API;
  const box = document.getElementById('alerts');
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let getPass = () => '', installPrompt = null, ready = null;

  addEventListener('beforeinstallprompt', (ev) => { ev.preventDefault(); installPrompt = ev; if (getPass()) render(); });
  if (supported) ready = navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready);

  const bytes = (b64) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const save = (sub) => {
    const j = sub.toJSON();
    return api.rpc('admin_push_subscribe', { p_pass: getPass(), p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
  };
  const button = (label, fn, dark) => el('button', { class: 'b' + (dark ? ' b-dark' : ' b-sm'), type: 'button', onclick: async (ev) => {
    ev.target.disabled = true;
    try { await fn(); } catch (e) { toast(e.message || 'Something went wrong'); }
    await render();
  } }, label);

  async function turnOn() {
    // Phones insist the permission question comes straight from the tap.
    if (await Notification.requestPermission() !== 'granted') throw new Error('Alerts are off until you allow notifications.');
    const reg = await ready;
    const key = await api.rpc('admin_push_key', { p_pass: getPass() });
    const sub = await reg.pushManager.getSubscription() ||
      await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
    try { await save(sub); } catch (e) { await sub.unsubscribe(); throw e; }
    toast('Alerts on. A test is on its way.');
  }
  async function turnOff(sub) {
    await api.rpc('push_unsubscribe', { p_endpoint: sub.endpoint });
    await sub.unsubscribe();
    toast('Alerts off on this device');
  }

  async function render() {
    const install = installPrompt && button('Install app', async () => { const p = installPrompt; installPrompt = null; await p.prompt(); });
    let text, acts = [], on = false;
    if (isApple && !installed) {
      text = [el('b', {}, 'Get alerts on this phone. '), 'In Safari tap Share, then "Add to Home Screen". Open the new Gatherings app, sign in, and turn alerts on there.'];
    } else if (!supported) {
      text = ['This browser can\'t show alerts. Try Chrome on Android, or the Home Screen app on iPhone.'];
    } else if (Notification.permission === 'denied') {
      text = [el('b', {}, 'Alerts are blocked. '), 'Allow notifications for this site in your device settings, then reopen this page.'];
    } else {
      let sub = null;
      try { sub = await (await ready).pushManager.getSubscription(); } catch { /* treated as off */ }
      on = !!sub && Notification.permission === 'granted';
      text = on ? ['🔔 Alerts are on for this device.']
        : [el('b', {}, 'Get a phone alert '), 'when someone RSVPs, changes plans, signs up to bring something, or posts.'];
      acts = on ? [button('Send a test', async () => { await save(sub); toast('Test sent'); }), button('Turn off', () => turnOff(sub))]
        : [button('Turn on alerts', turnOn, true)];
    }
    box.className = 'alerts' + (on ? ' on' : '');
    box.replaceChildren(el('p', {}, text), el('div', { class: 'row' }, acts, install));
    box.hidden = false;
  }

  document.addEventListener('dg:signed-in', (ev) => { getPass = ev.detail.pass; render(); });
})();
