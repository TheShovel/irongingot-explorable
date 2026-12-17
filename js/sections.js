(function () {
  "use strict";
  var IG = window.IG;
  var stack = IG.$("#sectionStack");
  if (!stack) {
    return;
  }

  var bytesOut = IG.$("#sectionBytes");
  var savedOut = IG.$("#sectionSaved");
  var fill = IG.$("#sectionMeterFill");
  var presetsBox = IG.$("#sectionPresets");
  var resetBtn = IG.$("#sectionReset");
  var DENSE = 20 * 8192;
  var rows = [];
  var state = [];
  var currentPreset = "rolling";
  var displayBytes = 0;
  var meterRaf = 0;

  var PRESETS = {
    rolling: {
      mixed: [1, 2, 3, 4, 5],
      base: function (i) {
        return i <= 5 ? "stone" : "air";
      }
    },
    flat: {
      mixed: [4],
      base: function (i) {
        return i <= 4 ? "stone" : "air";
      }
    },
    void: {
      mixed: [],
      base: function () {
        return "air";
      }
    }
  };

  function buildState(name) {
    var preset = PRESETS[name] || PRESETS.rolling;
    var next = [];
    for (var i = 0; i < 20; i++) {
      next.push({
        base: preset.base(i),
        mixed: preset.mixed.indexOf(i) !== -1
      });
    }
    return next;
  }

  function formatBytes(bytes) {
    if (bytes < 1024) {
      return Math.round(bytes) + " B";
    }
    return (bytes / 1024).toFixed(1) + " KiB";
  }

  function refreshRow(i) {
    var row = rows[i];
    var sec = state[i];
    var yLabel = row.querySelector(".section-y");
    var value = row.querySelector(".section-value");
    var yText = "y " + (i * 16) + " to " + (i * 16 + 15);
    yLabel.textContent = yText;
    if (sec.mixed) {
      row.className = "section-row is-mixed";
      value.textContent = "8 KiB";
      row.setAttribute("aria-label", "Section " + yText + ", mixed, allocates 8 KiB. Click to collapse.");
    } else if (sec.base === "stone") {
      row.className = "section-row is-uniform is-uniform-stone";
      value.textContent = "2 B";
      row.setAttribute("aria-label", "Section " + yText + ", uniform stone, 2 bytes. Click to expand.");
    } else {
      row.className = "section-row is-uniform is-uniform-air";
      value.textContent = "2 B";
      row.setAttribute("aria-label", "Section " + yText + ", uniform air, 2 bytes. Click to expand.");
    }
    row.setAttribute("aria-pressed", sec.mixed ? "true" : "false");
  }

  function setMeter(bytes) {
    var mixed = 0;
    for (var i = 0; i < 20; i++) {
      if (state[i].mixed) {
        mixed++;
      }
    }
    bytesOut.textContent = formatBytes(bytes);
    if (mixed === 0) {
      savedOut.textContent = "All 20 sections collapsed. 40 bytes of section values in total.";
    } else {
      var saved = Math.round((1 - bytes / DENSE) * 100);
      savedOut.textContent = "Saves " + saved + "% of the block payload vs. dense.";
    }
    fill.style.width = ((bytes / DENSE) * 100).toFixed(2) + "%";
  }

  function updateMeter(animate) {
    var bytes = 0;
    for (var i = 0; i < 20; i++) {
      bytes += state[i].mixed ? 8192 : 2;
    }
    if (meterRaf) {
      window.cancelAnimationFrame(meterRaf);
      meterRaf = 0;
    }
    if (!animate || IG.reducedMotion()) {
      displayBytes = bytes;
      setMeter(bytes);
      return;
    }
    var from = displayBytes;
    var start = performance.now();
    function step(now) {
      meterRaf = 0;
      var t = IG.clamp((now - start) / 320, 0, 1);
      var eased = 1 - Math.pow(1 - t, 3);
      displayBytes = IG.lerp(from, bytes, eased);
      setMeter(displayBytes);
      if (t < 1) {
        meterRaf = window.requestAnimationFrame(step);
      } else {
        displayBytes = bytes;
        setMeter(bytes);
      }
    }
    meterRaf = window.requestAnimationFrame(step);
  }

  function buildRows() {
    for (var i = 19; i >= 0; i--) {
      (function (index) {
        var row = document.createElement("button");
        row.type = "button";
        row.className = "section-row";
        row.innerHTML =
          '<span class="section-y"></span>' +
          '<span class="section-bar" aria-hidden="true"><i></i></span>' +
          '<span class="section-value"></span>';
        row.addEventListener("click", function () {
          state[index].mixed = !state[index].mixed;
          refreshRow(index);
          updateMeter(true);
        });
        rows[index] = row;
        stack.appendChild(row);
      })(i);
    }
  }

  function applyPreset(name) {
    currentPreset = PRESETS[name] ? name : "rolling";
    state = buildState(currentPreset);
    for (var i = 0; i < 20; i++) {
      refreshRow(i);
    }
    updateMeter(true);
    var btns = IG.$$("#sectionPresets button");
    var target = null;
    btns.forEach(function (btn) {
      if (btn.getAttribute("data-preset") === currentPreset) {
        target = btn;
      }
    });
    if (target) {
      IG.activate(btns, target);
    }
  }

  buildRows();
  applyPreset(currentPreset);

  if (presetsBox) {
    presetsBox.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-preset]");
      if (!btn) return;
      applyPreset(btn.getAttribute("data-preset"));
    });
  }

  resetBtn.addEventListener("click", function () {
    applyPreset(currentPreset);
  });
})();
