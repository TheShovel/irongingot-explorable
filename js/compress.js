(function () {
  "use strict";
  var IG = window.IG;
  var canvas = IG.$("#compressCanvas");
  if (!canvas) {
    return;
  }
  var ctx = canvas.getContext("2d");
  var W = canvas.width;
  var H = canvas.height;
  var modesBox = IG.$("#compressModes");
  var rawOut = IG.$("#compressRaw");
  var zlibOut = IG.$("#compressZlib");
  var ratioOut = IG.$("#compressRatio");
  var noteOut = IG.$("#compressNote");
  var current = "flat";
  var payload = null;
  var compressed = 0;
  var animFrom = 1;
  var animTo = 1;
  var animStart = 0;
  var animRaf = 0;
  var raf = 0;
  var requestId = 0;

  var PALETTE = [
    [16, 24, 21],
    [128, 132, 136],
    [124, 85, 58],
    [101, 178, 86],
    [72, 150, 88]
  ];

  var NOTES = {
    flat: "A flat section is almost the same block repeated, with a few layers of stone, dirt and grass. zlib turns long runs of one byte into almost nothing.",
    hills: "A hills section repeats the same layers across every column, so long runs still line up and compress well.",
    random: "When blocks are scattered instead of layered, zlib has little repetition to remove. Real terrain sits between these cases."
  };

  function makePayload(mode) {
    var data = new Uint8Array(4096);
    var x, y, z;
    if (mode === "random") {
      var state = 0x9e3779b9;
      for (y = 0; y < 16; y++) {
        for (z = 0; z < 16; z++) {
          for (x = 0; x < 16; x++) {
            state ^= state << 13;
            state ^= state >>> 17;
            state ^= state << 5;
            var r = state >>> 0;
            data[x + z * 16 + y * 256] = (r % 5 === 0) ? 0 : 1 + (r % 4);
          }
        }
      }
      return data;
    }
    for (z = 0; z < 16; z++) {
      for (x = 0; x < 16; x++) {
        var h;
        if (mode === "flat") {
          h = 6;
        } else {
          h = Math.round(7 + 3.2 * Math.sin(x / 3.4 + 0.5) + 2.4 * Math.cos(z / 3.1 - 0.6));
          h = IG.clamp(h, 3, 14);
        }
        for (y = 0; y < 16; y++) {
          var v = 0;
          if (y < h - 2) {
            v = 1;
          } else if (y === h - 2) {
            v = 2;
          } else if (y === h - 1) {
            v = 3;
          }
          data[x + z * 16 + y * 256] = v;
        }
      }
    }
    return data;
  }

  function zlibSize(bytes) {
    if (typeof CompressionStream === "undefined") {
      return Promise.reject(new Error("unsupported"));
    }
    var stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"));
    return new Response(stream).arrayBuffer().then(function (buf) {
      return buf.byteLength;
    });
  }

  function drawMap(progress) {
    var mapSize = 128;
    var cell = mapSize / 16;
    var x0 = 20;
    var y0 = (H - mapSize) / 2;
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.fillRect(x0 - 5, y0 - 5, mapSize + 10, mapSize + 10);
    var topVal = new Uint8Array(256);
    var topHeight = new Uint8Array(256);
    for (var z = 0; z < 16; z++) {
      for (var x = 0; x < 16; x++) {
        var val = 0;
        var top = 0;
        for (var y = 15; y >= 0; y--) {
          var b = payload[x + z * 16 + y * 256];
          if (b) {
            val = b;
            top = y;
            break;
          }
        }
        topVal[x + z * 16] = val;
        topHeight[x + z * 16] = top;
      }
    }
    for (var z2 = 0; z2 < 16; z2++) {
      for (var x2 = 0; x2 < 16; x2++) {
        var order = (x2 + z2) / 30;
        var a = IG.clamp((progress - order * 0.55) / 0.45, 0, 1);
        var col = PALETTE[topVal[x2 + z2 * 16]];
        var shade = 0.68 + (topHeight[x2 + z2 * 16] / 15) * 0.42;
        var r = Math.round(IG.clamp(col[0] * shade, 0, 255));
        var g = Math.round(IG.clamp(col[1] * shade, 0, 255));
        var bl = Math.round(IG.clamp(col[2] * shade, 0, 255));
        ctx.fillStyle = "rgba(" + r + "," + g + "," + bl + "," + a.toFixed(2) + ")";
        ctx.fillRect(x0 + x2 * cell, y0 + z2 * cell, cell + 0.5, cell + 0.5);
      }
    }
    ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x0 - 0.5, y0 - 0.5, mapSize + 1, mapSize + 1);
  }

  function drawBars(progress) {
    var bx = 182;
    var bw = W - bx - 20;
    var rawY = 62;
    var zY = 132;
    var barH = 26;
    var rawW = bw;
    var ratio = compressed > 0 ? compressed / 4096 : 1;
    var targetW = Math.max(6, bw * ratio);
    var curW = IG.lerp(rawW, targetW, IG.smoothstep(progress));

    ctx.font = "bold 11px 'Courier New', monospace";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = "#b8b8b8";
    ctx.fillText("raw section (4,096 bytes)", bx, rawY - 8);
    ctx.fillStyle = "#d8d8d8";
    ctx.fillRect(bx, rawY, rawW, barH);
    ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
    for (var i = 0; i < rawW; i += 8) {
      ctx.fillRect(bx + i, rawY, 4, barH);
    }
    ctx.strokeStyle = "#333";
    ctx.lineWidth = 2;
    ctx.strokeRect(bx + 1, rawY + 1, rawW - 2, barH - 2);

    ctx.fillStyle = "#b8b8b8";
    ctx.fillText("after zlib" + (compressed ? " (" + compressed + " bytes)" : ""), bx, zY - 8);
    ctx.fillStyle = "#0f1512";
    ctx.fillRect(bx, zY, rawW, barH);
    ctx.fillStyle = "#b6e3a0";
    ctx.fillRect(bx, zY, curW, barH);
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    for (var j = 0; j < curW; j += 8) {
      ctx.fillRect(bx + j, zY, 4, barH);
    }
    ctx.strokeStyle = "#6f9a5a";
    ctx.strokeRect(bx + 1, zY + 1, rawW - 2, barH - 2);

    ctx.fillStyle = "#9a9a9a";
    ctx.textBaseline = "top";
    ctx.fillText("zlib threshold: 256 bytes", bx, zY + barH + 14);
  }

  function draw(progress) {
    ctx.clearRect(0, 0, W, H);
    if (!payload) {
      return;
    }
    drawMap(progress);
    drawBars(progress);
  }

  function animateBars() {
    if (animRaf) {
      window.cancelAnimationFrame(animRaf);
      animRaf = 0;
    }
    if (IG.reducedMotion()) {
      draw(1);
      return;
    }
    animFrom = 0;
    animTo = 1;
    animStart = performance.now();
    function step(now) {
      animRaf = 0;
      var t = IG.clamp((now - animStart) / 650, 0, 1);
      draw(t);
      if (t < 1) {
        animRaf = window.requestAnimationFrame(step);
      }
    }
    animRaf = window.requestAnimationFrame(step);
  }

  function applyMode(mode) {
    current = modes[mode] ? mode : "flat";
    payload = makePayload(current);
    compressed = 0;
    rawOut.textContent = "4,096 B";
    zlibOut.textContent = "...";
    ratioOut.textContent = "...";
    noteOut.textContent = NOTES[current];
    var token = ++requestId;
    zlibSize(payload).then(function (size) {
      if (token !== requestId) {
        return;
      }
      compressed = size;
      var ratio = 4096 / Math.max(1, size);
      zlibOut.textContent = size.toLocaleString("en-US") + " B";
      ratioOut.textContent = ratio.toFixed(1) + "×";
      noteOut.textContent = NOTES[current] + " This one shrinks " + ratio.toFixed(1) + " times.";
      animateBars();
    }).catch(function () {
      if (token !== requestId) {
        return;
      }
      zlibOut.textContent = "n/a";
      ratioOut.textContent = "n/a";
      noteOut.textContent = "This browser does not support the built-in compression API, so the demo cannot compress the data.";
      draw(1);
    }).then(function () {
      if (token === requestId) {
        IG.$$("#compressModes button").forEach(function (btn) {
          var on = btn.getAttribute("data-chunk") === current;
          btn.classList.toggle("is-active", on);
          btn.setAttribute("aria-pressed", on ? "true" : "false");
        });
      }
    });
    if (raf) {
      window.cancelAnimationFrame(raf);
      raf = 0;
    }
    draw(0);
  }

  var modes = { flat: true, hills: true, random: true };

  if (modesBox) {
    modesBox.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-chunk]");
      if (!btn) {
        return;
      }
      applyMode(btn.getAttribute("data-chunk"));
    });
  }

  applyMode(current);
})();
