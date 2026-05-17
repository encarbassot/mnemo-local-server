const VOICES = [
  'af_heart', 'af_bella', 'af_nicole', 'af_sarah', 'af_sky',
  'af_alloy', 'af_aoede', 'af_jessica', 'af_kore', 'af_nova', 'af_river',
  'am_adam', 'am_michael', 'am_echo', 'am_eric', 'am_fenrir', 'am_liam', 'am_onyx', 'am_puck', 'am_santa',
  'bf_emma', 'bf_isabella', 'bf_alice', 'bf_lily',
  'bm_george', 'bm_lewis', 'bm_daniel', 'bm_fable',
];
const LLM_MODELS = {
  'Qwen 2B': 'qwen-2b',
  'SmolLM 1.7B': 'smollm-1.7b',
};
const PERSONALITIES = {
  'helpful': 'helpful assistant',
  'concise': 'concise, 1-2 sentences',
  'curious': 'curious, ask follow-ups',
  'dev': 'coding assistant',
};
const BAR_WIDTH = 20;
const PREVIEW_PHRASE = 'Hello, my name is Betty.';
const SERVER = 'http://localhost:3131';
const SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

// --- localStorage helpers ---

const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  },
};

// --- state ---

const state = {
  recorder: null,
  audioChunks: [],
  audioCtx: null,
  transcriber: null,
  tts: null,
  modes: [],
  mode: store.get('betty_mode', 'relax'),
  model: store.get('betty_model', 'Qwen 2B'),
  personality: store.get('betty_personality', 'helpful'),
  voicePerMode: store.get('betty_voice_per_mode', { driver: 'bm_lewis', relax: 'af_sarah' }),
  voiceIndex: 0,
  currentSrc: null,
  currentPlayCtx: null,
  messages: [],
};

state.voiceIndex = VOICES.indexOf(state.voicePerMode[state.mode] ?? 'af_sarah');
if (state.voiceIndex === -1) state.voiceIndex = 0;

// --- ui ---

const ui = {
  log(text) {
    const line = document.createElement('div');
    line.textContent = '> ' + text;
    document.getElementById('console').appendChild(line);
    document.getElementById('console').scrollTop = 999999;
  },
  setStatus(text) {
    document.getElementById('status').textContent = '> ' + text;
  },
  setBusy(busy) {
    document.getElementById('text-input').disabled = busy;
  },
  setProgress(barId, pctId, value, label) {
    const filled = Math.round((value / 100) * BAR_WIDTH);
    document.getElementById(barId).textContent = '█'.repeat(filled) + '░'.repeat(BAR_WIDTH - filled);
    document.getElementById(pctId).textContent = label
      ? label.padStart(12)
      : String(Math.round(value)).padStart(3) + '%';
  },
  hideLoading() {
    document.getElementById('loading').style.display = 'none';
  },
  renderVoiceModal() {
    const list = document.getElementById('voice-list');
    list.innerHTML = '';
    VOICES.forEach((v, i) => {
      const el = document.createElement('div');
      el.className = 'voice-item' + (i === state.voiceIndex ? ' active' : '');
      el.textContent = (i === state.voiceIndex ? '> ' : '  ') + v;
      list.appendChild(el);
    });
  },
  renderModeModal() {
    const list = document.getElementById('mode-list');
    list.innerHTML = '';
    state.modes.forEach((m) => {
      const el = document.createElement('div');
      el.className = 'mode-item' + (m === state.mode ? ' active' : '');
      el.textContent = (m === state.mode ? '> ' : '  ') + m;
      list.appendChild(el);
    });
    document.getElementById('modal-mode-label').textContent = state.mode;
  },

  spinner: {
    _el: null,
    _stages: [],
    _active: 0,
    _frame: 0,
    _interval: null,

    start(stages) {
      this._stages = stages;
      this._active = 0;
      this._frame = 0;
      this._el = document.createElement('div');
      this._el.className = 'spinner-row';
      document.getElementById('console').appendChild(this._el);
      document.getElementById('console').scrollTop = 999999;
      this._render();
      this._interval = setInterval(() => {
        this._frame = (this._frame + 1) % SPINNER_FRAMES.length;
        this._render();
      }, 80);
    },

    next() {
      this._active++;
      this._frame = 0;
      this._render();
    },

    done() {
      clearInterval(this._interval);
      this._interval = null;
      if (this._el) { this._el.remove(); this._el = null; }
    },

    _render() {
      if (!this._el) return;
      const parts = this._stages.map((label, i) => {
        if (i < this._active)   return `● ${label}`;
        if (i === this._active) return `${SPINNER_FRAMES[this._frame]} ${label}`;
        return `○ ${label}`;
      });
      this._el.textContent = '  ' + parts.join('   ');
    },
  },
};

// --- audio ---

function stopCurrentAudio() {
  if (state.currentSrc) {
    state.currentSrc.onended = null;
    state.currentSrc.stop();
    state.currentSrc = null;
  }
  if (state.currentPlayCtx) {
    state.currentPlayCtx.close();
    state.currentPlayCtx = null;
  }
}

async function speak(text) {
  stopCurrentAudio();
  const voice = VOICES[state.voiceIndex];
  const { audio } = await state.tts.generate(text, { voice });
  const playCtx = new AudioContext();
  const buffer = playCtx.createBuffer(1, audio.length, 24000);
  buffer.copyToChannel(audio, 0);
  const src = playCtx.createBufferSource();
  src.buffer = buffer;
  src.connect(playCtx.destination);
  state.currentSrc = src;
  state.currentPlayCtx = playCtx;
  src.start();
  return new Promise((resolve) => {
    src.addEventListener('ended', () => {
      state.currentSrc = null;
      state.currentPlayCtx = null;
      resolve();
    });
  });
}

// --- chat ---

async function chat(text) {
  state.messages.push({ role: 'user', content: text });
  const res = await fetch(`${SERVER}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: state.messages,
      mode: state.mode,
      model: state.model,
      personality: state.personality,
    }),
  });
  const { reply, error } = await res.json();
  if (error) throw new Error(error);
  state.messages.push({ role: 'assistant', content: reply });
  return reply;
}

// --- pipeline ---

async function respond(text, fromVoice = false) {
  ui.setBusy(true);
  ui.log('you: ' + text);
  ui.spinner.start(fromVoice ? ['stt', 'think', 'tts'] : ['think', 'tts']);
  const reply = await chat(text);
  ui.spinner.next();
  ui.log('betty: ' + reply);
  await speak(reply);
  ui.spinner.done();
  ui.setStatus('hold SPACE to talk · or type');
  ui.setBusy(false);
}

async function onRecordingStop() {
  ui.setBusy(true);
  ui.setStatus('transcribing...');
  ui.spinner.start(['stt', 'think', 'tts']);
  const blob = new Blob(state.audioChunks);
  state.audioChunks = [];
  const arrayBuffer = await blob.arrayBuffer();
  const decoded = await state.audioCtx.decodeAudioData(arrayBuffer);
  const { text } = await state.transcriber(decoded.getChannelData(0));
  ui.spinner.next();
  ui.log('you: ' + text);
  const reply = await chat(text);
  ui.spinner.next();
  ui.log('betty: ' + reply);
  await speak(reply);
  ui.spinner.done();
  ui.setStatus('hold SPACE to talk · or type');
  ui.setBusy(false);
}

// --- init ---

async function init() {
  const { pipeline } = await import(
    'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5'
  );

  state.transcriber = await pipeline(
    'automatic-speech-recognition',
    'onnx-community/whisper-tiny.en',
    {
      device: 'webgpu',
      dtype: { encoder_model: 'fp32', decoder_model_merged: 'fp32' },
      progress_callback: ({ status, progress }) => {
        if (status === 'downloading' && progress != null)
          ui.setProgress('stt-bar', 'stt-pct', progress);
        else if (status === 'loading')
          ui.setProgress('stt-bar', 'stt-pct', 100, 'init...');
      },
    }
  );
  ui.setProgress('stt-bar', 'stt-pct', 100);

  const { KokoroTTS } = await import(
    'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js'
  );
  state.tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-ONNX', {
    dtype: 'fp32',
    device: 'webgpu',
    progress_callback: ({ status, progress }) => {
      if (status === 'downloading' && progress != null)
        ui.setProgress('tts-bar', 'tts-pct', progress);
      else if (status === 'loading')
        ui.setProgress('tts-bar', 'tts-pct', 100, 'init...');
    },
  });
  ui.setProgress('tts-bar', 'tts-pct', 100);
  ui.hideLoading();

  // fetch modes from server
  const modesRes = await fetch(`${SERVER}/modes`).catch(() => null);
  state.modes = modesRes?.ok ? await modesRes.json() : ['driver', 'relax'];

  state.audioCtx = new AudioContext({ sampleRate: 16000 });
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  state.recorder = new MediaRecorder(stream);
  state.recorder.ondataavailable = (e) => state.audioChunks.push(e.data);
  state.recorder.onstop = onRecordingStop;

  document.getElementById('cog').style.display = 'block';
  ui.renderModeModal();
  ui.setStatus('hold SPACE to talk · or type');

  document.getElementById('text-input').addEventListener('keydown', (e) => {
    if (e.code !== 'Enter') return;
    const text = e.target.value.trim();
    if (!text) return;
    e.target.value = '';
    respond(text);
  });

  // Model and personality selectors
  document.getElementById('model-select').value = state.model;
  document.getElementById('personality-select').value = state.personality;

  document.getElementById('model-select').addEventListener('change', (e) => {
    state.model = e.target.value;
    store.set('betty_model', state.model);
    ui.setStatus('model: ' + state.model);
  });

  document.getElementById('personality-select').addEventListener('change', (e) => {
    state.personality = e.target.value;
    store.set('betty_personality', state.personality);
    ui.setStatus('personality: ' + state.personality);
  });
}

// --- modal ---

const modal = document.getElementById('settings-modal');
const backdrop = document.getElementById('modal-backdrop');

document.getElementById('cog').addEventListener('click', () => {
  ui.renderVoiceModal();
  ui.renderModeModal();
  backdrop.style.display = 'block';
  modal.style.display = 'block';
});

backdrop.addEventListener('click', closeModal);

function closeModal() {
  backdrop.style.display = 'none';
  modal.style.display = 'none';
}

// --- keyboard ---

document.addEventListener('keydown', async (e) => {
  if (e.code === 'Escape') { closeModal(); return; }

  const modalOpen = modal.style.display === 'block';

  if (modalOpen && (e.code === 'ArrowUp' || e.code === 'ArrowDown')) {
    e.preventDefault();
    const section = document.activeElement?.closest?.('#mode-section') ? 'mode' : 'voice';

    if (section === 'mode') {
      const idx = state.modes.indexOf(state.mode);
      const next = e.code === 'ArrowUp'
        ? (idx - 1 + state.modes.length) % state.modes.length
        : (idx + 1) % state.modes.length;
      state.mode = state.modes[next];
      store.set('betty_mode', state.mode);
      // restore saved voice for new mode
      state.voiceIndex = VOICES.indexOf(state.voicePerMode[state.mode] ?? 'af_sarah');
      if (state.voiceIndex === -1) state.voiceIndex = 0;
      ui.renderModeModal();
      ui.renderVoiceModal();
    } else {
      state.voiceIndex = e.code === 'ArrowUp'
        ? (state.voiceIndex - 1 + VOICES.length) % VOICES.length
        : (state.voiceIndex + 1) % VOICES.length;
      // persist voice for current mode
      state.voicePerMode[state.mode] = VOICES[state.voiceIndex];
      store.set('betty_voice_per_mode', state.voicePerMode);
      ui.renderVoiceModal();
      if (state.tts) speak(PREVIEW_PHRASE);
    }
    return;
  }

  if (!modalOpen && e.code === 'Space' && e.target.id !== 'text-input'
      && state.recorder && state.recorder.state !== 'recording') {
    e.preventDefault();
    ui.setStatus('recording...');
    state.recorder.start();
  }
});

document.addEventListener('keyup', (e) => {
  if (e.code !== 'Space' || !state.recorder || state.recorder.state !== 'recording') return;
  state.recorder.stop();
});

init();
