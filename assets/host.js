// Duff Gatherings — host dashboard. The passphrase is checked by the database on every call.
(function () {
  const { el, party, toast } = window.DG_UTIL;
  const api = window.DG_API;
  const $ = (id) => document.getElementById(id);
  const STATUS = { yes: 'Going', maybe: 'Maybe', no: "Can't make it" };
  let pass = localStorage.getItem('dg:host') || sessionStorage.getItem('dg:host') || '';
  let events = [], current = null, rows = [], cats = [], claims = [], songs = [], posts = [], activity = [], editing = null;

  const siteRoot = location.href.replace(/host\/(index\.html)?([?#].*)?$/, '');
  const eventUrl = (slug) => siteRoot + slug + '/';
  const fmt = (d) => new Date(d).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

  async function signIn(p, remember) {
    const ok = await api.rpc('is_admin', { p_pass: p });
    if (!ok) throw new Error('That passphrase didn\'t match.');
    pass = p; sessionStorage.setItem('dg:host', p);
    if (remember === true) localStorage.setItem('dg:host', p);
    if (remember === false) localStorage.removeItem('dg:host');
    $('login').classList.add('hidden'); $('app').classList.remove('hidden');
    events = await api.get('events?select=id,slug,title,rsvp_open,playlist_url,created_at&order=created_at.desc');
    const want = new URLSearchParams(location.search).get('event');
    current = events.find(e => e.slug === want) || events[0];
    renderEvents(); await load();
    document.dispatchEvent(new CustomEvent('dg:signed-in', { detail: { pass: () => pass } }));
  }

  function renderEvents() {
    $('event-list').replaceChildren(...events.map(e => el('button', {
      class: 'ev', type: 'button', 'aria-current': String(e === current),
      onclick: async () => { current = e; history.replaceState(null, '', '?event=' + e.slug); renderEvents(); await load(); }
    }, e.title)));
  }

  async function load() {
    if (!current) return;
    [rows, cats, claims, songs, posts, activity] = await Promise.all([
      api.rpc('admin_rsvps', { p_pass: pass, p_event: current.slug }),
      api.get('bring_categories?select=id,name,slots,sort&event_id=eq.' + current.id + '&order=sort'),
      api.get('bring_claims?select=id,category_id,item,who&event_id=eq.' + current.id + '&order=created_at'),
      api.get('song_requests?select=id,song,artist,who,created_at&event_id=eq.' + current.id + '&order=created_at'),
      api.get('messages?select=id,name,body,created_at&event_id=eq.' + current.id + '&order=created_at.desc&limit=500'),
      api.rpc('admin_activity', { p_pass: pass, p_event: current.slug })
    ]);
    const fresh = (await api.get('events?select=rsvp_open,playlist_url&id=eq.' + current.id))[0];
    if (fresh) { current.rsvp_open = fresh.rsvp_open; current.playlist_url = fresh.playlist_url; }
    render();
  }

  function render() {
    $('ev-title').textContent = current.title;
    $('ev-sub').textContent = eventUrl(current.slug);
    $('view-page').href = eventUrl(current.slug);
    $('rsvp-open').checked = current.rsvp_open;
    const by = (st) => rows.filter(r => r.status === st);
    const hc = (list) => list.reduce((n, r) => n + r.adults + r.kids, 0);
    const kids = (list) => list.reduce((n, r) => n + r.kids, 0);
    $('t-resp').textContent = rows.length;
    $('t-going').replaceChildren(String(hc(by('yes'))), ' ', el('small', {}, (hc(by('yes')) - kids(by('yes'))) + ' adults · ' + kids(by('yes')) + ' kids'));
    $('t-maybe').textContent = hc(by('maybe'));
    $('t-no').textContent = by('no').length;
    renderRows(); renderCats(); renderSongs(); renderPosts(); renderActivity();
    if ($('playlist-url') && document.activeElement !== $('playlist-url')) $('playlist-url').value = current.playlist_url || '';
  }

  function renderSongs() {
    if (!$('songs')) return;
    $('songs').replaceChildren(...(songs.length ? songs.map((x, i) => el('div', { class: 'item' },
      el('div', {}, el('b', {}, (i + 1) + '. ' + x.song), x.artist ? ' — ' + x.artist : '', el('div', { class: 'muted' }, 'requested by ' + x.who)),
      el('button', { class: 'b b-sm b-danger', type: 'button', onclick: () => confirm('Remove "' + x.song + '"?') &&
        guard(() => api.rpc('admin_delete_song', { p_pass: pass, p_id: x.id }), 'Removed') }, 'Remove')))
      : [el('p', { class: 'muted' }, 'No song requests yet.')]));
  }
  function renderPosts() {
    $('posts').replaceChildren(...(posts.length ? posts.map(x => el('div', { class: 'item' },
      el('div', { style: 'min-width:0' }, el('b', {}, x.name), el('span', { class: 'muted' }, ' · ' + fmt(x.created_at)), el('p', {}, x.body)),
      el('button', { class: 'b b-sm b-danger', type: 'button', onclick: () => confirm('Delete this post from ' + x.name + '?') &&
        guard(() => api.rpc('admin_delete_message', { p_pass: pass, p_id: x.id }), 'Deleted') }, 'Delete')))
      : [el('p', { class: 'muted' }, 'No posts yet.')]));
  }

  function renderActivity() {
    const icon = { rsvp: '💌', bring: '🍽️', post: '💬' };
    $('activity').replaceChildren(...(activity.length ? activity.map(a => el('div', { class: 'item' },
      el('div', { style: 'min-width:0' }, (icon[a.kind] || '') + ' ', el('b', {}, a.title), a.by_host && el('span', { class: 'muted' }, ' · by you two'), a.body && el('p', { class: 'muted' }, a.body)),
      el('time', { datetime: a.created_at }, fmt(a.created_at))))
      : [el('p', { class: 'muted' }, 'Nothing new yet. Activity shows up here from now on.')]));
  }

  // Refresh in the background, but never while someone is typing or has unsaved edits.
  function refresh() {
    if (!pass || !current || document.hidden || $('app').classList.contains('hidden') || $('rsvp-dialog').open) return;
    if ([...$('cats').querySelectorAll('input')].some(i => i === document.activeElement || i.value !== i.defaultValue)) return;
    load().catch(() => {});
  }

  function openRsvp(r) {
    editing = r || null;
    $('rsvp-form').reset(); $('r-err').textContent = '';
    $('rsvp-title').textContent = r ? 'Edit RSVP' : 'RSVP for someone';
    if (r) {
      $('r-name').value = r.name; $('r-note').value = r.note || '';
      if (r.status !== 'no') { $('r-adults').value = r.adults; $('r-kids').value = r.kids; }
      $('rsvp-form').elements['r-status'].value = r.status;
    }
    syncParty(); $('rsvp-dialog').showModal(); $('r-name').focus();
  }
  const syncParty = () => $('r-party').classList.toggle('hidden', $('rsvp-form').elements['r-status'].value === 'no');

  async function saveRsvp(ev) {
    ev.preventDefault();
    const name = $('r-name').value.trim(), status = $('rsvp-form').elements['r-status'].value, no = status === 'no';
    const adults = no ? 0 : +$('r-adults').value || 0, kids = no ? 0 : +$('r-kids').value || 0;
    if (!name) { $('r-err').textContent = 'Please enter a name.'; return; }
    if (!no && adults + kids < 1) { $('r-err').textContent = 'How many people? Enter at least 1.'; return; }
    const twin = !editing && rows.find(r => r.name.trim().toLowerCase() === name.toLowerCase());
    if (twin && !confirm(twin.name + ' is already on the list (' + STATUS[twin.status] + '). Add a second one anyway? To change theirs, cancel and tap Edit.')) return;
    $('r-save').disabled = true;
    try {
      await api.rpc('admin_save_rsvp', { p_pass: pass, p_event: current.slug, p_id: editing && editing.id,
        p_name: name, p_status: status, p_adults: adults, p_kids: kids, p_note: $('r-note').value });
      $('rsvp-dialog').close(); toast('Saved: ' + name + ', ' + STATUS[status]);
      await load().catch(() => toast('Saved, but the list could not refresh.'));
    } catch (e) { $('r-err').textContent = e.message; }
    finally { $('r-save').disabled = false; }
  }

  function renderRows() {
    const q = $('search').value.trim().toLowerCase();
    const list = rows.filter(r => !q || r.name.toLowerCase().includes(q) || (r.added_by || '').toLowerCase().includes(q));
    const order = { yes: 0, maybe: 1, no: 2 };
    list.sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
    $('rows').replaceChildren(...(list.length ? list.map(r => el('tr', {},
      el('td', { style: 'font-weight:600' }, r.name),
      el('td', {}, el('span', { class: 'pill ' + r.status }, STATUS[r.status])),
      el('td', { class: 'wide' + (party(r.adults, r.kids) ? '' : ' empty') }, party(r.adults, r.kids) || '—'),
      el('td', { class: 'wide' + (r.note ? '' : ' empty'), 'data-l': 'Note:', style: 'max-width:280px' }, r.note || '—'),
      el('td', { class: 'wide' + (r.added_by ? '' : ' empty'), 'data-l': 'Added by' }, r.added_by || 'Themselves'),
      el('td', { class: 'wide muted', style: 'white-space:nowrap' }, fmt(r.updated_at)),
      el('td', { class: 'wide acts' }, el('div', { class: 'row', style: 'flex-wrap:nowrap' },
        el('button', { class: 'b b-sm', type: 'button', 'aria-label': 'Edit ' + r.name, onclick: () => openRsvp(r) }, 'Edit'),
        el('button', { class: 'b b-sm b-danger', type: 'button', 'aria-label': 'Remove ' + r.name, onclick: () => removeRsvp(r) }, 'Remove')))
    )) : [el('tr', {}, el('td', { colspan: '7', class: 'muted wide' }, q ? 'No matches.' : 'No RSVPs yet. Share the invite link!'))]));
  }

  function renderCats() {
    $('cats').replaceChildren(...cats.map((c, i) => {
      const name = el('input', { class: 'input', value: c.name, maxlength: '60', 'aria-label': 'Category name' });
      const slots = el('input', { class: 'input', type: 'number', min: '0', max: '100', value: c.slots, 'aria-label': 'Slots for ' + c.name });
      const mine = claims.filter(x => x.category_id === c.id);
      return el('div', { class: 'cat' }, name, slots,
        el('div', { class: 'row' },
          el('button', { class: 'b b-sm', type: 'button', onclick: () => saveCat(c.id, name.value, +slots.value, c.sort) }, 'Save'),
          el('button', { class: 'b b-sm b-danger', type: 'button', onclick: () => deleteCat(c) }, 'Delete')),
        el('div', { class: 'claims' },
          el('span', { style: 'background:none;padding:0' }, mine.length + ' of ' + c.slots + ' claimed' + (mine.length ? ':' : '')),
          mine.map(x => el('span', {}, x.item + ' — ' + x.who,
            el('button', { class: 'x', type: 'button', 'aria-label': 'Remove ' + x.item, onclick: () => removeClaim(x) }, '×')))));
    }));
  }

  async function guard(fn, okMsg) {
    try { await fn(); await load(); if (okMsg) toast(okMsg); }
    catch (e) { if (/passphrase/i.test(e.message)) signOut(); toast(e.message); }
  }
  const removeRsvp = (r) => confirm('Remove ' + r.name + ' from the guest list? Their RSVP will be deleted.') &&
    guard(() => api.rpc('admin_delete_rsvp', { p_pass: pass, p_id: r.id }), 'Removed ' + r.name);
  const removeClaim = (x) => confirm('Remove "' + x.item + '" from ' + x.who + '?') &&
    guard(() => api.rpc('admin_delete_claim', { p_pass: pass, p_id: x.id }), 'Removed');
  const saveCat = (id, name, slots, sort) => guard(() => api.rpc('admin_save_category',
    { p_pass: pass, p_event: current.slug, p_id: id, p_name: name, p_slots: slots, p_sort: sort }), 'Saved');
  const deleteCat = (c) => confirm('Delete "' + c.name + '" and everything people signed up for in it?') &&
    guard(() => api.rpc('admin_delete_category', { p_pass: pass, p_id: c.id }), 'Deleted');

  function exportCsv() {
    const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const lines = [['Name', 'RSVP', 'Adults', 'Kids', 'Note', 'Added by', 'Updated'].map(q).join(',')]
      .concat(rows.map(r => [r.name, STATUS[r.status], r.adults, r.kids, r.note, r.added_by || 'Themselves', new Date(r.updated_at).toLocaleString()].map(q).join(',')));
    lines.push('', ['Category', 'Item', 'Who'].map(q).join(','));
    for (const c of cats) for (const x of claims.filter(x => x.category_id === c.id)) lines.push([c.name, x.item, x.who].map(q).join(','));
    if (songs.length) {
      lines.push('', ['Song', 'Artist', 'Requested by'].map(q).join(','));
      for (const x of songs) lines.push([x.song, x.artist, x.who].map(q).join(','));
    }
    const a = el('a', { href: URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/csv' })), download: current.slug + '-guests.csv' });
    document.body.append(a); a.click(); a.remove();
  }

  function signOut() {
    pass = ''; sessionStorage.removeItem('dg:host'); localStorage.removeItem('dg:host');
    $('app').classList.add('hidden'); $('login').classList.remove('hidden');
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('login-form').addEventListener('submit', async (ev) => {
      ev.preventDefault(); $('login-err').textContent = '';
      try { await signIn($('pass').value, $('remember').checked); $('pass').value = ''; }
      catch (e) { $('login-err').textContent = e.message; }
    });
    $('sign-out').addEventListener('click', signOut);
    $('search').addEventListener('input', renderRows);
    $('export').addEventListener('click', exportCsv);
    $('copy').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(eventUrl(current.slug)); toast('Invite link copied'); }
      catch { prompt('Copy this link:', eventUrl(current.slug)); }
    });
    $('rsvp-open').addEventListener('change', (e) => guard(() => api.rpc('admin_set_rsvp_open',
      { p_pass: pass, p_event: current.slug, p_open: e.target.checked }), e.target.checked ? 'RSVPs open' : 'RSVPs closed'));
    $('playlist-form') && $('playlist-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const url = $('playlist-url').value.trim();
      if (url && !/^https:\/\//.test(url)) { toast('The link should start with https://'); return; }
      guard(() => api.rpc('admin_set_playlist', { p_pass: pass, p_event: current.slug, p_url: url }), url ? 'Playlist link saved' : 'Playlist link removed');
    });
    $('cat-add').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const name = $('cat-new').value.trim(); if (!name) return;
      const sort = cats.reduce((m, c) => Math.max(m, c.sort), 0) + 1;
      guard(() => api.rpc('admin_save_category', { p_pass: pass, p_event: current.slug, p_id: null, p_name: name, p_slots: +$('cat-new-slots').value || 0, p_sort: sort }), 'Added')
        .then(() => { $('cat-new').value = ''; });
    });
    $('add-rsvp').addEventListener('click', () => openRsvp());
    $('r-cancel').addEventListener('click', () => $('rsvp-dialog').close());
    $('rsvp-form').addEventListener('submit', saveRsvp);
    $('rsvp-form').addEventListener('change', syncParty);
    document.addEventListener('visibilitychange', refresh);
    setInterval(refresh, 60000);
    if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', async (ev) => {
      if (ev.data.type === 'open' && !$('rsvp-dialog').open) {
        const slug = new URL(ev.data.url).searchParams.get('event');
        const e = events.find(x => x.slug === slug);
        if (e && e !== current) { current = e; renderEvents(); }
      }
      refresh();
    });
    // A bad connection shouldn't sign you out; only a rejected passphrase should.
    if (pass) signIn(pass).catch((e) => {
      if (/passphrase/i.test(e.message)) signOut();
      else $('login-err').textContent = 'Could not connect. Check your signal and reload.';
    });
  });
})();
