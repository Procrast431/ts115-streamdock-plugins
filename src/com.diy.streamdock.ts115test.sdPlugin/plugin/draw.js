// Draws key images on a canvas and sends them as PNG data URLs.
// PNG (not SVG) is used because StreamDock only renders a small subset of SVG.

const KEY_SIZE_FALLBACK = 144;

const COLORS = {
    bg: "#14161c",
    panel: "#1f232c",
    accent: "#3ddc97",
    accentDim: "#1d6b4a",
    text: "#f2f4f8",
    muted: "#8a93a6",
    warn: "#ffb547"
};

function keySize(payload) {
    const w = Number(payload && payload.width) || KEY_SIZE_FALLBACK;
    const h = Number(payload && payload.height) || KEY_SIZE_FALLBACK;
    return { w, h };
}

function newCanvas(w, h) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, w, h);
    return { canvas, ctx };
}

// Shrinks the font until the text fits the given width.
function fitText(ctx, text, maxWidth, startPx, weight) {
    let px = startPx;
    do {
        ctx.font = `${weight} ${px}px -apple-system, "Segoe UI", "Malgun Gothic", Arial, sans-serif`;
        if (ctx.measureText(text).width <= maxWidth) break;
        px -= 2;
    } while (px > 8);
    return px;
}

function sendImage(context, canvas) {
    window.socket.send(JSON.stringify({
        event: "setImage",
        context,
        payload: { target: 0, image: canvas.toDataURL("image/png") }
    }));
}

// Counter key: small label on top, big number in the middle, progress bar under it.
function drawCounter(context, payload, count, flash) {
    const { w, h } = keySize(payload);
    const { canvas, ctx } = newCanvas(w, h);
    const s = w / 144;

    ctx.fillStyle = flash ? COLORS.accentDim : COLORS.panel;
    ctx.fillRect(8 * s, 8 * s, w - 16 * s, h - 16 * s);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.muted;
    fitText(ctx, "COUNT", w - 32 * s, 18 * s, 600);
    ctx.fillText("COUNT", w / 2, 30 * s);

    const label = String(count);
    ctx.fillStyle = COLORS.text;
    fitText(ctx, label, w - 28 * s, 60 * s, 700);
    ctx.fillText(label, w / 2, h / 2 + 6 * s);

    // Ten-step bar so you can see each press even at large numbers.
    const steps = 10, gap = 3 * s, barW = w - 36 * s, barY = h - 30 * s;
    const cell = (barW - gap * (steps - 1)) / steps;
    for (let i = 0; i < steps; i++) {
        ctx.fillStyle = i < (count % steps || (count > 0 ? steps : 0)) ? COLORS.accent : "#2c3240";
        ctx.fillRect(18 * s + i * (cell + gap), barY, cell, 8 * s);
    }
    sendImage(context, canvas);
}

// Info key: a heading and up to two value lines.
function drawInfo(context, payload, heading, line1, line2, page, pages) {
    const { w, h } = keySize(payload);
    const { canvas, ctx } = newCanvas(w, h);
    const s = w / 144;

    ctx.fillStyle = COLORS.panel;
    ctx.fillRect(8 * s, 8 * s, w - 16 * s, h - 16 * s);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.accent;
    fitText(ctx, heading, w - 28 * s, 18 * s, 700);
    ctx.fillText(heading, w / 2, 30 * s);

    ctx.fillStyle = COLORS.text;
    const px = fitText(ctx, line1, w - 24 * s, 30 * s, 700);
    const words = line1.split(" ");
    if (px < 18 * s && words.length > 1) {
        // Too long for one line (e.g. a device name): split it in two.
        const half = Math.ceil(words.length / 2);
        const a = words.slice(0, half).join(" "), b = words.slice(half).join(" ");
        const longer = a.length >= b.length ? a : b;
        fitText(ctx, longer, w - 24 * s, 20 * s, 700);
        ctx.fillText(a, w / 2, 56 * s);
        ctx.fillText(b, w / 2, 76 * s);
    } else {
        ctx.fillText(line1, w / 2, line2 ? 64 * s : 74 * s);
    }

    if (line2) {
        ctx.fillStyle = COLORS.muted;
        fitText(ctx, line2, w - 24 * s, 18 * s, 500);
        ctx.fillText(line2, w / 2, 98 * s);
    }

    // Page dots at the bottom.
    const dot = 5 * s, spacing = 14 * s;
    const startX = w / 2 - ((pages - 1) * spacing) / 2;
    for (let i = 0; i < pages; i++) {
        ctx.fillStyle = i === page ? COLORS.accent : "#3a4152";
        ctx.beginPath();
        ctx.arc(startX + i * spacing, h - 22 * s, dot / 1.5, 0, Math.PI * 2);
        ctx.fill();
    }
    sendImage(context, canvas);
}
