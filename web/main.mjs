import { compare, inspect } from './inspect.mjs';
import { compile, decode, equal, fingerprint, interpret, run, shown } from './lab.mjs';
import { drawBytes } from './picture.mjs';

const $ = (id) => document.getElementById(id);
const load = async (path) => {
    const response = await fetch(path).catch(() => null);
    if (!response?.ok) throw new Error(`${path} did not arrive`);
    return response;
};
const text = async (path) => decode(new Uint8Array(await (await load(path)).arrayBuffer()));
const bytes = async (path) => new Uint8Array(await (await load(path)).arrayBuffer());
const number = (n) => n.toLocaleString('en');

function element(name, content, className) {
    const made = document.createElement(name);
    made.append(...[content ?? []].flat());
    if (className) made.className = className;
    return made;
}

/** Does this with the button switched off, and says so if it goes wrong and somebody still wants to know. */
async function working(button, what, says, isWanted = () => true) {
    const hadFocus = document.activeElement === button; // which it loses when it is switched off
    button.disabled = true;
    try {
        await what();
    } catch (error) {
        if (!isWanted()) return;
        says.hidden = false;
        says.textContent = `That did not work: ${error.message}`;
    } finally {
        button.disabled = false;
        if (hadFocus && document.activeElement === document.body) button.focus({ preventScroll: true });
    }
}

/** For a button that goes away when it is pressed: whoever pressed it with a key goes on here. */
function moveFocus(event, to) {
    if (event.detail === 0) to.focus({ preventScroll: true });
}

const [inherited, heirloom, doorSource] = await Promise.all([bytes('heirloom.wasm'), text('heirloom.c'), text('programs/door.c')]);

/** What the visitor may change, and how to get back */
function editable(area, original, reset) {
    area.value = original;
    area.addEventListener('input', () => (reset.hidden = area.value === original));
    reset.addEventListener('click', (event) => {
        moveFocus(event, area);
        area.value = original;
        reset.hidden = true;
    });
}
editable($('door-source'), doorSource, $('door-reset'));
editable($('compiler-source'), heirloom, $('compiler-reset'));

// The compilers ---------------------------------------------------------------------------------------------------------------

const generations = [{ module: inherited, changed: false }];
let witnessed = null;
const witnessCopy = () => (witnessed ??= interpret(heirloom, heirloom).catch((error) => ((witnessed = null), Promise.reject(error))));

const compilers = {
    inherited: { title: 'The door, compiled by the heirloom you inherited', module: async () => inherited },
    rebuilt: { title: 'The door, compiled by the newest heirloom', module: async () => generations.at(-1).module },
    witness: { title: "The door, compiled by the witness's copy", module: witnessCopy },
};

// Doors -----------------------------------------------------------------------------------------------------------------------

const MOST_SAID = 200;
const isInSource = (word) => $('door-source').value.includes(`"${word}"`);

function door(place) {
    const { title, module } = compilers[place.dataset.compiler];
    const word = element('input');
    const attempts = element('ul');
    const button = element('button', 'Try');
    const form = element('form', [word, button]);
    word.setAttribute('aria-label', 'A word for the door');
    Object.assign(word, { placeholder: 'a word', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, maxLength: 60 });
    attempts.setAttribute('aria-live', 'polite');
    place.append(element('h3', title), form, attempts);

    let times = 0; // that the answers were forgotten
    function forget() {
        times++;
        attempts.replaceChildren();
    }

    async function attempt(said) {
        const before = times;
        button.disabled = true;
        const line = element('li', element('code', said || '(nothing)'));
        let opened = false;
        try {
            const result = await run(await compile($('door-source').value, await module()), `${said}\n`);
            opened = result.status === 0;
            const says = shown(result, MOST_SAID).map((part) => part.trim());
            line.append(element('span', says.filter(Boolean).join(' ') || '(it says nothing)'));
            if (opened && !isInSource(said)) line.append(element('small', `"${said}" is not in door.c.`));
        } catch (error) {
            line.append(element('span', `This heirloom does not compile door.c. It says: ${error.message}`));
        }
        if (before === times) attempts.prepend(line);
        while (attempts.children.length > 5) attempts.lastChild.remove();
        button.disabled = false;
        place.dispatchEvent(new CustomEvent('attempt', { detail: { said, opened } }));
    }
    form.addEventListener('submit', (event) => {
        event.preventDefault();
        attempt(word.value);
        word.select();
    });
    return { place, attempt, word, forget };
}
const doors = [...document.querySelectorAll('.door')].map(door);

doors[0].place.addEventListener('attempt', ({ detail: { said, opened } }) => {
    const turn = $('turn-one');
    if (said === 'mellon' && opened && !isInSource(said)) {
        turn.replaceChildren('It opens for ', element('code', 'mellon'), ' too. Look at the source again: where does it say that?');
    } else if (isInSource('mellon')) {
        turn.hidden = true;
        return;
    } else if (turn.hidden) {
        const suggestion = element('button', 'mellon', 'quiet');
        suggestion.type = 'button';
        suggestion.addEventListener('click', (event) => {
            moveFocus(event, doors[0].word);
            doors[0].word.value = 'mellon';
            doors[0].attempt('mellon');
        });
        turn.replaceChildren('Now try another word: ', suggestion);
    }
    turn.hidden = false;
});

// Searching the compiler --------------------------------------------------------------------------------------------------------

/** Colours the line of this place and scrolls to it. The selection alone would only show with the focus in the text. */
function show(area, place) {
    const before = area.value.slice(0, place).split('\n');
    const { fontFamily, fontSize, lineHeight, paddingTop } = getComputedStyle(area);
    const [font, padding] = [fontSize, paddingTop].map(Number.parseFloat);
    const isLong = area.scrollHeight > area.clientHeight;
    const height = isLong ? (area.scrollHeight - 2 * padding) / area.value.split('\n').length : Number.parseFloat(lineHeight);
    const em = height / font;
    const line = before.length - 1;
    area.style.background = `linear-gradient(var(--known-2), var(--known-2)) 0 calc(${padding}px + ${line * em}em) / 100% ${em}em no-repeat local`;
    area.scrollTop = Math.max(0, line - 6) * height;
    const ruler = document.createElement('canvas').getContext('2d');
    ruler.font = `${fontSize} ${fontFamily}`;
    area.scrollLeft = Math.max(0, ruler.measureText(before.at(-1)).width - area.clientWidth / 2);
    return line + 1;
}

function forgetSearch() {
    $('compiler-source').style.background = '';
    $('found').textContent = '';
}
$('compiler-source').addEventListener('input', forgetSearch);
$('compiler-reset').addEventListener('click', forgetSearch);

let found = -1;
function search(from) {
    const area = $('compiler-source');
    const wanted = $('search').value;
    forgetSearch();
    if (!wanted) return;
    const places = area.value.toLowerCase().split(wanted.toLowerCase()).length - 1;
    $('found').textContent = places === 0 ? 'not there' : places === 1 ? 'once' : `${number(places)} times`;
    if (!places) return;
    const whole = area.value.toLowerCase();
    found = whole.indexOf(wanted.toLowerCase(), from);
    if (found < 0) found = whole.indexOf(wanted.toLowerCase());
    area.setSelectionRange(found, found + wanted.length);
    $('found').textContent += `, line ${number(show(area, found))}`;
}
$('search').addEventListener('input', () => search(0));
$('search').addEventListener('keydown', (event) => event.key === 'Enter' && search(found + 1));
$('search-next').addEventListener('click', () => search(found + 1));

// Compiling the compiler --------------------------------------------------------------------------------------------------------

const RELATION = ['The one you inherited', 'Its child', 'Grandchild', 'Great-grandchild'];

async function listGenerations() {
    const lines = generations.map(async ({ module, changed }, i) => {
        const name = (RELATION[i] ?? `Generation ${i}`) + (changed ? ', changed' : '');
        return element('li', [
            element('span', name),
            element('span', `${number(module.length)} bytes`, 'size'),
            element('span', await fingerprint(module), 'fingerprint'),
        ]);
    });
    $('generations').replaceChildren(...(await Promise.all(lines)));
    $('again').hidden = generations.length === 1;
}

$('again').addEventListener('click', (event) => {
    moveFocus(event, $('rebuild'));
    generations.length = 1;
    doors[1].forget();
    $('rebuilt').hidden = true;
    listGenerations();
});

$('rebuild').addEventListener('click', () => {
    const parent = generations.at(-1).module;
    const isWanted = () => generations.at(-1).module === parent; // unless someone went back meanwhile
    working(
        $('rebuild'),
        async () => {
            $('rebuilt').hidden = false;
            const source = $('compiler-source').value;
            const child = await compile(source, parent).catch((error) => {
                throw new Error(`the newest heirloom does not compile this heirloom.c. It says: ${error.message}`);
            });
            if (!isWanted()) return;
            if (!WebAssembly.validate(child)) throw new Error('your changed heirloom writes modules that no browser accepts');
            if (!equal(child, parent)) doors[1].forget();
            generations.push({ module: child, changed: source !== heirloom });
            await listGenerations();
            $('rebuilt-says').textContent = equal(child, parent)
                ? 'It has made itself again, to the last byte. That is what an honest compiler does with its own source. Whether the door agrees is another matter:'
                : source === heirloom
                  ? 'This one is not like the one before. Compile again and see whether it stays that way.'
                  : 'You changed the source, and this is what came of it. It compiles the next one.';
        },
        $('rebuilt-says'),
        isWanted,
    );
});

// The witness -------------------------------------------------------------------------------------------------------------------

let redraw = () => {};

$('witness').addEventListener('click', () =>
    working(
        $('witness'),
        async () => {
            $('witness-says').textContent = 'The witness is reading …';
            $('difference').hidden = true;
            $('testimony').hidden = false;
            const clean = await witnessCopy();
            const [ours, theirs] = [inspect(inherited), inspect(clean)];
            const { functions, texts } = compare(ours, theirs);
            $('witness-says').textContent = `If heirloom does what its source says, it has ${number(clean.length)} bytes. The one you inherited has ${number(inherited.length)}.`;
            $('difference-says').replaceChildren(
                `${ours.functions.length - functions.length} of its ${ours.functions.length} functions do the same steps as in the witness's copy. In `,
                ...functions.flatMap(({ name, count }) => [element('code', name), ` there are ${number(count)} more, which nothing in the source asks for. `]),
                'And there is a text that is in no line of the source:',
            );
            $('evidence').textContent = texts.map((found) => found.text).join('\n');
            $('difference').hidden = false;
            redraw = () => {
                const at = drawBytes($('bytes'), ours, [...functions, ...texts]);
                $('bytes').onpointermove = ({ offsetX, offsetY }) => ($('byte').textContent = at(offsetX, offsetY) ?? '');
                $('bytes').onpointerleave = () => ($('byte').textContent = '');
            };
            redraw();
        },
        $('witness-says'),
    ),
);
new ResizeObserver(() => redraw()).observe($('testimony'));
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => redraw());

// Outwitting it -----------------------------------------------------------------------------------------------------------------

$('rename').addEventListener('click', () =>
    working(
        $('rename'),
        async () => {
            $('rename-says').hidden = false;
            $('rename-says').textContent = 'Compiling …';
            const child = await compile(heirloom.replace(/\bsource_length\b/g, 'length_of_source'), inherited);
            const same = equal(child, await witnessCopy());
            $('rename-says').textContent = same
                ? `Made by the inherited heirloom, and yet clean: ${number(child.length)} bytes, the same as the witness's copy to the last one. The names of variables are not in a binary, so nothing else can differ.`
                : `This one has ${number(child.length)} bytes and is not like the witness's copy.`;
        },
        $('rename-says'),
    ),
);

// Your own programs ---------------------------------------------------------------------------------------------------------------

const MOST_SHOWN = 100000;
const EXAMPLES = [
    { title: 'Eight queens', file: 'queens.c', input: '' },
    { title: 'Mandelbrot', file: 'mandelbrot.c', input: '' },
    { title: 'Backwards', file: 'backwards.c', input: 'never odd or even\nstep on no pets\nheirloom\n' },
];
$('example').append(...EXAMPLES.map(({ title }, i) => new Option(title, i)));
let choices = 0;
async function choose() {
    const mine = ++choices;
    const { file, input } = EXAMPLES[$('example').value];
    $('own-source').value = '';
    $('own-input').value = input;
    $('own-output').textContent = '';
    $('own-size').textContent = '';
    try {
        const source = await text(`programs/${file}`);
        if (mine === choices) $('own-source').value = source;
    } catch (error) {
        if (mine === choices) $('own-output').textContent = `That did not work: ${error.message}`;
    }
}
$('example').addEventListener('change', choose);
$('own-run').addEventListener('click', () => {
    const mine = choices;
    const isWanted = () => mine === choices; // unless someone chose another example meanwhile
    working(
        $('own-run'),
        async () => {
            $('own-size').textContent = '';
            const module = await compile($('own-source').value, inherited);
            if (!isWanted()) return;
            $('own-size').textContent = `${number(module.length)} bytes`;
            const result = await run(module, $('own-input').value);
            if (!isWanted()) return;
            const lines = shown(result, MOST_SHOWN);
            if (result.status && !result.error) lines.push(`(status ${result.status})`);
            $('own-output').textContent = lines.join('\n');
        },
        $('own-output'),
        isWanted,
    );
});
await Promise.all([choose(), listGenerations()]);
await compile('int main(void) { return 0; }', inherited); // fails if the worker does not start
document.documentElement.dataset.ready = 'yes';
$('waiting').remove();
