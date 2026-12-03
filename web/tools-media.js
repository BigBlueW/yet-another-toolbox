// Image and video tools; all run on the local server (ImageMagick or ffmpeg).

const VIDEO = "video/*,.mkv,.mov,.avi,.webm,.flv,.m4v,.ts";

const MEDIA_TOOLS = [
  { group: "group.image", id: "imgconvert", title: { zh: "圖片轉檔・縮小", en: "Convert & resize images" }, needs: ["ffmpeg"],
    desc: { zh: "一次處理很多張：轉成 JPG／PNG／WebP、縮小尺寸、壓縮。HEIC（iPhone 照片）也可以。超過 3 張會打包成 zip。",
      en: "Many at once: convert to JPG / PNG / WebP, shrink and compress. HEIC (iPhone photos) works too. More than 3 files come as a zip." },
    accept: IMG, multiple: true,
    options: [
      { key: "format", type: "select", label: { zh: "轉成", en: "Format" }, def: "jpg", choices: [["jpg", "JPG"], ["png", "PNG"], ["webp", "WebP"]] },
      { key: "maxWidth", type: "number", label: { zh: "最大寬度", en: "Max width" }, def: 1920, min: 0, unit: "px", hint: { zh: "0 = 不限制；比這個小的圖片不會放大", en: "0 = no limit; smaller images are not enlarged" } },
      { key: "maxHeight", type: "number", label: { zh: "最大高度", en: "Max height" }, def: 0, min: 0, unit: "px" },
      { key: "quality", type: "number", label: { zh: "品質", en: "Quality" }, def: 85, min: 1, max: 100 },
    ],
    run: (files, o, ctx) => serverTool("img.convert", files, o, ctx) },

  { id: "gifimages", title: { zh: "多張圖片轉 GIF", en: "Images to GIF" }, needs: ["ffmpeg"],
    desc: { zh: "把多張圖片照順序做成動畫。尺寸不同的圖片會置中、補白邊。", en: "Make an animation from images, in order. Images of other sizes are centred on white." },
    accept: IMG, multiple: true, ordered: true,
    options: [
      { key: "seconds", type: "number", label: { zh: "每張幾秒", en: "Seconds per image" }, def: 0.5, min: 0.02, step: 0.1 },
      { key: "width", type: "number", label: { zh: "寬度", en: "Width" }, def: 480, min: 0, unit: "px", hint: { zh: "0 = 跟第一張一樣", en: "0 = same as the first image" } },
      { key: "loop", type: "check", label: { zh: "重複播放", en: "Loop" }, def: true },
      { key: "format", type: "select", label: { zh: "輸出", en: "Output" }, def: "gif", choices: [["gif", "GIF"], ["mp4", { zh: "MP4（檔案小很多）", en: "MP4 (much smaller)" }]] },
    ],
    run: (files, o, ctx) => serverTool("gif.images", files, o, ctx) },

  { group: "group.video", id: "gifvideo", title: { zh: "影片轉 GIF", en: "Video to GIF" }, needs: ["ffmpeg"],
    desc: { zh: "把影片的一段做成 GIF。", en: "Turn part of a video into a GIF." },
    accept: VIDEO, multiple: false,
    options: [
      { key: "start", type: "text", label: { zh: "從哪裡開始", en: "Start at" }, def: "0:00", hint: { zh: "秒數或 分:秒，例如 1:23.5", en: "Seconds or m:ss, e.g. 1:23.5" } },
      { key: "duration", type: "number", label: { zh: "長度", en: "Length" }, def: 5, min: 0.1, max: 600, step: 0.5, unit: { zh: "秒", en: "s" } },
      { key: "fps", type: "number", label: { zh: "每秒幾格", en: "Frames per second" }, def: 12, min: 1, max: 50 },
      { key: "width", type: "number", label: { zh: "寬度", en: "Width" }, def: 480, min: 16, unit: "px" },
    ],
    run: (files, o, ctx) => serverTool("gif.video", files, { ...o, start: parseTime(o.start) || 0 }, ctx) },

  { id: "vcompress", title: { zh: "影片壓縮", en: "Compress video" }, needs: ["ffmpeg"],
    desc: { zh: "把影片變小，例如上傳有大小限制的時候。", en: "Make a video smaller, e.g. for an upload size limit." },
    accept: VIDEO, multiple: true,
    options: [
      { key: "mode", type: "select", label: { zh: "方式", en: "Mode" }, def: "size", rerender: true, choices: [
        ["size", { zh: "指定檔案大小", en: "Target file size" }], ["quality", { zh: "指定品質", en: "Target quality" }]] },
      { key: "targetMB", type: "number", label: { zh: "目標大小", en: "Target size" }, def: 25, min: 1, unit: "MB", show: o => o.mode === "size" },
      { key: "crf", type: "number", label: { zh: "品質（CRF）", en: "Quality (CRF)" }, def: 26, min: 15, max: 40, show: o => o.mode === "quality",
        hint: { zh: "數字越小越清楚、檔案越大。23 很清楚，28 普通", en: "Lower = sharper and bigger. 23 is sharp, 28 is fair" } },
      { key: "height", type: "select", label: { zh: "最高解析度", en: "Max resolution" }, def: "0", choices: [["0", { zh: "不變", en: "Keep" }], ["1080", "1080p"], ["720", "720p"], ["480", "480p"]] },
    ],
    run: (files, o, ctx) => serverTool("video.compress", files, { ...o, targetMB: o.mode === "size" ? o.targetMB : 0 }, ctx) },

  { id: "vaudio", title: { zh: "影片轉音訊", en: "Video to audio" }, needs: ["ffmpeg"],
    desc: { zh: "只留下聲音，例如拿去做逐字稿。", en: "Keep only the sound, e.g. for a transcript." },
    accept: VIDEO + ",audio/*", multiple: true,
    options: [{ key: "format", type: "select", label: { zh: "格式", en: "Format" }, def: "mp3", choices: [["mp3", "MP3"], ["m4a", "M4A"], ["wav", "WAV"]] }],
    run: (files, o, ctx) => serverTool("video.audio", files, o, ctx) },

  { id: "vspeed", title: { zh: "影片加速・慢動作", en: "Speed up / slow down" }, needs: ["ffmpeg"],
    desc: { zh: "改變播放速度，聲音音高不變。", en: "Change the playback speed; the pitch of the sound stays the same." },
    accept: VIDEO, multiple: true,
    options: [{ key: "speed", type: "number", label: { zh: "倍速", en: "Speed" }, def: 2, min: 0.1, max: 16, step: 0.25, unit: "×" }],
    run: (files, o, ctx) => serverTool("video.speed", files, o, ctx) },
];
