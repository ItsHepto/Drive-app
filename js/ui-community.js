/* DRIVE — Community: activity, convoys, meets, clubs.
 * There is no DRIVE server yet: everything created here is stored on this device and nothing is sent anywhere.
 * Demo people and their activity exist only in demo mode and are marked as such. */
(function (D) {
  'use strict';
  const esc = s => D.esc(s);
  const W = 'wrapx';
  let view = 'feed';

  function render() {
    const S = D.S, el = D.$('#scr-community');
    let h = '<div class="ph"><div class="grow"><h1>Community</h1><div class="sub">Convoys, meets and the people you drive with</div></div><div class="acts">' + (S.demo ? '<span class="demo-flag">DEMO</span>' : '') + '<button class="ibtn" id="cmNew" aria-label="Create">' + D.ic('plus') + '</button></div></div>';
    h += '<div class="' + W + '"><div class="tabs" id="cmTabs">' + [['feed', 'Activity'], ['convoys', 'Convoys'], ['meets', 'Meets'], ['clubs', 'Clubs']].map(([k, n]) => '<button data-v="' + k + '" class="' + (view === k ? 'on' : '') + '">' + n + '</button>').join('') + '</div><div id="cmBody" style="margin-top:18px"></div></div>';
    el.innerHTML = h;
    el.querySelectorAll('#cmTabs button').forEach(b => b.onclick = () => { view = b.dataset.v; render(); });
    el.querySelector('#cmNew').onclick = () => ({ feed: postSheet, convoys: newConvoy, meets: () => meetSheet(), clubs: postSheet })[view]();
    ({ feed, convoys, meets, clubs })[view](el.querySelector('#cmBody'));
  }
  const syncNote = () => D.S.demo ? '' : '<div class="note" style="margin-bottom:18px">' + D.ic('cloud') + '<span>' + (D.net.on() ? 'Posts and meets stay on this phone for now. Convoys you create are shared with members through the DRIVE network.' : 'Posts, convoys and meets you create are kept on this phone. Join the DRIVE network (Profile → Live map &amp; friends) to run convoys with other drivers.') + '</span></div>';

  /* ---------- activity ---------- */
  function feed(el) {
    const S = D.S;
    const items = S.posts.map(p => ({ t: p.t, h: postHTML(p) }));
    if (S.demo) demoActivity().forEach(x => items.push(x));
    items.sort((a, b) => b.t - a.t);
    el.innerHTML = syncNote() + '<button class="li" id="fCompose" style="background:var(--s1);border-radius:14px;margin-bottom:8px">' + D.ui.avatar(S.profile.name, S.profile.photo) + '<div class="grow dim">Share a drive or build update</div>' + D.ic('edit', 'chev') + '</button>' +
      (items.length ? '<div>' + items.map(i => i.h).join('') + '</div>' : '<div class="empty">' + D.ic('community') + '<h3>Nothing shared yet</h3><p>Share a drive recap or build update. Routes are trimmed around your home zone before sharing.</p></div>');
    el.querySelector('#fCompose').onclick = postSheet;
    el.querySelectorAll('[data-pdel]').forEach(b => b.onclick = () => D.confirmSheet({ title: 'Delete post?', body: 'It will be removed from this device.', ok: 'Delete', danger: true }, () => { S.posts = S.posts.filter(p => p.id !== b.dataset.pdel); D.save(); render(); }));
    el.querySelectorAll('[data-pcard]').forEach(b => b.onclick = () => { const p = S.posts.find(x => x.id === b.dataset.pcard); const t = p.trip && S.trips.find(x => x.id === p.trip); if (t) D.trips.share(t); else D.ui.shareCard({ kick: 'BUILD UPDATE', title: D.st.carName(D.st.car(p.car)), sub: p.text.slice(0, 60), car: D.st.car(p.car), badge: S.demo ? 'DEMO DATA' : null, badgeCol: '#ffb340', stats: [], foot: '' }); });
  }
  function postHTML(p) {
    const S = D.S, car = D.st.car(p.car), t = p.trip && S.trips.find(x => x.id === p.trip);
    let media = '';
    if (t) media = '<button class="media" data-act="openTrip" data-id="' + t.id + '" style="display:block;width:100%;background:var(--s1);text-align:left"><div style="height:170px;padding:10px">' + D.ui.routeSVG(D.trips.shareLine(t), { w: 320, h: 150 }) + '</div><div class="stats" style="--n:3;padding:0 14px 14px"><div><b>' + D.fmt.dist(t.dist) + '<small>' + D.fmt.du() + '</small></b><span>Distance</span></div><div><b>' + D.f2.dur(t.moving) + '</b><span>Moving</span></div><div><b>' + D.f2.elevS(t.gain) + '</b><span>Climbed</span></div></div></button>';
    else if (p.photo) media = '<div class="media"><div class="ph-img" style="height:220px"><img src="' + esc(p.photo) + '" alt=""></div></div>';
    else if (car) media = '<div class="media">' + D.ui.carImg({ car }) + '</div>';
    return '<div class="post"><div class="who">' + D.ui.avatar(S.profile.name || 'Me', S.profile.photo) + '<div class="grow"><div class="nm">' + esc(S.profile.name || 'You') + '</div><div class="s">' + esc([D.f2.dayS(p.t), p.kind === 'trip' ? 'Drive' : p.kind === 'build' ? 'Build update' : null, car ? D.st.carName(car, true) : null, 'Only on this device'].filter(Boolean).join(' · ')) + '</div></div></div>' + (p.text ? '<div class="txt">' + esc(p.text) + '</div>' : '') + media + '<div class="acts"><button data-pcard="' + p.id + '">' + D.ic('share') + 'Share card</button><button data-pdel="' + p.id + '">' + D.ic('trash') + 'Delete</button></div></div>';
  }
  function demoActivity() {
    const now = Date.now(), P = D.demo.PEOPLE, items = [];
    const text = { sam: 'Early run up the coast road before the traffic. Perfect temperature.', priya: 'Track day done. New brake pads bedded in nicely.', jo: 'Fitted a short shifter this weekend.', maya: 'Looking forward to Sunday\'s loop.' };
    P.forEach((p, i) => {
      const t = now - (i * 7 + 3) * 3600e3;
      items.push({ t, h: '<div class="post"><div class="who">' + D.ui.avatar(p.name) + '<div class="grow"><div class="nm">' + esc(p.name) + ' <span class="badge demo">DEMO</span></div><div class="s">' + esc(D.f2.dayS(t) + ' · ' + p.carName) + '</div></div></div><div class="txt">' + esc(text[p.id] || p.status) + '</div><div class="media">' + D.ui.carImg({ vid: p.car, credit: true }) + '</div></div>' });
    });
    return items;
  }
  function postSheet() {
    const S = D.S, car = D.st.car();
    const trips = S.trips.slice(0, 6);
    let sel = { kind: 'text', trip: null, photo: null };
    const s = D.sheet({ title: 'Share', full: true, html: '<textarea class="inp" id="poT" rows="4" style="height:auto;padding:12px 14px" placeholder="What did you drive, change or discover?"></textarea><div class="kick" style="margin:18px 0 8px">ATTACH</div><div class="chips" style="flex-wrap:wrap"><button class="chip" data-k="build">' + D.ic('wrench') + 'Build update</button><button class="chip" data-k="photo">' + D.ic('camera') + 'Photo</button></div>' + (trips.length ? '<div class="kick" style="margin:18px 0 8px">OR A RECENT DRIVE</div>' + trips.map(t => '<button class="tripc" data-tr="' + t.id + '" style="border-radius:12px;padding:6px"><div class="map">' + D.ui.routeSVG(t.poly, { w: 84, h: 64 }) + '</div><div class="grow"><div class="t">' + esc(t.name) + '</div><div class="s">' + D.f2.dayS(t.t0) + ' · ' + D.fmt.dist(t.dist) + ' ' + D.fmt.du() + '</div></div></button>').join('') : '') + '<div id="poPv"></div><p class="tiny dim3" style="margin:14px 0">Shared routes have their start and end trimmed by ' + S.privacy.homeZone.r + ' m' + (S.privacy.homeZone.on && S.privacy.homeZone.lat != null ? ' and anything inside your home zone removed' : '') + '. Posts stay on this device until DRIVE accounts exist.</p><button class="btn block" id="poGo">Post</button>' });
    const g = x => s.body.querySelector(x);
    const mark = () => { s.body.querySelectorAll('[data-k]').forEach(b => b.classList.toggle('on', sel.kind === b.dataset.k)); s.body.querySelectorAll('[data-tr]').forEach(b => b.style.outline = sel.trip === b.dataset.tr ? '2px solid var(--ink)' : ''); };
    s.body.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { if (b.dataset.k === 'photo') D.ui.pickImage(1400, u => { sel = { kind: 'photo', photo: u, trip: null }; g('#poPv').innerHTML = '<img src="' + u + '" style="width:100%;border-radius:12px;margin-top:12px" alt="">'; mark(); }); else { sel = { kind: sel.kind === 'build' ? 'text' : 'build', trip: null, photo: null }; g('#poPv').innerHTML = ''; mark(); } });
    s.body.querySelectorAll('[data-tr]').forEach(b => b.onclick = () => { sel = { kind: 'trip', trip: sel.trip === b.dataset.tr ? null : b.dataset.tr, photo: null }; if (!sel.trip) sel.kind = 'text'; g('#poPv').innerHTML = ''; mark(); });
    g('#poGo').onclick = () => { const txt = g('#poT').value.trim(); if (!txt && sel.kind === 'text') { g('#poT').focus(); return; } S.posts.unshift({ id: D.uid(), t: Date.now(), kind: sel.kind, text: txt, trip: sel.trip, photo: sel.photo, car: car ? car.id : null }); if (D.save(true) === false) { S.posts.shift(); D.toast('Storage full', 'warn'); return; } s.close(); view = 'feed'; D.go('community'); };
  }

  /* ---------- convoys ---------- */
  function convoys(el) {
    const S = D.S, up = S.convoys.slice().sort((a, b) => (a.when || 0) - (b.when || 0));
    el.innerHTML = syncNote() + '<div class="g2" style="margin-bottom:20px"><button class="btn" data-act="newConvoy">' + D.ic('plus') + 'Plan a convoy</button><button class="btn ghost" id="cvJoin">Join with code</button></div>' +
      (up.length ? up.map(cvCard).join('') : '<div class="empty">' + D.ic('convoy') + '<h3>No convoys yet</h3><p>Plan a group drive with a meeting time, a destination and a code to share. Location sharing is always opt-in, limited to members and ends with the convoy.</p></div>') +
      pastConvoys();
    el.querySelector('#cvJoin').onclick = joinSheet;
  }
  function pastConvoys() {
    const T = D.S.trips.filter(t => t.convoy);
    return T.length ? '<div class="sec"><div class="sech"><h2>Convoy drives</h2></div>' + T.slice(0, 5).map(D.drive.tripRow).join('') + '</div>' : '';
  }
  function memberThumbs(c) { const P = D.S.demo ? D.demo.PEOPLE : []; return '<div class="members">' + c.members.map(m => m === 'me' ? D.ui.carImg({ car: D.st.car(), cls: 'thumb', label: false }) : (P.find(p => p.id === m) ? D.ui.carImg({ vid: P.find(p => p.id === m).car, cls: 'thumb', label: false }) : '')).join('') + '</div>'; }
  function cvCard(c) {
    const dest = c.destP || null;
    return '<button class="cvx" data-act="openConvoy" data-id="' + c.id + '" style="display:block;width:100%;text-align:left">' + (c.line ? '<div style="height:120px;background:var(--s2);padding:10px">' + D.ui.routeSVG(c.line, { w: 320, h: 100 }) + '</div>' : '') + '<div class="in"><div class="row sb"><div class="kick">' + (c.when ? esc(D.f2.dayS(c.when).toUpperCase() + ' · ' + D.f2.timeS(c.when)) : 'NO DATE') + '</div>' + (D.S.demo ? '<span class="badge demo">DEMO</span>' : '') + '</div><div style="font:700 19px/1.2 var(--ui);margin:4px 0 2px">' + esc(c.name) + '</div><div class="small dim">' + esc([c.dest ? 'To ' + c.dest : null, c.members.length + ' member' + (c.members.length > 1 ? 's' : '')].filter(Boolean).join(' · ')) + '</div><div style="margin-top:12px">' + memberThumbs(c) + '</div></div></button>';
    void dest;
  }
  function newConvoy() {
    const S = D.S, car = D.st.car(); if (!car) { D.garage.addCar(); return; }
    const d0 = new Date(Date.now() + 864e5); d0.setHours(8, 0, 0, 0);
    const pad = n => String(n).padStart(2, '0');
    const local = d0.getFullYear() + '-' + pad(d0.getMonth() + 1) + '-' + pad(d0.getDate()) + 'T08:00';
    let dest = null;
    const s = D.sheet({ title: 'Plan a convoy', full: true, html: '<div class="field"><label>Name</label><input class="inp" id="cvN" placeholder="e.g. Sunday hill loop"></div><div class="field"><label>Meet time</label><input class="inp" type="datetime-local" id="cvW" value="' + local + '"></div><div class="field"><label>Destination</label><button class="inp" id="cvD" style="text-align:left;color:var(--ink2)">Choose a destination (optional)</button></div><div class="field"><label>Who can join</label><div class="seg" id="cvP"><button class="on" data-p="invite">Invite code only</button><button data-p="friends">Friends</button></div></div><div class="note" style="margin:4px 0 18px">' + D.ic('shield') + '<span>Live location sharing in a convoy is off by default. When accounts launch, members can opt in for that convoy only: visible to members, ending automatically when the convoy ends, revocable at any time.</span></div><button class="btn block" id="cvGo">Create convoy</button>' });
    const g = x => s.body.querySelector(x);
    s.body.querySelectorAll('#cvP button').forEach(b => b.onclick = () => s.body.querySelectorAll('#cvP button').forEach(x => x.classList.toggle('on', x === b)));
    g('#cvD').onclick = () => placePicker(p => { dest = p; g('#cvD').textContent = p.name; g('#cvD').style.color = 'var(--ink)'; });
    g('#cvGo').onclick = async () => {
      const n = g('#cvN').value.trim(); if (!n) { g('#cvN').focus(); return; }
      const code = Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
      const c = { id: D.uid(), name: n, code, when: g('#cvW').value ? new Date(g('#cvW').value).getTime() : null, dest: dest ? dest.name : null, destP: dest, members: ['me'], privacy: g('#cvP .on').dataset.p, share: false, mine: true };
      if (D.net.on()) {
        const hrs = Math.min(24, Math.max(1, Math.ceil(((c.when || Date.now()) - Date.now()) / 3600000) + 6));
        try { const sc = await D.net.rpc('convoy_create', { cname: n, hours: hrs }); c.sid = sc.id; c.code = sc.code; c.ends = Date.parse(sc.ends_at); } catch (e) { D.toast('Saved on this phone only: ' + esc(e.message), 'warn'); }
      }
      S.convoys.push(c); D.save(); s.close(); view = 'convoys'; D.go('community'); convoyPage(c.id);
    };
  }
  function placePicker(cb) {
    const S = D.S;
    const s = D.sheet({ title: 'Destination', full: true, html: '<div class="search"><span>' + D.ic('search') + '</span><input class="inp" id="ppQ" placeholder="Search places" autocomplete="off"></div><div id="ppR" style="margin-top:12px">' + (S.places.saved.length ? '<div class="list">' + S.places.saved.map(p => '<button class="li" data-sv="' + p.id + '"><div class="lic">' + D.ic('pin') + '</div><div class="grow"><div class="t">' + esc(p.name) + '</div></div></button>').join('') + '</div>' : '') + '</div>' });
    const bind = list => s.body.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { s.close(); cb(list[+b.dataset.i]); });
    s.body.querySelectorAll('[data-sv]').forEach(b => b.onclick = () => { s.close(); cb(S.places.saved.find(p => p.id === b.dataset.sv)); });
    let tm = 0; s.body.querySelector('#ppQ').oninput = e => { clearTimeout(tm); const q = e.target.value.trim(); if (q.length < 2) return; tm = setTimeout(async () => { const out = s.body.querySelector('#ppR'); try { const r = await D.mapview.search(q, D.gps.state.last); out.innerHTML = '<div class="list">' + r.map((x, i) => '<button class="li" data-i="' + i + '"><div class="lic">' + D.ic('pin') + '</div><div class="grow"><div class="t">' + esc(x.name) + '</div><div class="s">' + esc(x.sub || '') + '</div></div></button>').join('') + '</div>'; bind(r); } catch (err) { out.innerHTML = '<div class="note warn">' + D.ic('warn') + '<span>Place search needs the hosted version of DRIVE. You can type the name instead.</span></div><button class="btn ghost block" id="ppUse" style="margin-top:10px">Use “' + esc(q) + '” as the name</button>'; out.querySelector('#ppUse').onclick = () => { s.close(); cb({ name: q }); }; } }, 350); };
  }
  function joinSheet() {
    const s = D.sheet({ title: 'Join a convoy', html: '<input class="inp" id="jC" maxlength="6" autocapitalize="characters" placeholder="6-character code" style="font:600 24px var(--num);letter-spacing:.3em;text-align:center;height:60px"><div id="jM" style="margin:12px 0"></div><button class="btn block" id="jGo">Join</button>' });
    s.body.querySelector('#jGo').onclick = async () => { const code = s.body.querySelector('#jC').value.trim().toUpperCase(); const c = D.S.convoys.find(x => x.code === code); if (c) { s.close(); convoyPage(c.id); return; }
      if (code.length === 6 && D.net.on()) { try { const sc = await D.net.rpc('convoy_join', { jcode: code }); const nc = { id: D.uid(), sid: sc.id, name: sc.name, code: sc.code, when: null, members: ['me'], privacy: 'invite', share: false, mine: false, ends: Date.parse(sc.ends_at) }; D.S.convoys.push(nc); D.save(); s.close(); convoyPage(nc.id); return; } catch (e) { s.body.querySelector('#jM').innerHTML = '<div class="note">' + D.ic('info') + '<span>' + esc(e.message) + '</span></div>'; return; } } s.body.querySelector('#jM').innerHTML = '<div class="note">' + D.ic('info') + '<span>' + (code.length < 6 ? 'Enter the full code.' : 'Joining someone else\'s convoy needs DRIVE accounts, which aren\'t live yet. Codes for convoys created on this phone open directly.') + '</span></div>'; };
  }
  function convoyPage(id) {
    D.ui.push({ title: 'Convoy', render: api => {
      const S = D.S, c = S.convoys.find(x => x.id === id); if (!c) { api.close(); return; }
      const P = S.demo ? D.demo.PEOPLE : [];
      let h = '<div class="' + W + '">' + (S.demo ? '<div class="note warn" style="margin:4px 0 16px">' + D.ic('warn') + '<span>Demo convoy with sample members. No real people or locations.</span></div>' : '') + '<div class="kick" style="margin-top:6px">' + (c.when ? esc(D.f2.dayS(c.when).toUpperCase() + ' · ' + D.f2.timeS(c.when)) : 'NO DATE SET') + '</div><h2 style="font:700 30px/1.08 var(--ui);letter-spacing:-.025em;margin:6px 0 4px">' + esc(c.name) + '</h2><div class="dim">' + esc(c.dest ? 'Destination: ' + c.dest : 'No destination set') + '</div>';
      h += '<div class="sec"><div class="kick" style="margin-bottom:8px">INVITE CODE</div><div class="code">' + esc(c.code) + '</div><button class="btn ghost block" id="cvCopy" style="margin-top:10px">' + D.ic('copy') + 'Copy invite</button></div>';
      h += '<div class="sec"><div class="sech"><h2>Members</h2><span class="dim small">' + c.members.length + '</span></div><div class="list">' + c.members.map(m => { if (m === 'me') { const car = D.st.car(); return '<div class="li">' + D.ui.carImg({ car, cls: 'thumb', label: false }) + '<div class="grow"><div class="t">' + esc(S.profile.name || 'You') + ' (you)</div><div class="s">' + esc(car ? D.st.carName(car) : '') + '</div></div></div>'; } const p = P.find(x => x.id === m); return p ? '<div class="li">' + D.ui.carImg({ vid: p.car, cls: 'thumb', label: false }) + '<div class="grow"><div class="t">' + esc(p.name) + ' <span class="badge demo">DEMO</span></div><div class="s">' + esc(p.carName) + '</div></div></div>' : ''; }).join('') + '</div></div>';
      if (c.sid && D.net.on()) h += '<div class="sec"><div class="li" style="padding:6px 0"><div class="grow"><div class="t">Share my exact location with members</div><div class="s">While you drive, members only' + (c.ends ? ', until ' + esc(D.f2.timeS(c.ends)) : '') + '. Never inside your home zone. Same switch as “Friends and convoys”.</div></div>' + D.ui.toggle(!!S.social.shareFriends, 'id="cvShr" aria-label="Share with convoy"') + '</div><button class="lnk" data-act="netPage" style="margin-top:4px">See members on the live map</button></div>';
      else h += '<div class="sec"><div class="li" style="padding:6px 0;opacity:.6"><div class="grow"><div class="t">Share my live location with members</div><div class="s">' + (S.demo ? 'Not available with demo data.' : 'Join the DRIVE network first, then create the convoy, so members can see each other live.') + '</div></div>' + (S.demo ? '' : '<button class="btn sm" data-act="netJoin">Join</button>') + '</div></div>';
      h += '<div class="sec"><button class="btn block startbtn" id="cvGo"><span class="dot"></span>Start convoy drive</button><p class="tiny dim3" style="text-align:center;margin:10px 0 0">Records your own drive, tagged with this convoy for a recap afterwards.</p></div>';
      if (c.mine) h += '<div class="sec" style="margin-bottom:30px"><button class="btn line block" id="cvDel" style="color:var(--red)">Delete convoy</button></div>';
      api.body.innerHTML = h + '</div>';
      api.body.querySelector('#cvCopy').onclick = () => D.copyText('Join my DRIVE convoy "' + c.name + '"' + (c.when ? ' on ' + D.f2.dayS(c.when) + ' at ' + D.f2.timeS(c.when) : '') + '. Code: ' + c.code);
      api.body.querySelector('#cvGo').onclick = () => { D.ui.popAll(); D.go('drive'); D.drive.startConvoy(c); };
      const shr = api.body.querySelector('#cvShr'); if (shr) shr.onclick = () => { S.social.shareFriends = !S.social.shareFriends; D.save(); api.refresh(); };
      const del = api.body.querySelector('#cvDel'); if (del) del.onclick = () => D.confirmSheet({ title: 'Delete convoy?', body: 'Drives you recorded with it are kept.' + (c.sid ? ' It ends for every member.' : ''), ok: 'Delete', danger: true }, () => { if (c.sid && D.net.on()) D.net.rpc('convoy_leave', { cid: c.sid }).catch(() => { }); S.convoys = S.convoys.filter(x => x.id !== c.id); D.save(); api.close(); });
    } });
  }

  /* ---------- meets ---------- */
  function meets(el) {
    const S = D.S, now = Date.now(), L = S.places.meets.slice().sort((a, b) => a.when - b.when);
    const up = L.filter(m => m.when >= now - 3 * 3600e3), past = L.filter(m => m.when < now - 3 * 3600e3);
    el.innerHTML = '<div class="note" style="margin-bottom:18px">' + D.ic('calendar') + '<span>Meets are ones you add yourself, from a flyer, a club or friends. DRIVE doesn\'t list public events it can\'t verify.</span></div><button class="btn block" style="margin-bottom:20px" id="mtAdd">' + D.ic('plus') + 'Add a meet</button>' +
      (up.length ? '<div class="list">' + up.map(meetRow).join('') + '</div>' : '<div class="empty">' + D.ic('meet') + '<h3>No upcoming meets</h3><p>Add one and it appears on your map and in Coming up on the Drive tab.</p></div>') +
      (past.length ? '<div class="sec"><div class="sech"><h2>Past</h2></div><div class="list">' + past.reverse().slice(0, 10).map(meetRow).join('') + '</div></div>' : '');
    el.querySelector('#mtAdd').onclick = () => meetSheet();
    el.querySelectorAll('[data-mt]').forEach(b => b.onclick = () => meetSheet(S.places.meets.find(m => m.id === b.dataset.mt)));
  }
  function meetRow(m) { return '<button class="li" data-mt="' + m.id + '"><div class="lic" style="flex-direction:column;width:44px;height:44px;line-height:1"><span style="font-size:10px;font-weight:700;color:var(--red)">' + new Date(m.when).toLocaleDateString('en-US', { month: 'short' }).toUpperCase() + '</span><b style="font:600 18px var(--num);color:var(--ink)">' + new Date(m.when).getDate() + '</b></div><div class="grow"><div class="t">' + esc(m.name) + (D.S.demo ? ' <span class="badge demo">DEMO</span>' : '') + '</div><div class="s">' + esc([D.f2.timeS(m.when), m.where].filter(Boolean).join(' · ')) + '</div></div>' + D.ic('chev', 'chev') + '</button>'; }
  function meetSheet(m) {
    const S = D.S, isNew = !m;
    const pad = n => String(n).padStart(2, '0');
    const dt = m ? new Date(m.when) : (() => { const d = new Date(); d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7)); d.setHours(9, 0, 0, 0); return d; })();
    const local = dt.getFullYear() + '-' + pad(dt.getMonth() + 1) + '-' + pad(dt.getDate()) + 'T' + pad(dt.getHours()) + ':' + pad(dt.getMinutes());
    let loc = m && m.lat != null ? { lat: m.lat, lon: m.lon, name: m.where } : null;
    const s = D.sheet({ title: isNew ? 'Add a meet' : esc(m.name), full: true, html: '<div class="field"><label>Name</label><input class="inp" id="mtN" value="' + esc(m ? m.name : '') + '" placeholder="e.g. Cars & coffee"></div><div class="field"><label>When</label><input class="inp" type="datetime-local" id="mtW" value="' + local + '"></div><div class="field"><label>Where</label><button class="inp" id="mtL" style="text-align:left;' + (loc ? '' : 'color:var(--ink2)') + '">' + esc(loc ? loc.name : 'Choose a place') + '</button></div><div class="field"><label>Notes</label><input class="inp" id="mtNo" value="' + esc(m ? m.notes || '' : '') + '"></div><button class="btn block" id="mtGo">' + (isNew ? 'Add meet' : 'Save') + '</button>' + (!isNew && loc && loc.lat != null ? '<button class="btn ghost block" id="mtRt" style="margin-top:10px">' + D.ic('route') + 'Route there</button>' : '') + (!isNew ? '<button class="btn line block" id="mtDel" style="margin-top:10px;color:var(--red)">Delete</button>' : '') });
    const g = x => s.body.querySelector(x);
    g('#mtL').onclick = () => placePicker(p => { loc = p; g('#mtL').textContent = p.name; g('#mtL').style.color = 'var(--ink)'; });
    g('#mtGo').onclick = () => { const n = g('#mtN').value.trim(); if (!n) { g('#mtN').focus(); return; } const o = m || { id: D.uid(), mine: true }; Object.assign(o, { name: n, when: new Date(g('#mtW').value).getTime() || Date.now(), where: loc ? loc.name : '', lat: loc && loc.lat != null ? loc.lat : null, lon: loc && loc.lon != null ? loc.lon : null, notes: g('#mtNo').value.trim() }); if (isNew) S.places.meets.push(o); D.save(); D.ach.check(); s.close(); view = 'meets'; D.refreshTab(); D.drive.refresh(); };
    if (g('#mtRt')) g('#mtRt').onclick = () => { s.close(); D.drive.preview({ name: m.name, lat: m.lat, lon: m.lon }); };
    if (g('#mtDel')) g('#mtDel').onclick = () => { S.places.meets = S.places.meets.filter(x => x.id !== m.id); D.save(); s.close(); D.refreshTab(); D.drive.refresh(); };
  }

  /* ---------- clubs ---------- */
  function clubs(el) {
    const S = D.S;
    let h = '';
    if (S.demo) {
      const C = [{ n: 'Calder Coast Drivers', d: 'Relaxed weekend drives along the coast road.', m: ['sam', 'maya', 'jo'], v: 'bmw-m3c-g80' }, { n: 'Northfield Track Club', d: 'Track days and driver training at the (fictional) Calder Raceway.', m: ['priya', 'sam'], v: 'porsche-gt4rs' }];
      h += C.map(c => '<div class="cvx"><div class="ph-img-wrap">' + D.ui.carImg({ vid: c.v, credit: true }).replace('class="ph-img', 'style="height:140px" class="ph-img') + '</div><div class="in"><div class="row sb"><div style="font:700 18px/1.2 var(--ui)">' + esc(c.n) + '</div><span class="badge demo">DEMO</span></div><div class="small dim" style="margin:4px 0 12px">' + esc(c.d) + '</div><div class="members">' + c.m.map(id => D.ui.carImg({ vid: D.demo.PEOPLE.find(p => p.id === id).car, cls: 'thumb', label: false })).join('') + '</div></div></div>').join('');
    }
    h += '<div class="empty">' + D.ic('club') + '<h3>Clubs arrive with accounts</h3><p>Brand clubs, local groups and track clubs need a shared server so members can actually find each other. Until then, convoys and meets work on this phone.</p></div>';
    el.innerHTML = h;
  }

  D.on('newConvoy', newConvoy);
  D.on('openConvoy', t => convoyPage(t.dataset.id));
  D.on('goCommunity', t => { view = (t && t.dataset.k) || 'feed'; D.go('community'); });
  D.community = { render, postSheet, convoyPage, setView: v => { view = v; } };
})(window.D);
