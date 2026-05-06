(() => {
  const video = document.getElementById("video");
  const canvas = document.getElementById("canvas");
  const ctx = canvas.getContext("2d");
  const hudTl = document.getElementById("hud-tl");
  const hudTr = document.getElementById("hud-tr");
  const stateMessage = document.getElementById("state-message");
  const chipLeft = document.getElementById("chip-left");
  const chipRight = document.getElementById("chip-right");
  const embedBtn = document.getElementById("embed-btn");
  const embedPanel = document.getElementById("embed-panel");
  const embedCode = document.getElementById("embed-code");
  const copyEmbed = document.getElementById("copy-embed");
  const initBtn = document.getElementById("init-btn");
  const gate = document.getElementById("gate");
  const gateStatus = document.getElementById("gate-status");

  const State = {
    IDLE: "IDLE",
    SUMMON: "SUMMON",
    STICK: "STICK",
    BLAST: "BLAST",
    BUTTERFLY: "BUTTERFLY",
  };

  const STATE_MESSAGES = {
    IDLE: "RAISE BOTH INDEX FINGERS TO SUMMON",
    SUMMON: "SPREAD HANDS TO RESIZE  ·  RIGHT PALM TO ATTACH",
    STICK: "GLOBE ATTACHED  ·  BOTH FISTS TO BLAST",
    BLAST: "◈  D E T O N A T I N G  ◈",
    BUTTERFLY: "◈  M E T A M O R P H O S I S  ◈",
  };

  const CHAR_SET = " .,:;!|+oxO0#@";
  const PARTICLE_CHARS = [
    "*",
    "+",
    "#",
    "@",
    "!",
    "%",
    "$",
    "=",
    "X",
    "~",
    "·",
    ":",
    ";",
  ];
  const BUTTERFLY_FRAMES = [
    [
      "  ,---.         ,---.  ",
      " /  o  \\       /  o  \\ ",
      "|  (*)  |     |  (*)  |",
      "|  ~+~  |     |  ~+~  |",
      " \\  -  /       \\  -  / ",
      "  `---`  \\ * /  `---`  ",
      "          \\|/           ",
      "         (( ))          ",
      "          \\|/           ",
      "           |            ",
      "          / \\           ",
    ],
    [
      "    ,---.     ,---.    ",
      "   /  o  \\   /  o  \\  ",
      "  |  (*)  | |  (*)  | ",
      "  |  ~+~  X |  ~+~  | ",
      "   \\  -  / X \\  -  /  ",
      "    `---`  X  `---`   ",
      "           * X         ",
      "          (( ))        ",
      "           \\|/         ",
      "            |          ",
      "           / \\         ",
    ],
  ];

  let cw = 0;
  let ch = 0;
  let dpr = window.devicePixelRatio || 1;

  let hands = null;
  let processing = false;
  let mlTimer = null;
  let started = false;

  let handState = { left: null, right: null, count: 0 };

  let state = State.IDLE;
  let stateFrames = 0;

  let globePos = { x: 0, y: 0 };
  let globeRadius = 80;
  let rotA = 0;
  let rotB = 0;

  let particles = [];
  let butterflyAlpha = 0;
  let bfw = 0;

  let fps = 0;
  let lastTime = performance.now();

  function resize() {
    cw = window.innerWidth;
    ch = window.innerHeight;
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(cw * dpr);
    canvas.height = Math.floor(ch * dpr);
    canvas.style.width = `${cw}px`;
    canvas.style.height = `${ch}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    globePos.x = cw / 2;
    globePos.y = ch / 2;
  }

  function dist3(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = (a.z || 0) - (b.z || 0);
    return Math.hypot(dx, dy, dz);
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function toScreen(lm) {
    return {
      x: (1 - lm.x) * cw,
      y: lm.y * ch,
    };
  }

  function classifyGesture(landmarks) {
    const wrist = landmarks[0];
    const fingerPairs = [
      [8, 5],
      [12, 9],
      [16, 13],
      [20, 17],
    ];

    const extended = fingerPairs.map(([tip, mcp]) => {
      const tipDist = dist3(landmarks[tip], wrist);
      const mcpDist = dist3(landmarks[mcp], wrist);
      return tipDist > mcpDist * 1.45;
    });

    const [indexExt, middleExt, ringExt, pinkyExt] = extended;
    const extendedCount = extended.filter(Boolean).length;

    if (indexExt && !middleExt && !ringExt && !pinkyExt) {
      return "POINT";
    }
    if (extendedCount === 4) {
      return "PALM";
    }
    if (extendedCount === 0) {
      return "FIST";
    }
    return "OTHER";
  }

  function parseResults(results) {
    const next = { left: null, right: null, count: 0 };
    if (!results.multiHandLandmarks || !results.multiHandedness) {
      return next;
    }

    for (let i = 0; i < results.multiHandLandmarks.length; i += 1) {
      const label = results.multiHandedness[i].label;
      const landmarks = results.multiHandLandmarks[i];
      const gesture = classifyGesture(landmarks);
      const entry = { label, landmarks, gesture };

      if (label === "Left") {
        next.left = entry;
      } else if (label === "Right") {
        next.right = entry;
      }
    }

    next.count = (next.left ? 1 : 0) + (next.right ? 1 : 0);
    return next;
  }

  function enterState(next) {
    if (state === next) {
      return;
    }
    state = next;
    stateFrames = 0;

    if (state === State.BLAST) {
      spawnParticles({ x: globePos.x, y: globePos.y });
    }

    if (state === State.BUTTERFLY) {
      butterflyAlpha = 0;
      bfw = 0;
    }

    if (state === State.IDLE) {
      butterflyAlpha = 0;
    }
  }

  function updateState(leftGesture, rightGesture) {
    switch (state) {
      case State.IDLE:
        if (leftGesture === "POINT" && rightGesture === "POINT") {
          enterState(State.SUMMON);
        }
        break;
      case State.SUMMON:
        if (leftGesture === "FIST" && rightGesture === "FIST") {
          enterState(State.BLAST);
        } else if (rightGesture === "PALM" && leftGesture === "POINT") {
          enterState(State.STICK);
        } else if (!(leftGesture === "POINT" && rightGesture === "POINT")) {
          enterState(State.IDLE);
        }
        break;
      case State.STICK:
        if (leftGesture === "FIST" && rightGesture === "FIST") {
          enterState(State.BLAST);
        } else if (rightGesture === "PALM" && leftGesture === "POINT") {
          enterState(State.STICK);
        } else if (leftGesture === "POINT" && rightGesture === "POINT") {
          enterState(State.SUMMON);
        } else {
          enterState(State.IDLE);
        }
        break;
      case State.BLAST:
        if (stateFrames > 38) {
          enterState(State.BUTTERFLY);
        }
        break;
      case State.BUTTERFLY:
        if (stateFrames > 210) {
          enterState(State.IDLE);
        }
        break;
      default:
        enterState(State.IDLE);
    }

    stateFrames += 1;
  }

  function drawCursor(pos, label, time) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.007);
    const alpha = 0.35 + pulse * 0.45;
    const gap = 4;
    const len = 14;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = "#ffffff";
    ctx.fillStyle = "#ffffff";
    ctx.lineWidth = 0.5;
    ctx.shadowColor = "#ffffff";
    ctx.shadowBlur = 8;

    ctx.beginPath();
    ctx.moveTo(pos.x - len, pos.y);
    ctx.lineTo(pos.x - gap, pos.y);
    ctx.moveTo(pos.x + gap, pos.y);
    ctx.lineTo(pos.x + len, pos.y);
    ctx.moveTo(pos.x, pos.y - len);
    ctx.lineTo(pos.x, pos.y - gap);
    ctx.moveTo(pos.x, pos.y + gap);
    ctx.lineTo(pos.x, pos.y + len);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 8, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 8;
    ctx.font = "10px 'Courier New', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(label, pos.x, pos.y + 16);
    ctx.restore();
  }

  function drawDashedRing(pos, radius, time) {
    ctx.save();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1;
    ctx.shadowColor = "#ffffff";
    ctx.shadowBlur = 10;
    ctx.setLineDash([4, 4]);
    ctx.lineDashOffset = -time * 0.02;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawRope(a, b, time) {
    ctx.save();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1;
    ctx.shadowColor = "#ffffff";
    ctx.shadowBlur = 10;
    ctx.setLineDash([6, 6]);
    ctx.lineDashOffset = -time * 0.04;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.restore();
  }

  function renderGlobe(cx, cy, radius, time) {
    const charHeight = Math.max(5.5, radius / 11.5);
    const charWidth = charHeight * 0.53;
    const cols = Math.max(2, Math.floor((radius * 1.9) / charWidth));
    const rows = Math.max(2, Math.floor((radius * 1.05) / charHeight));
    const zbuf = new Array(rows * cols).fill(-Infinity);
    const grid = new Array(rows * cols).fill(" ");

    rotA += 0.008;
    rotB += 0.014;

    const sinA = Math.sin(rotA);
    const cosA = Math.cos(rotA);
    const sinB = Math.sin(rotB);
    const cosB = Math.cos(rotB);
    const light = { x: 0.25, y: -0.5, z: 0.83 };

    for (let theta = -Math.PI / 2; theta <= Math.PI / 2; theta += 0.055) {
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      for (let phi = 0; phi < Math.PI * 2; phi += 0.028) {
        const cosP = Math.cos(phi);
        const sinP = Math.sin(phi);

        let x = cosT * cosP;
        let y = sinT;
        let z = cosT * sinP;

        const x1 = x * cosB + z * sinB;
        const z1 = -x * sinB + z * cosB;
        const y1 = y * cosA - z1 * sinA;
        const z2 = y * sinA + z1 * cosA;

        const ooz = 1 / (z2 / 4.5 + 1.4);
        const xi = Math.round(
          cols / 2 + (radius * 0.88 * x1 * ooz) / charWidth,
        );
        const yi = Math.round(
          rows / 2 + (radius * 0.88 * y1 * ooz) / charHeight,
        );

        if (xi < 0 || xi >= cols || yi < 0 || yi >= rows) {
          continue;
        }

        const idx = xi + yi * cols;
        if (ooz > zbuf[idx]) {
          zbuf[idx] = ooz;
          const lum = x1 * light.x + y1 * light.y + z2 * light.z;
          const charIndex = clamp(
            Math.floor((lum + 1) * 0.5 * (CHAR_SET.length - 1)),
            0,
            CHAR_SET.length - 1,
          );
          grid[idx] = CHAR_SET[charIndex];
        }
      }
    }

    const startX = cx - (cols * charWidth) / 2;
    const startY = cy - (rows * charHeight) / 2;

    ctx.save();
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = "#ffffff";
    ctx.shadowBlur = 5 + Math.sin(time * 0.0033) * 16;
    ctx.font = `${charHeight}px 'Courier New', monospace`;
    ctx.textBaseline = "top";
    ctx.textAlign = "left";

    for (let row = 0; row < rows; row += 1) {
      const rowText = grid.slice(row * cols, (row + 1) * cols).join("");
      ctx.fillText(rowText, startX, startY + row * charHeight);
    }

    ctx.restore();
  }

  function spawnParticles(origin) {
    particles = [];
    for (let i = 0; i < 100; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 3 + Math.random() * 13;
      const size = 8 + Math.random() * 16;
      const life = 40 + Math.random() * 60;
      const decay = 0.5 + Math.random() * 0.8;
      particles.push({
        x: origin.x,
        y: origin.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size,
        life,
        decay,
        maxLife: life,
        char: PARTICLE_CHARS[Math.floor(Math.random() * PARTICLE_CHARS.length)],
      });
    }
  }

  function updateParticles() {
    const next = [];
    for (const p of particles) {
      p.vx *= 0.95;
      p.vy = p.vy * 0.95 + 0.2;
      p.x += p.vx;
      p.y += p.vy;
      p.life -= p.decay;
      if (p.life > 0) {
        next.push(p);
      }
    }
    particles = next;
  }

  function drawParticles(time) {
    for (const p of particles) {
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = "#ffffff";
      ctx.shadowBlur = 10 + Math.sin(time * 0.004) * 8;
      ctx.font = `${p.size}px 'Courier New', monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(p.char, p.x, p.y);
      ctx.restore();
    }
  }

  function drawButterfly(time) {
    butterflyAlpha = clamp(butterflyAlpha + 0.022, 0, 1);
    bfw += 0.033;
    const frameIndex = Math.floor(bfw) % 2;
    const lines = BUTTERFLY_FRAMES[frameIndex];
    const lineHeight = 16;
    const totalHeight = lines.length * lineHeight;
    const startY = ch / 2 - totalHeight / 2;

    ctx.save();
    ctx.globalAlpha = butterflyAlpha;
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = "#ffffff";
    ctx.shadowBlur = 12 + Math.sin(time * 0.006) * 22;
    ctx.font = "16px 'Courier New', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";

    for (let i = 0; i < lines.length; i += 1) {
      ctx.fillText(lines[i], cw / 2, startY + i * lineHeight);
    }

    ctx.restore();
  }

  function updateHud(leftGesture, rightGesture) {
    const statusLabel = handState.count > 0 ? "TRACKING" : "SCANNING";
    hudTl.textContent = `◈ ${statusLabel}  ·  FPS ${Math.round(fps)}`;
    hudTr.textContent = `HAND ASCII HUD  ·  HANDS ${handState.count}`;
    stateMessage.textContent = STATE_MESSAGES[state] || STATE_MESSAGES.IDLE;

    chipLeft.textContent = `L: ${leftGesture}`;
    chipRight.textContent = `R: ${rightGesture}`;
    chipLeft.classList.toggle("active", !!handState.left);
    chipRight.classList.toggle("active", !!handState.right);
  }

  function onResults(results) {
    handState = parseResults(results);
    processing = false;
  }

  async function startCamera() {
    if (started) {
      return;
    }
    started = true;
    gateStatus.textContent = "LOADING MEDIAPIPE...";

    if (!window.Hands) {
      gateStatus.textContent = "MEDIAPIPE FAILED TO LOAD";
      started = false;
      return;
    }

    hands = new Hands({
      locateFile: (file) =>
        `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
    });
    hands.setOptions({
      maxNumHands: 2,
      modelComplexity: 1,
      minDetectionConfidence: 0.7,
      minTrackingConfidence: 0.55,
    });
    hands.onResults(onResults);

    try {
      gateStatus.textContent = "REQUESTING CAMERA...";
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 1280, height: 720, facingMode: "user" },
        audio: false,
      });
      video.srcObject = stream;
      await video.play();
      gateStatus.textContent = "CALIBRATING...";

      mlTimer = setInterval(() => {
        if (!hands || processing || video.readyState < 2) {
          return;
        }
        processing = true;
        hands.send({ image: video }).catch(() => {
          processing = false;
        });
      }, 34);

      gate.classList.add("hidden");
      requestAnimationFrame(animate);
    } catch (err) {
      gateStatus.textContent = "CAMERA ACCESS DENIED";
      started = false;
    }
  }

  function animate(now) {
    requestAnimationFrame(animate);

    const delta = now - lastTime;
    lastTime = now;
    if (delta > 0) {
      const instant = 1000 / delta;
      fps = fps === 0 ? instant : fps * 0.9 + instant * 0.1;
    }

    ctx.clearRect(0, 0, cw, ch);

    const left = handState.left;
    const right = handState.right;
    const leftGesture = left ? left.gesture : "NONE";
    const rightGesture = right ? right.gesture : "NONE";

    updateState(leftGesture, rightGesture);

    const leftIndex = left ? toScreen(left.landmarks[8]) : null;
    const rightIndex = right ? toScreen(right.landmarks[8]) : null;

    if (state === State.SUMMON && leftIndex && rightIndex) {
      const mid = {
        x: (leftIndex.x + rightIndex.x) / 2,
        y: (leftIndex.y + rightIndex.y) / 2,
      };
      globePos.x = lerp(globePos.x, mid.x, 0.12);
      globePos.y = lerp(globePos.y, mid.y, 0.12);
      globeRadius = clamp(
        Math.hypot(leftIndex.x - rightIndex.x, leftIndex.y - rightIndex.y) *
          0.36,
        32,
        235,
      );

      drawRope(leftIndex, rightIndex, now);
      drawDashedRing(leftIndex, 14, now);
      drawDashedRing(rightIndex, 14, now);
    }

    if (state === State.STICK && leftIndex) {
      globePos.x = lerp(globePos.x, leftIndex.x, 0.2);
      globePos.y = lerp(globePos.y, leftIndex.y, 0.2);
    }

    if (state === State.SUMMON || state === State.STICK) {
      renderGlobe(globePos.x, globePos.y, globeRadius, now);
    }

    updateParticles();
    if (particles.length > 0) {
      drawParticles(now);
    }

    if (state === State.BUTTERFLY) {
      drawButterfly(now);
    }

    if (left) {
      const tips = [4, 8, 12, 16, 20];
      for (const idx of tips) {
        drawCursor(toScreen(left.landmarks[idx]), leftGesture, now);
      }
    }

    if (right) {
      const tips = [4, 8, 12, 16, 20];
      for (const idx of tips) {
        drawCursor(toScreen(right.landmarks[idx]), rightGesture, now);
      }
    }

    updateHud(leftGesture, rightGesture);
  }

  embedBtn.addEventListener("click", () => {
    embedPanel.classList.toggle("open");
  });

  function updateEmbedCode() {
    const url = window.location.protocol.startsWith("http")
      ? window.location.href
      : "https://YOUR_DOMAIN/index.html";
    embedCode.value = `<iframe src="${url}" width="100%" height="100%" style="border:0;" allow="camera"></iframe>`;
  }

  copyEmbed.addEventListener("click", async () => {
    updateEmbedCode();
    try {
      await navigator.clipboard.writeText(embedCode.value);
      copyEmbed.textContent = "COPIED";
      setTimeout(() => {
        copyEmbed.textContent = "COPY EMBED CODE";
      }, 900);
    } catch (err) {
      copyEmbed.textContent = "CLIPBOARD BLOCKED";
      setTimeout(() => {
        copyEmbed.textContent = "COPY EMBED CODE";
      }, 900);
    }
  });

  initBtn.addEventListener("click", startCamera);

  resize();
  window.addEventListener("resize", resize);
  updateEmbedCode();
  updateHud("NONE", "NONE");
})();
