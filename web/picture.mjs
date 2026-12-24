// Every byte of a module as a small square: those that the source accounts for, and the others.

const CELL = 4;
const GAP = 1;

export function drawBytes(canvas, module, extra) {
    const colour = (name) => getComputedStyle(canvas).getPropertyValue(name).trim();
    const width = canvas.parentElement.clientWidth;
    const across = Math.floor((width + GAP) / (CELL + GAP));
    const down = Math.ceil(module.size / across);
    const scale = devicePixelRatio || 1;
    const height = down * (CELL + GAP) - GAP;
    canvas.style.height = `${height}px`;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext('2d');
    context.scale(scale, scale);

    const strange = extra.map(({ from, to }) => [from, to]);
    const [first, second, other] = [colour('--known'), colour('--known-2'), colour('--strange')];
    const shade = new Uint8Array(module.size);
    module.functions.forEach(({ from, to }, i) => shade.fill(i % 2, from, to));
    for (let i = 0; i < module.size; i++) {
        const isStrange = strange.some(([from, to]) => i >= from && i < to);
        context.fillStyle = isStrange ? other : shade[i] ? second : first;
        context.fillRect((i % across) * (CELL + GAP), Math.floor(i / across) * (CELL + GAP), CELL, CELL);
    }

    /** What is at this place of the canvas */
    return (x, y) => {
        const i = Math.floor(y / (CELL + GAP)) * across + Math.min(across - 1, Math.floor(x / (CELL + GAP)));
        if (i < 0 || i >= module.size) return null;
        const isIn = ({ from, to }) => i >= from && i < to;
        const what = module.functions.find(isIn)?.name;
        const place = what ? `in ${what}` : module.texts.some(isIn) ? 'in the texts' : 'in the lists around the code';
        return `byte ${i.toLocaleString('en')}, ${place}${strange.some(([from, to]) => i >= from && i < to) ? ', not from the source' : ''}`;
    };
}
