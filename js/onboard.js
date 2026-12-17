/* DRIVE — first run: welcome, add your car (or explore demo), profile & units, location explainer */
(function (D) {
  'use strict';
  const esc = s => D.esc(s);
  let el = null;
  function welcome() {
    close();
    el = document.createElement('div'); el.className = 'ob';
    el.innerHTML = '<div class="obhero">' + D.ui.carImg({ vid: 'porsche-911-carrera-t', eager: true, label: false }) + '</div><div class="obc"><div class="wm">DRIVE</div><h1>Every drive.<br>Every build.<br>On record.</h1><p class="l">Record real drives with your phone\'s GPS, keep a showroom of the cars you own, and time closed-course runs with honest numbers.</p><button class="btn block" id="obCar" style="height:54px;font-size:16.5px">Add your car</button><button class="btn ghost block" id="obDemo" style="margin-top:10px;height:50px">Explore with demo data</button><p style="margin:16px 0 0;font-size:12px;color:rgba(255,255,255,.5);text-align:center">Everything stays on this phone. Demo data is always labelled.</p></div>';
    document.body.appendChild(el);
    el.querySelector('#obCar').onclick = () => { D.S.onboarded = true; D.save(); close(); D.go('garage'); D.garage.addCar(); };
    el.querySelector('#obDemo').onclick = () => { D.S.onboarded = true; D.save(); close(); D.setDemo(true); };
  }
  function close() { if (el) { el.remove(); el = null; } }

  // after the first real car is added: name, units and a frank explanation of location on iPhone
  function afterCar() {
    const S = D.S; if (S.demo || S.seen.obDone) return;
    S.seen.obDone = 1; D.save();
    let step = 0;
    close(); el = document.createElement('div'); el.className = 'obs';
    document.body.appendChild(el);
    const draw = () => {
      const steps = [
        () => '<h2>What should we call you?</h2><p class="lead">Shown on your passport and share cards.</p><div class="field"><label>Name</label><input class="inp" id="oN" value="' + esc(S.profile.name) + '" autocomplete="name"></div><div class="field"><label>Units</label><div class="seg" id="oU"><button data-u="imperial" class="' + (S.settings.units === 'imperial' ? 'on' : '') + '">Miles · mph</button><button data-u="metric" class="' + (S.settings.units === 'metric' ? 'on' : '') + '">Kilometres · km/h</button></div></div>',
        () => '<h2>Location, honestly</h2><p class="lead">DRIVE uses GPS to record drives, but only while you are recording or viewing the map.</p><div class="list plain">' +
          li('locate', 'Recording needs DRIVE on screen', 'iPhone browsers pause GPS when the phone locks or you switch apps. Mount your phone and leave DRIVE open; gaps are flagged on the drive.') +
          li('shield', 'Your routes stay private', 'Drives are stored on this phone. Shared cards trim the start and end, and you can set a home zone that is never shown.') +
          li('warn', 'Eyes on the road', 'Drive mode is a passive display. Controls lock while the car is moving.') + '</div>'
      ];
      el.innerHTML = '<div class="ohd"><div class="prog"><i style="width:' + ((step + 1) / steps.length * 100) + '%"></i></div></div><div class="obb">' + steps[step]() + '</div><div class="obf">' + (step === 1 ? '<button class="btn ghost" id="oLater" style="flex:1">Not now</button><button class="btn" id="oNext" style="flex:1.4">Allow location</button>' : '<button class="btn block" id="oNext">Continue</button>') + '</div>';
      const g = x => el.querySelector(x);
      if (g('#oU')) el.querySelectorAll('#oU button').forEach(b => b.onclick = () => { S.settings.units = b.dataset.u; el.querySelectorAll('#oU button').forEach(x => x.classList.toggle('on', x === b)); });
      g('#oNext').onclick = () => {
        if (step === 0) { S.profile.name = g('#oN').value.trim(); D.save(); step = 1; draw(); return; }
        S.seen.locOK = 1; D.save(); D.gps.startPhone('map'); finish();
      };
      if (g('#oLater')) g('#oLater').onclick = finish;
    };
    const finish = () => { close(); D.go('drive'); D.refreshTab(); };
    draw();
  }
  const li = (i, t, s) => '<div class="li" style="align-items:flex-start;padding-left:0"><div class="lic">' + D.ic(i) + '</div><div class="grow"><div class="t">' + t + '</div><div class="s" style="margin-top:3px">' + s + '</div></div></div>';
  D.onCarAdded = () => setTimeout(afterCar, 450);
  D.onboard = { welcome, close };
})(window.D);
