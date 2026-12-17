(function () {
  "use strict";
  var IG = window.IG;
  var canvas = IG.$("#amnesiaCanvas");
  if (!canvas) {
    return;
  }

  var ctx = canvas.getContext("2d");
  var off = document.createElement("canvas");
  off.width = 112;
  off.height = 112;
  var offCtx = off.getContext("2d");
  var MIN_CHUNK_X = -3;
  var MIN_CHUNK_Z = -8;
  var CHUNKS = 7;
  var BLOCKS = CHUNKS * 16;
  var MIN_BLOCK_X = MIN_CHUNK_X * 16;
  var MIN_BLOCK_Z = MIN_CHUNK_Z * 16;
  var SIZE = canvas.width;
  var CHUNK_PX = SIZE / CHUNKS;

  var seedInput = IG.$("#amnesiaSeed");
  var diceBtn = IG.$("#amnesiaDice");
  var forgetBtn = IG.$("#amnesiaForget");
  var regenBtn = IG.$("#amnesiaRegenerate");
  var fog = IG.$("#amnesiaFog");
  var chunkOut = IG.$("#amnesiaChunk");
  var hashOut = IG.$("#amnesiaHash");
  var formulaCard = IG.$(".formula-card");

  var COLORS = {
    deep_water: [30, 76, 130],
    water: [48, 108, 168],
    sand: [218, 202, 148],
    snow: [233, 240, 244],
    rock: [128, 126, 120],
    gravel: [120, 118, 112],
    grass: [90, 154, 64],
    grass_lush: [67, 137, 75],
    grass_dry: [144, 156, 76]
  };

  var state = {
    seed: IG.parseSeed(seedInput.value),
    selected: { cx: 0, cz: -5 },
    forgotten: false
  };
  var revealRaf = 0;

  function chunkHash(cx, cz) {
    var vals = new Array(256);
    var n = 0;
    for (var z = 0; z < 16; z++) {
      for (var x = 0; x < 16; x++) {
        var h = Math.floor(IG.heightAt(cx * 16 + x, cz * 16 + z, state.seed));
        vals[n++] = IG.clamp(h, 0, 255);
      }
    }
    return IG.fnrHash(vals);
  }

  function updateReadouts() {
    var sel = state.selected;
    chunkOut.textContent = "(" + sel.cx + ", " + sel.cz + ")";
    hashOut.textContent = IG.hex8(chunkHash(sel.cx, sel.cz));
  }

  function renderMapOff() {
    var seed = state.seed;
    var heights = new Int16Array(BLOCKS * BLOCKS);
    var img = offCtx.createImageData(BLOCKS, BLOCKS);
    var data = img.data;
    var i, x, z;

    for (z = 0; z < BLOCKS; z++) {
      for (x = 0; x < BLOCKS; x++) {
        var wx = MIN_BLOCK_X + x;
        var wz = MIN_BLOCK_Z + z;
        var h = Math.floor(IG.heightAt(wx, wz, seed));
        heights[z * BLOCKS + x] = h;
        var col;
        if (h < IG.SEA) {
          col = h < IG.SEA - 5 ? COLORS.deep_water : COLORS.water;
          if (h >= IG.SEA - 1) {
            col = [57, 122, 176];
          }
        } else {
          var kind = IG.surfaceKind(h, wx, wz, seed);
          col = COLORS[kind] || COLORS.grass;
        }
        var shade = 0.86 + ((h - IG.MIN_H) / (IG.MAX_H - IG.MIN_H)) * 0.22;
        var idx = (z * BLOCKS + x) * 4;
        data[idx] = Math.round(IG.clamp(col[0] * shade, 0, 255));
        data[idx + 1] = Math.round(IG.clamp(col[1] * shade, 0, 255));
        data[idx + 2] = Math.round(IG.clamp(col[2] * shade, 0, 255));
        data[idx + 3] = 255;
      }
    }

    function heightLookup(wx, wz) {
      var lx = wx - MIN_BLOCK_X;
      var lz = wz - MIN_BLOCK_Z;
      if (lx >= 0 && lx < BLOCKS && lz >= 0 && lz < BLOCKS) {
        return heights[lz * BLOCKS + lx];
      }
      return Math.floor(IG.heightAt(wx, wz, seed));
    }

    var cx0 = Math.floor(MIN_BLOCK_X / 7) - 1;
    var cx1 = Math.ceil((MIN_BLOCK_X + BLOCKS) / 7) + 1;
    var cz0 = Math.floor(MIN_BLOCK_Z / 7) - 1;
    var cz1 = Math.ceil((MIN_BLOCK_Z + BLOCKS) / 7) + 1;
    for (var cz = cz0; cz <= cz1; cz++) {
      for (var cx = cx0; cx <= cx1; cx++) {
        var tree = IG.treeForCell(cx, cz, seed, heightLookup);
        if (!tree) {
          continue;
        }
        var bx = tree.wx - MIN_BLOCK_X;
        var bz = tree.wz - MIN_BLOCK_Z;
        var canopy = tree.kind === 2 ? [34, 76, 56] : [38, 90, 46];
        var offs = [[0, 0, 0], [1, 0, 4], [0, 1, -3], [1, 1, 3]];
        for (i = 0; i < offs.length; i++) {
          var px = bx + offs[i][0];
          var pz = bz + offs[i][1];
          if (px < 0 || px >= BLOCKS || pz < 0 || pz >= BLOCKS) {
            continue;
          }
          var p = (pz * BLOCKS + px) * 4;
          var delta = offs[i][2];
          data[p] = IG.clamp(canopy[0] + delta, 0, 255);
          data[p + 1] = IG.clamp(canopy[1] + delta, 0, 255);
          data[p + 2] = IG.clamp(canopy[2] + delta, 0, 255);
          data[p + 3] = 255;
        }
      }
    }

    offCtx.putImageData(img, 0, 0);
  }

  function paint(progress, now) {
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, SIZE, SIZE);
    var p = IG.clamp(progress, 0, 1);
    if (p > 0) {
      var srcH = Math.max(1, Math.ceil(BLOCKS * p));
      var destH = SIZE * (srcH / BLOCKS);
      ctx.drawImage(off, 0, 0, BLOCKS, srcH, 0, 0, SIZE, destH);
    }

    ctx.strokeStyle = "rgba(0, 0, 0, 0.4)";
    ctx.lineWidth = 2;
    for (var i = 0; i <= CHUNKS; i++) {
      var g = Math.round(i * CHUNK_PX) + 0.5;
      ctx.beginPath();
      ctx.moveTo(g, 0);
      ctx.lineTo(g, SIZE);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, g);
      ctx.lineTo(SIZE, g);
      ctx.stroke();
    }

    var col = state.selected.cx - MIN_CHUNK_X;
    var row = state.selected.cz - MIN_CHUNK_Z;
    var sx = col * CHUNK_PX;
    var sy = row * CHUNK_PX;
    ctx.fillStyle = "rgba(182, 227, 160, 0.12)";
    ctx.fillRect(sx, sy, CHUNK_PX, CHUNK_PX);
    ctx.strokeStyle = "rgba(0, 0, 0, 0.9)";
    ctx.lineWidth = 7;
    ctx.strokeRect(sx + 4, sy + 4, CHUNK_PX - 8, CHUNK_PX - 8);
    ctx.strokeStyle = "#b6e3a0";
    ctx.lineWidth = 4;
    ctx.strokeRect(sx + 4, sy + 4, CHUNK_PX - 8, CHUNK_PX - 8);

    if (p > 0 && p < 1) {
      var front = SIZE * p;
      var grad = ctx.createLinearGradient(0, front - 18, 0, front + 6);
      grad.addColorStop(0, "rgba(182, 227, 160, 0)");
      grad.addColorStop(1, "rgba(182, 227, 160, 0.55)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, front - 18, SIZE, 24);
      ctx.fillStyle = "#d8f0a0";
      ctx.fillRect(0, Math.min(SIZE - 2, front), SIZE, 2);
      if (now) {
        ctx.fillStyle = "rgba(182, 227, 160, 0.08)";
        ctx.fillRect(0, 0, SIZE, Math.min(SIZE, SIZE * p));
      }
    }
  }

  function cancelReveal() {
    if (revealRaf) {
      window.cancelAnimationFrame(revealRaf);
      revealRaf = 0;
    }
  }

  function animateReveal(duration) {
    cancelReveal();
    if (IG.reducedMotion()) {
      paint(1, 0);
      return;
    }
    var start = performance.now();
    function step(now) {
      revealRaf = 0;
      var t = IG.clamp((now - start) / duration, 0, 1);
      var eased = 1 - Math.pow(1 - t, 2);
      paint(eased, now);
      if (t < 1) {
        revealRaf = window.requestAnimationFrame(step);
      }
    }
    revealRaf = window.requestAnimationFrame(step);
  }

  function restoreWorld() {
    state.forgotten = false;
    fog.classList.remove("is-visible");
    forgetBtn.disabled = false;
    regenBtn.disabled = true;
  }

  function applySeed(raw) {
    state.seed = IG.parseSeed(raw);
    seedInput.value = IG.seedHex(state.seed);
    hashOut.classList.remove("is-good");
    restoreWorld();
    renderMapOff();
    updateReadouts();
    animateReveal(650);
  }

  function selectChunk(cx, cz) {
    state.selected.cx = cx;
    state.selected.cz = cz;
    hashOut.classList.remove("is-good");
    cancelReveal();
    paint(1, performance.now());
    updateReadouts();
  }

  canvas.addEventListener("click", function (e) {
    var rect = canvas.getBoundingClientRect();
    var px = (e.clientX - rect.left) / rect.width;
    var pz = (e.clientY - rect.top) / rect.height;
    var col = IG.clamp(Math.floor(px * CHUNKS), 0, CHUNKS - 1);
    var row = IG.clamp(Math.floor(pz * CHUNKS), 0, CHUNKS - 1);
    selectChunk(MIN_CHUNK_X + col, MIN_CHUNK_Z + row);
  });

  seedInput.addEventListener("change", function () {
    applySeed(seedInput.value);
  });

  seedInput.addEventListener("keydown", function (e) {
    if (e.key === "Enter") {
      e.preventDefault();
      seedInput.blur();
    }
  });

  diceBtn.addEventListener("click", function () {
    applySeed(IG.randomSeed());
  });

  forgetBtn.addEventListener("click", function () {
    if (state.forgotten) {
      return;
    }
    state.forgotten = true;
    fog.classList.add("is-visible");
    forgetBtn.disabled = true;
    regenBtn.disabled = false;
    hashOut.classList.remove("is-good");
  });

  regenBtn.addEventListener("click", function () {
    if (!state.forgotten) {
      return;
    }
    restoreWorld();
    animateReveal(850);
    hashOut.classList.add("is-good");
    window.setTimeout(function () {
      hashOut.classList.remove("is-good");
    }, 1900);
    if (formulaCard) {
      formulaCard.classList.remove("is-generating");
      void formulaCard.offsetWidth;
      formulaCard.classList.add("is-generating");
      window.setTimeout(function () {
        formulaCard.classList.remove("is-generating");
      }, 1800);
    }
  });

  seedInput.value = IG.seedHex(state.seed);
  renderMapOff();
  updateReadouts();
  animateReveal(700);
})();
