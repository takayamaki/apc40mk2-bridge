import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";

interface MidiEvent {
  direction: "in" | "out";
  bytes: number[];
  timestamp_us: number;
}

interface BridgeInfo {
  state: string;
  input_port: string;
  output_port: string;
  input_ports: string[];
  output_ports: string[];
}

const app = document.getElementById("app")!;
app.innerHTML = `
  <style>
    :root { color-scheme: light dark; font-family: system-ui, sans-serif; font-size: 14px; }
    body { margin: 0; }
    #app { display: flex; flex-direction: column; gap: 12px; padding: 12px; height: 100vh; box-sizing: border-box; }
    section { display: flex; flex-direction: column; gap: 6px; }
    h2 { font-size: 12px; margin: 0; opacity: 0.7; text-transform: uppercase; letter-spacing: 0.05em; }
    .row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .row label { width: 56px; }
    .row select { flex: 1; min-width: 0; }
    button, select { font: inherit; padding: 4px 10px; }
    #status { font-weight: bold; }
    #status[data-state="Running"] { color: #2e9e44; }
    #status[data-state="Reconnecting"] { color: #d08a00; }
    #error { color: #d03030; min-height: 1.2em; }
    #monitor { flex: 1; min-height: 0; }
    #log { flex: 1; min-height: 80px; overflow-y: auto; font-family: monospace; font-size: 12px; line-height: 1.4;
           border: 1px solid #8884; padding: 4px; }
    .spacer { flex: 1; }
  </style>

  <section>
    <div class="row">
      <span>Status:</span><span id="status">…</span>
      <span class="spacer"></span>
      <button id="start">Start Bridge</button>
      <button id="stop">Stop Bridge</button>
    </div>
    <div id="error"></div>
  </section>

  <section>
    <h2>Ports</h2>
    <div class="row"><label for="input">Input</label><select id="input"></select></div>
    <div class="row"><label for="output">Output</label><select id="output"></select></div>
    <div class="row"><button id="refresh">Refresh Ports</button></div>
  </section>

  <section>
    <h2>Send Mode SysEx</h2>
    <div class="row">
      <button data-mode="2">Mode 2: Alt Ableton</button>
      <button data-mode="1">Mode 1: Ableton</button>
      <button data-mode="0">Mode 0: Generic</button>
    </div>
  </section>

  <section id="monitor">
    <h2>Debug Monitor</h2>
    <div class="row">
      <label style="width:auto"><input type="checkbox" id="monitor-on" /> Show MIDI messages</label>
      <button id="clear">Clear</button>
      <button id="stream-test">Test: midiStreamOut</button>
    </div>
    <div id="log"></div>
  </section>

  <div class="row">
    <span class="spacer"></span>
    <button id="quit">Quit</button>
  </div>
`;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const statusEl = $<HTMLSpanElement>("status");
const errorEl = $<HTMLDivElement>("error");
const startBtn = $<HTMLButtonElement>("start");
const stopBtn = $<HTMLButtonElement>("stop");
const inputSel = $<HTMLSelectElement>("input");
const outputSel = $<HTMLSelectElement>("output");
const logEl = $<HTMLDivElement>("log");
const monitorOn = $<HTMLInputElement>("monitor-on");

// Bridge events say "Reconnecting...", get_bridge_info says "Reconnecting".
function setState(raw: string) {
  const state = raw.replace(/\.+$/, "");
  statusEl.textContent = state;
  statusEl.dataset.state = state;
  const stopped = state === "Stopped";
  startBtn.disabled = !stopped;
  stopBtn.disabled = stopped;
}

function fillPorts(select: HTMLSelectElement, ports: string[], current: string) {
  select.replaceChildren();
  const names = ports.includes(current) ? ports : [current, ...ports];
  for (const name of names) {
    const opt = document.createElement("option");
    opt.value = name;
    opt.textContent = ports.includes(name) ? name : `${name} (not found)`;
    select.append(opt);
  }
  select.value = current;
}

async function refresh() {
  const info = await invoke<BridgeInfo>("get_bridge_info");
  setState(info.state);
  fillPorts(inputSel, info.input_ports, info.input_port);
  fillPorts(outputSel, info.output_ports, info.output_port);
}

async function run(action: () => Promise<unknown>) {
  errorEl.textContent = "";
  try {
    await action();
  } catch (e) {
    errorEl.textContent = String(e);
  }
}

startBtn.onclick = () => run(() => invoke("start_bridge"));
stopBtn.onclick = () => run(() => invoke("stop_bridge"));
$<HTMLButtonElement>("refresh").onclick = () => run(refresh);
inputSel.onchange = () => run(() => invoke("set_input_port", { name: inputSel.value }));
outputSel.onchange = () => run(() => invoke("set_output_port", { name: outputSel.value }));
for (const btn of document.querySelectorAll<HTMLButtonElement>("button[data-mode]")) {
  btn.onclick = () => run(() => invoke("send_mode", { mode: Number(btn.dataset.mode) }));
}
$<HTMLButtonElement>("stream-test").onclick = () => run(() => invoke("run_stream_test"));
$<HTMLButtonElement>("clear").onclick = () => logEl.replaceChildren();
$<HTMLButtonElement>("quit").onclick = () => run(() => invoke("quit_app"));

function formatBytes(bytes: number[]): string {
  return bytes
    .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
    .join(" ");
}

function formatTimestamp(us: number): string {
  return `${(us / 1_000_000).toFixed(3)}s`;
}

function appendLog(msg: string) {
  const line = document.createElement("div");
  line.textContent = msg;
  logEl.prepend(line);
  if (logEl.children.length > 500) {
    logEl.removeChild(logEl.lastChild!);
  }
}

listen<MidiEvent>("midi-event", (event) => {
  if (!monitorOn.checked) return;
  const { direction, bytes, timestamp_us } = event.payload;
  const arrow = direction === "in" ? "<<" : ">>";
  appendLog(`[${formatTimestamp(timestamp_us)}] ${arrow} ${formatBytes(bytes)}`);
});

listen<string>("bridge-status", (event) => setState(event.payload));

listen<string[]>("stream-test-log", (event) => {
  for (const line of event.payload) {
    appendLog(`[stream-test] ${line}`);
  }
});

// Port lists can change while the window is hidden in the tray.
window.addEventListener("focus", () => void refresh());

void run(refresh);
