import { t } from "../exercise/core/i18n.js";
import { snippet } from "./helpers.js";

const PAGE = (head, body) =>
`<!DOCTYPE html>
<html>
  <head>${head}
  </head>
  <body>
${body}
  </body>
</html>
`;

const LINK = `\n    <link rel="stylesheet" href="style.css">`;

// --- Helpers for the checks --------------------------------------------------

const px = (value) => parseFloat(value) || 0;
const norm = (s) => (s || "").replace(/\s+/g, " ").trim().toLowerCase();
// Text without punctuation or quotes: "“Who?”" -> "who"
const words = (s) => norm(s).replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim();

const SIDES = ["top", "right", "bottom", "left"];

// CSS size of an element (without its border and padding), rounded to the pixel.
const sizeOf = (el) => {
    const cs = el.ownerDocument.defaultView.getComputedStyle(el);
    return { width: Math.round(px(cs.width)), height: Math.round(px(cs.height)) };
};
const hasSize = (el, width, height) => !!el && sizeOf(el).width === width && sizeOf(el).height === height;

// Computed colors are "rgb(r, g, b)" or "rgba(r, g, b, a)".
const rgba = (value) => {
    const [r, g, b, a = 1] = (value || "").match(/[\d.]+/g)?.map(Number) ?? [];
    return { r, g, b, a };
};

// Any shade of red: red clearly dominates green and blue.
const isRed = (value) => {
    const { r, g, b, a } = rgba(value);
    return a > 0 && r >= 120 && r > g + 60 && r > b + 60;
};

const hasBorder = (style, el) =>
    !!el && SIDES.every((side) => style(el, `border-${side}-style`) !== "none" && px(style(el, `border-${side}-width`)) > 0);

const hasBackground = (style, el) =>
    !!el && (rgba(style(el, "background-color")).a > 0 || style(el, "background-image") !== "none");

const backgroundOf = (style, el) => el ? `${style(el, "background-color")} ${style(el, "background-image")}` : "";

// Background of the page: the body's, or the html element's when the body has none.
const pageBackground = (style, doc) =>
    backgroundOf(style, hasBackground(style, doc.body) ? doc.body : doc.documentElement);

// --- Gems in their boxes (ex3 to ex8) ----------------------------------------

const isFlex = (value) => value === "flex" || value === "inline-flex";
const isGrid = (value) => value === "grid" || value === "inline-grid";

// Each gem image of `container` with the dotted box of the card of the same gem:
// <img src=".../gems/ruby.png"> goes in ".c-ruby .gem-slot".
function gemsAndSlots(doc, container = ".gems") {
    return [...doc.querySelectorAll(`${container} img`)].map((img) => {
        const gem = (img.getAttribute("src") || "").match(/([\w-]+)\.\w+$/)?.[1];
        return { img, slot: gem ? doc.querySelector(`.c-${gem} .gem-slot`) : null };
    });
}

const centerOf = (el) => {
    const r = el.getBoundingClientRect();
    return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2, r };
};

// The middle of the gem is inside its box.
const inSlot = ({ img, slot }) => {
    if (!img || !slot)
        return false;
    const { x, y } = centerOf(img);
    const { r } = centerOf(slot);
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
};

// The gem is in the middle of its box (a few pixels of margin: the borders of the cards).
const centeredInSlot = ({ img, slot }, tolerance = 3) => {
    if (!img || !slot)
        return false;
    const a = centerOf(img);
    const b = centerOf(slot);
    return Math.abs(a.x - b.x) <= tolerance && Math.abs(a.y - b.y) <= tolerance;
};

const allGems = (doc, test, container) => {
    const pairs = gemsAndSlots(doc, container);
    return pairs.length > 0 && pairs.every((pair) => test(pair));
};

// --- Sections of the shop website (ex9 to ex13) ------------------------------

// A section is the element around an <h2> (as in module 0). Top sections are
// those that are not inside another one; the title section is the one around the <h1>.
function sections(doc) {
    const found = new Set();
    const h1 = doc.querySelector("h1")?.parentElement;
    if (h1 && h1 !== doc.body)
        found.add(h1);
    for (const h2 of doc.querySelectorAll("h2")) {
        if (h2.parentElement && h2.parentElement !== doc.body)
            found.add(h2.parentElement);
    }
    const all = [...found];
    return all.filter((section) => !all.some((other) => other !== section && other.contains(section)));
}

// The top section whose <h2> says `title` ("opening hours"), punctuation ignored.
function sectionTitled(doc, title) {
    return sections(doc).find((section) =>
        [...section.querySelectorAll("h2")].some((h2) => words(h2.textContent) === title)) ?? null;
}

const titleSection = (doc) => {
    const h1 = doc.querySelector("h1");
    return sections(doc).find((section) => section.contains(h1)) ?? null;
};

const before = (a, b) => !!(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) && !a.contains(b) && !b.contains(a));

// No other section comes after this one.
const isLast = (doc, section) => !!section && sections(doc).every((other) => other === section || before(other, section));

// The section that comes right after `section`.
const nextSection = (doc, section) => {
    const list = sections(doc);
    const i = list.indexOf(section);
    return i >= 0 ? list[i + 1] ?? null : null;
};

// Style rules of the page, including those nested in @media...
function* styleRules(doc) {
    function* walk(rules) {
        for (const rule of rules) {
            if (rule.selectorText)
                yield rule;
            if (rule.cssRules)
                yield* walk(rule.cssRules);
        }
    }
    for (const sheet of doc.styleSheets) {
        try {
            yield* walk(sheet.cssRules);
        } catch {
            // unreadable sheet
        }
    }
}

// Rules that apply to `el` only in a state (":hover", ":active"), e.g. ".left:hover ~ .btn" or "a:hover img".
function stateRules(doc, el, state) {
    const rules = [];
    for (const rule of styleRules(doc)) {
        for (const part of rule.selectorText.split(",")) {
            if (!part.includes(state))
                continue;
            let selector = part.replaceAll(state, "").trim();
            if (selector === "" || /[\s>+~]$/.test(selector))
                selector += "*";
            try {
                if (el.matches(selector)) {
                    rules.push(rule);
                    break;
                }
            } catch {
                // selector the browser can't use with matches()
            }
        }
    }
    return rules;
}

const setsAny = (rule, properties) => properties.some((property) => rule.style.getPropertyValue(property) !== "");

// Computed value of a CSS color written in a rule ("red", "#f00"...).
function colorValue(doc, value) {
    const probe = doc.createElement("span");
    probe.style.color = value;
    doc.body.appendChild(probe);
    const color = doc.defaultView.getComputedStyle(probe).color;
    probe.remove();
    return probe.style.color ? color : "";
}

// Caption of a form field (any text, even "?"): its <label> (for=... or around the field), or else a free <label> next to it.
function captionOf(field) {
    const labels = [...(field.labels ?? [])];
    if (labels.length === 0) {
        const near = /^(checkbox|radio)$/.test(field.type)
            ? [field.nextElementSibling, field.previousElementSibling]
            : [field.previousElementSibling, field.nextElementSibling];
        const free = near.find((el) => el?.tagName === "LABEL" && !el.control);
        if (free)
            labels.push(free);
    }
    return norm(labels.map((label) => label.textContent).join(" "));
}

// Fields to fill in a form (not the buttons).
const formFields = (form) => [...(form?.querySelectorAll("input, select, textarea") ?? [])]
    .filter((field) => !/^(hidden|submit|button|reset|image)$/i.test(field.type));

const formButtons = (form) => [...(form?.querySelectorAll("button, input[type='submit' i], input[type='button' i]") ?? [])];

// Elements of the form of the "Complaints" section (ex12), e.g. complaintFields(doc, "select").
const complaintFields = (doc, selector) => [...(sectionTitled(doc, "complaints")?.querySelector("form")?.querySelectorAll(selector) ?? [])];

// Value of an attribute, "" when it is missing.
const attr = (el, name) => (el.getAttribute(name) ?? "").trim();

// --- Opening hours (ex11) ----------------------------------------------------

const DAYS = [
    ["monday", "mon", "lundi", "maandag"],
    ["tuesday", "tue", "mardi", "dinsdag"],
    ["wednesday", "wed", "mercredi", "woensdag"],
    ["thursday", "thu", "jeudi", "donderdag"],
    ["friday", "fri", "vendredi", "vrijdag"],
    ["saturday", "sat", "samedi", "zaterdag"],
    ["sunday", "sun", "dimanche", "zondag"]
];
const CLOSED = /closed|fermé|ferme|gesloten/;

// The opening hours table: its cells (elements without child elements), the day cells, the
// hour cells, and the smallest element that holds them all.
function hoursTable(doc) {
    const section = sectionTitled(doc, "opening hours");
    if (!section)
        return null;
    const cells = [...section.querySelectorAll("*")]
        .filter((el) => el.children.length === 0 && !/^H\d$/.test(el.tagName) && words(el.textContent) !== "");
    const days = DAYS.map((names) => cells.find((cell) => names.includes(words(cell.textContent))));
    const hours = cells.filter((cell) => !days.includes(cell) && (/\d/.test(cell.textContent) || CLOSED.test(words(cell.textContent))));
    if (days.some((day) => !day) || hours.length < 7)
        return null;
    let table = days[0].parentElement;
    while (table && ![...days, ...hours].every((cell) => table.contains(cell)))
        table = table.parentElement;
    return table && section.contains(table) ? { section, table, cells: [...days, ...hours], days, hours } : null;
}

// The cells are lined up: one column (same left side) or one row (same top).
const lined = (cells) => {
    const boxes = cells.map((cell) => cell.getBoundingClientRect());
    const same = (side) => boxes.every((box) => Math.abs(box[side] - boxes[0][side]) <= 2);
    return boxes.length > 0 && boxes.every((box) => box.width > 0) && (same("left") || same("top"));
};

// --- Video (ex10) ----------------------------------------------------------------

const VIDEO_FILE = /\.(mp4|webm|ogg|ogv|mov)$/i;

// A link that plays inside an <iframe>: the embed link of a video site (a normal
// "watch" link is refused by the site), or a video file.
function isEmbedLink(link) {
    let url;
    try {
        url = new URL(link);
    } catch {
        return false;
    }
    if (!/^https?:$/.test(url.protocol))
        return false;
    const host = url.hostname.replace(/^(www\.|m\.)/, "");
    const path = url.pathname;
    if (host === "youtube.com" || host === "youtube-nocookie.com")
        return /^\/embed\/[\w-]+/.test(path);              // https://www.youtube.com/embed/dQw4w9WgXcQ
    if (host === "player.vimeo.com")
        return /^\/video\/\d+/.test(path);                  // https://player.vimeo.com/video/76979871
    if (host === "dailymotion.com" || host === "geo.dailymotion.com")
        return /^\/(embed\/video\/\w+|player)/.test(path);
    return VIDEO_FILE.test(path);
}

// Video file of a <video>: its src, or the src of one of its <source>.
const videoSources = (video) => [video.getAttribute("src"), ...[...video.querySelectorAll("source")].map((source) => source.getAttribute("src"))]
    .filter((src) => src && src.trim());

// The videos of the "Who" section that actually play: <iframe src="[embed link]"> or <video src="...">.
const workingVideos = (doc) => [...(sectionTitled(doc, "who")?.querySelectorAll("iframe, video") ?? [])].filter((video) =>
    video.tagName === "IFRAME"
        ? isEmbedLink((video.getAttribute("src") || "").trim())
        : videoSources(video).some((src) => isEmbedLink(new URL(src.trim(), "https://example.org/").href)));

// --- Ad banner (ex13) ----------------------------------------------------------

// The block between the title section and the "Who" section.
function adBanner(doc) {
    const title = titleSection(doc) ?? doc.querySelector("h1");
    const who = sectionTitled(doc, "who");
    if (!title || !who)
        return null;
    const between = [...doc.body.querySelectorAll("*")].filter((el) => before(title, el) && before(el, who));
    return between.find((el) => !between.includes(el.parentElement) && el.children.length > 0) ?? null;
}

export default {
    title: "module.title",
    description: "module.description",
    exercises: [
        {
            title: "ex0.title",
            dialogues: [
                {
                    character: "gabbro.webp",
                    name: "Gabbro",
                    text: "ex0.dialogue0"
                },
                {
                    text: "ex0.dialogue1"
                }
            ],
            hints: [
                {
                    character: "archi.jpg",
                    text: "ex0.hint0"
                }
            ],
            files: {
                "index.html": {
                    readOnly: true,
                    starter: PAGE(LINK, "    <div>\n        <img class='gem' src='/images/gems/emerald.png'>\n        <img class='gem' src='/images/gems/diamond.png'>\n        <img class='gem' src='/images/gems/sapphire.png'>\n        <img id='profile-picture' src='/images/gabbro.webp'>\n        <h1>Gabbro</h1>\n        <p class='job'>Chill musician</p>\n        <p class='description'>I play the flute.</p>\n        <img class='gem' src='/images/gems/amethyst.png'>\n        <img class='gem' src='/images/gems/onyx.png'>\n        <img class='gem' src='/images/gems/ruby.png'>\n    </div>")
                },
                "style.css": { blocks: { properties: ["width", "height"]} },
                "hidden.css": {
                    hidden: true,
                    starter: "#profile-picture {border: 2px solid blue; border-radius: 50%; }\nimg { width: 100px; height: 100px; }\nbody { display: flex; justify-content: center; }\ndiv { text-align: center; border: 1px solid black; background-color: lavender; width: 230px; padding: 10px; }\n.job { color: blue; font-weight: bold; font-size: 24px; }\n .description { font-style: italic; }"
                }
            },
            checks: [
                {
                    label: "ex0.check0",
                    test: (doc, { $$ }) => $$(".gem").length > 0 && $$(".gem").every((img) => sizeOf(img).height === 64)
                },
                {
                    label: "ex0.check1",
                    test: (doc, { $$ }) => $$(".gem").length > 0 && $$(".gem").every((img) => sizeOf(img).width === 64)
                },
                {
                    label: "ex0.check2",
                    test: (doc, { $ }) => hasSize($("#profile-picture"), 100, 100)
                }
            ],
            lesson: "ex0.lesson"
        },
        {
            title: "ex1.title",
            dialogues: [
                {
                    character: "gabbro.webp",
                    name: "Gabbro",
                    text: "ex1.dialogue0"
                },
                {
                    text: "ex1.dialogue1"
                },
                {
                    text: "ex1.dialogue2"
                }
            ],
            hints: [
                {
                    character: "archi.jpg",
                    text: "ex1.hint0"
                }
            ],
            files: {
                "index.html": {
                    readOnly: true,
                    starter: PAGE(LINK, "    <div>\n        <img class='gem' id='emerald' src='/images/gems/emerald.png'>\n        <img class='gem' id='diamond' src='/images/gems/diamond.png'>\n        <img class='gem' id='sapphire' src='/images/gems/sapphire.png'>\n        <img id='profile-picture' src='/images/gabbro.webp'>\n        <h1>Gabbro</h1>\n        <p class='job'>Chill musician</p>\n        <p class='description'>I play the flute.</p>\n        <img class='gem' id='amethyst' src='/images/gems/amethyst.png'>\n        <img class='gem' id='onyx' src='/images/gems/onyx.png'>\n        <img class='gem' id='ruby' src='/images/gems/ruby.png'>\n    </div>")
                },
                "style.css": { blocks: { properties: ["width", "height"]} },
                "hidden.css": {
                    hidden: true,
                    starter: "#profile-picture {width: 100px; border: 2px solid blue; height: 100px; border-radius: 50%; }\nbody { display: flex; justify-content: center; }\ndiv { text-align: center; border: 1px solid black; background-color: lavender; width: 230px; padding: 10px; }\n.job { color: blue; font-weight: bold; font-size: 24px; }\n .description { font-style: italic; }"
                }
            },
            checks: [
                {
                    label: "ex1.check0",
                    test: (doc, { $ }) => ["#emerald", "#sapphire", "#amethyst", "#ruby"].every((id) => hasSize($(id), 48, 48))
                },
                {
                    label: "ex1.check1",
                    test: (doc, { $ }) => ["#onyx", "#diamond"].every((id) => hasSize($(id), 64, 64))
                }
            ],
            lesson: "ex1.lesson"
        },
        {
            title: "ex2.title",
            dialogues: [
                {
                    character: "iroh.jpg",
                    name: "Iroh",
                    text: "ex2.dialogue0"
                },
                {
                    character: "jhin.jpg",
                    name: "Jhin",
                    text: "ex2.dialogue1"
                },
                {
                    character: "haku.jpg",
                    name: "Haku",
                    text: "ex2.dialogue2"
                }
            ],
            hints: [
                {
                    character: "archi.jpg",
                    text: "ex2.hint0"
                },
                {
                    character: "archi.jpg",
                    text: "ex2.hint1"
                }
            ],
            files: {
                "index.html": {
                    blocks: { palette: [], attributes: true },
                    starter: PAGE(LINK, "    <div>\n        <img src='/images/iroh.jpg'>\n        <h1>Iroh</h1>\n        <p>An old man</p>\n        <p>I drink tea.</p>\n    </div>\n    <div>\n        <img src='/images/haku.jpg'>\n        <h1>Haku</h1>\n        <p>A dragon</p>\n        <p>Grrr.</p>\n    </div>\n    <div>\n        <img src='/images/jhin.jpg'>\n        <h1>Jhin</h1>\n        <p>????</p>\n        <p>4</p>\n    </div>"),
                    solution: PAGE(LINK, "<div class='card' id='iroh'><img src='/images/iroh.jpg'><h1>Iroh</h1><p class='work'>An old man</p><p class='who'>I drink tea.</p></div><div class='card' id='haku'><img src='/images/haku.jpg'><h1>Haku</h1><p class='work'>A dragon</p><p class='who'>Grrr.</p></div><div class='card' id='jhin'><img src='/images/jhin.jpg'><h1>Jhin</h1><p class='work'>????</p><p class='who'>4</p></div>")
                },
                "style.css": {
                    readOnly: true,
                    solution: ".card {\n  border: solid 1px black;\n  width: 230px;\n  text-align: center;\n  margin: 10px 0px;\n padding: 10px;\n}\n\n#iroh {\n  background-color: #c1defb;\n}\n\n#haku {\n  background-color: #a9e5c4;\n}\n\n#jhin {\n  background-color: #d6d6d6;\n}\n\n#iroh h1 {\n  color: #145799;\n}\n\n#haku h1 {\n  color: #23804d;\n}\n\n#jhin h1 {\n  color: #3e3d3d;\n}\n\n.work {\n  font-size: 24px;\n  font-weight: bold;\n}\n\n#iroh .work {\n  color: DodgerBlue;\n}\n\n#haku .work {\n  color: MediumSeaGreen;\n}\n\n#jhin .work {\n  color: grey;\n}\n\n.who {\n  font-style: italic;\n}\n\nimg {\n  height: 100px;\n  width: 100px;\n  border-radius: 50%;\n  border: 1px solid black;\n}",
                    starter: ".card {\n  border: solid 1px black;\n  width: 230px;\n  text-align: center;\n  margin: 10px 0px;\n padding: 10px;\n}\n\n#iroh {\n  background-color: #c1defb;\n}\n\n#haku {\n  background-color: #a9e5c4;\n}\n\n#jhin {\n  background-color: #d6d6d6;\n}\n\n#iroh h1 {\n  color: #145799;\n}\n\n#haku h1 {\n  color: #23804d;\n}\n\n#jhin h1 {\n  color: #3e3d3d;\n}\n\n.work {\n  font-size: 24px;\n  font-weight: bold;\n}\n\n#iroh .work {\n  color: DodgerBlue;\n}\n\n#haku .work {\n  color: MediumSeaGreen;\n}\n\n#jhin .work {\n  color: grey;\n}\n\n.who {\n  font-style: italic;\n}\n\nimg {\n  height: 100px;\n  width: 100px;\n  border-radius: 50%;\n  border: 1px solid black;\n}"
                }
            },
            checks: [
                {
                    label: "ex2.check0",
                    test: (doc, { $ }) => ["iroh", "haku", "jhin"].every((name) => {
                        // <div class="card" id="iroh"> with its picture, name, <p class="work"> then <p class="who">
                        const card = $(`div.card#${name}`);
                        const paragraphs = card ? [...card.querySelectorAll("p")] : [];
                        return !!card && (card.querySelector("img")?.getAttribute("src") || "").includes(name)
                            && words(card.querySelector("h1")?.textContent) === name
                            && paragraphs.length === 2 && paragraphs[0].classList.contains("work") && paragraphs[1].classList.contains("who");
                    })
                }
            ],
            lesson: "ex2.lesson"
        },
        {
            title: "ex3.title",
            dialogues: [
                {
                    character: "iroh.jpg",
                    name: "Iroh",
                    text: "ex3.dialogue0"
                },
                {
                    character: "jhin.jpg",
                    name: "Jhin",
                    text: "ex3.dialogue1"
                },
                {
                    character: "haku.jpg",
                    name: "Haku",
                    text: "ex3.dialogue2"
                }
            ],
            hints: [
                {
                    character: "archi.jpg",
                    text: "ex3.hint0"
                },
                {
                    character: "archi.jpg",
                    text: "ex3.hint1"
                },
                {
                    character: "archi.jpg",
                    text: "ex3.hint2"
                }
            ],
            files: {
                "index.html": {
                    hidden: true,
                    starter: PAGE(LINK, "<div class='gems'> <div class='card-2'> <img src='/images/gems/emerald.png'> </div> <div class='card-2'> <img src='/images/gems/ruby.png'> </div> <div class='card-2'> <img src='/images/gems/sapphire.png'> </div> </div> <div class='cards'> <div class='card c-emerald'> <div class='gem-slot'></div> <p>Emerald</p> <i>Beryl variety</i> <i>Be<sub>3</sub>Al<sub>2</sub>(SiO<sub>3</sub>)<sub>6</sub></i> </div> <div class='card c-ruby'> <div class='gem-slot'> </div> <p>Ruby</p> <i>Oxide mineral</i> <i>Al<sub>2</sub>O<sub>3</sub>:Cr</i> </div> <div class='card c-sapphire'> <div class='gem-slot'></div> <p>Sapphire</p> <i>Oxide mineral</i> <i>Al<sub>2</sub>O<sub>3</sub></i> </div> </div>")
                },
                "gems.html": {
                    readOnly: true,
                    starter: PAGE(LINK, "    <div class='gems'>\n        <img src='/images/gems/emerald.png'>\n        <img src='/images/gems/ruby.png'>\n        <img src='/images/gems/sapphire.png'>\n    </div>")
                },
                "style.css": {
                    blocks: {
                        properties: ["display", "justify-content", "align-items", "align-content", "flex-direction", "flex-wrap"],
                        selectors: [".gems"]
                    }
                },
                "hidden.css": {
                    hidden: true,
                    starter: "body { position: relative; }\n.cards { display: flex; justify-content: space-around; position: absolute; z-index: -1; top: 0; left: 0; right: 0; }\n .card { border: black solid 2px; text-align: center; width: 160px; display: flex; flex-direction: column; align-items: center; padding-bottom: 3px; }\n.card-2 { margin: 2px; width: 160px; display: flex; flex-direction: column; align-items: center; }\n .gem-slot { border: black 1px dotted; height: 64px; width: 64px; }\nimg { height: 64px; width: 64px; }\np { font-weight: bold; }\n.c-emerald p { color: green; }\n.c-ruby p { color: red; }\n.c-sapphire p { color: blue; }\n.gems div { display: flex; justify-content: center; width: 160px; }\n .gems div div { width: 64px; display: flex; justify-content: center; }"
                }
            },
            checks: [
                {
                    label: "ex3.check0",
                    test: (doc, { style }) => isFlex(style(".gems", "display"))
                },
                {
                    label: "ex3.check1",
                    test: (doc) => allGems(doc, inSlot)
                },
                {
                    label: "ex3.check2",
                    test: (doc) => allGems(doc, centeredInSlot)
                }
            ],
            lesson: "ex3.lesson"
        },
        {
            title: "ex4.title",
            dialogues: [
                {
                    name: "Gabbro",
                    character: "gabbro.webp",
                    text: "ex4.dialogue0"
                }
            ],
            hints: [
                {
                    character: "archi.jpg",
                    text: "ex4.hint0"
                },
                {
                    character: "archi.jpg",
                    text: "ex4.hint1"
                },
                {
                    character: "archi.jpg",
                    text: "ex4.hint2"
                }
            ],
            files: {
                "index.html": {
                    hidden: true,
                    starter: PAGE(LINK, "<div class='gems'> <div class='card-2'> <img src='/images/gems/opal.png'> </div> <div class='card-2'> <img src='/images/gems/diamond.png'></div><div class='card-2'><img src='/images/gems/amethyst.png'></div></div><div class='cards'><div class='card c-opal'><div class='gem-slot'></div><p>Opal</p><i>Mineraloid</i><i>SiO<sub>2</sub>·nH<sub>2</sub>O</i></div><div class='card c-diamond'><div class='gem-slot'></div><p>Diamond</p><i>Native mineral</i><i>C<sub> </sub></i></div><div class='card c-amethyst'><div class='gem-slot'></div><p>Amethyst</p><i>Tectosilicate mineral</i><i>SiO<sub>2</sub></i></div></div>")
                },
                 "gems.html": {
                    readOnly: true,
                    starter: PAGE(LINK,"    <div class='gems'>\n        <img src='/images/gems/opal.png'>\n        <img src='/images/gems/diamond.png'>\n        <img src='/images/gems/amethyst.png'>\n    </div>")
                },
                "style.css": {
                    blocks: {
                        properties: ["display", "justify-content", "align-items", "align-content", "flex-direction", "flex-wrap"],
                        selectors: [".gems"]
                    }
                },
                "hidden.css": {
                    hidden: true,
                    starter: "body { position: relative; }\n.cards { display: flex; flex-direction: column; align-items: end; position: absolute; z-index: -1; top: 0; left: 0; right: 0; }\n .card { border: black solid 2px; text-align: center; width: 160px; height:160px; display: flex; flex-direction: column; align-items: center; }\n.card-2 { margin: 2px; width: 160px; height: 160px; }\n .gem-slot { border: black 1px dotted; height: 64px; width: 64px; }\nimg { height: 64px; width: 64px; }\np { font-weight: bold; }\n.c-emerald p { color: green; }\n.c-ruby p { color: red; }\n.c-sapphire p { color: blue; }\n.c-opal p { color: pink; }\n.c-diamond p { color: gray; }\n.c-amethyst p { color: purple; }\n.gems div { display: flex; justify-content: center; width: 160px; }\n .gems div div { width: 64px; display: flex; justify-content: center; }"
                }
            },
            checks: [
                {
                    label: "ex4.check0",
                    test: (doc, { style }) => isFlex(style(".gems", "display"))
                },
                {
                    label: "ex4.check1",
                    test: (doc) => allGems(doc, inSlot)
                },
                {
                    label: "ex4.check2",
                    test: (doc) => allGems(doc, centeredInSlot)
                }
            ],
            lesson: "ex4.lesson"
        },
        {
            title: "ex5.title",
            dialogues: [
                {
                    name: "Gabbro",
                    character: "gabbro.webp",
                    text: "ex5.dialogue0"
                },
                {
                    name: "Haku",
                    character: "haku.jpg",
                    text: "ex5.dialogue1"
                }
            ],
            hints: [
                {
                    character: "archi.jpg",
                    text: "ex5.hint0"
                },
                {
                    character: "archi.jpg",
                    text: "ex5.hint1"
                }
            ],
            files: {
                "index.html": {
                    hidden: true,
                    starter: PAGE(LINK, "<div class='gems'> <div class='card-2'> <img src='/images/gems/opal.png'> </div> <div class='card-2'> <img src='/images/gems/diamond.png'> </div> <div class='card-2'> <img src='/images/gems/amethyst.png'> </div> <div class='card-2'> <img src='/images/gems/onyx.png'> </div> <div class='card-2'> <img src='/images/gems/topaz.png'> </div> </div> <div class='gems-2'> <div class='card-2'> <img src='/images/gems/sapphire.png'> </div> <div class='card-2'> <img src='/images/gems/emerald.png'> </div> <div class='card-2'> <img src='/images/gems/ruby.png'> </div> </div> <div class='cards'> <div class='card c-opal'> <div class='gem-slot'></div> <p>Opal</p> <i>Mineraloid</i> <i>SiO<sub>2</sub>·nH<sub>2</sub>O</i> </div> <div class='card c-diamond'> <div class='gem-slot'></div> <p>Diamond</p> <i>Native mineral</i> <i>C<sub> </sub></i> </div> <div class='card c-amethyst'> <div class='gem-slot'></div> <p>Amethyst</p> <i>Tectosilicate mineral</i> <i>SiO<sub>2</sub></i> </div> <div class='card c-onyx'> <div class='gem-slot'></div> <p>Onyx</p> <i>Tectosilicate mineral</i> <i>SiO<sub>2</sub></i> </div> <div class='card c-topaz'> <div class='gem-slot'></div> <p>Topaz</p> <i>Nesosilicate</i> <i>Al<sub>2</sub>SiO<sub>4</sub>(F, OH)<sub>2</sub></i> </div> </div> <div class='cards-2'> <div class='card c-sapphire'> <div class='gem-slot'></div> <p>Sapphire</p> <i>Oxide mineral</i> <i>Al<sub>2</sub>O<sub>3</sub></i></div> <div class='card c-emerald'> <div class='gem-slot'></div> <p>Emerald</p> <i>Beryl variety</i> <i>Be<sub>3</sub>Al<sub>2</sub>(SiO<sub>3</sub>)<sub>6</sub></i> </div> <div class='card c-ruby'> <div class='gem-slot'> </div> <p>Ruby</p> <i>Oxide mineral</i> <i>Al<sub>2</sub>O<sub>3</sub>:Cr</i> </div> </div>")
                },
                "gems.html": {
                    readOnly: true,
                    starter: PAGE(LINK, "    <div class='gems'>\n        <img src='/images/gems/opal.png'>\n        <img src='/images/gems/diamond.png'>\n        <img src='/images/gems/amethyst.png'>\n        <img src='/images/gems/onyx.png'>\n        <img src='/images/gems/topaz.png'>\n    </div>\n    <div class='gems-2'>\n        <img src='images/gems/sapphire.png'>\n        <img src='/images/gems/emerald.png'>\n        <img src='/images/gems/ruby.png'>\n    </div>")
                },
                "style.css": {
                    blocks: {
                        properties: ["display", "justify-content", "align-items", "align-content", "flex-direction", "flex-wrap"],
                        selectors: [".gems", ".gems-2"]
                    }
                },
                "hidden.css": {
                    hidden: true,
                    starter: "body { position: relative; }\n .cards { display: flex; position: absolute; flex-wrap: wrap; z-index: -1; top: 0; left: 0; right: 0; width: 600px; }\n .cards-2 { display: flex; align-items: end; justify-content: space-evenly; flex-direction: row-reverse; position: absolute; height: 800px; z-index: -1; top: 0; left: 0; right: 0; }\n.card { border: black solid 2px; text-align: center; width: 160px; height: 160px; display: flex; flex-direction: column; align-items: center; }\n.card-2 { margin: 2px; width: 160px; height: 160px; }\n.gem-slot { border: black 1px dotted; height: 64px; width: 64px; }\nimg { height: 64px; width: 64px; }\n.gems { width: 600px; }\n.gems, .gems-2 { position: absolute; top: 0; left: 0; right: 0; }\n.gems-2 { height: 800px; }\n\n.gems div, .gems-2 div { display: flex; justify-content: center; width: 160px; }\n.gems div div, .gems-2 div div { width: 64px; display: flex; justify-content: center; }\n.c-emerald p { color: green; }\n.c-ruby p { color: red; }\n.c-sapphire p { color: blue; }\n.c-opal p { color: pink; }\n.c-diamond p { color: gray; }\n.c-amethyst p { color: purple; }\n.c-topaz p { color: orange; }"
                }
            },
            checks: [
                {
                    label: "ex5.check0",
                    test: (doc, { style }) => isFlex(style(".gems", "display")) && isFlex(style(".gems-2", "display"))
                },
                {
                    label: "ex5.check1",
                    test: (doc) => allGems(doc, inSlot, ".gems")
                },
                {
                    label: "ex5.check2",
                    test: (doc) => allGems(doc, centeredInSlot, ".gems")
                },
                {
                    label: "ex5.check3",
                    test: (doc) => allGems(doc, inSlot, ".gems-2")
                },
                {
                    label: "ex5.check4",
                    test: (doc) => allGems(doc, centeredInSlot, ".gems-2")
                }
            ],
            lesson: "ex5.lesson"
        },
        {
            title: "ex6.title",
            dialogues: [
                {
                    character: "gabbro.webp",
                    name: "Gabbro",
                    text: "ex6.dialogue0"
                },
                {
                    character: "haku.jpg",
                    name: "Haku",
                    text: "ex6.dialogue1"
                }
            ],
            hints: [
                {
                    character: "archi.jpg",
                    text: "ex6.hint0"
                },
                {
                    character: "archi.jpg",
                    text: "ex6.hint1"
                },
                {
                    character: "archi.jpg",
                    text: "ex6.hint2"
                },
                {
                    character: "archi.jpg",
                    text: "ex6.hint3"
                }
            ],
            files: {
                "index.html": {
                    hidden: true,
                    starter: PAGE(LINK, "<div class='gems'> <div class='card-2'><img src='/images/gems/opal.png'></div> <div class='card-2'><img src='/images/gems/diamond.png'></div> <div class='card-2'><img src='/images/gems/amethyst.png'></div> <div class='card-2'><img src='/images/gems/onyx.png'></div> <div class='card-2'><img src='/images/gems/topaz.png'></div> <div class='card-2'><img src='/images/gems/sapphire.png'></div> <div class='card-2'><img src='/images/gems/emerald.png'></div> <div class='card-2'><img src='/images/gems/ruby.png'></div> </div> <div class='cards'> <div class='card c-opal'><div class='gem-slot'></div><p>Opal</p><i>Mineraloid</i><i>SiO<sub>2</sub>·nH<sub>2</sub>O</i></div> <div class='card c-diamond'><div class='gem-slot'></div><p>Diamond</p><i>Native mineral</i><i>C<sub> </sub></i></div> <div class='card c-amethyst'><div class='gem-slot'></div><p>Amethyst</p><i>Tectosilicate mineral</i><i>SiO<sub>2</sub></i></div> <div class='card c-onyx'><div class='gem-slot'></div><p>Onyx</p><i>Tectosilicate mineral</i><i>SiO<sub>2</sub></i></div> <div class='card c-topaz'><div class='gem-slot'></div><p>Topaz</p><i>Nesosilicate</i><i>Al<sub>2</sub>SiO<sub>4</sub>(F, OH)<sub>2</sub></i></div> <div class='card c-sapphire'><div class='gem-slot'></div><p>Sapphire</p><i>Oxide mineral</i><i>Al<sub>2</sub>O<sub>3</sub></i></div> <div class='card c-emerald'><div class='gem-slot'></div><p>Emerald</p><i>Beryl variety</i><i>Be<sub>3</sub>Al<sub>2</sub>(SiO<sub>3</sub>)<sub>6</sub></i></div> <div class='card c-ruby'><div class='gem-slot'></div><p>Ruby</p><i>Oxide mineral</i><i>Al<sub>2</sub>O<sub>3</sub>:Cr</i></div> </div>")
                },
                "gems.html": {
                    readOnly: true,
                    starter: PAGE(LINK, "    <div class='gems'>\n        <img src='/images/gems/opal.png'>\n        <img src='/images/gems/diamond.png'>\n        <img src='/images/gems/amethyst.png'>\n        <img src='/images/gems/onyx.png'>\n        <img src='/images/gems/topaz.png'>\n        <img src='/images/gems/sapphire.png'>\n        <img src='/images/gems/emerald.png'>\n        <img src='/images/gems/ruby.png'>\n    </div>")
                },
                "style.css": {
                    blocks: {
                        properties: ["display", "grid-template-columns", "grid-template-rows", "justify-content", "gap", "order"],
                        selectors: [".gems"]
                    }
                },
                "hidden.css": {
                    hidden: true,
                    starter: "body { position: relative; }\n.cards { display: grid; grid-template-columns: auto auto auto; position: absolute; z-index: -1; top: 0; left: 0; right: 0; }\n .card { border: black solid 2px; text-align: center; width: 160px; height: 160px; display: flex; flex-direction: column; align-items: center; }\n.card-2 { margin: 2px; width: 160px; height: 160px; }\n.gem-slot { border: black 1px dotted; height: 64px; width: 64px; }\nimg { height: 64px; width: 64px; }\n p { font-weight: bold; }\n .gems { position: absolute; top: 0; right: 0; left: 0; }\n.gems div { display: flex; justify-content: center; width: 160px; }\n .gems div div { width: 64px; display: flex; justify-content: center; }\n .c-emerald p { color: green; }\n.c-ruby p { color: red }\n.c-sapphire p { color: blue }\n.c-opal p { color: pink; }\n.c-diamond p { color: gray; }\n.c-amethyst p { color: purple; }\n.c-topaz p { color: orange; }"
                }
            },
            checks: [
                {
                    label: "ex6.check0",
                    test: (doc, { style }) => isGrid(style(".gems", "display"))
                },
                {
                    label: "ex6.check1",
                    test: (doc) => allGems(doc, inSlot)
                },
                {
                    label: "ex6.check2",
                    test: (doc) => allGems(doc, centeredInSlot)
                }
            ],
            lesson: "ex6.lesson"
        },
        {
            title: "ex7.title",
            keep_code: [1, 6],
            dialogues: [
                {
                    character: "jhin.jpg",
                    name: "Jhin",
                    text: "ex7.dialogue0"
                }
            ],
            hints: [
                {
                    character: "archi.jpg",
                    text: "ex7.hint0"
                }
            ],
            files: {
                "index.html": {
                    hidden: true,
                    starter: PAGE(LINK, "<div class='gems'> <div class='card-2'><img src='/images/gems/opal.png'></div> <div class='card-2'><img src='/images/gems/diamond.png'></div> <div class='card-2'><img src='/images/gems/amethyst.png'></div> <div class='card-2'><img src='/images/gems/onyx.png'></div> <div class='card-2'><img src='/images/gems/topaz.png'></div> <div class='card-2'><img src='/images/gems/sapphire.png'></div> <div class='card-2'><img src='/images/gems/emerald.png'></div> <div class='card-2'><img src='/images/gems/ruby.png'></div> </div> <div class='cards'> <div class='card c-opal'><div class='gem-slot'></div><p>Opal</p><i>Mineraloid</i><i>SiO<sub>2</sub>·nH<sub>2</sub>O</i></div> <div class='card c-diamond'><div class='gem-slot'></div><p>Diamond</p><i>Native mineral</i><i>C<sub> </sub></i></div> <div class='card c-amethyst'><div class='gem-slot'></div><p>Amethyst</p><i>Tectosilicate mineral</i><i>SiO<sub>2</sub></i></div> <div class='card c-onyx'><div class='gem-slot'></div><p>Onyx</p><i>Tectosilicate mineral</i><i>SiO<sub>2</sub></i></div> <div class='card c-topaz'><div class='gem-slot'></div><p>Topaz</p><i>Nesosilicate</i><i>Al<sub>2</sub>SiO<sub>4</sub>(F, OH)<sub>2</sub></i></div> <div class='card c-sapphire'><div class='gem-slot'></div><p>Sapphire</p><i>Oxide mineral</i><i>Al<sub>2</sub>O<sub>3</sub></i></div> <div class='card c-emerald'><div class='gem-slot'></div><p>Emerald</p><i>Beryl variety</i><i>Be<sub>3</sub>Al<sub>2</sub>(SiO<sub>3</sub>)<sub>6</sub></i></div> <div class='card c-ruby'><div class='gem-slot'></div><p>Ruby</p><i>Oxide mineral</i><i>Al<sub>2</sub>O<sub>3</sub>:Cr</i></div> </div>")
                },
                "gems.html": {
                    readOnly: true,
                    starter: PAGE(LINK, "    <div class='gems'>\n        <img src='/images/gems/opal.png'>\n        <img src='/images/gems/diamond.png'>\n        <img src='/images/gems/amethyst.png'>\n        <img src='/images/gems/onyx.png'>\n        <img src='/images/gems/topaz.png'>\n        <img src='/images/gems/sapphire.png'>\n        <img src='/images/gems/emerald.png'>\n        <img src='/images/gems/ruby.png'>\n    </div>")
                },
                "style.css": {
                    blocks: {
                        properties: ["display", "grid-template-columns", "grid-template-rows", "justify-content", "gap", "order"],
                        selectors: [".gems"]
                    }
                },
                "hidden.css": {
                    hidden: true,
                    starter: "body { position: relative; }\n.cards { display: grid; grid-template-columns: auto auto auto; justify-content: space-between; gap: 10px; position: absolute; z-index: -1; top: 0; left: 0; right: 0; }\n .card { border: black solid 2px; text-align: center; width: 160px; height: 160px; display: flex; flex-direction: column; align-items: center; }\n.card-2 { margin: 2px; width: 160px; height: 160px; }\n.gem-slot { border: black 1px dotted; height: 64px; width: 64px; }\nimg { height: 64px; width: 64px; }\n p { font-weight: bold; }\n .gems { position: absolute; top: 0; right: 0; left: 0; }\n.gems div { display: flex; justify-content: center; width: 160px; }\n .gems div div { width: 64px; display: flex; justify-content: center; }\n .c-emerald p { color: green; }\n.c-ruby p { color: red }\n.c-sapphire p { color: blue }\n.c-opal p { color: pink; }\n.c-diamond p { color: gray; }\n.c-amethyst p { color: purple; }\n.c-topaz p { color: orange; }"
                }
            },
            checks: [
                {
                    label: "ex7.check0",
                    test: (doc, { style }) => isGrid(style(".gems", "display"))
                },
                {
                    label: "ex7.check1",
                    test: (doc) => allGems(doc, inSlot)
                },
                {
                    label: "ex7.check2",
                    test: (doc) => allGems(doc, centeredInSlot)
                }
            ],
            lesson: "ex7.lesson"
        },
        {
            title: "ex8.title",
            keep_code: [1, 7],
            dialogues: [
                {
                    name: "Gabbro",
                    character: "gabbro.webp",
                    text: "ex8.dialogue0"
                },
                {
                    text: "ex8.dialogue1"
                }
            ],
            hints: [
                {
                    character: "archi.jpg",
                    text: "ex8.hint0"
                },
                {
                    character: "archi.jpg",
                    text: "ex8.hint1"
                }
            ],
            files: {
                "index.html": {
                    hidden: true,
                    starter: PAGE(LINK, "<!DOCTYPE html><html><head><link rel='stylesheet' href='style.css'></head><body><div class='gems'><div class='card-2' id='diamond'>    <div>        <img src='/images/gems/diamond.png'>    </div>    <p>Test</p>    <i>Test</i>    <i>A<sub>0</sub></i></div><div class='card-2' id='opal'>    <div>    <img src='/images/gems/opal.png'>                </div>    <p>Test</p>    <i>Test</i>    <i>A<sub>0</sub></i></div><div class='card-2' id='topaz'>    <div>    <img src='/images/gems/topaz.png'>    </div>    <p>Test</p>    <i>Test</i>    <i>A<sub>0</sub></i></div><div class='card-2' id='amethyst'>    <div>    <img src='/images/gems/amethyst.png'>    </div>    <p>Test</p>    <i>Test</i>    <i>A<sub>0</sub></i></div><div class='card-2' id='ruby'>    <div>    <img src='/images/gems/ruby.png'>    </div>    <p>Test</p>    <i>Test</i>    <i>A<sub>0</sub></i></div><div class='card-2' id='emerald'>    <div>    <img src='/images/gems/emerald.png'>    </div>    <p>Test</p>    <i>Test</i>    <i>A<sub>0</sub></i></div><div class='card-2' id='sapphire'>    <div>    <img src='/images/gems/sapphire.png'>    </div>    <p>Test</p>    <i>Test</i>    <i>A<sub>0</sub></i></div><div class='card-2' id='onyx'>    <div>    <img src='/images/gems/onyx.png'>    </div>    <p>Test</p>    <i>Test</i>    <i>A<sub>0</sub></i></div></div><div class='cards'><div class='card c-opal'><div class='gem-slot'></div><p>Opal</p><i>Mineraloid</i><i>SiO<sub>2</sub>·nH<sub>2</sub>O</i></div><div class='card c-topaz'><div class='gem-slot'></div><p>Topaz</p><i>Nesosilicate</i><i>Al<sub>2</sub>SiO<sub>4</sub>(F, OH)<sub>2</sub></i></div><div class='card c-amethyst'><div class='gem-slot'></div><p>Amethyst</p><i>Tectosilicate mineral</i><i>SiO<sub>2</sub></i></div><div class='card c-ruby'><div class='gem-slot'></div><p>Ruby</p><i>Oxide mineral</i><i>Al<sub>2</sub>O<sub>3</sub>:Cr</i></div><div class='card c-emerald'><div class='gem-slot'></div><p>Emerald</p><i>Beryl variety</i><i>Be<sub>3</sub>Al<sub>2</sub>(SiO<sub>3</sub>)<sub>6</sub></i></div><div class='card c-sapphire'><div class='gem-slot'></div><p>Sapphire</p><i>Oxide mineral</i><i>Al<sub>2</sub>O<sub>3</sub></i></div><div class='card c-onyx'><div class='gem-slot'></div><p>Onyx</p><i>Tectosilicate mineral</i><i>SiO<sub>2</sub></i></div><div class='card c-diamond'><div class='gem-slot'></div><p>Diamond</p><i>Native mineral</i><i>C</i></div></div></body></html>")                },
                "gems.html": {
                    readOnly: true,
                    starter: PAGE(LINK, "    <div class='gems'>\n        <img id='diamond' src='/images/gems/diamond.png'>\n        <img id='opal' src='/images/gems/opal.png'>\n        <img id='topaz' src='/images/gems/topaz.png'>\n        <img id='amethyst' src='/images/gems/amethyst.png'>\n        <img id='ruby' src='/images/gems/ruby.png'>\n        <img id='emerald' src='/images/gems/emerald.png'>\n        <img id='sapphire' src='/images/gems/sapphire.png'>\n        <img id='onyx' src='/images/gems/onyx.png'>\n    </div>")
                },
                "style.css": {
                    blocks: {
                        properties: ["display", "grid-template-columns", "grid-template-rows", "justify-content", "gap", "order"],
                        selectors: [".gems", "#diamond", "#opal", "#topaz", "#amethyst", "#ruby", "#emerald", "#sapphire", "#onyx"]
                    }
                },
                "hidden.css": {
                    hidden: true,
                    starter: ".gems { height: 800px; } body {position: relative;}.cards {display: grid;grid-template-columns: auto auto auto;grid-template-rows: 25% 50% 25%;height: 800px;justify-content: center;gap: 10px;position: absolute;z-index: -1;top: 0;left: 0;right: 0;}.card {border: black solid 2px;text-align: center;display: flex;width: 160px;flex-direction: column;align-items: center;justify-content: center;}.card-2 {margin: 2px;display: flex;flex-direction: column;align-items: center;text-align: center;justify-content: center;width: 160px;}.gem-slot {border: black 1px dotted;height: 64px;width: 64px;}img {height: 64px;width: 64px;}p {font-weight: bold;}.gems {position: absolute;top: 0;left: 0;right: 0;}.gems p {opacity: 0;}.gems i {opacity: 0;}.gems div {display: flex;justify-content: center;}.gems div div {width: 64px;display: flex;justify-content: center;}.c-emerald p {color: green;}.c-ruby p {color: red;}.c-sapphire p {color: blue;}.c-opal p {color: pink;}.c-diamond p {color: gray;}.c-amethyst p {color: purple;}.c-topaz p {color: orange;}"                }
            },
            checks: [
                {
                    label: "ex8.check0",
                    test: (doc, { style }) => isGrid(style(".gems", "display"))
                },
                {
                    label: "ex8.check1",
                    test: (doc) => allGems(doc, inSlot)
                },
                {
                    label: "ex8.check2",
                    test: (doc) => allGems(doc, centeredInSlot)
                }
            ],
            lesson: "ex8.lesson"
        },
        {
            title: "ex9.title",
            keep_code: [0, 14],
            dialogues: [
                {
                    name: "Gabbro",
                    character: "gabbro.webp",
                    text: "ex9.dialogue0"
                },
                {
                    name: "Iroh",
                    character: "iroh.jpg",
                    text: "ex9.dialogue1"
                },
                {
                    name: "Gabbro",
                    character: "gabbro.webp",
                    text: "ex9.dialogue2"
                },
                {
                    name: "Iroh",
                    character: "iroh.jpg",
                    text: "ex9.dialogue3"
                },
                {
                    name: "Jhin",
                    character: "jhin.jpg",
                    text: "ex9.dialogue4"
                },
                {
                    name: "Haku",
                    character: "haku.jpg",
                    text: "ex9.dialogue5"
                }
            ],
            hints: [
                {
                    character: "archi.jpg",
                    text: "ex9.hint0"
                }
            ],
            files: {
                "index.html": {
                    blocks: { palette: ["button", "details", "div", "form", "h1", "h2", "h3", "img", "input", "label", "li", "p", "summary", "ul"], attributes: true }
                },
                "style.css": { 
                    blocks: { properties: ["align-items", "background-color", "background-image", "border", "border-radius", "color", "font-style", "font-weight", "justify-content", "margin", "padding", "text-align"] }
                 },
            },
            checks: [
                {
                    label: "ex9.check0",
                    test: (doc) => isLast(doc, sectionTitled(doc, "refund policy"))
                },
                {
                    label: "ex9.check1",
                    test: (doc) => [...(sectionTitled(doc, "refund policy")?.querySelectorAll("ul, ol") ?? [])]
                        .some((list) => [...list.children].filter((item) => item.tagName === "LI" && words(item.textContent) !== "").length >= 3)
                }
            ],
            lesson: "ex9.lesson"
        },
        {
            title: "ex10.title",
            keep_code: [1, 9],
            dialogues: [
                {
                    name: "Jhin",
                    character: "jhin.jpg",
                    text: "ex10.dialogue0"
                },
                {
                    name: "Iroh",
                    character: "iroh.jpg",
                    text: "ex10.dialogue1"
                },
                {
                    name: "Gabbro",
                    character: "gabbro.webp",
                    text: "ex10.dialogue2"
                },
                {
                    name: "Haku",
                    character: "haku.jpg",
                    text: "ex10.dialogue3"
                },
                {
                    text: "ex10.dialogue4"
                },
                {
                    name: "Gabbro",
                    character: "gabbro.webp",
                    text: "ex10.dialogue5"
                }
            ],
            hints: [
                {
                    character: "archi.jpg",
                    text: "ex10.hint0"
                }
            ],
            files: {
                "index.html": {
                    blocks: { palette: ["button", "details", "div", "form", "h1", "h2", "h3", "iframe", "img", "input", "label", "li", "p", "summary", "ul"], attributes: true }
                },
                "style.css": { 
                    blocks: { properties: ["align-items", "background-color", "background-image", "border", "border-radius", "color", "font-style", "font-weight", "justify-content", "margin", "padding", "text-align"] }
                 },
            },
            checks: [
                {
                    label: "ex10.check0",
                    test: (doc) => {
                        // after the title, right before "Our items"
                        const who = sectionTitled(doc, "who");
                        const items = sectionTitled(doc, "our items");
                        return before(doc.querySelector("h1"), who) && (!items || nextSection(doc, who) === items);
                    }
                },
                {
                    label: "ex10.check1",
                    test: (doc) => workingVideos(doc).length > 0
                },
                {
                    label: "ex10.check2",
                    test: (doc) => workingVideos(doc).some((video) => hasSize(video, 550, 320))
                }
            ],
            lesson: "ex10.lesson"
        },
        {
            title: "ex11.title",
            keep_code: [1, 10],
            dialogues: [
                {
                    name: "Gabbro",
                    character: "gabbro.webp",
                    text: "ex11.dialogue0"
                },
                {
                    name: "Iroh",
                    character: "iroh.jpg",
                    text: "ex11.dialogue1"
                },
                {
                    name: "Haku",
                    character: "haku.jpg",
                    text: "ex11.dialogue2"
                },
                {
                    name: "Jhin",
                    character: "jhin.jpg",
                    text: "ex11.dialogue3"
                }
            ],
            hints: [
                {
                    character: "archi.jpg",
                    text: "ex11.hint0"
                }
            ],
            files: {
                "index.html": {
                    blocks: { palette: ["button", "details", "div", "form", "h1", "h2", "h3", "iframe", "img", "input", "label", "li", "p", "summary", "ul"], attributes: true },
                    solution: PAGE(LINK, "<h2>Example 1</h2> <div id='ex_1'> <div>Monday</div> <div>10h-18h</div> <div>Tuesday</div> <div>11h-21h</div> <div>Wednesday</div> <div>13h-14h</div> <div>Thursday</div> <div>19h-23h</div> <div>Friday</div> <div>1h-6h</div> <div>Saturday</div> <div>2h-23h59</div> <div>Sunday</div> <div>Closed</div> </div> <h2>Example 2</h2> <div id='ex_2'> <div>Monday</div> <div>Tuesday</div> <div>Wednesday</div> <div>Thursday</div> <div>Friday</div> <div>Saturday</div> <div>Sunday</div> <div>10h-18h</div> <div>11h-21h</div> <div>13h-14h</div> <div>19h-23h</div> <div>1h-6h</div> <div>2h-23h59</div> <div>Closed</div> </div>")
                },
                "style.css": {
                    solution: "#ex_1 {display: grid; grid-template-columns: auto auto; grid-template-rows: auto auto auto auto auto auto auto; } #ex_1 div { border: 1px solid black; background-color: #d4def7; padding: 10px; } #ex_2 { display: grid; grid-template-columns: auto auto auto auto auto auto auto; grid-template-rows: auto auto; } #ex_2 div { border: 1px solid black; background-color: #d4def7; padding: 10px; }",
                    blocks: { properties: ["align-items", "background-color", "background-image", "border", "border-radius", "color", "display", "font-style", "font-weight", "grid-template-columns", "grid-template-rows", "justify-content", "margin", "padding", "text-align"] }
                },
                // "setup.css": { hidden: false }
            },
            checks: [
                {
                    label: "ex11.check0",
                    test: (doc) => {
                        const hours = sectionTitled(doc, "opening hours");
                        return !!hours && nextSection(doc, hours) === sectionTitled(doc, "faq");
                    }
                },
                {
                    label: "ex11.check1",
                    test: (doc, { style }) => {
                        // the table, or each of its cells, has a background color
                        const hours = hoursTable(doc);
                        if (!hours)
                            return false;
                        const colored = (cell) => {
                            for (let el = cell; el && el !== hours.table; el = el.parentElement)
                                if (hasBackground(style, el))
                                    return true;
                            return false;
                        };
                        return hasBackground(style, hours.table) || hours.cells.every(colored);
                    }
                },
                {
                    label: "ex11.check2",
                    test: (doc) => lined(hoursTable(doc)?.days ?? [])
                },
                {
                    label: "ex11.check3",
                    test: (doc) => {
                        const hours = hoursTable(doc);
                        return !!hours && lined(hours.hours) && !lined([...hours.days, ...hours.hours]);
                    }
                },
                {
                    label: "ex11.check4",
                    test: (doc, { style }) => {
                        // the table, or a block inside it that holds cells, is a flex or grid container
                        const hours = hoursTable(doc);
                        return !!hours && [hours.table, ...hours.table.querySelectorAll("*")].some((el) =>
                            (isFlex(style(el, "display")) || isGrid(style(el, "display"))) && hours.cells.some((cell) => el.contains(cell) && el !== cell));
                    }
                }
            ],
            lesson: "ex11.lesson"
        },
        {
            title: "ex12.title",
            keep_code: [1, 11],
            dialogues: [
                {
                    name: "Jhin",
                    character: "jhin.jpg",
                    text: "ex12.dialogue0"
                },
                {
                    name: "Gabbro",
                    character: "gabbro.webp",
                    text: "ex12.dialogue1"
                },
                {
                    name: "Iroh",
                    character: "iroh.jpg",
                    text: "ex12.dialogue2"
                },
                {
                    text: "ex12.dialogue3"
                },
                {
                    name: "Gabbro",
                    character: "gabbro.webp",
                    text: "ex12.dialogue4"
                },
                {
                    text: "ex12.dialogue5"
                },
                {
                    name: "Haku",
                    character: "haku.jpg",
                    text: "ex12.dialogue6"
                },
                {
                    name: "Iroh",
                    character: "iroh.jpg",
                    text: "ex12.dialogue7"
                },
                {
                    name: "Jhin",
                    character: "jhin.jpg",
                    text: "ex12.dialogue8"
                },
                {
                    name: "Gabbro",
                    character: "gabbro.webp",
                    text: "ex12.dialogue9"
                },
                {
                    name: "Iroh",
                    character: "iroh.jpg",
                    text: "ex12.dialogue10"
                },
                {
                    name: "Jhin",
                    character: "jhin.jpg",
                    text: "ex12.dialogue11"
                },
                {
                    name: "Haku",
                    character: "haku.jpg",
                    text: "ex12.dialogue12"
                },
                {
                    text: "ex12.dialogue13"
                }
            ],
            hints: [
                {
                    character: "archi.jpg",
                    text: "ex12.hint0"
                }
            ],
            files: {
                "index.html": {
                    blocks: { palette: ["button", "br", "details", "div", "form", "h1", "h2", "h3", "iframe", "img", "input", "label", "li", "option", "p", "textarea", "select", "summary", "ul"], attributes: true },
                    solution: PAGE(LINK, "<form><label for='user'>ID: </label><input id='user' type='text' required size=1 placeholder='please enter your first name with your name and username'><br><br><label for='type-complaint'>Type of complaint: </label><select required id='type-complaint'><option selected disabled></option><option disabled>my package was lost</option><option disabled>i didn't find what i was looking for</option><option disabled>the price is too high</option><option disabled>the service is bad</option><option>your shop is the best</option></select><br><br><label for='range-input'>?: </label><input type='range' required id='range-input'><br><br><label for='num-input'>amount of money requested: </label><input type='number' min=0 max=10 step=0.0001 value=0 id='num-input' required><br><br><label for='textarea-input'>tell us more:</label><textarea required id='textarea-input' minlength=524288 ></textarea><br><br><label for='file-input'>Add some proof: </label><input type='file' required accept='.a'><br><br><div class='stage'><div class='left'></div><div class='right'></div><button class='complaint-btn' tabindex='-1'>Submit</button></div><input type='submit'></form>")
                },
                "style.css": {
                    solution: ".stage { position: relative; display: grid; grid-template-columns: 1fr 1fr; height: 50px; } .complaint-btn { width: 60px; position: absolute; left: 5%; right: 5%; transform: translate(-50%, -50%); pointer-events: none; transition: left .25s; } .left:hover ~ .complaint-btn { left: 80% } .right:hover ~ .complaint-btn { left: 20% }",
                    blocks: { properties: ["align-items", "background-color", "background-image", "border", "border-radius", "color", "display", "font-style", "font-weight", "grid-template-columns", "grid-template-rows", "justify-content", "margin", "padding", "text-align"] }
                },
            },
            checks: [
                {
                    label: "ex12.check0",
                    test: (doc) => isLast(doc, sectionTitled(doc, "complaints"))
                },
                {
                    label: "ex12.check1",
                    test: (doc) => {
                        const form = sectionTitled(doc, "complaints")?.querySelector("form");
                        const fields = formFields(form);
                        return fields.length > 0 && fields.every((field) => captionOf(field) !== "");
                    }
                },
                {
                    label: "ex12.check2",
                    test: (doc) => formButtons(sectionTitled(doc, "complaints")?.querySelector("form")).length > 0
                },
                {
                    label: "ex12.check3",
                    // <input type="text" size="1" required>
                    test: (doc) => complaintFields(doc, "input").some((input) => input.type === "text" && attr(input, "size") === "1" && input.required)
                },
                {
                    label: "ex12.check4",
                    // <select required> with at least 3 <option>, 2 of them disabled
                    test: (doc) => complaintFields(doc, "select").some((select) => {
                        if (!select.required)
                            return false;
                        const options = [...select.querySelectorAll("option")];
                        return options.length >= 3 && options.filter((option) => option.hasAttribute("disabled")).length >= 2;
                    })
                },
                {
                    label: "ex12.check5",
                    // <input type="range" required>
                    test: (doc) => complaintFields(doc, "input").some((input) => input.type === "range" && input.hasAttribute("required"))
                },
                {
                    label: "ex12.check6",
                    // <input type="number" max="..." step="..." required>
                    test: (doc) => complaintFields(doc, "input").some((input) => input.type === "number" && attr(input, "max") !== "" && attr(input, "step") !== "" && input.required)
                },
                {
                    label: "ex12.check7",
                    // <textarea minlength="100000" required> (or more)
                    test: (doc) => complaintFields(doc, "textarea").some((textarea) => Number(attr(textarea, "minlength")) >= 100000 && textarea.required)
                },
                {
                    label: "ex12.check8",
                    // <input type="file" accept="..." required>
                    test: (doc) => complaintFields(doc, "input").some((input) => input.type === "file" && attr(input, "accept") !== "" && input.required)
                },
                {
                    label: "ex12.check9",
                    bonus: true,
                    test: (doc) => {
                        // a ":hover" rule moves the button: ".left:hover ~ .btn { left: 80%; }"
                        const MOVE = ["left", "right", "top", "bottom", "inset", "transform", "translate", "margin-left", "margin-right", "margin-top", "margin-bottom"];
                        return formButtons(sectionTitled(doc, "complaints")?.querySelector("form"))
                            .some((button) => stateRules(doc, button, ":hover").some((rule) => setsAny(rule, MOVE)));
                    }
                }
            ],
            lesson: "ex12.lesson"
        },
        {
            title: "ex13.title",
            keep_code: [1, 12],
            dialogues: [
                {
                    name: "Gabbro",
                    character: "gabbro.webp",
                    text: "ex13.dialogue0"
                },
                {
                    text: "ex13.dialogue1"
                },
                {
                    text: "ex13.dialogue2"
                },
                {
                    name: "Jhin",
                    character: "jhin.jpg",
                    text: "ex13.dialogue3"
                },
                {
                    name: "Gabbro",
                    character: "gabbro.webp",
                    text: "ex13.dialogue4"
                },
                {
                    name: "Haku",
                    character: "haku.jpg",
                    text: "ex13.dialogue5"
                },
                {
                    name: "Gabbro",
                    character: "gabbro.webp",
                    text: "ex13.dialogue6"
                },
                {
                    text: "ex13.dialogue7"
                }
            ],
            hints: [
                {
                    character: "archi.jpg",
                    text: "ex13.hint0"
                },
                {
                    character: "archi.jpg",
                    text: "ex13.hint1"
                },
                {
                    character: "archi.jpg",
                    text: "ex13.hint2"
                },

                {
                    character: "archi.jpg",
                    text: "ex13.hint3"
                }
            ],
            files: {
                "index.html": {
                    blocks: { palette: ["a", "button", "br", "details", "div", "form", "h1", "h2", "h3", "iframe", "img", "input", "label", "li", "option", "p", "textarea", "select", "summary", "ul"], attributes: true },
                    solution: PAGE(LINK, '<div class="reward_ad"><div style="display: flex; justify-content: end; margin: 0px;"><button class="ad-btn">x</button></div><h2 style="margin-top: 0px">CONGRATULATIONS YOU ARE OUR WINNER!</h2><p>Choose one of the following rewards!</p><div id="rewards_chest"><a class="bundle" href="https://fr.wikipedia.org/wiki/Nordlandshest"><img class="chest" src="/images/chest_closed.png"><img class="reward" src="/images/feather.png"></a><a class="bundle" href="https://en.wikipedia.org/wiki/First-class_cricket"><img class="chest" src="/images/chest_closed.png"> <img class="reward" src="/images/gemstone.png"></a><a class="bundle" href="https://en.wikipedia.org/wiki/Hammer"><img class="chest" src="/images/chest_closed.png"><img class="reward" src="/images/ring.png"></a></div></div>')
                },
                "style.css": {
                    solution: "img { width: 50px; height: 50px; } .reward_ad { border: 1px solid black; margin: 15px 0px; padding: 5px; background-color: white; } #rewards_chest { display: flex; justify-content: space-evenly; } .bundle .reward { display: none } .bundle:hover .reward { display: block } .bundle:hover .chest { display: none; } .ad-btn { background-color: #fffafa; border: none; } .ad-btn:active { background-color: red; }",
                    blocks: { properties: ["align-items", "background-color", "background-image", "border", "border-radius", "color", "cursor", "display", "font-style", "font-weight", "grid-template-columns", "grid-template-rows", "justify-content", "margin", "padding", "text-align"] }
                },
            },
            checks: [
                {
                    label: "ex13.check0",
                    test: (doc) => adBanner(doc) !== null
                },
                {
                    label: "ex13.check1",
                    test: (doc, { style }) => {
                        const ad = adBanner(doc);
                        return hasBorder(style, ad) && hasBackground(style, ad) && backgroundOf(style, ad) !== pageBackground(style, doc);
                    }
                },
                {
                    label: "ex13.check2",
                    test: (doc) => !!adBanner(doc)?.querySelector("h1, h2, h3, h4, h5, h6") && !!adBanner(doc)?.querySelector("p")
                },
                {
                    label: "ex13.check3",
                    test: (doc) => [...(adBanner(doc)?.querySelectorAll("button, input[type='button' i], input[type='submit' i]") ?? [])]
                        .some((button) => stateRules(doc, button, ":active").some((rule) =>
                            ["background-color", "background", "color"].some((property) => isRed(colorValue(doc, rule.style.getPropertyValue(property))))))
                },
                {
                    label: "ex13.check4",
                    test: (doc) => !!adBanner(doc)?.querySelector("a[href] img")
                },
                {
                    label: "ex13.check5",
                    test: (doc) => [...(adBanner(doc)?.querySelectorAll("a[href] img") ?? [])].some((img) =>
                        // a ":hover" rule changes the image (not only the cursor)
                        stateRules(doc, img, ":hover").some((rule) => [...rule.style].some((property) => property !== "cursor")))
                }
            ],
            lesson: "ex13.lesson"
        },
        {
            title: "ex14.title",
            keep_code: [1, 13],
            dialogues: [
                {
                    name: "Jhin",
                    character: "jhin.jpg",
                    text: "ex14.dialogue0"
                },
                {
                    name: "Haku",
                    character: "haku.jpg",
                    text: "ex14.dialogue1"
                },
                {
                    name: "Gabbro",
                    character: "gabbro.webp",
                    text: "ex14.dialogue2"
                },
                {
                    name: "Iroh",
                    character: "iroh.jpg",
                    text: "ex14.dialogue3"
                }
            ],
            hints: [

            ],
            files: {
                "index.html": {
                    blocks: { palette: ["a", "button", "br", "details", "div", "form", "h1", "h2", "h3", "iframe", "img", "input", "label", "li", "option", "p", "textarea", "select", "summary", "ul"], attributes: true },

                },
                "style.css": { 
                    blocks: { properties: ["align-items", "background-color", "background-image", "border", "border-radius", "color", "cursor", "display", "font-style", "font-weight", "grid-template-columns", "grid-template-rows", "justify-content", "margin", "padding", "text-align"] }
                },
            },
            checks: [
                {
                    label: "ex14.check0",
                    test: (doc) => true
                }
            ],
            lesson: "ex14.lesson"
        }
    ]
}