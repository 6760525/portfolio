// Runs Python (Pyodide) in a module worker so that input() can block until the page sends a line.
// The page shares a SharedArrayBuffer: Int32[0] = state (0 waiting, 1 line ready, 2 end of input), Int32[1] = byte
// length, bytes from offset 8. Needs a cross-origin isolated page (coi-serviceworker.js provides the headers).
// A module worker on purpose: importScripts of a cross-origin script fails once the service worker controls the page,
// an ES module import does not.
import { loadPyodide } from 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/pyodide.mjs';

const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/';

self.onmessage = async (event) => {
  const job = event.data;
  if (job.type !== 'run') return;
  const state = new Int32Array(job.sab, 0, 2);
  const bytes = new Uint8Array(job.sab, 8);
  const out = new TextDecoder();
  const err = new TextDecoder();
  try {
    postMessage({ type: 'status', text: 'Loading Python…' });
    const py = await loadPyodide({ indexURL: PYODIDE });
    if (job.packages.length) {
      postMessage({ type: 'status', text: 'Loading ' + job.packages.join(', ') + '…' });
      await py.loadPackage(job.packages, { messageCallback: () => {} });
    }
    py.setStdout({ write: (b) => { postMessage({ type: 'out', text: out.decode(b, { stream: true }) }); return b.length; } });
    py.setStderr({ write: (b) => { postMessage({ type: 'err', text: err.decode(b, { stream: true }) }); return b.length; } });
    py.setStdin({
      stdin: () => {
        Atomics.store(state, 0, 0);
        postMessage({ type: 'input' });
        Atomics.wait(state, 0, 0);
        if (Atomics.load(state, 0) === 2) return null;
        const n = state[1];
        const copy = new Uint8Array(n);
        copy.set(bytes.subarray(0, n));
        return new TextDecoder().decode(copy) + '\n';
      },
    });
    for (const [name, text] of Object.entries(job.files)) py.FS.writeFile(name, text);
    postMessage({ type: 'status', text: 'Running' });
    await py.runPythonAsync(job.code);
  } catch (e) {
    postMessage({ type: 'err', text: '\n' + String((e && e.message) || e) + '\n' });
  }
  postMessage({ type: 'done' });
};
