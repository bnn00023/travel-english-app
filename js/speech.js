const VOICE_WAIT_MS = 1500;
const CANCEL_SETTLE_MS = 80;
const SPEAK_BASE_TIMEOUT_MS = 4000;
const SPEAK_TIMEOUT_PER_CHAR_MS = 250;

let activeRecognition = null;

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export function ttsSupported() {
  return "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
}

export function recognitionSupported() {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function recorderSupported() {
  return Boolean(navigator.mediaDevices?.getUserMedia) && "MediaRecorder" in window;
}

function englishVoices() {
  return window.speechSynthesis.getVoices().filter(voice => voice.lang.toLowerCase().startsWith("en"));
}

export async function loadVoices() {
  if (!ttsSupported()) return [];
  if (englishVoices().length) return englishVoices();
  await Promise.race([
    new Promise(resolve => window.speechSynthesis.addEventListener("voiceschanged", resolve, { once: true })),
    wait(VOICE_WAIT_MS),
  ]);
  return englishVoices();
}

function pickVoice(voiceURI) {
  const voices = englishVoices();
  return (
    voices.find(voice => voice.voiceURI === voiceURI) ??
    voices.find(voice => voice.lang.replace("_", "-").toLowerCase() === "en-us") ??
    voices[0]
  );
}

export async function speak(text, { rate = 1, voiceURI = "" } = {}) {
  if (!ttsSupported()) return false;
  const synth = window.speechSynthesis;
  if (synth.speaking || synth.pending) {
    synth.cancel();
    await wait(CANCEL_SETTLE_MS);
  }
  return new Promise(resolve => {
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = pickVoice(voiceURI);
    utterance.lang = voice?.lang ?? "en-US";
    if (voice) utterance.voice = voice;
    utterance.rate = rate;
    let settled = false;
    const settle = spoken => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(spoken);
    };
    const timer = setTimeout(() => settle(false), SPEAK_BASE_TIMEOUT_MS + text.length * SPEAK_TIMEOUT_PER_CHAR_MS);
    utterance.onend = () => settle(true);
    utterance.onerror = () => settle(false);
    synth.speak(utterance);
  });
}

export function stopSpeaking() {
  if (ttsSupported()) window.speechSynthesis.cancel();
}

export function listenOnce({ onInterim } = {}) {
  return new Promise((resolve, reject) => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      reject({ code: "unsupported" });
      return;
    }
    stopListening();
    stopSpeaking();
    const recognition = new Recognition();
    recognition.lang = "en-US";
    recognition.interimResults = true;
    recognition.maxAlternatives = 5;
    recognition.continuous = false;
    let finals = [];
    let errorCode = "";
    recognition.onresult = event => {
      const latest = event.results[event.results.length - 1];
      const texts = Array.from(latest, alternative => alternative.transcript.trim()).filter(Boolean);
      if (latest.isFinal) finals = texts;
      else if (onInterim && texts[0]) onInterim(texts[0]);
    };
    recognition.onerror = event => {
      errorCode = event.error;
    };
    recognition.onend = () => {
      if (activeRecognition === recognition) activeRecognition = null;
      if (finals.length) resolve(finals);
      else reject({ code: errorCode || "no-speech" });
    };
    activeRecognition = recognition;
    recognition.start();
  });
}

export function stopListening() {
  if (activeRecognition) activeRecognition.abort();
  activeRecognition = null;
}

export async function startRecording() {
  stopSpeaking();
  stopListening();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const recorder = new MediaRecorder(stream);
  const chunks = [];
  recorder.ondataavailable = event => {
    if (event.data.size) chunks.push(event.data);
  };
  const stopped = new Promise(resolve => {
    recorder.onstop = () => {
      stream.getTracks().forEach(track => track.stop());
      resolve(new Blob(chunks, { type: recorder.mimeType }));
    };
  });
  recorder.start();
  return {
    stop() {
      if (recorder.state !== "inactive") recorder.stop();
      return stopped;
    },
  };
}
