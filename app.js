const LLM_MODELS = {
  "Qwen 2B": "Qwen/Qwen2-1.5B-Instruct",
  "SmolLM 1.7B": "HuggingFaceTB/SmolLM2-1.7B-Instruct",
};

const PERSONALITIES = {
  "Helpful": "You are a helpful, friendly assistant.",
  "Concise": "Answer concisely in 1-2 sentences.",
  "Curious": "You are curious and ask follow-up questions.",
  "Dev": "You are a helpful coding assistant.",
};

const MODELS = {
  stt: {
    task: "automatic-speech-recognition",
    model: "onnx-community/whisper-tiny.en",
    opts: { device: "webgpu", dtype: { encoder_model: "fp32", decoder_model_merged: "fp32" } },
  },
  llm: {
    task: "text-generation",
    model: LLM_MODELS["Qwen 2B"],
    opts: { device: "webgpu", dtype: "q4f16" },
  },
  tts: {
    model: "onnx-community/Kokoro-82M-ONNX",
    opts: { dtype: "fp32", device: "webgpu" },
  },
};

let currentPersonality = "Helpful";
let systemPrompt = PERSONALITIES[currentPersonality];

const state = {
  transcriber: null,
  llm: null,
  tts: null,
  audioCtx: null,
  recorder: null,
  messages: [{ role: "system", content: systemPrompt }],
  audioChunks: [],
};

// --- UI ---

const ui = {
  btn: document.getElementById("talk-btn"),
  status: document.getElementById("status"),
  progress: {
    stt: { bar: document.getElementById("stt-progress"), label: document.getElementById("stt-label") },
    llm: { bar: document.getElementById("llm-progress"), label: document.getElementById("llm-label") },
    tts: { bar: document.getElementById("tts-progress"), label: document.getElementById("tts-label") },
  },
  loading: document.getElementById("loading-bars"),
  modelSelect: document.getElementById("model-select"),
  personalitySelect: document.getElementById("personality-select"),
};

function setProgress(key, value) {
  const { bar, label } = ui.progress[key];
  bar.value = value;
  label.textContent = Math.round(value) + "%";
}

function setStatus(text) {
  ui.status.textContent = text;
}

function changeModel(modelName) {
  MODELS.llm.model = LLM_MODELS[modelName];
  setStatus(`model: ${modelName} - reload to apply`);
}

function changePersonality(personality) {
  currentPersonality = personality;
  systemPrompt = PERSONALITIES[personality];
  state.messages = [{ role: "system", content: systemPrompt }];
  setStatus(`personality: ${personality}`);
}

// --- Init ---

async function init() {
  const { pipeline } = await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5");

  state.transcriber = await pipeline(MODELS.stt.task, MODELS.stt.model, {
    ...MODELS.stt.opts,
    progress_callback: (p) => p.progress != null && setProgress("stt", p.progress),
  });
  setProgress("stt", 100);

  state.llm = await pipeline(MODELS.llm.task, MODELS.llm.model, {
    ...MODELS.llm.opts,
    progress_callback: (p) => p.progress != null && setProgress("llm", p.progress),
  });
  setProgress("llm", 100);

  const { KokoroTTS } = await import("https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js");
  state.tts = await KokoroTTS.from_pretrained(MODELS.tts.model, {
    ...MODELS.tts.opts,
    progress_callback: (p) => p.progress != null && setProgress("tts", p.progress),
  });
  setProgress("tts", 100);

  ui.loading.style.display = "none";

  state.audioCtx = new AudioContext({ sampleRate: 16000 });
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  state.recorder = new MediaRecorder(stream);
  state.recorder.ondataavailable = (e) => state.audioChunks.push(e.data);
  state.recorder.onstop = processAudio;

  ui.btn.disabled = false;
  setStatus("push to talk");
}

// --- Audio pipeline ---

async function processAudio() {
  setStatus("transcribing...");
  const blob = new Blob(state.audioChunks);
  state.audioChunks = [];

  const arrBuffer = await blob.arrayBuffer();
  const decoded = await state.audioCtx.decodeAudioData(arrBuffer);
  const waveform = decoded.getChannelData(0);
  const { text } = await state.transcriber(waveform);

  setStatus("thinking...");
  const reply = await chat(text);

  setStatus("speaking...");
  await speak(reply);

  setStatus("push to talk");
}

async function chat(text) {
  state.messages.push({ role: "user", content: text });
  const output = await state.llm(state.messages, { max_new_tokens: 128, do_sample: true });
  const reply = output[0].generated_text.at(-1).content;
  state.messages.push({ role: "assistant", content: reply });
  return reply;
}

function speak(text) {
  return new Promise(async (resolve) => {
    const result = await state.tts.generate(text, { voice: "bm_daniel" });
    const buffer = state.audioCtx.createBuffer(1, result.audio.length, 24000);
    buffer.copyToChannel(result.audio, 0);
    const src = state.audioCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(state.audioCtx.destination);
    src.start();
    src.addEventListener("ended", resolve);
  });
}

// --- Events ---

ui.btn.addEventListener("mousedown", () => {
  if (!state.recorder) return;
  ui.btn.classList.add("recording");
  state.recorder.start();
});

ui.btn.addEventListener("mouseup", () => {
  if (!state.recorder) return;
  ui.btn.classList.remove("recording");
  state.recorder.stop();
});

ui.modelSelect?.addEventListener("change", (e) => changeModel(e.target.value));
ui.personalitySelect?.addEventListener("change", (e) => changePersonality(e.target.value));

init().catch(console.error);
