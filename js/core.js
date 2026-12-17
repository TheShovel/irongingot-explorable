(function () {
  "use strict";
  document.documentElement.classList.add("js");

  var IG = (window.IG = window.IG || {});
  IG.SEA = 57;
  IG.WORLD_H = 96;
  IG.MIN_H = 24;
  IG.MAX_H = 92;
  IG.ROCK_H = 77;
  IG.SNOW_H = 84;
  IG.TREE_MAX_H = 76;

  IG.$ = function (selector, root) {
    return (root || document).querySelector(selector);
  };

  IG.$$ = function (selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  };

  IG.clamp = function (value, min, max) {
    return Math.max(min, Math.min(max, value));
  };

  IG.lerp = function (a, b, t) {
    return a + (b - a) * t;
  };

  IG.smoothstep = function (t) {
    t = IG.clamp(t, 0, 1);
    return t * t * (3 - 2 * t);
  };

  IG.reducedMotion = function () {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  };

  IG.parseSeed = function (value) {
    var str = String(value == null ? "" : value).trim();
    var n;
    if (/^0x[0-9a-f]+$/i.test(str)) {
      n = parseInt(str.slice(2), 16);
    } else if (/^[0-9]+$/.test(str)) {
      n = Number(str);
    } else {
      n = 0xa103de6c;
    }
    if (!isFinite(n)) {
      n = 0xa103de6c;
    }
    n = Math.floor(Math.abs(n)) >>> 0;
    return n === 0 ? 1 : n;
  };

  IG.seedHex = function (seed) {
    return "0x" + (seed >>> 0).toString(16).toUpperCase().padStart(8, "0");
  };

  IG.randomSeed = function () {
    if (window.crypto && window.crypto.getRandomValues) {
      var buf = new Uint32Array(1);
      window.crypto.getRandomValues(buf);
      return (buf[0] || 1) >>> 0;
    }
    return (Math.floor(Math.random() * 0xffffffff) || 1) >>> 0;
  };

  IG.hash2 = function (x, z, seed) {
    var h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(z | 0, 0x165667b1) ^ (seed | 0)) >>> 0;
    h ^= h >>> 15;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return h >>> 0;
  };

  IG.valueNoise2 = function (x, z, seed) {
    var ix = Math.floor(x);
    var iz = Math.floor(z);
    var fx = x - ix;
    var fz = z - iz;
    var ux = fx * fx * (3 - 2 * fx);
    var uz = fz * fz * (3 - 2 * fz);
    var a = IG.hash2(ix, iz, seed) / 4294967295;
    var b = IG.hash2(ix + 1, iz, seed) / 4294967295;
    var c = IG.hash2(ix, iz + 1, seed) / 4294967295;
    var d = IG.hash2(ix + 1, iz + 1, seed) / 4294967295;
    var top = a + (b - a) * ux;
    var bottom = c + (d - c) * ux;
    return (top + (bottom - top) * uz) * 2 - 1;
  };

  IG.fbm2 = function (x, z, seed, octaves) {
    var count = octaves || 4;
    var amp = 0.5;
    var freq = 1;
    var sum = 0;
    var norm = 0;
    for (var i = 0; i < count; i++) {
      sum += amp * IG.valueNoise2(x * freq, z * freq, (seed ^ Math.imul(i + 1, 0x9e3779b9)) | 0);
      norm += amp;
      amp *= 0.5;
      freq *= 2.03;
    }
    return sum / norm;
  };

  IG.heightAt = function (wx, wz, seed) {
    var cont = IG.fbm2(wx / 120, wz / 120, seed, 4);
    var hills = IG.fbm2(wx / 38 + 17.3, wz / 38 - 9.1, (seed ^ 0x9e3779b9) >>> 0, 3);
    var ridge = Math.abs(IG.fbm2(wx / 180 + 4.7, wz / 180 - 3.2, (seed ^ 0x51ed270b) >>> 0, 2));
    var h = 52 + cont * 18 + hills * 9 + ridge * 18;
    return IG.clamp(h, IG.MIN_H, IG.MAX_H);
  };

  IG.grassKind = function (wx, wz, seed) {
    var moist = IG.fbm2(wx / 130 - 30, wz / 130 + 70, (seed ^ 0xa54ff53a) >>> 0, 3);
    var temp = IG.fbm2(wx / 170 + 40, wz / 170 - 25, (seed ^ 0x3c6ef372) >>> 0, 3);
    if (moist > 0.14) {
      return "grass_lush";
    }
    if (moist < -0.12 || temp > 0.18) {
      return "grass_dry";
    }
    return "grass";
  };

  IG.surfaceKind = function (h, wx, wz, seed) {
    if (h < IG.SEA) {
      return h < IG.SEA - 6 ? "gravel" : "sand";
    }
    if (h <= IG.SEA + 1) {
      return "sand";
    }
    if (h >= IG.SNOW_H) {
      return "snow";
    }
    if (h >= IG.ROCK_H) {
      return "rock";
    }
    return IG.grassKind(wx, wz, seed);
  };

  IG.treeForCell = function (cellX, cellZ, seed, getHeight) {
    var r = IG.hash2(cellX, cellZ, (seed ^ 0x51f15e) >>> 0);
    var lx = 1 + (r % 5);
    var lz = 1 + ((r >>> 8) % 5);
    var wx = cellX * 7 + lx;
    var wz = cellZ * 7 + lz;
    var h = getHeight(wx, wz);
    if (h <= IG.SEA + 1 || h > IG.TREE_MAX_H) {
      return null;
    }
    var forest = IG.fbm2(wx / 65 + 11, wz / 65 - 7, (seed ^ 0x1f0e) >>> 0, 2);
    var chance = Math.min(0.86, 0.15 + Math.max(0, forest) * 0.7);
    if (((r >>> 16) & 0xffff) / 65535 > chance) {
      return null;
    }
    var kind = h > 71 || ((r >>> 28) % 100) < 24 ? 2 : 1;
    return { wx: wx, wz: wz, kind: kind, h: h };
  };

  IG.fnrHash = function (values) {
    var hash = 2166136261;
    for (var i = 0; i < values.length; i++) {
      hash ^= (values[i] | 0) + 1;
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  };

  IG.hex8 = function (n) {
    return "0x" + ((n >>> 0).toString(16).toUpperCase().padStart(8, "0"));
  };

  IG.activate = function (buttons, target) {
    buttons.forEach(function (btn) {
      var on = btn === target;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
  };
})();
