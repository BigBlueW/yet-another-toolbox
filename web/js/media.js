// Image and video tools; they run on the local server (ffmpeg, ImageMagick).

const VIDEO = "video/*,.mkv,.mov,.avi,.webm,.flv,.m4v,.ts";

const MEDIA_TOOLS = [
  { id: "imgconvert", needs: ["ffmpeg"], icon: "image", group: { zh: "圖片", en: "Images" }, title: { zh: "圖片轉檔・縮小", en: "Convert & resize" },
    desc: { zh: "一次處理很多張：轉成 JPG、PNG 或 WebP，縮小、壓縮。iPhone 的 HEIC 也可以。", en: "Many at once: convert to JPG, PNG or WebP, shrink and compress. iPhone HEIC works too." } },
  { id: "gifimages", needs: ["ffmpeg"], icon: "gif", title: { zh: "多張圖片轉 GIF", en: "Images to GIF" },
    desc: { zh: "拖拉決定順序，做成動畫。尺寸不同的圖片會置中補白。", en: "Drag to set the order and make an animation. Images of other sizes are centred on white." } },
  { id: "gifvideo", needs: ["ffmpeg"], icon: "film", group: { zh: "影片", en: "Video" }, title: { zh: "影片轉 GIF", en: "Video to GIF" }, desc: { zh: "把影片的一段做成 GIF。", en: "Turn part of a video into a GIF." } },
  { id: "vcompress", needs: ["ffmpeg"], icon: "compress", title: { zh: "影片壓縮", en: "Compress video" }, desc: { zh: "把影片變小，例如上傳有大小限制的時候。", en: "Make a video smaller, e.g. for an upload limit." } },
  { id: "vaudio", needs: ["ffmpeg"], icon: "music", title: { zh: "影片轉音訊", en: "Video to audio" }, desc: { zh: "只留下聲音。", en: "Keep only the sound." } },
  { id: "vspeed", needs: ["ffmpeg"], icon: "gauge", title: { zh: "加速・慢動作", en: "Speed" }, desc: { zh: "改變播放速度，聲音的音高不變。", en: "Change the speed; the pitch of the sound stays the same." } },
];

const M = id => MEDIA_TOOLS.find(x => x.id === id);

M("imgconvert").mount = simpleTool(M("imgconvert"), {
  accept: IMG, multiple: true, needs: ["ffmpeg"], stageIcon: "image", runLabel: { zh: "轉檔", en: "Convert" },
  defaults: { format: "jpg", maxWidth: 1920, maxHeight: 0, quality: 85 },
  schema: [
    { key: "format", type: "select", label: { zh: "轉成", en: "Format" }, choices: [["jpg", "JPG"], ["png", "PNG"], ["webp", "WebP"]] },
    { key: "maxWidth", type: "number", label: { zh: "最大寬度", en: "Max width" }, min: 0, unit: "px", hint: { zh: "0 = 不限；小圖不會放大", en: "0 = no limit; small images are not enlarged" } },
    { key: "maxHeight", type: "number", label: { zh: "最大高度", en: "Max height" }, min: 0, unit: "px" },
    { key: "quality", type: "number", label: { zh: "品質", en: "Quality" }, min: 1, max: 100 },
  ],
  run: (files, o, progress) => serverTool("img.convert", files, o, progress),
});

M("gifimages").mount = simpleTool(M("gifimages"), {
  accept: IMG, multiple: true, ordered: true, needs: ["ffmpeg"], stageIcon: "gif", runLabel: { zh: "做動畫", en: "Animate" },
  defaults: { seconds: 0.5, width: 480, loop: true, format: "gif" },
  schema: [
    { key: "seconds", type: "number", label: { zh: "每張幾秒", en: "Seconds each" }, min: 0.02, step: 0.1, unit: "s" },
    { key: "width", type: "number", label: { zh: "寬度", en: "Width" }, min: 0, unit: "px", hint: { zh: "0 = 跟第一張一樣", en: "0 = same as the first image" } },
    { key: "loop", type: "check", label: { zh: "重複播放", en: "Loop" } },
    { key: "format", type: "select", label: { zh: "輸出", en: "Output" }, choices: [["gif", "GIF"], ["mp4", { zh: "MP4（小很多）", en: "MP4 (much smaller)" }]] },
  ],
  run: (files, o, progress) => serverTool("gif.images", files, o, progress),
});

M("gifvideo").mount = simpleTool(M("gifvideo"), {
  accept: VIDEO, multiple: false, needs: ["ffmpeg"], stageIcon: "film", runLabel: { zh: "做 GIF", en: "Make GIF" },
  defaults: { start: "0:00", duration: 5, fps: 12, width: 480 },
  schema: [
    { key: "start", type: "text", label: { zh: "從哪裡開始", en: "Start at" }, hint: { zh: "秒數或 分:秒，例如 1:23.5", en: "Seconds or m:ss, e.g. 1:23.5" } },
    { key: "duration", type: "number", label: { zh: "長度", en: "Length" }, min: 0.1, max: 600, step: 0.5, unit: "s" },
    { key: "fps", type: "number", label: { zh: "每秒幾格", en: "Frames / s" }, min: 1, max: 50 },
    { key: "width", type: "number", label: { zh: "寬度", en: "Width" }, min: 16, unit: "px" },
  ],
  run: (files, o, progress) => serverTool("gif.video", files, { ...o, start: parseTime(o.start) || 0 }, progress),
});

M("vcompress").mount = simpleTool(M("vcompress"), {
  accept: VIDEO, multiple: true, needs: ["ffmpeg"], stageIcon: "compress", runLabel: { zh: "壓縮", en: "Compress" },
  defaults: { mode: "size", targetMB: 25, crf: 26, height: "0" },
  schema: [
    { key: "mode", type: "select", label: { zh: "方式", en: "Mode" }, choices: [["size", { zh: "指定大小", en: "Target size" }], ["quality", { zh: "指定品質", en: "Quality" }]] },
    { key: "targetMB", type: "number", label: { zh: "目標大小", en: "Target" }, min: 1, unit: "MB", show: o => o.mode === "size" },
    { key: "crf", type: "number", label: { zh: "品質（CRF）", en: "Quality (CRF)" }, min: 15, max: 40, show: o => o.mode === "quality", hint: { zh: "越小越清楚。23 清楚、28 普通", en: "Lower is sharper. 23 sharp, 28 fair" } },
    { key: "height", type: "select", label: { zh: "最高解析度", en: "Max resolution" }, choices: [["0", { zh: "不變", en: "Keep" }], ["1080", "1080p"], ["720", "720p"], ["480", "480p"]] },
  ],
  run: (files, o, progress) => serverTool("video.compress", files, { ...o, targetMB: o.mode === "size" ? o.targetMB : 0 }, progress),
});

M("vaudio").mount = simpleTool(M("vaudio"), {
  accept: VIDEO + ",audio/*", multiple: true, needs: ["ffmpeg"], stageIcon: "music", runLabel: { zh: "轉音訊", en: "Extract" },
  defaults: { format: "mp3" },
  schema: [{ key: "format", type: "select", label: { zh: "格式", en: "Format" }, choices: [["mp3", "MP3"], ["m4a", "M4A"], ["wav", "WAV"]] }],
  run: (files, o, progress) => serverTool("video.audio", files, o, progress),
});

M("vspeed").mount = simpleTool(M("vspeed"), {
  accept: VIDEO, multiple: true, needs: ["ffmpeg"], stageIcon: "gauge", runLabel: { zh: "改速度", en: "Apply" },
  defaults: { speed: 2 },
  schema: [{ key: "speed", type: "number", label: { zh: "倍速", en: "Speed" }, min: 0.1, max: 16, step: 0.25, unit: "×" }],
  run: (files, o, progress) => serverTool("video.speed", files, o, progress),
});
