/* Managing Rok: a small 3D management game for knez.io.
   Loaded on demand, after three.js, when the visitor presses Play. */
(function () {
'use strict';

const SPRINTS = 5;
const SPRINT_LEN = 30;
const SPAWN_EVERY = [1.9, 1.5, 1.2, 1.0, 0.85];
const SERVER = { x: 5.3, z: 0 };
const COFFEE = { x: -5.4, z: -2.9 };
const MEETING = { x: -4.2, z: 2.9 };
const HI_KEY = 'managingrok.hi';

const INVITES = [
    ['Marketing', 'Quick sync?'],
    ['Procurement', 'Sync about the sync'],
    ['Someone you have never met', 'Roadmap alignment (2 hours)'],
    ['Strategy', 'Brainstorm: should we add blockchain?'],
    ['A stakeholder', 'Pre-meeting for Thursday’s meeting'],
    ['Sales', 'Can he just hop on a call?'],
    ['Brand', 'All-hands: new logo reveal'],
    ['Agile coach', 'Retro of the retro'],
    ['Finance', 'Estimating the estimates'],
    ['Facilities', 'Mandatory fun: desk yoga']
];
const QUIPS = {
    start: ['Right. What’s broken?', 'Assign me something.'],
    kill: ['Fixed.', 'Shipped.', 'Next.', 'Who wrote this? Oh. Me.', 'Tests pass.', 'Deployed.'],
    coffee: ['Coffee.', 'One sec.'],
    brewed: ['Better.', 'Back to it.'],
    tired: ['Need coffee…', 'Running on fumes.'],
    meeting: ['This could have been an email.', 'Can everyone see my screen?', 'Let’s take that offline.'],
    back: ['What did I miss?', 'Forty minutes. Gone.'],
    declined: ['Thank you.', 'Good call.'],
    agent: ['Now we’re talking.', 'I’ll review their PRs.'],
    idle: ['Tap a bug and I’ll fix it.', 'Waiting on tickets.']
};
const PERKS = [
    { id: 'agent', title: 'Give him AI agents', desc: 'Adds an agent that fixes bugs on its own.' },
    { id: 'meetings', title: 'Cancel the standing meetings', desc: 'Far fewer invites from now on.' },
    { id: 'coffee', title: 'Buy the good coffee', desc: 'Each cup lasts twice as long.' },
    { id: 'iac', title: 'Infrastructure as code', desc: 'Restores 30% uptime and slows every bug.' }
];

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const rand = (a, b) => a + Math.random() * (b - a);
const el = (tag, cls, html) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
};
const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
};

function mount(root) {
    const T = window.THREE;
    const coarse = window.matchMedia('(pointer: coarse)').matches;

    /* ---------- DOM ---------- */
    const canvas = el('canvas', 'mr-canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Office floor. Bugs crawl towards the production server. Tap a bug to send Rok after it.');
    const hud = el('div', 'mr-hud',
        '<div class="mr-stat"><span>Sprint</span><b data-k="sprint"></b><i class="mr-bar"><i data-k="time"></i></i></div>' +
        '<div class="mr-stat"><span>Uptime</span><b data-k="uptime"></b><i class="mr-bar"><i data-k="upbar"></i></i></div>' +
        '<button type="button" class="mr-stat mr-coffee" data-k="coffeebtn" title="Send him for coffee (C)"><span>Coffee</span><b data-k="energy"></b><i class="mr-bar"><i data-k="enbar"></i></i></button>' +
        '<div class="mr-stat"><span>Fixed</span><b data-k="fixed"></b><i class="mr-agents" data-k="agents"></i></div>');
    const bubble = el('div', 'mr-bubble');
    bubble.hidden = true;
    const invite = el('div', 'mr-invite',
        '<p class="mr-invite-from" data-k="from"></p><p class="mr-invite-title" data-k="title"></p>' +
        '<div class="mr-invite-actions"><button type="button" data-k="decline"></button><button type="button" data-k="accept">Accept</button></div>' +
        '<i class="mr-bar"><i data-k="invbar"></i></i>');
    invite.hidden = true;
    invite.setAttribute('role', 'status');
    const overlay = el('div', 'mr-overlay');
    overlay.hidden = true;
    root.append(canvas, hud, bubble, invite, overlay);
    const $ = (k) => root.querySelector('[data-k="' + k + '"]');

    /* ---------- renderer and scene ---------- */
    const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;

    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-8, 8, 5, -5, 0.1, 80);
    const CAM = new T.Vector3(-2.5, 13, 12);

    scene.add(new T.HemisphereLight(0xffffff, 0x6f6496, 0.5));
    const sun = new T.DirectionalLight(0xfff2dd, 0.5);
    sun.position.set(-6, 12, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 8, bottom: -8, near: 1, far: 30 });
    sun.shadow.bias = -0.002;
    scene.add(sun);

    const mats = {};
    const mat = (c) => mats[c] || (mats[c] = new T.MeshLambertMaterial({ color: c }));
    const box = (w, h, d, color, x, y, z, parent) => {
        const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat(color));
        m.position.set(x, y, z);
        m.castShadow = true;
        (parent || scene).add(m);
        return m;
    };
    const label = (text, w, h, fg) => {
        const c = document.createElement('canvas');
        c.width = 256; c.height = 96;
        const g = c.getContext('2d');
        g.fillStyle = fg;
        g.font = '800 64px system-ui, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(text, 128, 52);
        const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true }));
        return m;
    };

    /* floor */
    const floor = box(15, 0.4, 10, 0xddd6ee, 0, -0.2, 0);
    floor.castShadow = false; floor.receiveShadow = true;
    box(15.3, 0.35, 10.3, 0x35177f, 0, -0.5, 0).castShadow = false;
    for (let i = -6; i <= 6; i += 2) {
        const l = box(0.03, 0.01, 10, 0xcbc2e2, i, 0.006, 0); l.castShadow = false;
    }
    for (let i = -4; i <= 4; i += 2) {
        const l = box(15, 0.01, 0.03, 0xcbc2e2, 0, 0.006, i); l.castShadow = false;
    }

    /* production server */
    const rack = box(1.2, 2.3, 1.7, 0x1d1a2b, 6.3, 1.15, 0);
    const leds = [];
    for (let r = 0; r < 4; r++) {
        box(0.04, 0.3, 1.4, 0x2c2840, 5.69, 0.45 + r * 0.5, 0).castShadow = false;
        const led = new T.Mesh(new T.BoxGeometry(0.05, 0.08, 0.08), new T.MeshBasicMaterial({ color: 0x4ade80 }));
        led.position.set(5.66, 0.45 + r * 0.5, 0.55);
        scene.add(led); leds.push(led);
    }
    const prod = label('PROD', 1.5, 0.56, '#ffffff');
    prod.position.set(6.3, 2.32, 0); prod.rotation.x = -Math.PI / 2;
    scene.add(prod);
    void rack;

    /* coffee corner */
    box(2.0, 0.9, 0.8, 0xb98a5e, -5.6, 0.45, -4.2);
    box(0.55, 0.7, 0.5, 0x23202f, -5.9, 1.25, -4.2);
    box(0.3, 0.06, 0.3, 0xd9480f, -5.9, 1.63, -4.2).castShadow = false;
    box(0.2, 0.22, 0.2, 0xffffff, -5.15, 1.01, -4.1);
    const coffeeRing = new T.Mesh(new T.RingGeometry(0.55, 0.7, 28), new T.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.0 }));
    coffeeRing.rotation.x = -Math.PI / 2;
    coffeeRing.position.set(COFFEE.x, 0.02, COFFEE.z);
    scene.add(coffeeRing);

    /* meeting corner */
    const rug = box(3.4, 0.02, 2.8, 0xc9bdf0, -4.9, 0.01, 3.3); rug.castShadow = false; rug.receiveShadow = true;
    const table = new T.Mesh(new T.CylinderGeometry(0.85, 0.85, 0.1, 20), mat(0xf7f5fb));
    table.position.set(-5.3, 0.75, 3.5); table.castShadow = true; scene.add(table);
    box(0.14, 0.7, 0.14, 0x8f88a8, -5.3, 0.35, 3.5);
    [[-6.5, 3.5], [-5.3, 4.6], [-5.3, 2.4]].forEach(([x, z]) => {
        box(0.5, 0.1, 0.5, 0x6d28d9, x, 0.45, z);
        box(0.08, 0.45, 0.08, 0x4b4560, x, 0.22, z);
    });

    /* desks and a plant */
    [[0.2, -4.2], [3.0, -4.2]].forEach(([x, z]) => {
        box(1.9, 0.08, 0.9, 0xf7f5fb, x, 0.8, z);
        box(0.08, 0.8, 0.8, 0x8f88a8, x - 0.85, 0.4, z);
        box(0.08, 0.8, 0.8, 0x8f88a8, x + 0.85, 0.4, z);
        box(0.9, 0.55, 0.06, 0x1d1a2b, x, 1.2, z - 0.2);
        box(0.8, 0.45, 0.02, 0x7c5cf0, x, 1.2, z - 0.16).castShadow = false;
    });
    box(0.5, 0.5, 0.5, 0xc2734a, 6.6, 0.25, 4.2);
    const leaves = new T.Mesh(new T.ConeGeometry(0.55, 1.3, 7), mat(0x2f9e63));
    leaves.position.set(6.6, 1.15, 4.2); leaves.castShadow = true; scene.add(leaves);

    /* ---------- Rok ---------- */
    const rok = { g: new T.Group(), state: 'idle', timer: 0, phase: 0, goMeeting: false, meetings: 0, idleT: 0 };
    (function buildRok() {
        const g = rok.g;
        const HAIR = 0x5a3a22, BEARD = 0x9a4526, SIDE = 0x74401f, SKIN = 0xe9b998, HOODIE = 0x4a22b0, JEANS = 0x2a2e3d;
        rok.legs = [-0.15, 0.15].map((x) => {
            const p = new T.Group(); p.position.set(x, 0.55, 0); g.add(p);
            box(0.24, 0.55, 0.26, JEANS, 0, -0.275, 0, p);
            box(0.26, 0.12, 0.36, 0xf4f2fa, 0, -0.5, 0.05, p);
            return p;
        });
        rok.body = new T.Group(); g.add(rok.body);
        box(0.66, 0.66, 0.4, HOODIE, 0, 0.88, 0, rok.body);
        box(0.3, 0.12, 0.06, 0x3a1a90, 0, 0.72, 0.21, rok.body).castShadow = false;
        rok.arms = [-0.42, 0.42].map((x) => {
            const p = new T.Group(); p.position.set(x, 1.16, 0); rok.body.add(p);
            box(0.18, 0.5, 0.2, HOODIE, 0, -0.25, 0, p);
            box(0.16, 0.14, 0.18, SKIN, 0, -0.56, 0, p);
            return p;
        });
        const head = new T.Group(); head.position.set(0, 1.5, 0); rok.body.add(head);
        rok.head = head;
        box(0.5, 0.5, 0.46, SKIN, 0, 0, 0, head);
        box(0.56, 0.18, 0.52, HAIR, 0, 0.3, 0, head);              // top
        box(0.56, 0.36, 0.12, HAIR, 0, 0.1, -0.22, head);          // back
        box(0.3, 0.08, 0.1, HAIR, 0.1, 0.24, 0.24, head);          // fringe
        box(0.07, 0.3, 0.3, SIDE, -0.255, 0.0, 0.02, head);        // sideburns blend hair into beard
        box(0.07, 0.3, 0.3, SIDE, 0.255, 0.0, 0.02, head);
        box(0.54, 0.24, 0.3, BEARD, 0, -0.2, 0.12, head);          // beard
        box(0.3, 0.06, 0.05, BEARD, 0, -0.06, 0.245, head);        // moustache
        box(0.14, 0.035, 0.03, 0xd98a7a, 0, -0.13, 0.275, head).castShadow = false;
        [-0.11, 0.11].forEach((x) => {
            box(0.07, 0.08, 0.03, 0x1b1622, x, 0.07, 0.235, head).castShadow = false;
            box(0.13, 0.035, 0.04, HAIR, x, 0.15, 0.24, head).castShadow = false;
        });
        g.scale.setScalar(1.12);
        scene.add(g);
    })();

    /* ---------- bugs ---------- */
    const bugs = [];
    const drones = [];
    const ringGeo = new T.RingGeometry(0.5, 0.62, 24);
    const ringMat = new T.MeshBasicMaterial({ color: 0xfbbf24 });
    function makeBug(kind, x, z, small) {
        const colors = { normal: [0xe5484d, 0xa3262b], creep: [0xa855f7, 0x6b21a8], legacy: [0x8a6a2f, 0x57401a] }[kind];
        const g = new T.Group();
        box(0.5, 0.26, 0.62, colors[0], 0, 0.24, 0, g);
        box(0.32, 0.2, 0.22, colors[1], 0, 0.22, 0.4, g);
        box(0.07, 0.07, 0.04, 0xffffff, -0.09, 0.27, 0.52, g).castShadow = false;
        box(0.07, 0.07, 0.04, 0xffffff, 0.09, 0.27, 0.52, g).castShadow = false;
        const legs = [];
        for (let i = 0; i < 6; i++) {
            const side = i < 3 ? -1 : 1;
            const p = new T.Group();
            p.position.set(side * 0.25, 0.2, -0.2 + (i % 3) * 0.2);
            const leg = box(0.26, 0.05, 0.05, colors[1], side * 0.13, -0.06, 0, p);
            leg.castShadow = false;
            g.add(p); legs.push(p);
        }
        const ring = new T.Mesh(ringGeo, ringMat);
        ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; ring.visible = false;
        g.add(ring);
        const base = (kind === 'legacy' ? 1.7 : 1) * (small ? 0.62 : 1);
        g.scale.setScalar(base);
        g.position.set(x, 0, z);
        scene.add(g);
        const speed = (0.85 + 0.1 * (S.sprint - 1)) * (kind === 'legacy' ? 0.6 : 1) * (small ? 1.35 : 1);
        const b = { g, legs, ring, kind, small: !!small, base, speed, hp: kind === 'legacy' ? 2 : 1, ph: rand(0, 6), dead: false, deadT: 0, queued: false, claimed: false };
        bugs.push(b);
        return b;
    }
    function spawnBug() {
        const r = Math.random();
        let kind = 'normal';
        if (S.sprint >= 3 && r < 0.12) kind = 'legacy';
        else if (S.sprint >= 2 && r < 0.34) kind = 'creep';
        if (S.sprint >= 3 && Math.random() < 0.25) makeBug(kind, rand(-2.5, 1.5), 4.8);
        else makeBug(kind, -7.3, rand(-2.4, 2.0));
    }
    function killBug(b) {
        if (b.dead) return;
        b.dead = true; b.ring.visible = false;
        S.fixed++;
        if (b.kind === 'creep' && !b.small) {
            [-0.45, 0.45].forEach((o) => makeBug('creep', b.g.position.x - 0.2, b.g.position.z + o, true));
        }
    }
    function removeBug(b) {
        scene.remove(b.g);
        bugs.splice(bugs.indexOf(b), 1);
    }

    /* ---------- agents (drones) ---------- */
    function addDrone() {
        const g = new T.Group();
        const body = new T.Mesh(new T.OctahedronGeometry(0.28), new T.MeshLambertMaterial({ color: 0xa78bfa, emissive: 0x4a22b0 }));
        body.castShadow = true; g.add(body);
        const halo = new T.Mesh(new T.RingGeometry(0.36, 0.42, 20), new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide }));
        halo.rotation.x = -Math.PI / 2; g.add(halo);
        g.position.set(4 - drones.length, 1.6, -2.5);
        scene.add(g);
        drones.push({ g, body, cd: 1, target: null, ph: rand(0, 6) });
    }

    /* ---------- state ---------- */
    const S = {};
    const queue = [];
    let mode = 'idle';              // idle | play | perk | over | paused
    let hi = parseInt(store.get(HI_KEY) || '0', 10) || 0;
    let bubbleT = 0, shake = 0, pulse = 0;

    function say(text, secs) {
        bubble.textContent = text;
        bubble.hidden = false;
        bubbleT = secs || 2.2;
    }
    function reset() {
        bugs.slice().forEach(removeBug);
        drones.splice(0).forEach((d) => scene.remove(d.g));
        queue.length = 0;
        Object.assign(S, {
            sprint: 1, t: 0, uptime: 100, energy: 100, fixed: 0, declines: 2, declined: 0,
            meetingMul: 1, coffeeMul: 1, bugSlow: 1, spawnT: 1.2, inviteT: 8, invite: null, invT: 0
        });
        Object.assign(rok, { state: 'idle', timer: 0, goMeeting: false, meetings: 0, idleT: 0 });
        rok.g.position.set(1, 0, 0.5);
        rok.g.rotation.set(0, 0, 0);
        invite.hidden = true;
    }
    function start() {
        reset();
        overlay.hidden = true;
        mode = 'play';
        say(pick(QUIPS.start), 3);
        updateHud();
        run();
    }

    function showOverlay(html) {
        overlay.innerHTML = html;
        overlay.hidden = false;
        const first = overlay.querySelector('button');
        if (first && document.activeElement && root.contains(document.activeElement)) first.focus();
    }
    function endGame(won) {
        mode = 'over';
        invite.hidden = true; S.invite = null;
        const newHi = S.fixed > hi;
        if (newHi) { hi = S.fixed; store.set(HI_KEY, String(hi)); }
        const best = newHi ? 'That is a new best.' : 'Best so far: ' + hi + '.';
        const body = won
            ? 'Five sprints, ' + S.fixed + ' bugs fixed, production at ' + Math.round(S.uptime) + '%. ' + best +
              ' Managing him comes down to coffee, fewer meetings and AI agents.'
            : 'Rok fixed ' + S.fixed + ' bugs before sprint ' + S.sprint + ' got away from you. ' + best +
              (rok.meetings ? ' He would like it noted that he was in ' + (rok.meetings === 1 ? 'a meeting' : rok.meetings + ' meetings') + '.' : '');
        showOverlay(
            '<h3>' + (won ? 'v1.0 shipped.' : 'Production is down.') + '</h3><p>' + body + '</p>' +
            '<div class="mr-actions"><button type="button" class="mr-btn" data-act="again">Play again</button>' +
            '<a class="mr-link" href="#contact">Hire the real one</a></div>');
    }
    function offerPerks() {
        mode = 'perk';
        invite.hidden = true; S.invite = null;
        const pool = PERKS.filter((p) => p.id !== 'agent' || drones.length < 3)
            .filter((p) => p.id !== 'meetings' || S.meetingMul < 3)
            .filter((p) => p.id !== 'coffee' || S.coffeeMul < 4);
        while (pool.length > 3) pool.splice(1 + Math.floor(Math.random() * (pool.length - 1)), 1);
        showOverlay(
            '<h3>Sprint ' + S.sprint + ' done.</h3><p>One management decision before the next one.</p>' +
            '<div class="mr-perks">' + pool.map((p) =>
                '<button type="button" class="mr-perk" data-perk="' + p.id + '"><b>' + p.title + '</b><span>' + p.desc + '</span></button>').join('') +
            '</div>');
    }
    function takePerk(id) {
        if (id === 'agent') { addDrone(); say(pick(QUIPS.agent), 3); }
        if (id === 'meetings') S.meetingMul *= 1.8;
        if (id === 'coffee') S.coffeeMul *= 2;
        if (id === 'iac') { S.uptime = Math.min(100, S.uptime + 30); S.bugSlow *= 0.85; }
        S.sprint++; S.t = 0; S.declines = 2; S.inviteT = rand(6, 10) * S.meetingMul;
        overlay.hidden = true;
        mode = 'play';
        updateHud();
    }
    overlay.addEventListener('click', (e) => {
        const perk = e.target.closest('[data-perk]');
        if (perk) { takePerk(perk.dataset.perk); return; }
        const act = e.target.closest('[data-act]');
        if (!act) return;
        if (act.dataset.act === 'again') start();
        if (act.dataset.act === 'resume') { overlay.hidden = true; mode = 'play'; }
    });

    /* ---------- meetings ---------- */
    function sendInvite() {
        const [from, title] = pick(INVITES);
        S.invite = { from, title };
        S.invT = 5;
        $('from').textContent = 'Invite from ' + from;
        $('title').textContent = title;
        const d = $('decline');
        d.textContent = S.declines ? 'Decline (' + S.declines + ' left)' : 'No declines left';
        d.disabled = !S.declines;
        invite.hidden = false;
    }
    function answer(accept) {
        if (!S.invite) return;
        if (!accept && !S.declines) return;
        S.invite = null;
        invite.hidden = true;
        S.inviteT = rand(6, 9) * S.meetingMul;
        if (accept) { rok.goMeeting = true; }
        else { S.declines--; S.declined++; say(pick(QUIPS.declined)); }
    }
    $('decline').addEventListener('click', () => answer(false));
    $('accept').addEventListener('click', () => answer(true));

    /* ---------- orders ---------- */
    function orderCoffee() {
        if (mode !== 'play' || rok.state === 'brew') return;
        if (queue[0] && queue[0].coffee) return;
        queue.unshift({ coffee: true });
        say(pick(QUIPS.coffee), 1.5);
    }
    function orderBug(b) {
        if (b.queued || b.dead) return;
        b.queued = true; b.ring.visible = true;
        queue.push({ bug: b });
    }
    $('coffeebtn').addEventListener('click', orderCoffee);

    const ray = new T.Raycaster();
    const ground = new T.Plane(new T.Vector3(0, 1, 0), 0);
    const hit = new T.Vector3();
    function tap(x, z) {
        if (mode !== 'play') return;
        let best = null, bd = coarse ? 2.3 : 1.9;
        bugs.forEach((b) => {
            if (b.dead || b.queued) return;
            const d = Math.hypot(b.g.position.x - x, b.g.position.z - z);
            if (d < bd) { bd = d; best = b; }
        });
        if (best) { orderBug(best); return; }
        if (Math.hypot(COFFEE.x - x, COFFEE.z - 0.9 - z) < 1.9) orderCoffee();
    }
    canvas.addEventListener('pointerdown', (e) => {
        const r = canvas.getBoundingClientRect();
        ray.setFromCamera({ x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 }, camera);
        if (ray.ray.intersectPlane(ground, hit)) tap(hit.x, hit.z);
    });

    /* ---------- update ---------- */
    function moveTo(obj, x, z, speed, dt) {
        const dx = x - obj.position.x, dz = z - obj.position.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.001) return 0;
        const step = Math.min(d, speed * dt);
        obj.position.x += (dx / d) * step;
        obj.position.z += (dz / d) * step;
        obj.rotation.y = Math.atan2(dx, dz);
        return d - step;
    }
    function pose(walk, dt, speed) {
        if (walk) rok.phase += dt * speed * 2.6;
        const s = walk ? Math.sin(rok.phase) : 0;
        rok.legs[0].rotation.x = s * 0.8; rok.legs[1].rotation.x = -s * 0.8;
        rok.arms[0].rotation.x = -s * 0.7; rok.arms[1].rotation.x = s * 0.7;
        rok.body.position.y = walk ? Math.abs(Math.cos(rok.phase)) * 0.05 : 0;
    }
    function updateRok(dt) {
        const g = rok.g;
        g.position.y = 0;
        rok.arms[0].rotation.z = rok.arms[1].rotation.z = 0;
        if (rok.state === 'meeting') {
            rok.timer -= dt;
            pose(false, dt, 0);
            g.rotation.y = -Math.PI / 2 - 0.4;
            rok.head.rotation.x = 0.25 + Math.sin(rok.timer * 1.3) * 0.12;      // nodding off
            if (rok.timer <= 0) { rok.state = 'idle'; rok.head.rotation.x = 0; say(pick(QUIPS.back)); }
            return;
        }
        if (rok.state === 'stomp') {
            rok.timer -= dt;
            const k = 1 - Math.max(0, rok.timer) / 0.24;
            g.position.y = Math.sin(k * Math.PI) * 0.7;
            rok.arms[0].rotation.z = -1.1; rok.arms[1].rotation.z = 1.1;
            if (rok.timer <= 0) {
                const b = rok.target;
                rok.state = 'idle';
                bugs.forEach((o) => {
                    if (o !== b && !o.dead && Math.hypot(o.g.position.x - g.position.x, o.g.position.z - g.position.z) < 1.0) {
                        o.hp--; if (o.hp <= 0) killBug(o);
                    }
                });
                if (b && !b.dead) {
                    b.hp--;
                    if (b.hp <= 0) { killBug(b); if (Math.random() < 0.3) say(pick(QUIPS.kill), 1.4); }
                    else { rok.state = 'stomp'; rok.timer = 0.24; }
                }
            }
            return;
        }
        if (rok.state === 'brew') {
            rok.timer -= dt;
            S.energy = Math.min(100, S.energy + (100 / 1.5) * dt);
            pose(false, dt, 0);
            rok.arms[1].rotation.x = -1.9;
            if (rok.timer <= 0) { rok.state = 'idle'; S.energy = 100; say(pick(QUIPS.brewed), 1.4); }
            return;
        }
        while (queue[0] && queue[0].bug && queue[0].bug.dead) queue.shift();
        const task = queue[0];
        const speed = S.energy <= 0 ? 1.9 : S.energy < 25 ? 3.6 : 5.2;
        let tx, tz, kind = null;
        if (rok.goMeeting) { tx = MEETING.x; tz = MEETING.z; kind = 'meeting'; }
        else if (task && task.coffee) { tx = COFFEE.x; tz = COFFEE.z; kind = 'coffee'; }
        else if (task) { tx = task.bug.g.position.x; tz = task.bug.g.position.z; kind = 'bug'; }
        if (!kind) {
            pose(false, dt, 0);
            rok.idleT += dt;
            if (rok.idleT > 6 && bugs.some((b) => !b.dead)) { rok.idleT = 0; say(pick(QUIPS.idle), 2.5); }
            S.energy = Math.max(0, S.energy - (0.5 / S.coffeeMul) * dt);
            return;
        }
        rok.idleT = 0;
        const left = moveTo(g, tx, tz, speed, dt);
        pose(true, dt, speed);
        const before = S.energy;
        S.energy = Math.max(0, S.energy - (3.1 / S.coffeeMul) * dt);
        if (before >= 25 && S.energy < 25) say(pick(QUIPS.tired));
        if (kind === 'bug' && left < 0.9) {
            queue.shift();
            rok.state = 'stomp'; rok.timer = 0.24; rok.target = task.bug;
        } else if (kind === 'coffee' && left < 0.05) {
            queue.shift();
            rok.state = 'brew'; rok.timer = 1.5; g.rotation.y = Math.PI;
        } else if (kind === 'meeting' && left < 0.05) {
            rok.goMeeting = false; rok.meetings++;
            rok.state = 'meeting'; rok.timer = 6;
            say(pick(QUIPS.meeting), 3.5);
        }
    }
    function updateBugs(dt, time) {
        for (let i = bugs.length - 1; i >= 0; i--) {
            const b = bugs[i], p = b.g.position;
            if (b.dead) {
                b.deadT += dt;
                const k = Math.min(1, b.deadT / 0.12);
                b.g.scale.set(b.base * (1 + 0.35 * k), b.base * Math.max(0.08, 1 - k), b.base * (1 + 0.35 * k));
                if (b.deadT > 0.5) b.g.scale.multiplyScalar(Math.max(0.01, 1 - (b.deadT - 0.5) / 0.25));
                if (b.deadT > 0.75) removeBug(b);
                continue;
            }
            const dx = SERVER.x - p.x, dz = SERVER.z - p.z;
            const d = Math.hypot(dx, dz);
            if (d < 0.55) {
                S.uptime -= b.kind === 'legacy' ? 22 : b.small ? 7 : 12;
                shake = 0.35;
                root.classList.add('mr-hit');
                setTimeout(() => root.classList.remove('mr-hit'), 320);
                b.ring.visible = false;
                removeBug(b);
                b.dead = true;
                continue;
            }
            const a = Math.atan2(dx, dz) + Math.sin(time * 2 + b.ph) * 0.4 * Math.min(1, d / 3);
            const v = b.speed * S.bugSlow * dt;
            p.x += Math.sin(a) * v; p.z += Math.cos(a) * v;
            b.g.rotation.y = a;
            b.legs.forEach((l, j) => { l.rotation.y = Math.sin(time * 14 + j * 2 + b.ph) * 0.5; });
            if (b.ring.visible) b.ring.rotation.z = time * 2;
        }
    }
    function updateDrones(dt, time) {
        drones.forEach((d, i) => {
            d.body.rotation.y += dt * 3;
            if (d.target && d.target.dead) d.target = null;
            d.cd -= dt;
            if (!d.target && d.cd <= 0) {
                let best = null, bd = 1e9;
                bugs.forEach((b) => {
                    if (b.dead || b.claimed) return;
                    const dist = Math.hypot(SERVER.x - b.g.position.x, SERVER.z - b.g.position.z);
                    if (dist < bd) { bd = dist; best = b; }
                });
                if (best) { d.target = best; best.claimed = true; }
            }
            if (d.target) {
                const t = d.target.g.position;
                const left = moveTo(d.g, t.x, t.z, 8, dt);
                d.g.rotation.y = 0;
                d.g.position.y += ((left < 1 ? 0.7 : 1.6) - d.g.position.y) * Math.min(1, dt * 8);
                if (left < 0.3) { d.target.hp = 0; killBug(d.target); d.target = null; d.cd = 4.5; }
            } else {
                const hx = 3.6 - i * 1.1 + Math.cos(time * 1.2 + d.ph) * 0.4;
                const hz = -2.6 + Math.sin(time * 1.2 + d.ph) * 0.4;
                moveTo(d.g, hx, hz, 4, dt);
                d.g.rotation.y = 0;
                d.g.position.y += (1.6 + Math.sin(time * 3 + d.ph) * 0.1 - d.g.position.y) * Math.min(1, dt * 6);
            }
        });
    }
    function update(dt, time) {
        S.t += dt;
        S.spawnT -= dt;
        if (S.spawnT <= 0) { spawnBug(); S.spawnT = SPAWN_EVERY[S.sprint - 1] * rand(0.75, 1.25); }
        if (S.invite) {
            S.invT -= dt;
            if (S.invT <= 0) answer(true);
        } else if (!rok.goMeeting && rok.state !== 'meeting') {
            S.inviteT -= dt;
            if (S.inviteT <= 0) sendInvite();
        }
        updateRok(dt);
        updateBugs(dt, time);
        updateDrones(dt, time);
        if (S.uptime <= 0) { S.uptime = 0; updateHud(); endGame(false); return; }
        if (S.t >= SPRINT_LEN) {
            updateHud();
            if (S.sprint >= SPRINTS) endGame(true); else offerPerks();
            return;
        }
        updateHud();
    }
    function updateHud() {
        $('sprint').textContent = S.sprint + ' of ' + SPRINTS;
        $('time').style.transform = 'scaleX(' + Math.max(0, 1 - S.t / SPRINT_LEN) + ')';
        $('uptime').textContent = Math.max(0, Math.round(S.uptime)) + '%';
        const up = $('upbar');
        up.style.transform = 'scaleX(' + Math.max(0, S.uptime / 100) + ')';
        up.style.background = S.uptime > 50 ? '#4ade80' : S.uptime > 25 ? '#fbbf24' : '#f87171';
        $('energy').textContent = Math.round(S.energy) + '%';
        const en = $('enbar');
        en.style.transform = 'scaleX(' + S.energy / 100 + ')';
        en.style.background = S.energy < 25 ? '#f87171' : '#fbbf24';
        $('coffeebtn').classList.toggle('mr-low', S.energy < 25);
        $('fixed').textContent = S.fixed;
        $('agents').textContent = drones.length ? drones.length + (drones.length === 1 ? ' agent' : ' agents') : '';
        if (S.invite) $('invbar').style.transform = 'scaleX(' + Math.max(0, S.invT / 5) + ')';
    }

    /* ---------- render loop ---------- */
    const v = new T.Vector3();
    function placeBubble() {
        if (bubble.hidden) return;
        v.set(rok.g.position.x, rok.g.position.y + 2.5, rok.g.position.z).project(camera);
        const w = root.clientWidth, h = root.clientHeight;
        const x = Math.max(70, Math.min(w - 70, (v.x * 0.5 + 0.5) * w));
        bubble.style.left = x + 'px';
        bubble.style.top = Math.max(58, (-v.y * 0.5 + 0.5) * h) + 'px';
    }
    let raf = 0, last = 0, onScreen = true, clock = 0;
    function frame(now) {
        raf = requestAnimationFrame(frame);
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        clock += dt;
        if (mode === 'play') update(dt, clock);
        if (bubbleT > 0) { bubbleT -= dt; if (bubbleT <= 0) bubble.hidden = true; }
        pulse += dt;
        coffeeRing.material.opacity = mode === 'play' && S.energy < 25 ? 0.5 + Math.sin(pulse * 6) * 0.4 : 0;
        leds.forEach((l, i) => {
            const bad = S.uptime < 100 - (i + 1) * 22;
            l.material.color.setHex(bad ? 0xf87171 : (Math.sin(clock * 5 + i * 1.7) > -0.6 ? 0x4ade80 : 0x14532d));
        });
        camera.position.copy(CAM);
        if (shake > 0) {
            shake -= dt;
            camera.position.x += (Math.random() - 0.5) * shake * 0.5;
            camera.position.y += (Math.random() - 0.5) * shake * 0.5;
        }
        placeBubble();
        renderer.render(scene, camera);
    }
    function run() {
        if (raf || !onScreen || document.hidden) return;
        last = performance.now();
        raf = requestAnimationFrame(frame);
    }
    function halt() { cancelAnimationFrame(raf); raf = 0; }
    function resize() {
        const w = root.clientWidth, h = root.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h, false);
        const aspect = w / h;
        const portrait = aspect < 1;
        // Portrait screens look along the room, so the long side of the floor runs up the screen.
        CAM.set(portrait ? -13 : -2.5, 13, portrait ? -2 : 12);
        prod.rotation.z = portrait ? -Math.PI / 2 : 0;
        camera.position.copy(CAM);
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld();
        camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
        let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
        [-7.7, 7.7].forEach((x) => [-0.6, 2.5].forEach((y) => [-5.2, 5.2].forEach((z) => {
            v.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
            x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
        })));
        y1 += (y1 - y0) * (portrait ? 0.1 : 0.09);          // room for the status row
        const halfW = Math.max((x1 - x0) / 2, ((y1 - y0) / 2) * aspect) * 1.02;
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        camera.left = cx - halfW; camera.right = cx + halfW;
        camera.top = cy + halfW / aspect; camera.bottom = cy - halfW / aspect;
        camera.updateProjectionMatrix();
    }
    new ResizeObserver(resize).observe(root);
    resize();
    new IntersectionObserver((entries) => {
        onScreen = entries[0].isIntersecting;
        if (onScreen) run(); else halt();
    }, { threshold: 0.15 }).observe(root);
    document.addEventListener('visibilitychange', () => { if (document.hidden) halt(); else run(); });

    document.addEventListener('keydown', (e) => {
        if (!onScreen || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
        const t = e.target;
        if (t && t.closest && t.closest('input, textarea, select, [contenteditable]')) return;
        if (mode === 'play') {
            if (e.code === 'KeyC') orderCoffee();
            else if (e.code === 'KeyD') answer(false);
            else if (e.code === 'KeyA') answer(true);
            else if (e.code === 'KeyP') {
                mode = 'paused';
                showOverlay('<h3>Paused.</h3><div class="mr-actions"><button type="button" class="mr-btn" data-act="resume">Resume</button></div>');
            }
        } else if (mode === 'paused' && e.code === 'KeyP') { overlay.hidden = true; mode = 'play'; }
    });

    reset();
    updateHud();
    run();

    return window.HireRok.last = {
        start,
        get mode() { return mode; },
        get best() { return hi; },
        debug: { S, bugs, rok, queue, tap, answer, orderCoffee, takePerk, drones }
    };
}

window.HireRok = { mount };
})();
