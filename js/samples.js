(function () {
  "use strict";
  var IG = window.IG;
  var canvas = IG.$("#sampleCanvas");
  if (!canvas) {
    return;
  }

  var ctx = canvas.getContext("2d");
  var controls = IG.$("#sampleSpacing");
  var out2d = IG.$("#sample2d");
  var out3d = IG.$("#sample3d");
  var outSaved = IG.$("#sampleSaved");
  var savedSmall = outSaved.parentElement.querySelector("small");
  var caption = IG.$("#sampleCaption");
  var SIZE = canvas.width;
  var GRID = 16;
  var RES = 128;
  var current = 4;
  var wipe = 0.52;
  var drag = null;
  var animStart = 0;
  var animT = 1;
  var animRaf = 0;
  var tweenRaf = 0;
  var shown = { s2d: 16, s3d: 128, saved: 64 };
  var exactCanvas = document.createElement("canvas");
  exactCanvas.width = RES;
  exactCanvas.height = RES;
  var exactCtx = exactCanvas.getContext("2d");
  var sampleCanvas = document.createElement("canvas");
  sampleCanvas.width = RES;
  sampleCanvas.height = RES;
  var sampleCtx = sampleCanvas.getContext("2d");
  var exactVals = new Float32Array(RES * RES);
  var sampleVals = null;

  var STOPS = [
    [0, [10, 18, 26]],
    [0.28, [24, 46, 52]],
    [0.52, [44, 82, 64]],
    [0.72, [86, 138, 80]],
    [0.88, [182, 227, 160]],
    [1, [236, 248, 220]]
  ];

  var CAPTIONS = {
    1: "Checks the noise for every block. That is 8,192 calls per 16³ section, and it gives the exact shape.",
    2: "Half the spacing uses 8 times fewer calls. The shape is almost the same, just a little smoother.",
    4: "A 4×4×4 grid takes 128 calls per section and fills in the rest by interpolation. The overall shape stays close for a lot less work.",
    8: "Only 8 samples per section. Very cheap, but it misses a lot of detail."
  };

  function field(x, z) {
    var a = IG.fbm2(x * 0.18 + 7.3, z * 0.18 - 2.4, 0x5a13, 3);
    var b = IG.fbm2(x * 0.42 - 3.1, z * 0.42 + 8.7, 0x1f77, 2);
    return IG.clamp(0.5 + a * 0.44 + b * 0.16, 0, 1);
  }

  function ramp(t) {
    t = IG.clamp(t, 0, 1);
    for (var i = 1; i < STOPS.length; i++) {
      if (t <= STOPS[i][0]) {
        var a = STOPS[i - 1];
        var b = STOPS[i];
        var f = (t - a[0]) / (b[0] - a[0]);
        return [
          Math.round(IG.lerp(a[1][0], b[1][0], f)),
          Math.round(IG.lerp(a[1][1], b[1][1], f)),
          Math.round(IG.lerp(a[1][2], b[1][2], f))
        ];
      }
    }
    return STOPS[STOPS.length - 1][1];
  }

  function paintField(targetCtx, values) {
    var img = targetCtx.createImageData(RES, RES);
    var data = img.data;
    for (var i = 0; i < RES * RES; i++) {
      var col = ramp(values[i]);
      var p = i * 4;
      data[p] = col[0];
      data[p + 1] = col[1];
      data[p + 2] = col[2];
      data[p + 3] = 255;
    }
    targetCtx.putImageData(img, 0, 0);
  }

  function buildExact() {
    for (var py = 0; py < RES; py++) {
      var fz = ((py + 0.5) / RES) * GRID - 0.5;
      for (var px = 0; px < RES; px++) {
        var fx = ((px + 0.5) / RES) * GRID - 0.5;
        exactVals[py * RES + px] = field(fx, fz);
      }
    }
    paintField(exactCtx, exactVals);
  }

  function buildSampled(spacing) {
    var n = GRID / spacing;
    var grid = new Float32Array(n * n);
    var kx, kz;
    for (kz = 0; kz < n; kz++) {
      for (kx = 0; kx < n; kx++) {
        grid[kz * n + kx] = field((kx + 0.5) * spacing - 0.5, (kz + 0.5) * spacing - 0.5);
      }
    }
    var vals = new Float32Array(RES * RES);
    for (var py = 0; py < RES; py++) {
      var fz = ((py + 0.5) / RES) * GRID - 0.5;
      var v = IG.clamp((fz + 0.5) / spacing - 0.5, 0, n - 1);
      var j0 = Math.floor(v);
      var j1 = Math.min(n - 1, j0 + 1);
      var tv = v - j0;
      for (var px = 0; px < RES; px++) {
        var fx = ((px + 0.5) / RES) * GRID - 0.5;
        var u = IG.clamp((fx + 0.5) / spacing - 0.5, 0, n - 1);
        var i0 = Math.floor(u);
        var i1 = Math.min(n - 1, i0 + 1);
        var tu = u - i0;
        var a = grid[j0 * n + i0];
        var b = grid[j0 * n + i1];
        var c = grid[j1 * n + i0];
        var d = grid[j1 * n + i1];
        var top = a + (b - a) * tu;
        var bottom = c + (d - c) * tu;
        vals[py * RES + px] = top + (bottom - top) * tv;
      }
    }
    paintField(sampleCtx, vals);
    sampleVals = grid;
  }

  function drawDots(n, spacing, wipeX, tNow) {
    var CELL = SIZE / GRID;
    var radius = spacing === 1 ? 2 : spacing === 2 ? 3.6 : spacing === 4 ? 5.6 : 8;
    for (var kz = 0; kz < n; kz++) {
      for (var kx = 0; kx < n; kx++) {
        var cx = (kx + 0.5) * spacing * CELL;
        var cz = (kz + 0.5) * spacing * CELL;
        if (cx < wipeX) {
          continue;
        }
        var span = Math.max(1, n - 1);
        var order = (kx + kz) / (2 * span);
        var local = spacing === 1 ? 1 : IG.clamp(tNow * 1.8 - order * 0.8, 0, 1);
        if (local <= 0) {
          continue;
        }
        var r = radius * local;
        if (spacing > 1) {
          ctx.beginPath();
          ctx.arc(cx, cz, r + 2.4 * local, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(cx, cz, r, 0, Math.PI * 2);
        ctx.fillStyle = spacing === 1 ? "rgba(244, 255, 233, 0.85)" : "#f4ffe9";
        ctx.fill();
        ctx.lineWidth = spacing === 1 ? 1 : 2;
        ctx.strokeStyle = spacing === 1 ? "rgba(182, 227, 160, 0.55)" : "#b6e3a0";
        ctx.stroke();
      }
    }
  }

  function draw() {
    var n = GRID / current;
    var wipeX = SIZE * wipe;
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(exactCanvas, 0, 0, SIZE, SIZE);
    ctx.save();
    ctx.beginPath();
    ctx.rect(wipeX, 0, SIZE - wipeX, SIZE);
    ctx.clip();
    ctx.drawImage(sampleCanvas, 0, 0, SIZE, SIZE);
    ctx.restore();

    var CELL = SIZE / GRID;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.22)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var g = 0; g <= GRID; g++) {
      var p = g * CELL + 0.5;
      ctx.moveTo(p, 0);
      ctx.lineTo(p, SIZE);
      ctx.moveTo(0, p);
      ctx.lineTo(SIZE, p);
    }
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.rect(wipeX, 0, SIZE - wipeX, SIZE);
    ctx.clip();
    drawDots(n, current, wipeX, animT);
    ctx.restore();

    ctx.fillStyle = "rgba(0, 0, 0, 0.85)";
    ctx.fillRect(wipeX - 3, 0, 6, SIZE);
    ctx.fillStyle = "#b6e3a0";
    ctx.fillRect(wipeX - 1.5, 0, 3, SIZE);
    var cy = SIZE / 2;
    ctx.fillStyle = "#101612";
    ctx.fillRect(wipeX - 12, cy - 26, 24, 52);
    ctx.strokeStyle = "#b6e3a0";
    ctx.lineWidth = 2;
    ctx.strokeRect(wipeX - 11, cy - 25, 22, 50);
    ctx.fillStyle = "#b6e3a0";
    ctx.beginPath();
    ctx.moveTo(wipeX - 6, cy - 8);
    ctx.lineTo(wipeX - 2, cy);
    ctx.lineTo(wipeX - 6, cy + 8);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(wipeX + 6, cy - 8);
    ctx.lineTo(wipeX + 2, cy);
    ctx.lineTo(wipeX + 6, cy + 8);
    ctx.closePath();
    ctx.fill();
  }

  function animateDots() {
    if (animRaf) {
      window.cancelAnimationFrame(animRaf);
      animRaf = 0;
    }
    if (IG.reducedMotion() || current === 1) {
      animT = 1;
      draw();
      return;
    }
    animStart = performance.now();
    function step(now) {
      animRaf = 0;
      animT = IG.clamp((now - animStart) / 520, 0, 1);
      draw();
      if (animT < 1) {
        animRaf = window.requestAnimationFrame(step);
      }
    }
    animRaf = window.requestAnimationFrame(step);
  }

  function tweenStats(target) {
    if (tweenRaf) {
      window.cancelAnimationFrame(tweenRaf);
      tweenRaf = 0;
    }
    var from = { s2d: shown.s2d, s3d: shown.s3d, saved: shown.saved };
    if (IG.reducedMotion()) {
      shown.s2d = target.s2d;
      shown.s3d = target.s3d;
      shown.saved = target.saved;
      out2d.textContent = String(target.s2d);
      out3d.textContent = target.s3d.toLocaleString("en-US");
      outSaved.textContent = target.saved + "×";
      savedSmall.textContent = "8,192 to " + target.s3d.toLocaleString("en-US") + " at spacing " + current;
      return;
    }
    var start = performance.now();
    function step(now) {
      tweenRaf = 0;
      var t = IG.clamp((now - start) / 340, 0, 1);
      var eased = 1 - Math.pow(1 - t, 3);
      shown.s2d = IG.lerp(from.s2d, target.s2d, eased);
      shown.s3d = IG.lerp(from.s3d, target.s3d, eased);
      shown.saved = IG.lerp(from.saved, target.saved, eased);
      out2d.textContent = String(Math.round(shown.s2d));
      out3d.textContent = Math.round(shown.s3d).toLocaleString("en-US");
      outSaved.textContent = Math.round(shown.saved) + "×";
      savedSmall.textContent = "8,192 to " + Math.round(shown.s3d).toLocaleString("en-US") + " at spacing " + current;
      if (t < 1) {
        tweenRaf = window.requestAnimationFrame(step);
      } else {
        shown.s2d = target.s2d;
        shown.s3d = target.s3d;
        shown.saved = target.saved;
        out2d.textContent = String(target.s2d);
        out3d.textContent = target.s3d.toLocaleString("en-US");
        outSaved.textContent = target.saved + "×";
        savedSmall.textContent = "8,192 to " + target.s3d.toLocaleString("en-US") + " at spacing " + current;
      }
    }
    tweenRaf = window.requestAnimationFrame(step);
  }

  function apply(spacing) {
    current = spacing;
    var n = GRID / spacing;
    buildSampled(spacing);
    caption.textContent = CAPTIONS[spacing];
    canvas.setAttribute("aria-label", "A 16 by 16 block density field. The left side shows every block, the right side is interpolated from samples every " + spacing + " blocks. Drag the divider to compare.");
    tweenStats({ s2d: n * n, s3d: 2 * n * n * n, saved: spacing * spacing * spacing });
    var btns = IG.$$("#sampleSpacing button");
    var target = null;
    btns.forEach(function (btn) {
      if (Number(btn.getAttribute("data-s")) === current) {
        target = btn;
      }
    });
    if (target) {
      IG.activate(btns, target);
    }
    animateDots();
  }

  function setWipe(clientX) {
    var rect = canvas.getBoundingClientRect();
    wipe = IG.clamp((clientX - rect.left) / rect.width, 0.06, 0.94);
    draw();
  }

  canvas.addEventListener("pointerdown", function (e) {
    drag = e.pointerId;
    canvas.setPointerCapture(e.pointerId);
    setWipe(e.clientX);
  });

  canvas.addEventListener("pointermove", function (e) {
    if (drag !== e.pointerId) {
      return;
    }
    setWipe(e.clientX);
  });

  function endDrag(e) {
    if (drag === e.pointerId) {
      drag = null;
    }
  }
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  if (controls) {
    controls.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-s]");
      if (!btn) return;
      apply(Number(btn.getAttribute("data-s")));
    });
  }

  buildExact();
  apply(current);
})();
