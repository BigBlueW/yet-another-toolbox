// Tools that run an AI model on this computer (speech to text). They need the optional
// components installed from the settings panel (see settings.js); the models themselves run in yatb.py's workers.

const AUDIO = "audio/*,.mp3,.m4a,.wav,.ogg,.opus,.flac,.aac,.wma";

const ASR_MODELS = [
  ["large-v3-turbo", { zh: "large-v3-turbo（快，建議）", en: "large-v3-turbo (fast, recommended)" }],
  ["large-v3", { zh: "large-v3（最準，較慢）", en: "large-v3 (most accurate, slower)" }],
  ["medium", { zh: "medium（較小）", en: "medium (smaller)" }],
  ["small", { zh: "small（最小最快）", en: "small (smallest, fastest)" }],
  ["breeze-asr-25", { zh: "Breeze-ASR-25（台灣華語、中英夾雜）", en: "Breeze-ASR-25 (Taiwanese Mandarin, mixed English)" }],
];
const ASR_LANGS = [["auto", { zh: "自動偵測", en: "Detect" }], ["zh", "中文"], ["en", "English"], ["ja", "日本語"], ["ko", "한국어"],
  ["es", "Español"], ["fr", "Français"], ["de", "Deutsch"], ["ru", "Русский"], ["pt", "Português"], ["it", "Italiano"]];

VIDEO_TOOLS.splice(VIDEO_TOOLS.findIndex(x => x.id === "editor"), 0,
  { id: "asr", needs: ["asr"], icon: "mic", accept: VIDEO + "," + AUDIO, title: { zh: "語音轉文字", en: "Speech to text" }, brief: { zh: "聲音或影片轉成逐字稿和字幕", en: "Audio or video to a transcript and subtitles" },
    desc: { zh: "聽寫聲音或影片，存成文字稿（.txt）和字幕（.srt、.vtt）。", en: "Transcribe audio or video into text (.txt) and subtitles (.srt, .vtt)." } });

const AI = id => VIDEO_TOOLS.find(x => x.id === id);

AI("asr").mount = simpleTool(AI("asr"), {
  accept: VIDEO + "," + AUDIO, multiple: true, needs: ["asr"], stageIcon: "mic", cancellable: true, runLabel: { zh: "開始辨識", en: "Transcribe" },
  defaults: { model: "large-v3-turbo", language: "auto", traditional: true, vad: true, srt: true, txt: true, vtt: false },
  schema: [
    { key: "model", type: "select", dropdown: true, label: { zh: "模型", en: "Model" }, choices: ASR_MODELS },
    { key: "language", type: "select", dropdown: true, label: { zh: "語言", en: "Language" }, choices: ASR_LANGS },
    { key: "traditional", type: "check", label: { zh: "中文用繁體", en: "Traditional Chinese" }, show: o => o.language === "auto" || o.language === "zh" },
    { key: "vad", type: "check", label: { zh: "跳過沒人說話的地方", en: "Skip silence" } },
    { key: "srt", type: "check", label: { zh: "字幕 .srt", en: "Subtitles .srt" } },
    { key: "txt", type: "check", label: { zh: "文字稿 .txt", en: "Transcript .txt" } },
    { key: "vtt", type: "check", label: { zh: "字幕 .vtt", en: "Subtitles .vtt" } },
  ],
  run: (files, o, progress) => serverTool("asr", files, o, progress),
});
