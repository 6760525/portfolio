// A small terminal for running the owner's console programs in the browser with Pyodide.
// Page config: window.DEMO = {packages: [...], files: {name: url}, code: 'driver Python'}.
// Output understands the ANSI codes the programs use: colours (30-37, 90-97, 0) and clear screen (2J).
(() => {
  const cfg = window.DEMO;
  const screen = document.getElementById('term-out');
  const form = document.getElementById('term-form');
  const field = document.getElementById('term-in');
  const status = document.getElementById('term-status');
  const restart = document.getElementById('term-restart');
  const COLORS = { 30: '#1f2a2a', 31: '#c0392b', 32: '#1e7d4f', 33: '#9a6b00', 34: '#2b5fa6', 35: '#8e3b8e', 36: '#1f7c84', 37: '#555',
                   90: '#8a9693', 91: '#d0352b', 92: '#21915a', 93: '#b07d00', 94: '#3b6fc0', 95: '#b13fb1', 96: '#1d8e96', 97: '#333' };
  let color = null, pending = '', worker = null, state = null, bytes = null, waiting = false, files = null;
  const SYMBOL = /([←-⯿]|[\u{1f000}-\u{1faff}])/u;  // one symbol per match; split keeps it

  function write(text) {
    pending += text;
    const parts = pending.split(/(\x1b\[[0-9;]*[A-Za-z])/);
    pending = '';
    const last = parts[parts.length - 1];
    if (/\x1b(\[[0-9;]*)?$/.test(last)) { pending = last.slice(last.lastIndexOf('\x1b')); parts[parts.length - 1] = last.slice(0, last.lastIndexOf('\x1b')); }
    for (const p of parts) {
      const m = /^\x1b\[([0-9;]*)([A-Za-z])$/.exec(p);
      if (m) {
        if (m[2] === 'J' && m[1] === '2') screen.textContent = '';
        if (m[2] === 'm') for (const c of (m[1] || '0').split(';').map(Number)) color = c === 0 ? null : (COLORS[c] || color);
        continue;
      }
      if (!p) continue;
      const span = document.createElement('span');
      if (color) span.style.color = color;
      // symbols (arrows, shapes, dingbats, emoji) often come from a fallback font with another width; each one gets a
      // cell exactly one character wide so the programs' grids stay aligned. The text itself is unchanged.
      for (const run of p.split(SYMBOL)) {
        if (!run) continue;
        if (SYMBOL.test(run)) { const g = document.createElement('span'); g.className = 'g'; g.textContent = run; span.appendChild(g); }
        else span.appendChild(document.createTextNode(run));
        SYMBOL.lastIndex = 0;
      }
      screen.appendChild(span);
    }
    screen.scrollTop = screen.scrollHeight;
  }

  function ask(on) {
    waiting = on;
    field.disabled = !on;
    form.classList.toggle('waiting', on);
    if (on) field.focus({ preventScroll: true });
  }

  async function loadFiles() {
    if (files) return files;
    files = {};
    for (const [name, url] of Object.entries(cfg.files)) files[name] = await (await fetch(url)).text();
    return files;
  }

  async function start() {
    screen.textContent = ''; color = null; pending = ''; ask(false);
    status.textContent = 'Loading…';
    const f = await loadFiles();
    if (window.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined') {
      const sab = new SharedArrayBuffer(8 + 8192);
      state = new Int32Array(sab, 0, 2); bytes = new Uint8Array(sab, 8);
      worker = new Worker('py-worker.mjs', { type: 'module' });
      worker.onmessage = (e) => {
        const m = e.data;
        if (m.type === 'out' || m.type === 'err') write(m.text);
        else if (m.type === 'input') ask(true);
        else if (m.type === 'status') status.textContent = m.text;
        else if (m.type === 'done') { status.textContent = 'Finished. Press Restart to run it again.'; ask(false); }
      };
      worker.postMessage({ type: 'run', sab, packages: cfg.packages || [], files: f, code: cfg.code });
    } else {
      // Fallback when the page cannot share memory with a worker: run here and read input with a dialog.
      status.textContent = 'Loading Python… (input opens a dialog in this browser)';
      if (!window.loadPyodide) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/pyodide.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
      const py = await loadPyodide();
      if ((cfg.packages || []).length) await py.loadPackage(cfg.packages, { messageCallback: () => {} });
      const dec = new TextDecoder();
      py.setStdout({ write: (b) => { write(dec.decode(b, { stream: true })); return b.length; } });
      py.setStderr({ write: (b) => { write(dec.decode(b, { stream: true })); return b.length; } });
      py.setStdin({ stdin: () => { const lines = screen.textContent.split('\n'); const v = window.prompt(lines[lines.length - 1] || 'Input'); if (v === null) return null; write(v + '\n'); return v + '\n'; } });
      for (const [name, text] of Object.entries(f)) py.FS.writeFile(name, text);
      status.textContent = 'Running';
      try { await py.runPythonAsync(cfg.code); } catch (e) { write('\n' + String(e.message || e) + '\n'); }
      status.textContent = 'Finished. Reload the page to run it again.';
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!waiting) return;
    const line = field.value;
    field.value = '';
    write(line + '\n');
    const data = new TextEncoder().encode(line).slice(0, bytes.length);
    bytes.set(data);
    state[1] = data.length;
    ask(false);
    Atomics.store(state, 0, 1);
    Atomics.notify(state, 0);
  });
  restart.addEventListener('click', () => { if (worker) worker.terminate(); worker = null; start(); });
  start().catch((e) => { status.textContent = 'Could not start Python: ' + (e.message || e); });
})();
