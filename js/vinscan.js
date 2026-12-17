/* DRIVE — VIN scanning with the camera.
 * Most cars print the VIN as a barcode on the driver-side door-jamb label (Code 39 or Code 128) and many
 * windshield plates carry a Data Matrix code. We read those barcodes:
 *   1. the browser's own BarcodeDetector when it exists (Chrome/Android; not Safari today), otherwise
 *   2. ZXing (vendor/zxing.min.js, Apache-2.0), loaded only when the scanner opens.
 * Live camera needs getUserMedia (Safari on iPhone supports it on https pages; some embedded previews
 * block it). A photo fallback (the camera picker) works everywhere. A reading is accepted only when it is
 * a well-formed VIN, and North American VINs must also pass the check digit, so misreads are rejected.
 * On iPhone, the VIN text field also supports Apple's Live Text ("Scan Text") for the printed VIN. */
(function (D) {
  'use strict';
  let zxP = null;
  function loadZX() {
    if (window.ZXing) return Promise.resolve(window.ZXing);
    if (!zxP) zxP = new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/zxing.min.js'; s.onload = () => ok(window.ZXing); s.onerror = () => { zxP = null; no(new Error('Scanner library failed to load')); }; document.head.appendChild(s); });
    return zxP;
  }
  // pull a VIN out of barcode text: door labels sometimes prefix "I" (import) or add separators
  function extract(text) {
    const t = String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const cands = [];
    for (let i = 0; i + 17 <= t.length; i++) { const v = t.slice(i, i + 17); if (D.verify.validFormat(v)) cands.push(v); }
    const good = cands.find(v => D.verify.checkDigit(v).ok === true) || cands.find(v => D.verify.checkDigit(v).ok === null);
    return good || null;
  }
  const FORMATS = ['code_39', 'code_128', 'data_matrix', 'qr_code', 'pdf417'];
  async function nativeDetector() {
    if (!('BarcodeDetector' in window)) return null;
    try { const sup = await window.BarcodeDetector.getSupportedFormats(); const f = FORMATS.filter(x => sup.includes(x)); return f.length ? new window.BarcodeDetector({ formats: f }) : null; } catch (e) { return null; }
  }
  async function zxReader() {
    const Z = await loadZX();
    const hints = new Map(); hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.CODE_39, Z.BarcodeFormat.CODE_128, Z.BarcodeFormat.DATA_MATRIX, Z.BarcodeFormat.QR_CODE, Z.BarcodeFormat.PDF_417]); hints.set(Z.DecodeHintType.TRY_HARDER, true);
    const r = new Z.MultiFormatReader(); r.setHints(hints);
    return { decodeCanvas(cv) { const lum = new Z.HTMLCanvasElementLuminanceSource(cv); const tries = [new Z.HybridBinarizer(lum), new Z.GlobalHistogramBinarizer(lum)]; for (const b of tries) { try { return r.decodeWithState(new Z.BinaryBitmap(b)).getText(); } catch (e) { } } try { const rot = lum.rotateCounterClockwise(); return r.decodeWithState(new Z.BinaryBitmap(new Z.HybridBinarizer(rot))).getText(); } catch (e) { } return null; } };
  }
  // decode one still image (File/Blob/URL)
  async function fromImage(src) {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Couldn\'t open that photo')); i.src = typeof src === 'string' ? src : URL.createObjectURL(src); });
    const det = await nativeDetector();
    if (det) { try { const L = await det.detect(img); for (const b of L) { const v = extract(b.rawValue); if (v) return v; } } catch (e) { } }
    const zx = await zxReader();
    for (const scale of [1, 0.6, 1.6]) {
      const w = Math.min(2400, Math.round(img.naturalWidth * scale)), h = Math.round(img.naturalHeight * w / img.naturalWidth);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(img, 0, 0, w, h);
      const t = zx.decodeCanvas(cv); const v = t && extract(t); if (v) return v;
    }
    return null;
  }
  /* open(cb): full-screen scanner. cb(vin) on success. */
  function open(cb) {
    const el = document.createElement('div'); el.className = 'vscan';
    el.innerHTML = '<video playsinline muted autoplay></video><div class="vs-mask"><div class="vs-frame"><i></i><i></i><i></i><i></i><b class="vs-line"></b></div></div>' +
      '<div class="vs-top"><button class="ibtn" data-x aria-label="Close">' + D.ic('close') + '</button><div class="vs-t">Scan VIN barcode</div><span style="width:40px"></span></div>' +
      '<div class="vs-bot"><p class="vs-msg">Point at the barcode on the driver-side door-jamb label or the windshield VIN plate.</p><div class="vs-acts"><button class="btn ghost sm" data-ph>' + D.ic('camera') + 'Use a photo</button><button class="btn ghost sm" data-torch hidden>Light</button><button class="btn ghost sm" data-type>Type it instead</button></div></div><input type="file" accept="image/*" capture="environment" hidden>';
    document.body.appendChild(el);
    const v = el.querySelector('video'), msg = el.querySelector('.vs-msg'), fi = el.querySelector('input[type=file]');
    let stream = null, stop = false, raf = 0, track = null;
    const close = () => { stop = true; cancelAnimationFrame(raf); if (stream) stream.getTracks().forEach(t => t.stop()); el.classList.add('out'); setTimeout(() => el.remove(), 220); };
    const done = vin => { if (stop) return; try { navigator.vibrate && navigator.vibrate(30); } catch (e) { } el.querySelector('.vs-frame').classList.add('ok'); msg.textContent = 'Found ' + D.verify.mask(vin); setTimeout(() => { close(); cb(vin); }, 450); };
    el.querySelector('[data-x]').onclick = close;
    el.querySelector('[data-type]').onclick = () => { close(); cb(null); };
    el.querySelector('[data-ph]').onclick = () => fi.click();
    fi.onchange = async () => { const f = fi.files && fi.files[0]; if (!f) return; msg.textContent = 'Reading photo…'; try { const vin = await fromImage(f); if (vin) done(vin); else msg.textContent = 'No VIN barcode found in that photo. Try closer, in good light, with the barcode flat and sharp.'; } catch (e) { msg.textContent = e.message; } fi.value = ''; };
    (async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg.textContent = 'Live camera isn\'t available here. Use a photo of the barcode, or type the VIN.'; el.classList.add('nocam'); return; }
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }); }
      catch (e) { msg.textContent = (e.name === 'NotAllowedError' ? 'Camera access was declined. ' : 'The camera couldn\'t start here. ') + 'Use a photo of the barcode, or type the VIN.'; el.classList.add('nocam'); return; }
      if (stop) { stream.getTracks().forEach(t => t.stop()); return; }
      v.srcObject = stream; track = stream.getVideoTracks()[0];
      try { const caps = track.getCapabilities && track.getCapabilities(); if (caps && caps.torch) { const tb = el.querySelector('[data-torch]'); tb.hidden = false; let on = false; tb.onclick = () => { on = !on; track.applyConstraints({ advanced: [{ torch: on }] }).catch(() => { }); }; } } catch (e) { }
      await v.play().catch(() => { });
      const det = await nativeDetector(); let zx = null; if (!det) { try { zx = await zxReader(); } catch (e) { msg.textContent = e.message + '. Use a photo or type the VIN.'; return; } }
      const cv = document.createElement('canvas'), ctx = cv.getContext('2d', { willReadFrequently: true });
      let busy = false, n = 0;
      const tick = async () => {
        if (stop) return; raf = requestAnimationFrame(tick);
        if (busy || v.readyState < 2 || (n++ % 4)) return; busy = true;
        try {
          if (det) { const L = await det.detect(v); for (const b of L) { const vin = extract(b.rawValue); if (vin) return done(vin); } }
          else {
            // crop to the guide band (barcodes are wide and short) at full resolution
            const W = v.videoWidth, H = v.videoHeight, cw = Math.round(W * 0.9), ch = Math.round(H * 0.42);
            cv.width = cw; cv.height = ch; ctx.drawImage(v, (W - cw) / 2, (H - ch) / 2, cw, ch, 0, 0, cw, ch);
            const t = zx.decodeCanvas(cv); const vin = t && extract(t); if (vin) return done(vin);
          }
        } catch (e) { } finally { busy = false; }
      };
      tick();
    })();
    return close;
  }
  D.vinscan = { open, fromImage, extract, loadZX };
})(window.D);
