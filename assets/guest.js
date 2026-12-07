// Duff Gatherings — guest page logic (RSVP, add someone, what to bring, songs, wall, guest list, calendar).
(function () {
  const { el, initials, party, toast } = window.DG_UTIL;
  const api = window.DG_API;
  const slug = document.body.dataset.event;
  const storeKey = 'dg:' + slug;
  const $ = (id) => document.getElementById(id);

  const STATUS = { yes: 'Going', maybe: 'Maybe', no: "Can't make it" };
  let event = null, rsvps = [], cats = [], claims = [], songs = [], posts = [];
  let tab = 'yes';
  let openClaimCat = null;

  // ---------- local memory (which RSVPs / claims this phone made) ----------
  function mem() {
    try { return Object.assign({ me: null, added: [], claims: [], songs: [], posts: [], myName: '' }, JSON.parse(localStorage.getItem(storeKey) || '{}')); }
    catch { return { me: null, added: [], claims: [], songs: [], posts: [], myName: '' }; }
  }
  function saveMem(m) { localStorage.setItem(storeKey, JSON.stringify(m)); }
  const myIds = () => { const m = mem(); return new Set([m.me && m.me.id, ...m.added.map(a => a.id)].filter(Boolean)); };

  // ---------- countdown ----------
  function startCountdown() {
    const target = new Date(document.body.dataset.countdown);
    const box = $('countdown');
    if (!box || isNaN(target)) return;
    const parts = ['Days', 'Hours', 'Minutes', 'Seconds'].map(label => {
      const b = el('b', {}, '0');
      box.append(el('div', {}, b, el('span', {}, label)));
      return b;
    });
    const tick = () => {
      const s = Math.max(0, Math.floor((target - new Date()) / 1000));
      [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60]
        .forEach((v, i) => { parts[i].textContent = v; });
      parts[0].parentNode.classList.toggle('hidden', s < 86400);
      if (s === 0) $('countdown-done') && $('countdown-done').classList.remove('hidden');
    };
    tick(); setInterval(tick, 1000);
  }

  // ---------- data ----------
  async function load() {
    const evs = await api.get('events?select=id,slug,title,rsvp_open,playlist_url&slug=eq.' + encodeURIComponent(slug));
    event = evs[0];
    if (!event) throw new Error('Event not found');
    [rsvps, cats, claims, songs, posts] = await Promise.all([
      api.get('rsvps?select=id,name,status,adults,kids,added_by,created_at&event_id=eq.' + event.id + '&order=created_at'),
      api.get('bring_categories?select=id,name,slots,sort&event_id=eq.' + event.id + '&order=sort'),
      api.get('bring_claims?select=id,category_id,item,who,created_at&event_id=eq.' + event.id + '&order=created_at'),
      api.get('song_requests?select=id,song,artist,who,created_at&event_id=eq.' + event.id + '&order=created_at'),
      api.get('messages?select=id,name,body,created_at&event_id=eq.' + event.id + '&order=created_at.desc&limit=200')
    ]);
    renderAll();
  }

  function renderAll() { renderTally(); renderGuests(); renderBring(); renderSongs(); renderWall(); renderClosed(); }

  function renderClosed() {
    const closed = event && !event.rsvp_open;
    $('rsvp-closed').classList.toggle('hidden', !closed);
    $('rsvp-form').classList.toggle('hidden', closed);
    $('song-form') && $('song-form').classList.toggle('hidden', closed);
    $('wall-form') && $('wall-form').classList.toggle('hidden', closed);
  }

  // ---------- calendar ----------
  function renderCalendar() {
    const d = document.body.dataset;
    const tz = d.tz || 'America/New_York';
    const stamp = (iso) => iso.replace(/[-:]/g, '').slice(0, 15);
    const url = location.origin + location.pathname;
    const google = 'https://calendar.google.com/calendar/render?action=TEMPLATE' +
      '&text=' + encodeURIComponent(d.title) + '&dates=' + stamp(d.start) + '/' + stamp(d.end) +
      '&ctz=' + encodeURIComponent(tz) + '&location=' + encodeURIComponent(d.location) +
      '&details=' + encodeURIComponent('RSVP, what to bring, and who\'s coming: ' + url);
    const outlook = 'https://outlook.live.com/calendar/0/deeplink/compose?path=/calendar/action/compose&rru=addevent' +
      '&subject=' + encodeURIComponent(d.title) + '&startdt=' + encodeURIComponent(d.start) + '&enddt=' + encodeURIComponent(d.end) +
      '&location=' + encodeURIComponent(d.location) + '&body=' + encodeURIComponent(url);
    const ics = () => {
      const esc = (t) => String(t).replace(/[\\;,]/g, (m) => '\\' + m);
      const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Duff Gatherings//EN', 'BEGIN:VEVENT',
        'UID:' + slug + '@duff-gatherings', 'DTSTAMP:' + new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z',
        'DTSTART;TZID=' + tz + ':' + stamp(d.start), 'DTEND;TZID=' + tz + ':' + stamp(d.end),
        'SUMMARY:' + esc(d.title), 'LOCATION:' + esc(d.location), 'DESCRIPTION:' + esc(url), 'URL:' + url,
        'BEGIN:VALARM', 'TRIGGER:-PT3H', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(d.title), 'END:VALARM',
        'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
      const a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/calendar' })), download: slug + '.ics' });
      document.body.append(a); a.click(); a.remove();
    };
    document.querySelectorAll('[data-cal]').forEach(box => box.replaceChildren(
      el('button', { type: 'button', onclick: ics }, 'Apple / iPhone'),
      el('a', { href: google, target: '_blank', rel: 'noopener' }, 'Google'),
      el('a', { href: outlook, target: '_blank', rel: 'noopener' }, 'Outlook'),
      el('button', { type: 'button', onclick: ics }, 'Other (.ics)')));
  }

  // ---------- song requests ----------
  function renderSongs() {
    if (!$('song-list')) return;
    const link = $('playlist-link');
    if (event.playlist_url) { link.href = event.playlist_url; link.classList.remove('hidden'); } else link.classList.add('hidden');
    const mine = new Map(mem().songs.map(x => [x.id, x.token]));
    const list = $('song-list');
    list.replaceChildren(...(songs.length ? songs.map((x, i) => el('li', {},
      el('span', { class: 'num', 'aria-hidden': 'true' }, i + 1),
      el('div', { style: 'min-width:0;flex:1' },
        el('div', { class: 't' }, x.song, x.artist ? el('span', { style: 'font-weight:400;color:var(--muted)' }, ' — ' + x.artist) : null),
        el('div', { class: 's' }, 'requested by ' + x.who)),
      mine.has(x.id) ? el('button', { class: 'linkish', type: 'button', onclick: () => removeMine('delete_my_song', 'songs', x.id, mine.get(x.id)) }, 'remove') : null))
      : [el('li', { class: 'empty', style: 'border:0;background:none;padding:0' }, 'No requests yet — start the playlist!')]));
  }
  async function submitSong(ev) {
    ev.preventDefault();
    const msg = $('song-msg'); msg.textContent = '';
    const song = $('song-title').value.trim(), who = $('song-who').value.trim();
    if (!song || !who) { msg.textContent = 'Add the song and your name.'; return; }
    const btn = $('song-submit'); btn.disabled = true;
    try {
      const rows = await api.rpc('request_song', { p_event: slug, p_song: song, p_artist: $('song-artist').value, p_who: who });
      const m = mem(); m.songs.push({ id: rows[0].id, token: rows[0].edit_token }); if (!m.myName) m.myName = who; saveMem(m);
      $('song-title').value = ''; $('song-artist').value = '';
      await load(); toast('Added "' + song + '"');
    } catch (e) { msg.textContent = e.message; }
    finally { btn.disabled = false; }
  }

  // ---------- message wall ----------
  function ago(iso) {
    const s = (Date.now() - new Date(iso)) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + 'm ago';
    if (s < 86400) return Math.floor(s / 3600) + 'h ago';
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }
  function renderWall() {
    if (!$('wall-list')) return;
    const mine = new Map(mem().posts.map(x => [x.id, x.token]));
    $('wall-list').replaceChildren(...(posts.length ? posts.map(x => el('article', { class: 'post' },
      el('div', { class: 'meta' }, el('b', {}, x.name),
        el('span', {}, ago(x.created_at), mine.has(x.id) ? el('span', {}, ' · ', el('button', { class: 'linkish', type: 'button', onclick: () => removeMine('delete_my_message', 'posts', x.id, mine.get(x.id)) }, 'delete')) : null)),
      el('p', {}, x.body)))
      : [el('div', { class: 'empty' }, 'Nothing here yet. Be the first to say hi!')]));
  }
  async function submitWall(ev) {
    ev.preventDefault();
    const msg = $('wall-msg'); msg.textContent = '';
    const body = $('wall-body').value.trim(), name = $('wall-name').value.trim();
    if (!body || !name) { msg.textContent = 'Add a message and your name.'; return; }
    const btn = $('wall-submit'); btn.disabled = true;
    try {
      const rows = await api.rpc('post_message', { p_event: slug, p_name: name, p_body: body });
      const m = mem(); m.posts.push({ id: rows[0].id, token: rows[0].edit_token }); if (!m.myName) m.myName = name; saveMem(m);
      $('wall-body').value = '';
      await load(); toast('Posted');
    } catch (e) { msg.textContent = e.message; }
    finally { btn.disabled = false; }
  }

  async function removeMine(fn, key, id, token) {
    try {
      await api.rpc(fn, { p_id: id, p_token: token });
      const m = mem(); m[key] = m[key].filter(x => x.id !== id); saveMem(m);
      await load(); toast('Removed');
    } catch (e) { toast(e.message); }
  }
  function fillNames() {
    const n = mem().myName;
    if (!n) return;
    for (const id of ['song-who', 'wall-name']) if ($(id) && !$(id).value) $(id).value = n;
  }

  function count(st) { return rsvps.filter(r => r.status === st).length; }
  const ppl = (n) => n + (n === 1 ? ' person' : ' people');
  function heads(st) { return rsvps.filter(r => r.status === st).reduce((n, r) => n + r.adults + r.kids, 0); }

  function renderTally() {
    const t = $('tally');
    if (!rsvps.length) { t.textContent = 'Be the first to RSVP!'; return; }
    t.textContent = ppl(heads('yes')) + ' going · ' + count('maybe') + ' maybe · ' + count('no') + " can't make it";
  }

  // ---------- guest list ----------
  function renderGuests() {
    const tabs = $('tabs'); tabs.replaceChildren();
    for (const st of ['yes', 'maybe', 'no']) {
      tabs.append(el('button', {
        role: 'tab', 'aria-selected': String(tab === st), type: 'button',
        onclick: () => { tab = st; renderGuests(); }
      }, STATUS[st] + ' · ' + count(st)));
    }
    const mine = myIds();
    const meId = mem().me && mem().me.id;
    const list = rsvps.filter(r => r.status === tab);
    const grid = $('guest-grid'); grid.replaceChildren();
    if (!list.length) grid.append(el('div', { class: 'empty' }, tab === 'yes' ? 'No one yet — be the first!' : 'No one here yet.'));
    for (const r of list) {
      const sub = [party(r.adults, r.kids), r.added_by ? 'added by ' + r.added_by : null].filter(Boolean).join(' · ');
      grid.append(el('div', { class: 'guest' + (mine.has(r.id) ? ' mine' : '') },
        el('div', { class: 'avatar', 'aria-hidden': 'true' }, initials(r.name)),
        el('div', { style: 'min-width:0' },
          el('div', { class: 'name' }, r.name, mine.has(r.id) ? el('span', { style: 'color:var(--accent);font-weight:500' }, r.id === meId ? ' · you' : ' · you added') : null),
          sub ? el('div', { class: 'sub' }, sub) : null)));
    }
    const k = rsvps.filter(r => r.status === tab).reduce((n, r) => n + r.kids, 0);
    $('headcount').textContent = tab === 'no' ? '' : ppl(heads(tab)) + (k ? ' (' + k + (k === 1 ? ' kid)' : ' kids)') : '');
  }

  // ---------- RSVP form ----------
  let answer = null;
  function setAnswer(a) {
    answer = a;
    document.querySelectorAll('#rsvp-choice button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === a)));
    $('rsvp-counts').classList.toggle('hidden', a === 'no');
  }
  function wireChoice(container, onPick) {
    container.querySelectorAll('button').forEach(b => b.addEventListener('click', () => onPick(b.dataset.v)));
  }

  async function prefillMine() {
    const m = mem();
    if (m.myName) { $('rsvp-name').value = m.myName; }
    if (!m.me) return;
    try {
      const rows = await api.rpc('get_my_rsvp', { p_id: m.me.id, p_token: m.me.token });
      const r = rows && rows[0];
      if (!r) { m.me = null; saveMem(m); return; }
      $('rsvp-name').value = r.name; $('rsvp-adults').value = r.adults; $('rsvp-kids').value = r.kids;
      $('rsvp-note').value = r.note || ''; setAnswer(r.status);
      $('rsvp-saved').classList.remove('hidden');
      $('rsvp-saved-text').textContent = 'You answered "' + STATUS[r.status] + '". Change anything below and save again.';
      $('rsvp-submit').textContent = 'Update my RSVP';
      $('rsvp-cal').classList.toggle('hidden', r.status === 'no');
    } catch (e) { /* offline or removed — ignore */ }
  }

  async function submitRsvp(ev) {
    ev.preventDefault();
    const msg = $('rsvp-msg'); msg.className = 'form-msg'; msg.textContent = '';
    const name = $('rsvp-name').value.trim();
    if (!name) { msg.className = 'form-msg err'; msg.textContent = 'Please add your name.'; $('rsvp-name').focus(); return; }
    if (!answer) { msg.className = 'form-msg err'; msg.textContent = 'Pick Going, Maybe, or Can\'t make it.'; return; }
    const m = mem();
    const btn = $('rsvp-submit'); btn.disabled = true;
    try {
      const rows = await api.rpc('submit_rsvp', {
        p_event: slug, p_name: name, p_status: answer,
        p_adults: answer === 'no' ? 0 : Math.max(0, +$('rsvp-adults').value || 0),
        p_kids: answer === 'no' ? 0 : Math.max(0, +$('rsvp-kids').value || 0),
        p_note: $('rsvp-note').value, p_added_by: null,
        p_id: m.me ? m.me.id : null, p_token: m.me ? m.me.token : null
      });
      m.me = { id: rows[0].id, token: rows[0].edit_token }; m.myName = name; saveMem(m);
      msg.className = 'form-msg ok';
      msg.textContent = answer === 'yes' ? 'You\'re on the list! See you on the 31st.' : answer === 'maybe' ? 'Got it — update anytime.' : 'Thanks for letting us know. We\'ll miss you!';
      $('rsvp-submit').textContent = 'Update my RSVP';
      $('rsvp-saved').classList.remove('hidden');
      $('rsvp-saved-text').textContent = 'You answered "' + STATUS[answer] + '". Change anything below and save again.';
      $('rsvp-cal').classList.toggle('hidden', answer === 'no');
      if (answer === 'yes' && window.DG_FX) window.DG_FX.burst();
      fillNames();
      tab = answer; await load();
      if (answer !== 'no' && !claims.some(c => mem().claims.some(x => x.id === c.id))) toast('Saved! Want to sign up to bring something?');
      else toast('RSVP saved');
    } catch (e) {
      msg.className = 'form-msg err'; msg.textContent = e.message;
    } finally { btn.disabled = false; }
  }

  // ---------- Add someone ----------
  let addAnswer = 'yes';
  function openAdd() {
    const d = $('add-dialog');
    $('add-form').reset(); $('add-msg').textContent = ''; addAnswer = 'yes';
    $('add-counts').classList.remove('hidden');
    d.querySelectorAll('#add-choice button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === 'yes')));
    $('add-by').value = mem().myName || $('rsvp-name').value || '';
    d.showModal(); $('add-name').focus();
  }
  async function submitAdd(ev) {
    ev.preventDefault();
    const msg = $('add-msg'); msg.className = 'form-msg';
    const name = $('add-name').value.trim(), by = $('add-by').value.trim();
    if (!name || !by) { msg.className = 'form-msg err'; msg.textContent = 'Please fill in both names.'; return; }
    const btn = $('add-submit'); btn.disabled = true;
    try {
      const rows = await api.rpc('submit_rsvp', {
        p_event: slug, p_name: name, p_status: addAnswer,
        p_adults: addAnswer === 'no' ? 0 : Math.max(0, +$('add-adults').value || 0),
        p_kids: addAnswer === 'no' ? 0 : Math.max(0, +$('add-kids').value || 0),
        p_note: null, p_added_by: by, p_id: null, p_token: null
      });
      const m = mem(); m.added.push({ id: rows[0].id, token: rows[0].edit_token }); if (!m.myName) m.myName = by; saveMem(m);
      $('add-dialog').close(); tab = addAnswer; await load(); toast(name + ' added');
    } catch (e) { msg.className = 'form-msg err'; msg.textContent = e.message; }
    finally { btn.disabled = false; }
  }

  // ---------- What to bring ----------
  function renderBring() {
    const grid = $('bring-grid'); grid.replaceChildren();
    const myClaims = new Map(mem().claims.map(c => [c.id, c.token]));
    for (const c of cats) {
      const mine = claims.filter(x => x.category_id === c.id);
      const full = mine.length >= c.slots;
      const card = el('div', { class: 'bring-card' },
        el('div', { class: 'bring-head' }, el('b', {}, c.name), el('span', {}, mine.length + ' of ' + c.slots + ' claimed')),
        el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.min(100, Math.round(100 * mine.length / Math.max(1, c.slots))) + '%' })),
        mine.map(x => el('div', { class: 'claim' },
          el('span', {}, x.item),
          el('span', { class: 'who' }, x.who, myClaims.has(x.id)
            ? el('span', {}, ' · ', el('button', { class: 'linkish', type: 'button', onclick: () => unclaim(x.id, myClaims.get(x.id)) }, 'remove'))
            : null))));
      if (openClaimCat === c.id) card.append(claimForm(c));
      else card.append(el('button', {
        class: 'btn-dashed push', type: 'button', disabled: full || !event.rsvp_open,
        onclick: () => { openClaimCat = c.id; renderBring(); const i = document.getElementById('claim-item'); i && i.focus(); }
      }, full ? 'All set — thank you!' : '+ I\'ll bring something'));
      grid.append(card);
    }
  }
  function claimForm(c) {
    const item = el('input', { class: 'input', id: 'claim-item', placeholder: 'What are you bringing?', maxlength: '80', 'aria-label': 'What are you bringing to ' + c.name });
    const who = el('input', { class: 'input', id: 'claim-who', placeholder: 'Your name', maxlength: '80', 'aria-label': 'Your name', value: mem().myName || $('rsvp-name').value || '' });
    const err = el('div', { class: 'form-msg err', role: 'alert' });
    const save = el('button', { class: 'btn', type: 'submit' }, 'Claim it');
    return el('form', { class: 'claim-form push', onsubmit: async (ev) => {
      ev.preventDefault();
      if (!item.value.trim() || !who.value.trim()) { err.textContent = 'Add the item and your name.'; return; }
      save.disabled = true;
      try {
        const rows = await api.rpc('claim_item', { p_category: c.id, p_item: item.value, p_who: who.value });
        const m = mem(); m.claims.push({ id: rows[0].id, token: rows[0].edit_token }); if (!m.myName) m.myName = who.value.trim(); saveMem(m);
        openClaimCat = null; await load(); toast('Thanks! You\'re bringing ' + item.value.trim());
      } catch (e) { err.textContent = e.message; save.disabled = false; }
    } }, item, who, el('div', { class: 'row' },
      el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { openClaimCat = null; renderBring(); } }, 'Cancel'), save), err);
  }
  async function unclaim(id, token) {
    try {
      await api.rpc('unclaim_item', { p_id: id, p_token: token });
      const m = mem(); m.claims = m.claims.filter(c => c.id !== id); saveMem(m);
      await load(); toast('Removed');
    } catch (e) { toast(e.message); }
  }

  // ---------- share ----------
  async function copyLink() {
    const url = location.origin + location.pathname;
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title: document.title, url }); return; }
      await navigator.clipboard.writeText(url); toast('Invite link copied');
    } catch { prompt('Copy this link:', url); }
  }

  // ---------- start ----------
  document.addEventListener('DOMContentLoaded', () => {
    startCountdown();
    wireChoice($('rsvp-choice'), setAnswer);
    wireChoice($('add-choice'), (v) => {
      addAnswer = v;
      document.querySelectorAll('#add-choice button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
      $('add-counts').classList.toggle('hidden', v === 'no');
    });
    $('rsvp-form').addEventListener('submit', submitRsvp);
    const on = (id, ev, fn) => { const n = $(id); if (n) n.addEventListener(ev, fn); };
    on('add-open', 'click', openAdd);
    on('add-cancel', 'click', () => $('add-dialog').close());
    on('add-form', 'submit', submitAdd);
    on('song-form', 'submit', submitSong);
    on('wall-form', 'submit', submitWall);
    renderCalendar();
    document.querySelectorAll('[data-copy-link]').forEach(b => b.addEventListener('click', copyLink));
    load().then(prefillMine).then(fillNames).catch(e => {
      $('tally').textContent = 'Couldn\'t load the guest list right now — refresh to try again.';
      console.error(e);
    });
    setInterval(() => { if (!document.hidden && !openClaimCat) load().catch(() => {}); }, 60000);
  });
})();
