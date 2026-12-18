/* DRIVE — tiny client for the DRIVE network (Supabase REST: auth, database functions, storage).
 * No SDK: plain fetch. Off until a server is configured AND the user chooses to join.
 */
(function (D) {
  'use strict';
  const SK = 'drive.net.sess', OK = 'drive.net.server';
  const N = { status: 'off', err: null, me: null, profile: null, subs: new Set() };

  function cfg() {
    let o = null; try { o = JSON.parse(localStorage.getItem(OK) || 'null'); } catch (e) { }
    const c = window.DRIVE_CONFIG || {};
    const url = ((o && o.url) || c.supabaseUrl || '').replace(/\/+$/, ''), key = (o && o.key) || c.supabaseKey || '';
    return { url, key, ok: /^(https:\/\/[^/]+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/.test(url) && key.length > 20, custom: !!o };
  }
  const configured = () => cfg().ok;
  const sandboxed = () => /claude|anthropic/.test(location.hostname) || location.protocol === 'file:';
  let sess = null; try { sess = JSON.parse(localStorage.getItem(SK) || 'null'); } catch (e) { }
  const saveSess = s => { sess = s; try { s ? localStorage.setItem(SK, JSON.stringify(s)) : localStorage.removeItem(SK); } catch (e) { } };
  const set = (status, err) => { N.status = status; N.err = err || null; N.subs.forEach(f => { try { f(N); } catch (e) { D.err('net sub', e); } }); };

  async function http(path, opt) {
    const c = cfg(); if (!c.ok) throw new Error('DRIVE network is not set up yet');
    opt = opt || {};
    const h = Object.assign({ apikey: c.key }, opt.headers || {});
    if (opt.auth !== false && sess && sess.access_token) h.Authorization = 'Bearer ' + sess.access_token;
    if (opt.json !== undefined) { h['Content-Type'] = 'application/json'; opt.body = JSON.stringify(opt.json); }
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), opt.timeout || 15000);
    let r;
    try { r = await fetch(c.url + path, { method: opt.method || (opt.body ? 'POST' : 'GET'), headers: h, body: opt.body, signal: ctl.signal }); }
    catch (e) { throw new Error(e.name === 'AbortError' ? 'The DRIVE server took too long to answer' : 'Can\'t reach the DRIVE server'); }
    finally { clearTimeout(tm); }
    const txt = await r.text(); let j = null; try { j = txt ? JSON.parse(txt) : null; } catch (e) { }
    if (!r.ok) {
      const m = j && (j.message || j.msg || j.error_description || j.error) || ('Server error ' + r.status);
      const e = new Error(String(m).replace(/^.*?exception:\s*/i, '')); e.status = r.status; e.code = j && j.code; throw e;
    }
    return j;
  }

  /* ---- auth (anonymous accounts: no email or password needed) ---- */
  async function refresh() {
    if (!sess || !sess.refresh_token) throw new Error('No session');
    const j = await http('/auth/v1/token?grant_type=refresh_token', { json: { refresh_token: sess.refresh_token }, auth: false });
    saveSess(pack(j)); return sess;
  }
  const pack = j => ({ access_token: j.access_token, refresh_token: j.refresh_token, exp: Date.now() + (j.expires_in || 3600) * 1000, uid: j.user && j.user.id });
  async function token() {
    if (!sess) return null;
    if (Date.now() > sess.exp - 60000) { try { await refresh(); } catch (e) { if (e.status === 400 || e.status === 401) { saveSess(null); N.me = null; set('signedout'); } throw e; } }
    return sess.access_token;
  }
  async function signUp() {
    try { const j = await http('/auth/v1/signup', { json: { data: {} }, auth: false }); if (!j || !j.access_token) throw new Error('Sign-up returned no session'); saveSess(pack(j)); }
    catch (e) { if (/anonymous/i.test(e.message) || e.status === 422) throw new Error('Anonymous sign-ins are switched off on the DRIVE server. Turn them on in Supabase → Authentication → Sign In / Providers.'); throw e; }
  }

  async function rpc(name, args) { await token(); return http('/rest/v1/rpc/' + name, { json: args || {} }); }
  async function upsertProfile(p) {
    await token();
    const r = await http('/rest/v1/profiles?on_conflict=id', { json: Object.assign({ id: sess.uid }, p), headers: { Prefer: 'resolution=merge-duplicates,return=representation' } });
    N.profile = r && r[0] || N.profile; return N.profile;
  }
  async function getProfile(id) { await token(); const r = await http('/rest/v1/profiles?select=*&id=eq.' + encodeURIComponent(id || sess.uid)); return r && r[0] || null; }
  async function upload(bucket, path, blob) {
    await token();
    await http('/storage/v1/object/' + bucket + '/' + path, { method: 'POST', body: blob, headers: { 'Content-Type': blob.type || 'image/jpeg', 'x-upsert': 'true', 'cache-control': '3600' }, timeout: 60000 });
    return path;
  }
  // Supabase Storage bulk delete (DELETE /object/<bucket> with { prefixes: [paths] })
  async function removeFiles(bucket, paths) { if (!paths || !paths.length) return; await token(); return http('/storage/v1/object/' + bucket, { method: 'DELETE', json: { prefixes: paths } }); }
  const publicUrl = (bucket, path) => cfg().url + '/storage/v1/object/public/' + bucket + '/' + path;
  async function signedUrl(bucket, path) { await token(); const j = await http('/storage/v1/object/sign/' + bucket + '/' + path, { json: { expiresIn: 900 } }); return cfg().url + '/storage/v1' + (j.signedURL || j.signedUrl); }

  /* ---- profile sync ---- */
  function slug(s) { return (s || '').toLowerCase().replace(/[^a-z0-9._]/g, '').slice(0, 24); }
  function localProfile() {
    const S = D.S, p = S.profile, c = D.st.car(), v = c && D.st.carSpec(c), k = D.ach.streak();
    return {
      handle: slug(p.handle) || null, name: (p.name || '').slice(0, 40) || null,
      car_vid: c ? (c.vid || null) : null, car_label: c ? D.st.carName(c).slice(0, 80) : null, car_color: c ? (c.colorHex || null) : null,
      streak: k.cur, streak_on: k.last
    };
  }
  async function syncProfile() {
    if (!sess) return null;
    const p = localProfile(); if (!p.handle) p.handle = 'driver' + sess.uid.replace(/-/g, '').slice(0, 6);
    const n = D.S.net || {}, pb = D.S.profile.banner;
    p.avatar_url = D.S.profile.photo && n.avatarUrl ? n.avatarUrl : null;
    p.banner_url = pb && /^preset:/.test(pb) ? pb : pb && n.bannerUrl ? n.bannerUrl : null;
    try { return await upsertProfile(p); }
    catch (e) { if (/duplicate|unique|23505/i.test(e.message + e.code)) { p.handle = (p.handle.slice(0, 18) + Math.floor(Math.random() * 9000 + 1000)); D.S.profile.handle = p.handle; D.save(); return upsertProfile(p); } throw e; }
  }
  // profile picture and banner live in the public 'avatars' bucket, in the user's own folder; the previous file is removed
  async function uploadPic(kind, dataUrl) {
    const blob = await (await fetch(dataUrl)).blob(), n = D.S.net, old = n[kind + 'Path'];
    const path = sess.uid + '/' + kind + '-' + Date.now() + '.jpg';
    await upload('avatars', path, blob);
    n[kind + 'Url'] = publicUrl('avatars', path); n[kind + 'Path'] = path; D.save();
    if (old && old !== path) removeFiles('avatars', [old]).catch(() => { });
    return path;
  }
  async function uploadAvatar(dataUrl) { await uploadPic('avatar', dataUrl); return syncProfile(); }
  // after the profile editor saves: upload what changed, forget what was removed, then sync
  async function syncPics(ch) {
    if (!sess) return null;
    const P = D.S.profile, n = D.S.net;
    if (ch.photo) { if (P.photo) await uploadPic('avatar', P.photo); else { if (n.avatarPath) removeFiles('avatars', [n.avatarPath]).catch(() => { }); n.avatarUrl = n.avatarPath = null; } }
    if (ch.banner) { if (P.banner && /^data:/.test(P.banner)) await uploadPic('banner', P.banner); else { if (n.bannerPath) removeFiles('avatars', [n.bannerPath]).catch(() => { }); n.bannerUrl = n.bannerPath = null; } }
    D.save(); return syncProfile();
  }

  /* ---- lifecycle ---- */
  async function start() {
    if (D.S.demo) { set('demo'); return; }
    if (!configured()) { set('unconfigured'); return; }
    if (sandboxed()) { set('sandbox'); return; }
    if (!(D.S.net && D.S.net.joined) || !sess) { set('signedout'); return; }
    set('connecting');
    try { await token(); N.me = sess.uid; N.profile = await getProfile(); if (!N.profile || (N.profile.streak || 0) !== D.ach.streak().cur) N.profile = await syncProfile(); set('on'); }
    catch (e) { D.err('net start', e); set(sess ? 'error' : 'signedout', e.message); }
  }
  async function join() {
    if (!configured()) throw new Error('DRIVE network is not set up yet');
    set('connecting');
    try {
      if (!sess) await signUp();
      D.S.net = Object.assign(D.S.net || {}, { joined: true, at: Date.now() }); D.save();
      N.me = sess.uid;
      if (D.S.profile.photo && !D.S.net.avatarUrl) { try { await uploadPic('avatar', D.S.profile.photo); } catch (e) { D.err('avatar', e); } }
      if (D.S.profile.banner && /^data:/.test(D.S.profile.banner) && !D.S.net.bannerUrl) { try { await uploadPic('banner', D.S.profile.banner); } catch (e) { D.err('banner', e); } }
      N.profile = await syncProfile(); set('on'); return N.profile;
    } catch (e) { set('error', e.message); throw e; }
  }
  async function leave() {
    try { if (N.status === 'on') await rpc('live_stop'); } catch (e) { }
    saveSess(null); N.me = null; N.profile = null; if (D.S.net) { D.S.net.joined = false; D.save(); } set('signedout');
  }
  // App Store rule: people who can make an account must be able to delete it from inside the app.
  // Removes the user's pictures from both buckets, then the server deletes the login and everything tied to it.
  async function deleteAccount() {
    await token(); const me = sess && sess.uid; if (!me) throw new Error('Not signed in');
    for (const b of ['avatars', 'verify']) {
      try { const L = await http('/storage/v1/object/list/' + b, { json: { prefix: me, limit: 1000, offset: 0 } }); await removeFiles(b, (L || []).filter(f => f && f.name).map(f => me + '/' + f.name)); }
      catch (e) { D.err('delete files ' + b, e); }
    }
    await rpc('delete_account');
    saveSess(null); N.me = null; N.profile = null;
    if (D.S.net) { D.S.net = Object.assign({}, D.S.net, { joined: false, bannerUrl: null, avatarUrl: null }); D.save(); }
    set('signedout');
  }
  function setServer(url, key) { if (url) localStorage.setItem(OK, JSON.stringify({ url: url.trim().replace(/\/+$/, ''), key: key.trim() })); else localStorage.removeItem(OK); saveSess(null); start(); }
  const on = () => N.status === 'on';
  const label = () => ({ off: 'Off', demo: 'Demo data', unconfigured: 'Not set up yet', sandbox: 'Unavailable in this preview', signedout: 'Not joined', connecting: 'Connecting…', on: 'Connected', error: 'Connection problem' })[N.status] || N.status;

  Object.assign(N, { cfg, configured, sandboxed, start, join, leave, rpc, upload, removeFiles, signedUrl, publicUrl, getProfile, syncProfile, uploadAvatar, syncPics, deleteAccount, setServer, on, label, subscribe: f => { N.subs.add(f); return () => N.subs.delete(f); } });
  D.net = N;
})(window.D);
