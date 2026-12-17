(function () {
  "use strict";
  var IG = window.IG;

  var viewCanvas = IG.$("#vanillaViewCanvas");
  if (viewCanvas) {
    setupVanillaView(viewCanvas);
  }
  var anatomyCanvas = IG.$("#anatomyCanvas");
  if (anatomyCanvas) {
    setupAnatomy(anatomyCanvas);
  }

  function setupVanillaView(canvas) {
    var ctx = canvas.getContext("2d");
    var range = IG.$("#vanillaViewRange");
    var vdValue = IG.$("#vdValue");
    var vdChunks = IG.$("#vdChunks");
    var vdMemory = IG.$("#vdMemory");
    var vdNote = IG.$("#vdNote");
    if (!range) {
      return;
    }
    var MAXR = 16;
    var N = MAXR * 2 + 1;
    var SIZE = canvas.width;
    var CELL = SIZE / N;
    var current = Number(range.value) || 10;
    var target = current;
    var raf = 0;
    var visible = true;

    function draw(now) {
      ctx.clearRect(0, 0, SIZE, SIZE);
      var dx, dz;
      var whole = Math.floor(current);
      var frac = current - whole;
      for (dz = -MAXR; dz <= MAXR; dz++) {
        for (dx = -MAXR; dx <= MAXR; dx++) {
          var ring = Math.max(Math.abs(dx), Math.abs(dz));
          var x = (dx + MAXR) * CELL;
          var y = (dz + MAXR) * CELL;
          ctx.fillStyle = ring === 0 ? "#17251a" : "#0a0d0c";
          ctx.fillRect(x, y, CELL + 0.5, CELL + 0.5);
          var lit = 0;
          if (ring <= whole) {
            lit = 1;
          } else if (ring === whole + 1) {
            lit = frac;
          }
          if (ring === 0) {
            lit = 1;
          }
          if (lit > 0) {
            var ratio = whole > 0 ? Math.min(1, ring / Math.max(1, whole)) : 0;
            var r = Math.round(IG.lerp(182, 96, ratio));
            var g = Math.round(IG.lerp(227, 148, ratio));
            var b = Math.round(IG.lerp(160, 96, ratio));
            var edge = ring === whole && whole > 0 ? 0.88 + Math.sin(now / 420) * 0.12 : 1;
            ctx.fillStyle = "rgba(" + r + "," + g + "," + b + "," + (0.9 * lit * edge).toFixed(3) + ")";
            ctx.fillRect(x + 1, y + 1, CELL - 1.5, CELL - 1.5);
          }
        }
      }
      ctx.strokeStyle = "rgba(0, 0, 0, 0.35)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (var i = 0; i <= N; i++) {
        var p = Math.round(i * CELL) + 0.5;
        ctx.moveTo(p, 0);
        ctx.lineTo(p, SIZE);
        ctx.moveTo(0, p);
        ctx.lineTo(SIZE, p);
      }
      ctx.stroke();

      var cx = (MAXR + 0.5) * CELL;
      var cy = (MAXR + 0.5) * CELL;
      ctx.fillStyle = "rgba(0, 0, 0, 0.9)";
      ctx.fillRect(cx - 8, cy - 8, 16, 16);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(cx - 5, cy - 5, 10, 10);
      ctx.fillStyle = "#b6e3a0";
      ctx.fillRect(cx - 2, cy - 2, 4, 4);
    }

    function tick(now) {
      raf = 0;
      if (!visible) {
        return;
      }
      var diff = target - current;
      if (Math.abs(diff) > 0.01) {
        current += diff * 0.16;
      } else {
        current = target;
      }
      draw(now);
      if (current !== target || !IG.reducedMotion()) {
        raf = window.requestAnimationFrame(tick);
      }
    }

    function start() {
      if (!raf && visible && !IG.reducedMotion()) {
        raf = window.requestAnimationFrame(tick);
      } else if (!raf) {
        current = target;
        draw(0);
      }
    }

    function updateText(radius) {
      var chunks = (radius * 2 + 1) * (radius * 2 + 1);
      var mib = (chunks * 160) / 1024;
      vdValue.textContent = String(radius);
      vdChunks.textContent = chunks.toLocaleString("en-US");
      vdMemory.innerHTML = mib.toFixed(1) + " <small>MiB</small>";
      if (vdNote) {
        vdNote.textContent = "At view distance " + radius + " a square of " + (radius * 2 + 1) + "×" + (radius * 2 + 1) + " chunks loads around one player. The raw block IDs alone would take " + mib.toFixed(1) + " MiB. That is only the block array: lighting, heightmaps, entities and the JVM all sit on top of it.";
      }
      canvas.setAttribute("aria-label", "A 33 by 33 grid of chunks. The player is at the center and the loaded square covers view distance " + radius + ".");
    }

    range.addEventListener("input", function () {
      target = IG.clamp(Number(range.value) || 2, 2, MAXR);
      updateText(target);
      if (!visible) {
        current = target;
        draw(0);
      } else {
        start();
      }
    });

    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        if (visible) {
          start();
        } else if (raf) {
          window.cancelAnimationFrame(raf);
          raf = 0;
        }
      }, { threshold: 0.05 });
      io.observe(canvas);
    }

    updateText(target);
    if (IG.reducedMotion()) {
      draw(0);
    } else {
      start();
    }
  }

  function setupAnatomy(canvas) {
    var ctx = canvas.getContext("2d");
    var tabs = IG.$$("#anatomyTabs button");
    var titleOut = IG.$("#anatomyTitle");
    var textOut = IG.$("#anatomyText");
    var metricOut = IG.$("#anatomyMetric");
    var metricLabelOut = IG.$("#anatomyMetricLabel");
    if (!tabs.length) {
      return;
    }
    var W = canvas.width;
    var H = canvas.height;
    var current = "blocks";
    var raf = 0;
    var visible = true;

    var PARTS = {
      blocks: {
        title: "Block states",
        text: "Each chunk has 20 stored terrain sections of 16×16×16 blocks, so 81,920 positions. Raw uint16_t IDs take 8 KiB per section, or 160 KiB per chunk. Palettes shrink this: a section with a few block types only needs a short palette and fewer bits per block when it is sent.",
        metric: "160 KiB",
        label: "raw 16-bit IDs per chunk"
      },
      light: {
        title: "Lighting",
        text: "Every section also carries light: 4 bits per block for sky light and 4 bits for block light. Packed together that is 2,048 bytes per section. Iron Ingot calculates each section's light and sends it alongside the chunk data so the client can light the world.",
        metric: "2 KiB",
        label: "light per 16×16×16 section"
      },
      height: {
        title: "Heightmaps",
        text: "A chunk tracks the highest block in each of its 256 columns. Each entry needs 9 bits, packed 7 entries per 64-bit long, so one heightmap is 37 longs. Iron Ingot sends three heightmaps with each chunk so rain, snow and mobs know where the ground is.",
        metric: "37 longs",
        label: "per packed heightmap"
      },
      entities: {
        title: "Entities and block entities",
        text: "Mobs, dropped items, XP orbs, arrows and primed TNT are separate objects with a position, velocity, health and timers. Chests, furnaces and doors keep state and inventories. Iron Ingot packs interactive block state into a uint16_t hash table and only saves what players change.",
        metric: "per entity",
        label: "variable, outside the block array"
      },
      java: {
        title: "The Java heap",
        text: "A vanilla server runs on the JVM. Class metadata, temporary arrays, generation buffers and garbage-collection headroom sit on top of the blocks. That overhead is why servers are usually given 2 to 4 GB of heap even though 441 chunks of raw IDs are only about 69 MiB.",
        metric: "2 to 4 GB",
        label: "usual heap given to a Java server"
      }
    };

    var BLOCK_COLORS = [
      [48, 108, 168],
      [218, 202, 148],
      [144, 156, 76],
      [67, 137, 75],
      [90, 154, 64],
      [128, 126, 120],
      [233, 240, 244]
    ];
    var mapCells = [];
    for (var z = 0; z < 16; z++) {
      for (var x = 0; x < 16; x++) {
        var v = IG.fbm2(x / 5 + 3.1, z / 5 - 1.7, 0x7a11, 3);
        var c;
        if (v < -0.28) {
          c = BLOCK_COLORS[0];
        } else if (v < -0.14) {
          c = BLOCK_COLORS[1];
        } else if (v < 0.02) {
          c = BLOCK_COLORS[2];
        } else if (v < 0.2) {
          c = BLOCK_COLORS[3];
        } else if (v < 0.36) {
          c = BLOCK_COLORS[4];
        } else {
          c = BLOCK_COLORS[5];
        }
        mapCells.push(c);
      }
    }
    var heightVals = [];
    for (var hz = 0; hz < 16; hz++) {
      for (var hx = 0; hx < 16; hx++) {
        heightVals.push(IG.clamp(0.18 + IG.fbm2(hx / 5 + 8.2, hz / 5 + 4.4, 0x2f6a, 3) * 0.55 + 0.25, 0.12, 0.95));
      }
    }

    function drawBlocks(now) {
      var grid = 224;
      var cell = grid / 16;
      var x0 = (W - grid) / 2;
      var y0 = (H - grid) / 2;
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(x0 - 6, y0 - 6, grid + 12, grid + 12);
      var scan = Math.floor((now / 110) % 19) - 1;
      for (var iz = 0; iz < 16; iz++) {
        for (var ix = 0; ix < 16; ix++) {
          var col = mapCells[iz * 16 + ix];
          var shade = 0.86 + heightVals[iz * 16 + ix] * 0.22;
          if (ix === scan) {
            shade += 0.18;
          }
          ctx.fillStyle = "rgb(" + Math.round(col[0] * shade) + "," + Math.round(col[1] * shade) + "," + Math.round(col[2] * shade) + ")";
          ctx.fillRect(x0 + ix * cell, y0 + iz * cell, cell + 0.5, cell + 0.5);
        }
      }
      ctx.strokeStyle = "rgba(0, 0, 0, 0.28)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (var g = 0; g <= 16; g += 4) {
        ctx.moveTo(x0 + g * cell, y0);
        ctx.lineTo(x0 + g * cell, y0 + grid);
        ctx.moveTo(x0, y0 + g * cell);
        ctx.lineTo(x0 + grid, y0 + g * cell);
      }
      ctx.stroke();
      ctx.fillStyle = "rgba(182, 227, 160, 0.16)";
      ctx.fillRect(x0 + (scan + 0.5) * cell - 2, y0, 4, grid);
    }

    function drawLight(now) {
      var grid = 224;
      var cell = grid / 16;
      var x0 = (W - grid) / 2;
      var y0 = (H - grid) / 2;
      var lx = 8 + Math.sin(now / 1600) * 2.2;
      var lz = 8 + Math.cos(now / 1300) * 2.2;
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(x0 - 6, y0 - 6, grid + 12, grid + 12);
      for (var iz = 0; iz < 16; iz++) {
        for (var ix = 0; ix < 16; ix++) {
          var d1 = Math.hypot(ix - lx, iz - lz) / 12;
          var sky = IG.clamp(1 - d1 * 0.72, 0.06, 1);
          var cave = IG.clamp(0.5 + 0.5 * Math.sin(ix * 0.6 + iz * 0.4 + now / 1700), 0, 1) * 0.28;
          var t = IG.clamp(sky * 0.8 + cave, 0, 1);
          var r = Math.round(IG.lerp(8, 118, t));
          var g = Math.round(IG.lerp(14, 204, t));
          var b = Math.round(IG.lerp(20, 176, t));
          ctx.fillStyle = "rgb(" + r + "," + g + "," + b + ")";
          ctx.fillRect(x0 + ix * cell, y0 + iz * cell, cell + 0.5, cell + 0.5);
        }
      }
      ctx.fillStyle = "#e6f5dc";
      ctx.fillRect(x0 + lx * cell - 4, y0 + lz * cell - 4, 8, 8);
      ctx.strokeStyle = "rgba(182, 227, 160, 0.65)";
      ctx.lineWidth = 2;
      ctx.strokeRect(x0 + 0.5, y0 + 0.5, grid - 1, grid - 1);
    }

    function drawHeight(now) {
      var grid = 224;
      var cell = grid / 16;
      var x0 = (W - grid) / 2;
      var y0 = (H - grid) / 2;
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(x0 - 6, y0 - 6, grid + 12, grid + 12);
      var sweep = (now / 18) % 16;
      for (var ix = 0; ix < 16; ix++) {
        var hgt = Math.round(IG.clamp(0.25 + IG.fbm2(ix / 4 + 2.2, 0.4, 0x5c3e, 2) * 0.5 + 0.3, 0.2, 0.92) * 16);
        var pulse = Math.abs(ix - sweep) < 0.7 ? 0.16 : 0;
        for (var iy = 0; iy < hgt; iy++) {
          var y = y0 + (15 - iy) * cell;
          var base = iy === hgt - 1 ? BLOCK_COLORS[4] : iy > hgt - 4 ? [126, 96, 64] : BLOCK_COLORS[5];
          var shade = 0.72 + (iy / 16) * 0.35 + pulse;
          ctx.fillStyle = "rgb(" + Math.round(IG.clamp(base[0] * shade, 0, 255)) + "," + Math.round(IG.clamp(base[1] * shade, 0, 255)) + "," + Math.round(IG.clamp(base[2] * shade, 0, 255)) + ")";
          ctx.fillRect(x0 + ix * cell + 1, y + 1, cell - 2, cell - 1);
        }
        ctx.fillStyle = "rgba(182, 227, 160, 0.35)";
        ctx.fillRect(x0 + ix * cell + cell / 2 - 1, y0 + (16 - hgt) * cell - 5, 2, 5);
      }
      ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (var g = 0; g <= 16; g += 4) {
        ctx.moveTo(x0, y0 + g * cell + 0.5);
        ctx.lineTo(x0 + grid, y0 + g * cell + 0.5);
      }
      ctx.stroke();
    }

    function drawEntities(now) {
      var grid = 224;
      var cell = grid / 16;
      var x0 = (W - grid) / 2;
      var y0 = (H - grid) / 2;
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(x0 - 6, y0 - 6, grid + 12, grid + 12);
      for (var iz = 0; iz < 16; iz++) {
        for (var ix = 0; ix < 16; ix++) {
          var base = mapCells[iz * 16 + ix];
          ctx.fillStyle = "rgba(" + Math.round(base[0] * 0.36) + "," + Math.round(base[1] * 0.36) + "," + Math.round(base[2] * 0.36) + ",1)";
          ctx.fillRect(x0 + ix * cell, y0 + iz * cell, cell + 0.5, cell + 0.5);
        }
      }
      var colors = ["#b6e3a0", "#7ec850", "#5ce0d8", "#d8d8d8", "#ff9b8e", "#9fbf8f"];
      for (var i = 0; i < 8; i++) {
        var px = 2 + (i * 2.3 + Math.sin(now / (1200 + i * 190) + i) * 1.4 + 12) % 12;
        var pz = 2 + (i * 1.7 + Math.cos(now / (1400 + i * 150) + i * 1.7) * 1.4 + 12) % 12;
        var cx = x0 + (px + 0.5) * cell;
        var cy = y0 + (pz + 0.5) * cell;
        ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
        ctx.fillRect(cx - 5, cy - 5, 12, 12);
        ctx.fillStyle = colors[i % colors.length];
        ctx.fillRect(cx - 6, cy - 7, 10, 10);
        ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
        ctx.fillRect(cx + 4, cy + 3, 3, 3);
      }
      ctx.strokeStyle = "rgba(182, 227, 160, 0.8)";
      ctx.lineWidth = 2;
      ctx.strokeRect(x0 + 3 * cell, y0 + 11 * cell, cell * 2, cell * 2);
      ctx.strokeRect(x0 + 10 * cell, y0 + 3 * cell, cell * 2, cell * 2);
      ctx.fillStyle = "#b6e3a0";
      ctx.fillRect(x0 + 3.6 * cell, y0 + 11.5 * cell, cell * 0.8, cell * 0.8);
      ctx.fillRect(x0 + 10.6 * cell, y0 + 3.5 * cell, cell * 0.8, cell * 0.8);
    }

    function drawJava(now) {
      var cols = 40;
      var rows = 10;
      var tw = 8;
      var gap = 1;
      var gw = cols * (tw + gap);
      var gh = rows * (tw + gap);
      var x0 = (W - gw) / 2;
      var y0 = (H - gh) / 2;
      var sweep = ((now / 22) % (gw + 80)) - 40;
      for (var r = 0; r < rows; r++) {
        for (var c = 0; c < cols; c++) {
          var idx = r * cols + c;
          var lit = idx < 7;
          var x = x0 + c * (tw + gap);
          var y = y0 + r * (tw + gap);
          if (lit) {
            var pulse = 0.82 + Math.sin(now / 360 + idx) * 0.18;
            ctx.fillStyle = "rgba(182, 227, 160, " + pulse.toFixed(2) + ")";
          } else {
            var glow = Math.max(0, 1 - Math.abs(x + tw / 2 - x0 - sweep) / 34);
            var v = Math.round(25 + glow * 26);
            ctx.fillStyle = "rgb(" + Math.round(v * 0.8) + "," + Math.round(v * 1.05) + "," + Math.round(v * 0.85) + ")";
          }
          ctx.fillRect(x, y, tw, tw);
        }
      }
      ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x0 - 0.5, y0 - 0.5, gw + 1, gh + 1);
      ctx.strokeStyle = "rgba(182, 227, 160, 0.6)";
      ctx.lineWidth = 2;
      ctx.strokeRect(x0 - 0.5, y0 - 0.5, 7 * (tw + gap) + 0.5, tw + 0.5);
    }

    function draw(now) {
      ctx.clearRect(0, 0, W, H);
      if (current === "blocks") {
        drawBlocks(now);
      } else if (current === "light") {
        drawLight(now);
      } else if (current === "height") {
        drawHeight(now);
      } else if (current === "entities") {
        drawEntities(now);
      } else {
        drawJava(now);
      }
    }

    function tick(now) {
      raf = 0;
      if (!visible) {
        return;
      }
      draw(now);
      raf = window.requestAnimationFrame(tick);
    }

    function start() {
      if (IG.reducedMotion()) {
        draw(performance.now());
        return;
      }
      if (!raf && visible) {
        raf = window.requestAnimationFrame(tick);
      }
    }

    function select(key) {
      if (!PARTS[key]) {
        return;
      }
      current = key;
      var part = PARTS[key];
      titleOut.textContent = part.title;
      textOut.textContent = part.text;
      metricOut.textContent = part.metric;
      metricLabelOut.textContent = part.label;
      tabs.forEach(function (btn) {
        var on = btn.getAttribute("data-part") === key;
        btn.classList.toggle("is-active", on);
        btn.setAttribute("aria-pressed", on ? "true" : "false");
      });
      canvas.setAttribute("aria-label", "Animated diagram of " + part.title.toLowerCase() + " in a loaded chunk.");
      if (!raf) {
        draw(performance.now());
      }
    }

    tabs.forEach(function (btn) {
      btn.addEventListener("click", function () {
        select(btn.getAttribute("data-part"));
      });
    });

    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        if (visible) {
          start();
        } else if (raf) {
          window.cancelAnimationFrame(raf);
          raf = 0;
        }
      }, { threshold: 0.05 });
      io.observe(canvas);
    }

    select("blocks");
    start();
  }
})();
