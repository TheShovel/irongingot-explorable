(function () {
  "use strict";
  var IG = window.IG;
  var canvas = IG.$("#chunkCanvas");
  if (!canvas) {
    return;
  }
  var fallback = IG.$("#chunkFallback");
  var scene = IG.createVoxel3D(canvas, { autoOrbit: true, yaw: -0.74, pitch: 0.48 });
  if (!scene.ready) {
    if (fallback) {
      fallback.hidden = false;
    }
    return;
  }

  var SEED = IG.parseSeed("0xA103DE6C");
  var CHUNK_X = 1;
  var CHUNK_Z = -4;
  var BASE_Y = 34;
  var HEIGHT = 36;
  var stage = 1;
  var playing = false;
  var playTimer = 0;
  var stageButtons = IG.$$("#chunkStages button[data-stage]");
  var cutaway = IG.$("#chunkCutaway");
  var playBtn = IG.$("#chunkPlay");
  var titleOut = IG.$("#chunkStageTitle");
  var textOut = IG.$("#chunkStageText");

  var COPY = {
    1: {
      title: "Terrain shape",
      text: "Multi-octave Perlin noise gives every column a height. Stone fills the base, dirt sits under the surface, and grass, sand, gravel, rock or snow depends on height and climate. Water fills everything below sea level at y 57."
    },
    2: {
      title: "Caves",
      text: "Cave noise is sampled on a 4×4×4 grid in each section and interpolated between the sample points. Where the combined density passes the threshold, blocks below the surface are carved away. The cutaway lets you see the tunnels inside."
    },
    3: {
      title: "Ores",
      text: "Ores use a second density grid plus Y bands and a deterministic per-block hash. Coal, iron and copper appear in the middle depths. Diamond and emerald only show up lower down. Every ore comes from the seed and its coordinates."
    },
    4: {
      title: "Trees and features",
      text: "Feature cells are 7×7 blocks. A hash picks a spot and a species inside each cell, checks the surface height and biome, then places the trunk and canopy. Canopies can cross chunk borders, so nearby cells are queried too."
    }
  };
  var introPlayed = false;

  function setStageButtons() {
    stageButtons.forEach(function (btn) {
      var on = Number(btn.getAttribute("data-stage")) === stage;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function render(opts) {
    opts = opts || {};
    var model = IG.makeChunk(CHUNK_X, CHUNK_Z, SEED, BASE_Y, HEIGHT, stage);
    var cut = cutaway && cutaway.checked ? 7 : -1;
    var center = (model.avgHeight - BASE_Y) * 0.72;
    if (opts.static) {
      scene.setGrid(model.grid, model.dims, IG.CHUNK_PALETTE, {
        cutZ: cut,
        centerY: center
      });
    } else {
      scene.transitionGrid(model.grid, model.dims, IG.CHUNK_PALETTE, {
        cutZ: cut,
        centerY: center,
        fromEmpty: !!opts.fromEmpty
      });
    }
    titleOut.textContent = COPY[stage].title;
    textOut.textContent = COPY[stage].text;
    setStageButtons();
  }

  function setPlayLabel() {
    if (!playBtn) {
      return;
    }
    playBtn.innerHTML = playing ? '<svg class="ui-icon" viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="3.5" width="9" height="9" fill="currentColor"/></svg> Stop' : '<svg class="ui-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 3l8 5-8 5z" fill="currentColor"/></svg> Play build';
  }

  function stopPlay() {
    playing = false;
    if (playTimer) {
      window.clearTimeout(playTimer);
      playTimer = 0;
    }
    setPlayLabel();
  }

  function scheduleNext() {
    playTimer = window.setTimeout(function () {
      playTimer = 0;
      if (!playing) {
        return;
      }
      if (stage >= 4) {
        stopPlay();
        return;
      }
      stage++;
      render();
      scheduleNext();
    }, 1650);
  }

  function startPlay() {
    stopPlay();
    playing = true;
    introPlayed = true;
    setPlayLabel();
    if (stage >= 4) {
      stage = 1;
      render({ fromEmpty: true });
    }
    scheduleNext();
  }

  stageButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      stopPlay();
      introPlayed = true;
      stage = Number(btn.getAttribute("data-stage")) || 1;
      render({ fromEmpty: true });
    });
  });

  if (cutaway) {
    cutaway.addEventListener("change", function () {
      scene.setCutZ(cutaway.checked ? 7 : -1);
    });
  }

  if (playBtn) {
    playBtn.addEventListener("click", function () {
      if (playing) {
        stopPlay();
      } else {
        startPlay();
      }
    });
  }

  if ("IntersectionObserver" in window) {
    var introObserver = new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting && !introPlayed) {
        introPlayed = true;
        introObserver.disconnect();
        if (stage === 1 && !playing) {
          render({ fromEmpty: true });
        }
      }
    }, { threshold: 0.2 });
    introObserver.observe(canvas);
  }

  render({ static: true });
  setPlayLabel();
})();
