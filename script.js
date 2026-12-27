(() => {
  "use strict";

  const root = document.documentElement;
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const glass = { refraction: 1 };

  $("#year").textContent = new Date().getFullYear();

  /* ---------- Colors the shaders use, per theme ---------- */

  const palettes = {
    light: { base: "#e4eef3", a: "#b3dde2", b: "#bccff3", ink: "#06283a", soft: "#38566a", alert: "#a34700" },
    dark: { base: "#06202f", a: "#0c5a66", b: "#1a3f86", ink: "#eaf5f9", soft: "#a5c1cf", alert: "#ffb65c" },
  };
  const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const palette = () => palettes[root.dataset.theme] || palettes.light;

  /* ---------- Theme ---------- */

  const themeToggle = $(".theme-toggle");
  const labelToggle = () => {
    themeToggle.setAttribute("aria-label", `Switch to ${root.dataset.theme === "dark" ? "light" : "dark"} theme`);
  };
  labelToggle();

  themeToggle.addEventListener("click", () => {
    const apply = () => {
      root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
      try { localStorage.setItem("theme", root.dataset.theme); } catch (e) { /* private mode */ }
      labelToggle();
      drawAll();
    };
    if (!document.startViewTransition || reduceMotion.matches) return apply();

    const box = themeToggle.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    document.startViewTransition(apply).ready.then(() => {
      root.animate(
        { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 650, easing: "cubic-bezier(0.4, 0, 0.2, 1)", pseudoElement: "::view-transition-new(root)" }
      );
    }).catch(() => {});
  });

  /* ---------- Navigation ---------- */

  const nav = $(".nav");
  const navToggle = $(".nav-toggle");
  const droplet = $(".droplet");
  const links = $$(".nav-links a");
  let activeLink = null;

  const setMenu = (open) => {
    nav.classList.toggle("open", open);
    navToggle.setAttribute("aria-expanded", String(open));
  };
  navToggle.addEventListener("click", () => setMenu(!nav.classList.contains("open")));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && nav.classList.contains("open")) { setMenu(false); navToggle.focus(); }
  });
  document.addEventListener("pointerdown", (event) => { if (!nav.contains(event.target)) setMenu(false); });

  const moveDroplet = (link) => {
    droplet.classList.toggle("on", Boolean(link));
    if (!link) return;
    droplet.style.setProperty("--x", `${link.offsetLeft}px`);
    droplet.style.setProperty("--y", `${link.offsetTop}px`);
    droplet.style.setProperty("--w", `${link.offsetWidth}px`);
  };
  links.forEach((link) => {
    link.addEventListener("click", () => setMenu(false));
    link.addEventListener("pointerenter", () => moveDroplet(link));
    link.addEventListener("focus", () => moveDroplet(link));
  });
  $(".nav-links").addEventListener("pointerleave", () => moveDroplet(activeLink));
  $(".nav-links").addEventListener("focusout", () => moveDroplet(activeLink));

  const targets = links.map((link) => $(link.getAttribute("href")));
  const markActive = () => {
    let index = -1;
    targets.forEach((target, i) => { if (target.getBoundingClientRect().top < innerHeight * 0.4) index = i; });
    if (innerHeight + scrollY >= root.scrollHeight - 4) index = targets.length - 1;
    const next = links[index] || null;
    if (next === activeLink) return;
    activeLink?.removeAttribute("aria-current");
    next?.setAttribute("aria-current", "true");
    activeLink = next;
    moveDroplet(next);
  };
  addEventListener("scroll", markActive, { passive: true });
  addEventListener("resize", () => moveDroplet(activeLink));
  document.fonts?.ready.then(() => { markActive(); moveDroplet(activeLink); });

  /* ---------- Glass controls: edge light follows the pointer ---------- */

  const glassElements = $$(".glass");
  if (matchMedia("(pointer: fine)").matches) {
    addEventListener("pointermove", (event) => {
      glassElements.forEach((element) => {
        const box = element.getBoundingClientRect();
        if (box.bottom < -100 || box.top > innerHeight + 100) return;
        element.style.setProperty("--mx", `${event.clientX - box.left}px`);
        element.style.setProperty("--my", `${event.clientY - box.top}px`);
      });
    }, { passive: true });
  }

  /* Real edge refraction for the controls. Only Chromium can run an SVG
     displacement filter on a backdrop; other browsers keep the frosted version. */
  const canRefract = Boolean(navigator.userAgentData?.brands?.some((b) => b.brand === "Chromium"));
  const displacers = [];

  if (canRefract) {
    const NS = "http://www.w3.org/2000/svg";
    const make = (name, attributes, parent) => {
      const node = document.createElementNS(NS, name);
      Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
      parent.append(node);
      return node;
    };
    const svg = make("svg", { width: 0, height: 0, "aria-hidden": "true", style: "position:absolute" }, document.body);

    /* Encode, per pixel, how far the glass edge bends light: red = x, green = y. */
    const edgeMap = (width, height, radius) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      const image = context.createImageData(width, height);
      const depth = Math.min(20, height / 2);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const px = x + 0.5 - width / 2;
          const py = y + 0.5 - height / 2;
          const qx = Math.abs(px) - width / 2 + radius;
          const qy = Math.abs(py) - height / 2 + radius;
          const mx = Math.max(qx, 0);
          const my = Math.max(qy, 0);
          const length = Math.hypot(mx, my);
          const inside = radius - (length + Math.min(Math.max(qx, qy), 0));
          let nx = 0;
          let ny = 0;
          if (length > 0) { nx = (mx / length) * Math.sign(px); ny = (my / length) * Math.sign(py); }
          else if (qx > qy) nx = Math.sign(px);
          else ny = Math.sign(py);
          const bend = (1 - clamp(inside / depth, 0, 1)) ** 2;
          const i = (y * width + x) * 4;
          image.data[i] = 128 - nx * bend * 127;
          image.data[i + 1] = 128 - ny * bend * 127;
          image.data[i + 2] = 128;
          image.data[i + 3] = 255;
        }
      }
      context.putImageData(image, 0, 0);
      return canvas.toDataURL();
    };

    glassElements.forEach((element, index) => {
      const id = `refract-${index}`;
      const filter = make("filter", { id, filterUnits: "userSpaceOnUse", x: 0, y: 0, "color-interpolation-filters": "sRGB" }, svg);
      const map = make("feImage", { x: 0, y: 0, result: "map", preserveAspectRatio: "none" }, filter);
      const displacer = make("feDisplacementMap", { in: "SourceGraphic", in2: "map", scale: 44 * glass.refraction, xChannelSelector: "R", yChannelSelector: "G" }, filter);
      displacers.push(displacer);

      let timer = 0;
      const build = () => {
        const width = Math.round(element.offsetWidth);
        const height = Math.round(element.offsetHeight);
        if (!width || !height) return;
        const radius = Math.min(parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0, height / 2, width / 2);
        [filter, map].forEach((node) => { node.setAttribute("width", width); node.setAttribute("height", height); });
        map.setAttribute("href", edgeMap(width, height, radius));
        element.style.setProperty("--refract", `url(#${id})`);
        element.classList.add("refracts");
      };
      new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(build, 80); }).observe(element);
    });
  }

  /* ---------- WebGL ---------- */

  const VERTEX = "attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }";

  /* The moving water-light behind everything. Shared, so the lens refracts the same scene. */
  const FIELD = `
    precision highp float;
    uniform vec3 uBase, uA, uB;
    uniform float uTime, uScroll;
    uniform vec2 uView;
    vec3 field(vec2 px) {
      vec2 p = px / max(uView.x, uView.y) * 3.2;
      float t = uTime * .13;
      p.y += uScroll * 2.4;
      p += .55 * vec2(sin(p.y * 1.3 + t), cos(p.x * 1.1 - t * .8));
      p += .35 * vec2(sin(p.y * 2.3 - t * 1.2), cos(p.x * 2.1 + t));
      float w1 = .5 + .5 * sin(p.x * 1.4 + p.y * .7 + t * .6);
      float w2 = .5 + .5 * sin(p.y * 1.5 - p.x * .6 - t * .5 + 1.7);
      vec3 c = mix(uBase, uA, smoothstep(.45, 1., w1) * .85);
      return mix(c, uB, smoothstep(.5, 1., w2) * .8);
    }`;

  const FIELD_FRAGMENT = `${FIELD}
    uniform vec2 uRes;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uRes * uView;
      gl_FragColor = vec4(field(px) + (hash(gl_FragCoord.xy) - .5) / 128., 1.);
    }`;

  /* Text texture channels: red = scrambled log, green = readable log, blue = suspicious events. */
  const SCOPE_FRAGMENT = `${FIELD}
    uniform sampler2D uText;
    uniform vec2 uSize, uOrigin, uLens, uHalf, uVel, uTail;
    uniform float uDpr, uWobble, uRefraction, uFrost, uDark, uFadeLeft, uZoom;
    uniform vec3 uInk, uSoft, uAlert;

    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }

    float shape(vec2 p) {
      vec2 q = p - uLens;
      float speed = length(uVel);
      vec2 dir = speed > .001 ? uVel / speed : vec2(1., 0.);
      float stretch = 1. + min(speed * .012, .22);
      vec2 r = vec2(dot(q, dir) / stretch, dot(q, vec2(-dir.y, dir.x)) * stretch);
      q = dir * r.x + vec2(-dir.y, dir.x) * r.y;
      float a = atan(q.y, q.x);
      q *= 1. + uWobble * .045 * sin(a * 3. + uTime * 9.);
      float radius = uHalf.y * .82;
      vec2 b = abs(q) - uHalf + radius;
      float d = length(max(b, 0.)) + min(max(b.x, b.y), 0.) - radius;
      float tail = length(p - uTail) - uHalf.y * .42;
      return smin(d, tail, uHalf.y * .8);
    }

    vec3 text(vec2 p) {
      vec2 uv = p / uSize;
      if (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1.) return vec3(0.);
      return texture2D(uText, uv).rgb;
    }

    void main() {
      vec2 p = vec2(gl_FragCoord.x, uSize.y * uDpr - gl_FragCoord.y) / uDpr;
      float d = shape(p);
      float inside = smoothstep(.6, -.6, d);

      /* Outside the glass: scrambled log, with a slow scan passing over it. */
      float scan = .62 + .38 * sin(p.y * .02 - uTime * .9 + hash(vec2(floor(p.y / 30.), 1.)) * 4.);
      float fade = mix(1., smoothstep(.0, .34, p.x / uSize.x), uFadeLeft)
        * smoothstep(0., .14, p.y / uSize.y) * smoothstep(1., .8, p.y / uSize.y);
      float ink = text(p).r * scan * fade * .62;
      float shadow = exp(-max(shape(p - vec2(0., 14.)), 0.) / 20.) * mix(.16, .42, uDark);
      vec4 outside = vec4(uSoft * ink, ink + shadow * (1. - ink));

      vec4 color = outside;
      if (inside > 0.) {
        vec2 e = vec2(1., 0.);
        vec2 n = vec2(shape(p + e.xy) - shape(p - e.xy), shape(p + e.yx) - shape(p - e.yx));
        n /= max(length(n), .001);
        float rim = 1. - clamp(-d / (uHalf.y * .4), 0., 1.);
        float bend = rim * rim * rim * uHalf.y * .62 * uRefraction;
        vec2 base = uLens + (p - uLens) / uZoom;

        vec3 lit;
        vec3 bg = field(uOrigin + base - n * bend * 3.);
        bg = mix(bg, vec3(1.), mix(.42, .05, uDark));
        for (int i = 0; i < 3; i++) {
          float split = 1. + (float(i) - 1.) * .12;
          vec2 s = base - n * bend * split;
          vec3 tx = text(s);
          if (uFrost > .3) {
            float f = uFrost * .22;
            tx = (tx + text(s + vec2(f, f)) + text(s + vec2(-f, f)) + text(s + vec2(f, -f)) + text(s - vec2(f, f))) / 5.;
          }
          vec3 c = mix(bg, uInk, tx.g * .82);
          c = mix(c, uAlert, tx.b);
          if (i == 0) lit.r = c.r; else if (i == 1) lit.g = c.g; else lit.b = c.b;
        }

        /* Light catches the edge facing up-left, and again, softer, opposite. */
        float facing = dot(n, normalize(vec2(-.55, -.83)));
        float line = smoothstep(-3.2, -.8, d);
        lit += line * (pow(max(facing, 0.), 2.) * .95 + pow(max(-facing, 0.), 3.) * .55 + .1) * mix(.8, .62, uDark);
        lit += rim * rim * max(facing, 0.) * .16;
        lit -= rim * rim * rim * max(-facing, 0.) * mix(.16, .1, uDark);
        color = mix(outside, vec4(clamp(lit, 0., 1.), 1.), inside);
      }
      gl_FragColor = color;
    }`;

  const createProgram = (canvas, fragment, alpha) => {
    const gl = canvas.getContext("webgl", { alpha, antialias: false, premultipliedAlpha: true });
    if (!gl) return null;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(shader)); return null; }
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.bindAttribLocation(program, 0, "p");
    gl.vertexAttribPointer(gl.getAttribLocation(program, "p"), 2, gl.FLOAT, false, 0, 0);
    const locations = {};
    const set = (name, ...values) => {
      const at = (locations[name] ??= gl.getUniformLocation(program, name));
      gl[`uniform${values.length}f`](at, ...values);
    };
    return { gl, set, draw: () => gl.drawArrays(gl.TRIANGLES, 0, 3) };
  };

  let clock = 40;
  const setField = (view) => {
    const colors = palette();
    view.set("uBase", ...toRgb(colors.base));
    view.set("uA", ...toRgb(colors.a));
    view.set("uB", ...toRgb(colors.b));
    view.set("uTime", clock);
    view.set("uScroll", scrollY / Math.max(root.scrollHeight - innerHeight, 1));
    view.set("uView", innerWidth, innerHeight);
  };

  /* Background: drawn at quarter resolution, since it is all soft light. */
  const fieldCanvas = $("#field");
  const fieldView = createProgram(fieldCanvas, FIELD_FRAGMENT, false);
  const sizeField = () => {
    if (!fieldView) return;
    fieldCanvas.width = Math.ceil(innerWidth / 4);
    fieldCanvas.height = Math.ceil(innerHeight / 4);
    fieldView.gl.viewport(0, 0, fieldCanvas.width, fieldCanvas.height);
  };
  const drawField = () => {
    if (!fieldView) return;
    setField(fieldView);
    fieldView.set("uRes", fieldCanvas.width, fieldCanvas.height);
    fieldView.draw();
  };

  /* ---------- The inspection lens ---------- */

  const EVENTS = [
    { text: "41 failed logins, then success", found: "Found: a password guessed after 41 tries.", row: 0.27, column: 0.56 },
    { text: "beacon to 203.0.113.9 every 60s", found: "Found: malware checking in every 60 seconds.", row: 0.5, column: 0.68 },
    { text: "winword.exe ran powershell -enc", found: "Found: a Word document that launched PowerShell.", row: 0.7, column: 0.44 },
  ];
  const ROUTINE = [
    "session opened for user deploy", "dhcp lease renewed 10.0.4.23", "backup job finished in 214s",
    "GET /health 200 3ms", "cron: logrotate completed", "dns query updates.example.com", "tls handshake ok 10.0.4.7",
    "disk usage 61% on /var", "ntp offset 0.4ms", "user maya signed in with mfa", "GET /assets/app.css 304",
    "certificate valid for 71 days", "service nginx reloaded", "firewall: allow 443 inbound", "patch KB50312 installed",
  ];
  const SCRAMBLE = "0123456789abcdef#%&*+=<>/?";

  const scope = $("#scope");
  const scopeCanvas = $("#scope-canvas");
  const handle = $(".lens-handle");
  const message = $("#scope-message");
  const eventButtons = $$(".scope-events button");
  const scopeView = createProgram(scopeCanvas, SCOPE_FRAGMENT, true);
  if (!scopeView) document.body.classList.add("no-scope");

  const lens = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, tailX: 0, tailY: 0, wobble: 0, halfX: 170, halfY: 84 };
  const stage = { width: 0, height: 0, dpr: 1, visible: true };
  const found = new Set();
  let explored = false;
  let dwellOn = -1;
  let dwellStart = 0;

  const seeded = (seed) => () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const buildLog = () => {
    const { gl } = scopeView;
    const ratio = stage.dpr * (stage.width < 700 ? 1.25 : 1);
    const sheet = document.createElement("canvas");
    sheet.width = Math.min(4096, Math.round(stage.width * ratio));
    sheet.height = Math.min(4096, Math.round(stage.height * ratio));
    const context = sheet.getContext("2d");
    context.scale(sheet.width / stage.width, sheet.height / stage.height);
    context.fillStyle = "#000";
    context.fillRect(0, 0, stage.width, stage.height);
    context.globalCompositeOperation = "lighter";
    context.textBaseline = "middle";
    context.font = `${stage.width < 700 ? 13 : 14.5}px "Commit Mono", Consolas, monospace`;

    const random = seeded(20261);
    const cell = context.measureText("0").width;
    const columns = Math.ceil(stage.width / cell);
    const rowHeight = 30;
    const rows = Math.floor(stage.height / rowHeight);
    const eventRows = EVENTS.map((event) => Math.round(event.row * rows));

    for (let row = 0; row < rows; row++) {
      const y = (row + 0.5) * rowHeight;
      let line = "";
      while (line.length < columns) line += ROUTINE[Math.floor(random() * ROUTINE.length)] + "   ";
      const index = eventRows.indexOf(row);
      let start = -1;
      if (index >= 0) {
        const event = EVENTS[index];
        start = clamp(Math.round(columns * event.column - event.text.length / 2), 1, Math.max(1, columns - event.text.length - 1));
        line = `${line.slice(0, start - 1)} ${event.text} ${line.slice(start + event.text.length + 1)}`;
        event.x = (start + event.text.length / 2) * cell;
        event.y = y;
      }
      line = line.slice(0, columns);
      const scrambled = [...line].map((c) => (c === " " ? " " : SCRAMBLE[Math.floor(random() * SCRAMBLE.length)])).join("");
      context.fillStyle = "#f00";
      context.fillText(scrambled, 0, y);
      context.fillStyle = "#0f0";
      if (index < 0) context.fillText(line, 0, y);
      else {
        const end = start + EVENTS[index].text.length;
        context.fillText(line.slice(0, start), 0, y);
        context.fillText(line.slice(end), end * cell, y);
        context.fillStyle = "#00f";
        context.fillText(EVENTS[index].text, start * cell, y);
      }
    }

    gl.bindTexture(gl.TEXTURE_2D, buildLog.texture ??= gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, sheet);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  };

  const aim = (x, y) => {
    lens.tx = clamp(x, lens.halfX * 0.8, stage.width - lens.halfX * 0.8);
    lens.ty = clamp(y, lens.halfY + 12, stage.height - lens.halfY - 12);
  };

  const sizeScope = () => {
    if (!scopeView) return;
    const width = scope.clientWidth;
    const height = scope.clientHeight;
    if (!width || !height) return;
    const first = !stage.width;
    const keep = first ? [0.6, 0.38] : [lens.tx / stage.width, lens.ty / stage.height];
    stage.width = width;
    stage.height = height;
    stage.dpr = Math.min(devicePixelRatio || 1, 2);
    scopeCanvas.width = Math.round(width * stage.dpr);
    scopeCanvas.height = Math.round(height * stage.dpr);
    scopeView.gl.viewport(0, 0, scopeCanvas.width, scopeCanvas.height);
    const small = width < 700;
    lens.halfX = small ? Math.min(166, width * 0.44) : 204;
    lens.halfY = small ? 68 : 88;
    lens.zoom = small ? 1.12 : 1.25;
    handle.style.width = `${lens.halfX * 2}px`;
    handle.style.height = `${lens.halfY * 2}px`;
    handle.style.borderRadius = `${lens.halfY * 0.82}px`;
    aim(keep[0] * width, keep[1] * height);
    lens.x = lens.tailX = lens.tx;
    lens.y = lens.tailY = lens.ty;
    buildLog();
  };

  const drawScope = () => {
    if (!scopeView || !stage.width) return;
    const box = scope.getBoundingClientRect();
    const colors = palette();
    setField(scopeView);
    const { set } = scopeView;
    set("uSize", stage.width, stage.height);
    set("uOrigin", box.left, box.top);
    set("uLens", lens.x, lens.y);
    set("uHalf", lens.halfX, lens.halfY);
    set("uVel", lens.vx, lens.vy);
    set("uTail", lens.tailX, lens.tailY);
    set("uDpr", stage.dpr);
    set("uZoom", lens.zoom);
    set("uWobble", lens.wobble);
    set("uRefraction", glass.refraction);
    set("uFrost", Math.max(0, (glass.frost ?? 3) - 3));
    set("uDark", root.dataset.theme === "dark" ? 1 : 0);
    set("uFadeLeft", innerWidth > 960 ? 1 : 0);
    set("uInk", ...toRgb(colors.ink));
    set("uSoft", ...toRgb(colors.soft));
    set("uAlert", ...toRgb(colors.alert));
    scopeView.draw();
    handle.style.transform = `translate(${lens.x - lens.halfX}px, ${lens.y - lens.halfY}px)`;
  };

  const checkEvents = (now) => {
    const index = EVENTS.findIndex((event) =>
      Math.abs(event.x - lens.x) < lens.halfX * 0.4 && Math.abs(event.y - lens.y) < lens.halfY * 0.5);
    if (index !== dwellOn) { dwellOn = index; dwellStart = now; }
    if (index < 0 || !explored || found.has(index) || now - dwellStart < 280) return;
    found.add(index);
    eventButtons[index].classList.add("found");
    lens.wobble = reduceMotion.matches ? 0 : 1;
    message.textContent = found.size === EVENTS.length
      ? `${EVENTS[index].found} That's all 3.`
      : `${EVENTS[index].found} ${EVENTS.length - found.size} to go.`;
  };

  const stepLens = (dt, now) => {
    if (reduceMotion.matches) {
      lens.x = lens.tailX = lens.tx;
      lens.y = lens.tailY = lens.ty;
      lens.vx = lens.vy = lens.wobble = 0;
      return;
    }
    if (!explored) {
      aim(stage.width * (0.58 + 0.16 * Math.sin(now / 3100)), stage.height * (0.42 + 0.14 * Math.sin(now / 2300)));
    }
    const f = dt * 60;
    lens.vx = (lens.vx + (lens.tx - lens.x) * 0.055 * f) * 0.74 ** f;
    lens.vy = (lens.vy + (lens.ty - lens.y) * 0.055 * f) * 0.74 ** f;
    lens.x += lens.vx * f;
    lens.y += lens.vy * f;
    const follow = 1 - 0.86 ** f;
    lens.tailX += (lens.x - lens.tailX) * follow;
    lens.tailY += (lens.y - lens.tailY) * follow;
    lens.wobble *= 0.965 ** f;
  };

  if (scopeView) {
    const local = (event) => {
      const box = scope.getBoundingClientRect();
      return [event.clientX - box.left, event.clientY - box.top];
    };
    let grab = null;

    scope.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse" || event.target.closest(".scope-bar")) return;
      explored = true;
      aim(...local(event));
      requestDraw();
    });
    handle.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse") return;
      explored = true;
      const [x, y] = local(event);
      grab = [lens.x - x, lens.y - y];
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener("pointermove", (event) => {
      if (!grab) return;
      const [x, y] = local(event);
      aim(x + grab[0], y + grab[1]);
      requestDraw();
    });
    ["pointerup", "pointercancel"].forEach((name) => handle.addEventListener(name, () => { grab = null; }));
    handle.addEventListener("keydown", (event) => {
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (!step) return;
      event.preventDefault();
      explored = true;
      aim(lens.tx + step[0] * 44, lens.ty + step[1] * 30);
      requestDraw();
    });
    eventButtons.forEach((button, index) => button.addEventListener("click", () => {
      explored = true;
      aim(EVENTS[index].x, EVENTS[index].y);
      if (found.has(index)) message.textContent = EVENTS[index].found;
      requestDraw();
    }));
    new IntersectionObserver(([entry]) => { stage.visible = entry.isIntersecting; }).observe(scope);
  }

  /* ---------- Frame loop ---------- */

  function drawAll() { drawField(); if (stage.visible) drawScope(); }

  /* With reduced motion nothing loops; frames are drawn only in response to input. */
  function requestDraw() {
    if (!reduceMotion.matches) return;
    requestAnimationFrame((now) => {
      stepLens(0, now);
      drawAll();
      if (scopeView) { checkEvents(now); setTimeout(() => checkEvents(performance.now()), 320); }
    });
  }

  let last = performance.now();
  let tick = 0;
  const loop = (now) => {
    if (reduceMotion.matches) return;
    const dt = Math.min((now - last) / 1000, 0.04);
    last = now;
    clock += dt;
    if (tick++ % 2 === 0) drawField();
    if (scopeView && stage.visible) { stepLens(dt, now); checkEvents(now); drawScope(); }
    requestAnimationFrame(loop);
  };
  const start = () => { last = performance.now(); reduceMotion.matches ? requestDraw() : requestAnimationFrame(loop); };
  reduceMotion.addEventListener("change", start);

  const resize = () => { sizeField(); sizeScope(); drawAll(); };
  resize();
  addEventListener("resize", () => { cancelAnimationFrame(resize.id); resize.id = requestAnimationFrame(resize); });
  addEventListener("scroll", requestDraw, { passive: true });
  document.fonts?.load('15px "Commit Mono"').then(() => { if (scopeView) { buildLog(); drawAll(); } });
  start();

  /* ---------- Project demos ---------- */

  const terminalLines = $$("#terminal code");
  const terminalText = terminalLines.map((line) => line.textContent);
  let run = 0;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const playTerminal = async () => {
    const id = ++run;
    terminalLines.forEach((line, i) => {
      line.classList.remove("typing");
      line.classList.add("waiting");
      line.textContent = terminalText[i];
    });
    for (const [i, line] of terminalLines.entries()) {
      line.classList.remove("waiting");
      if (i === 0) {
        line.classList.add("typing");
        for (let c = 0; c <= terminalText[0].length; c++) {
          line.textContent = terminalText[0].slice(0, c);
          await wait(38);
          if (id !== run) return;
        }
        line.classList.remove("typing");
      }
      await wait(420);
      if (id !== run) return;
    }
  };
  $("#run-terminal").addEventListener("click", () => { if (!reduceMotion.matches) playTerminal(); });

  const findings = $("#findings");
  const originalOrder = [...findings.children];
  const sortButton = $("#sort-findings");
  sortButton.addEventListener("click", () => {
    const sorted = findings.dataset.sorted === "true";
    const order = sorted ? originalOrder : [...originalOrder].sort((a, b) => a.dataset.rank - b.dataset.rank);
    const before = new Map(originalOrder.map((item) => [item, item.getBoundingClientRect().top]));
    findings.append(...order);
    findings.dataset.sorted = String(!sorted);
    sortButton.textContent = sorted ? "Sort by severity" : "Restore order found";
    if (reduceMotion.matches) return;
    order.forEach((item, i) => {
      const shift = before.get(item) - item.getBoundingClientRect().top;
      item.animate(
        { transform: [`translateY(${shift}px)`, "none"] },
        { duration: 520, delay: i * 35, easing: "cubic-bezier(0.3, 1.25, 0.5, 1)", fill: "backwards" }
      );
    });
  });

  const refractionInput = $("#tune-refraction");
  const frostInput = $("#tune-frost");
  const tune = () => {
    glass.refraction = refractionInput.value / 100;
    glass.frost = Number(frostInput.value);
    root.style.setProperty("--frost", `${glass.frost}px`);
    displacers.forEach((node) => node.setAttribute("scale", 44 * glass.refraction));
    requestDraw();
  };
  [refractionInput, frostInput].forEach((input) => input.addEventListener("input", tune));
  $("#tune-reset").addEventListener("click", () => {
    refractionInput.value = 100;
    frostInput.value = 3;
    tune();
  });
  tune();

  /* ---------- Copy email ---------- */

  const copyButton = $("#copy-email");
  copyButton.addEventListener("click", async () => {
    const { email } = copyButton.dataset;
    try {
      await navigator.clipboard.writeText(email);
      copyButton.textContent = "Email address copied";
    } catch (e) {
      copyButton.textContent = email;
    }
    setTimeout(() => { copyButton.textContent = "Copy email address"; }, 2400);
  });
})();
