#!/usr/bin/env node
// docs/thumbnail/index.html 을 headless Chrome(DevTools 프로토콜)으로 렌더해 1600x1000 preview PNG 를 만든다.
// 내장 모듈만 사용한다(Node 22+ 의 내장 WebSocket/fetch).
// 사용법: render-preview.mjs --hero <hero_en.png> --light <hero_light.png> --out <preview.png>
// hero 경로는 file URL 로 바꿔 ?hero=&light= 쿼리로 넘기므로 경로에 공백·특수문자가 있어도 된다.
// 환경변수 CHROME_BIN 으로 Chrome 실행 파일을 지정할 수 있다(기본 google-chrome).
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inflateSync } from "node:zlib";

const W = 1600;
const H = 1000;
const here = dirname(fileURLToPath(import.meta.url));
const page = resolve(here, "../../docs/thumbnail/index.html");

// process.exit 은 finally(Chrome·임시 프로필 정리)를 건너뛰므로, 예외를 던지고 최상위에서 종료 코드만 정한다.
function fail(msg) {
  throw new Error(msg);
}

const args = {};
function parseArgs() {
  for (let i = 2; i < process.argv.length; i += 2) {
    const k = process.argv[i];
    if (!["--hero", "--light", "--out"].includes(k) || process.argv[i + 1] === undefined) fail(`잘못된 인자: ${k}`);
    args[k.slice(2)] = resolve(process.argv[i + 1]);
  }
  for (const k of ["hero", "light", "out"]) if (!args[k]) fail(`--${k} 가 필요합니다`);
  for (const k of ["hero", "light"]) if (!existsSync(args[k])) fail(`파일이 없습니다: ${args[k]}`);
}

const CDP_TIMEOUT_MS = 30000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Chrome 의 --screenshot 한 줄 방식은 일부 버전(157)에서 종료하지 않고 멈추므로,
// DevTools 프로토콜로 직접 접속해 로드 완료를 확인한 뒤 캡처한다.
async function capture() {
  const profile = mkdtempSync(join(tmpdir(), "herdr-thumb-chrome-"));
  const chrome = process.env.CHROME_BIN || "google-chrome";
  const url = pathToFileURL(page);
  url.search = new URLSearchParams({
    hero: pathToFileURL(args.hero).href,
    light: pathToFileURL(args.light).href,
  }).toString();

  const flags = [
    "--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files",
    "--force-device-scale-factor=1", `--window-size=${W},${H}`, `--user-data-dir=${profile}`,
    "--no-first-run", "--no-default-browser-check", "--disable-background-networking",
    "--disable-component-update", "--disable-crash-reporter", "--remote-debugging-port=0",
  ];
  // 컨테이너·CI 러너는 사용자 네임스페이스 샌드박스를 못 쓰는 경우가 있다.
  if (process.env.CI) flags.push("--no-sandbox");
  const child = spawn(chrome, [...flags, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (d) => { stderr = (stderr + d).slice(-2000); });
  let spawnError = null;
  child.on("error", (e) => { spawnError = e; });
  let ws = null;
  try {
    // 포트 번호는 DevToolsActivePort 파일(첫 줄)에 기록된다.
    let port = 0;
    for (let i = 0; i < 150 && !port; i++) {
      await sleep(200);
      if (spawnError) fail(`Chrome 을 실행할 수 없습니다: ${spawnError.message}`);
      if (child.exitCode !== null) fail(`Chrome 이 바로 종료되었습니다: ${stderr.slice(-400)}`);
      try {
        port = Number(readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]);
      } catch {
        // 아직 파일이 없음
      }
    }
    if (!port) fail("Chrome DevTools 포트를 얻지 못했습니다");
    const version = await (await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(CDP_TIMEOUT_MS) })).json();
    ws = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((ok, no) => {
      const timer = setTimeout(() => no(new Error("DevTools 연결 시간 초과")), CDP_TIMEOUT_MS);
      ws.onopen = () => { clearTimeout(timer); ok(); };
      ws.onerror = () => { clearTimeout(timer); no(new Error("DevTools 연결 실패")); };
    });
    let seq = 0;
    const pending = new Map();
    // 소켓이 닫히면 대기 중인 요청을 모두 실패시켜 영원히 기다리지 않게 한다.
    ws.onclose = () => {
      for (const p of pending.values()) p.no(new Error("DevTools 연결이 끊어졌습니다"));
      pending.clear();
    };
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      const p = m.id && pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      if (m.error) p.no(new Error(m.error.message));
      else p.ok(m.result);
    };
    const send = (method, params = {}, sessionId) =>
      new Promise((ok, no) => {
        const id = ++seq;
        const timer = setTimeout(() => {
          pending.delete(id);
          no(new Error(`DevTools 요청 시간 초과: ${method}`));
        }, CDP_TIMEOUT_MS);
        pending.set(id, { ok: (v) => { clearTimeout(timer); ok(v); }, no: (e) => { clearTimeout(timer); no(e); } });
        try {
          ws.send(JSON.stringify({ id, method, params, sessionId }));
        } catch (e) {
          pending.delete(id);
          clearTimeout(timer);
          no(e);
        }
      });
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const call = (m, p) => send(m, p, sessionId);
    await call("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    await call("Page.enable");
    await call("Page.navigate", { url: url.href });
    // 페이지 스크립트가 이미지·폰트 로드와 연결선 계산을 마치면 data-ready 를 단다(실패하면 "fail: 사유").
    let ready = "";
    for (let i = 0; i < 150 && !ready; i++) {
      await sleep(200);
      const r = await call("Runtime.evaluate", {
        expression: "document.documentElement.dataset.ready || ''",
        returnByValue: true,
      });
      ready = r.result.value || "";
    }
    if (ready !== "ok") fail(`페이지 준비 실패: ${ready || "시간 초과(data-ready 없음)"}`);
    const shot = await call("Page.captureScreenshot", {
      format: "png",
      fromSurface: true,
      clip: { x: 0, y: 0, width: W, height: H, scale: 1 },
    });
    mkdirSync(dirname(args.out), { recursive: true });
    writeFileSync(args.out, Buffer.from(shot.data, "base64"));
  } finally {
    try { ws?.close(); } catch { /* 이미 닫힘 */ }
    child.kill("SIGKILL");
    await sleep(300);
    rmSync(profile, { recursive: true, force: true });
  }
}
// PNG 필터(0~4)를 복원해 실제 픽셀 행을 돌려준다(demo/check_png.py 의 unfilter 와 같은 방식).
function unfilter(raw, width, height, bpp) {
  const stride = width * bpp;
  const rows = [];
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const off = y * (stride + 1);
    const kind = raw[off];
    const line = Buffer.from(raw.subarray(off + 1, off + 1 + stride));
    if (kind > 4) fail(`알 수 없는 PNG 필터 ${kind} (행 ${y})`);
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      if (kind === 1) line[i] = (line[i] + a) & 255;
      else if (kind === 2) line[i] = (line[i] + b) & 255;
      else if (kind === 3) line[i] = (line[i] + ((a + b) >> 1)) & 255;
      else if (kind === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        line[i] = (line[i] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
    }
    rows.push(line);
    prev = line;
  }
  return rows;
}

// 검증: PNG 크기 1600x1000, 단색이 아님
function verify() {
  const buf = readFileSync(args.out);
  if (buf.subarray(1, 4).toString() !== "PNG") fail("PNG 가 아닙니다");
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  if (w !== W || h !== H) fail(`크기가 ${w}x${h} 입니다(기대 ${W}x${H})`);
  const bpp = { 2: 3, 6: 4 }[buf[25]];
  if (buf[24] !== 8 || !bpp || buf[28] !== 0) fail(`지원하지 않는 PNG 형식(depth=${buf[24]}, type=${buf[25]})`);
  const idat = [];
  for (let p = 8; p < buf.length; ) {
    const len = buf.readUInt32BE(p);
    if (buf.toString("latin1", p + 4, p + 8) === "IDAT") idat.push(buf.subarray(p + 8, p + 8 + len));
    p += 12 + len;
  }
  const rows = unfilter(inflateSync(Buffer.concat(idat)), w, h, bpp);
  const counts = new Map();
  let total = 0;
  for (let y = 0; y < h; y += 2) {
    const row = rows[y];
    for (let x = 0; x < w * bpp; x += bpp * 2) {
      const key = row.readUIntBE(x, 3);
      counts.set(key, (counts.get(key) ?? 0) + 1);
      total++;
    }
  }
  const topShare = Math.max(...counts.values()) / total;
  // demo/check_png.py 와 같은 기준: 색 100개 이상, 최다색 비율 90% 이하.
  if (counts.size < 100 || topShare > 0.9) fail(`거의 단색이거나 색이 너무 적습니다(색상 ${counts.size}개, 최다색 ${topShare.toFixed(2)})`);
  console.log(`[render] OK ${args.out} (${w}x${h}, 색상 ${counts.size}개, 최다색 비율 ${topShare.toFixed(2)})`);
}

try {
  parseArgs();
  await capture();
  verify();
} catch (e) {
  console.error(`[render] ${e.message}`);
  process.exitCode = 1;
}
