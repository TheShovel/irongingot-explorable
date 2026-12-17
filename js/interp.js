(function () {
  "use strict";
  var IG = window.IG;
  var canvas = IG.$("#interpCanvas");
  if (!canvas) {
    return;
  }
  var ctx = canvas.getContext("2d");
  var W = canvas.width;
  var H = canvas.height;
  var STOPS = [
    [0, [12, 22, 30]],
    [0.3, [28, 58, 48]],
    [0.55, [62, 112, 68]],
    [0.78, [116, 176, 96]],
    [1, [226, 246, 206]]
  ];
  var CORNERS = [];
  for (var iz = 0; iz < 2; iz++) {
    for (var iy = 0; iy < 2; iy++) {
      for (var ix = 0; ix < 2; ix++) {
        var cv = 0.5 + 0.22 * Math.sin(ix * 1.9 + iy * 1.1 + iz * 1.5) + 0.14 * Math.cos(iy * 2.3 - iz * 1.2 + ix * 0.6);
        CORNERS.push(IG.clamp(cv, 0.03, 0.97));
      }
    }
  }
  var EDGES = [
    [0, 1], [2, 3], [4, 5], [6, 7],
    [0, 2], [1, 3], [4, 6], [5, 7],
    [0, 4], [1, 5], [2, 6], [3, 7]
  ];
  var FACES = [
    [0, 1, 3, 2],
    [4, 5, 7, 6],
    [0, 1, 5, 4],
    [2, 3, 7, 6],
    [0, 2, 6, 4],
    [1, 3, 7, 5]
  ];
  var yaw = -0.62;
  var pitch = 0.42;
  var drag = null;
  var raf = 0;
  var visible = true;
  var scale = 100;
  var centerX = W / 2;
  var centerY = H / 2 - 4;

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

  function cornerPos(index) {
    var ix = index & 1;
    var iy = (index >> 1) & 1;
    var iz = (index >> 2) & 1;
    return [ix * 2 - 1, iy * 2 - 1, iz * 2 - 1];
  }

  function project(p) {
    var cy = Math.cos(yaw);
    var sy = Math.sin(yaw);
    var x1 = p[0] * cy + p[2] * sy;
    var z1 = -p[0] * sy + p[2] * cy;
    var cp = Math.cos(pitch);
    var sp = Math.sin(pitch);
    var y1 = p[1] * cp - z1 * sp;
    var z2 = p[1] * sp + z1 * cp;
    var persp = 1 / (1 - z2 * 0.13);
    return {
      x: centerX + x1 * scale * persp,
      y: centerY - y1 * scale * persp,
      z: z2
    };
  }

  function blend(a, b, t) {
    return a + (b - a) * t;
  }

  function trilerp(u, v, w) {
    var values = [];
    for (var iy = 0; iy < 2; iy++) {
      for (var iz = 0; iz < 2; iz++) {
        var a = CORNERS[0 + iy * 2 + iz * 4];
        var b = CORNERS[1 + iy * 2 + iz * 4];
        values.push(blend(a, b, u));
      }
    }
    var along = [];
    for (var y = 0; y < 2; y++) {
      var c0 = values[y * 2];
      var c1 = values[y * 2 + 1];
      along.push(blend(c0, c1, w));
    }
    return blend(along[0], along[1], v);
  }

  function drawProbe(now, alpha) {
    var t = now;
    var u = 0.5 + 0.34 * Math.sin(t * 0.00042);
    var v = 0.5 + 0.34 * Math.sin(t * 0.00061 + 1.3);
    var w = 0.5 + 0.34 * Math.cos(t * 0.00035 + 0.7);
    var p = project([u * 2 - 1, v * 2 - 1, w * 2 - 1]);
    var val = trilerp(u, v, w);
    var col = ramp(val);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
    ctx.fillRect(p.x - 7, p.y - 7, 14, 14);
    ctx.fillStyle = "rgb(" + col[0] + "," + col[1] + "," + col[2] + ")";
    ctx.fillRect(p.x - 5, p.y - 5, 10, 10);
    ctx.strokeStyle = "#f4ffe9";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(p.x - 5, p.y - 5, 10, 10);
    ctx.globalAlpha = 1;
    return p;
  }

  function draw(now) {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "rgba(255, 255, 255, 0.03)";
    ctx.fillRect(0, 0, W, H);

    var projected = CORNERS.map(function (_, i) {
      return project(cornerPos(i));
    });

    var order = FACES.map(function (f, i) {
      var z = 0;
      for (var j = 0; j < 4; j++) {
        z += projected[f[j]].z;
      }
      return { face: f, z: z / 4, index: i };
    }).sort(function (a, b) { return a.z - b.z; });

    for (var i = 0; i < order.length; i++) {
      var f = order[i].face;
      ctx.beginPath();
      ctx.moveTo(projected[f[0]].x, projected[f[0]].y);
      for (var k = 1; k < 4; k++) {
        ctx.lineTo(projected[f[k]].x, projected[f[k]].y);
      }
      ctx.closePath();
      var shade = IG.clamp(0.5 + order[i].z * 0.22, 0.15, 0.85);
      ctx.fillStyle = "rgba(182, 227, 160, " + (0.035 + shade * 0.05).toFixed(3) + ")";
      ctx.fill();
    }

    for (var e = 0; e < EDGES.length; e++) {
      var a = projected[EDGES[e][0]];
      var b = projected[EDGES[e][1]];
      var depth = IG.clamp(0.5 + (a.z + b.z) * 0.22, 0.2, 1);
      ctx.strokeStyle = "rgba(182, 227, 160, " + (0.28 + depth * 0.45).toFixed(3) + ")";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    drawProbe(now - 280, 0.12);
    drawProbe(now - 140, 0.26);
    drawProbe(now, 1);

    var nodeOrder = projected.map(function (p, idx) {
      return { p: p, idx: idx };
    }).sort(function (a, b) { return a.p.z - b.p.z; });

    for (var n = 0; n < nodeOrder.length; n++) {
      var node = nodeOrder[n];
      var c = ramp(CORNERS[node.idx]);
      ctx.beginPath();
      ctx.arc(node.p.x, node.p.y, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(node.p.x, node.p.y, 4.6, 0, Math.PI * 2);
      ctx.fillStyle = "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")";
      ctx.fill();
      ctx.strokeStyle = "#f4ffe9";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    ctx.strokeStyle = "rgba(182, 227, 160, 0.25)";
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, W - 1, H - 1);
  }

  function tick(now) {
    raf = 0;
    if (!visible) {
      return;
    }
    if (!drag && !IG.reducedMotion()) {
      yaw += 0.0045;
    }
    draw(now);
    if (!IG.reducedMotion()) {
      raf = window.requestAnimationFrame(tick);
    }
  }

  function start() {
    if (raf || !visible) {
      return;
    }
    if (IG.reducedMotion()) {
      draw(1200);
      return;
    }
    raf = window.requestAnimationFrame(tick);
  }

  function stop() {
    if (raf) {
      window.cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  canvas.addEventListener("pointerdown", function (e) {
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    stop();
  });

  canvas.addEventListener("pointermove", function (e) {
    if (!drag || drag.id !== e.pointerId) {
      return;
    }
    yaw += (e.clientX - drag.x) * 0.008;
    pitch = IG.clamp(pitch + (e.clientY - drag.y) * 0.006, -1.05, 1.05);
    drag.x = e.clientX;
    drag.y = e.clientY;
    draw(performance.now());
  });

  function endDrag(e) {
    if (drag && drag.id === e.pointerId) {
      drag = null;
      start();
    }
  }
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      if (visible) {
        start();
      } else {
        stop();
      }
    }, { threshold: 0.05 });
    io.observe(canvas);
  }

  draw(1200);
  start();
})();
