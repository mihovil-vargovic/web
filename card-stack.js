/* ══ Card stack ════════════════════════════════════════════
   From Bencho (bencho.dev), MIT — bencho.dev/licence.
   Ported from the React component to plain JS, because this
   site is a single HTML page with no framework and no build.
   The maths, the constants and the comments are Bencho's; what
   changed is only that state lives in a closure and the DOM is
   written directly instead of through React.

   NOT LOADED by index.html at the moment (the page uses
   card-swap.js). Its CSS (.stk-*) was removed from the page with
   the swap; it needs putting back to use this file again.

   A short pile of cards that fans out when you go near it and
   packs itself away when you leave.

   ── IT IS ONE ROTATION PER CARD, AND NOTHING ELSE ─────────
   The reflex is to animate x, y and rotation separately and
   tune three curves until the three agree. They never quite
   do, because they are describing one physical thing — a card
   pivoting in a hand — with three independent numbers, and
   any disagreement between them reads as the cards sliding
   rather than turning.

   So there is one number per card: the angle it is turned to.
   The pivot is a point PIVOT px BELOW the pile, well outside
   the block, and `transform-origin` puts it there — which means
   the sideways travel, the arc that drops the outer cards
   lower than the middle one, and the tilt are all the same
   rotation. The fan cannot come apart, because there is
   nothing to come apart.

   ── THE MARK LIVES IN THE LEFT EDGE ───────────────────────
   Which is not a decoration decision. A fanned card shows one
   sliver of itself — about 23px at the default spread — and
   that sliver is its left edge, because the card to its right
   covers the rest. Anything that identifies a card has to be
   inside that strip or it is only ever legible on the one
   card at the end of the fan. (Here every card is a photograph
   and the numeral is not drawn.)

   ── AND THE SCATTER IS SEEDED, NOT RANDOM ─────────────────
   A pile that squared itself up perfectly reads as a graphic
   of a pile, and a fan whose cards are at exactly 6.6 degrees
   apart reads as a chart. Both want a little disagreement in
   them — but from a table written down here rather than from
   Math.random, for two reasons. A wall can hold several
   copies of this block and they must not each be sitting at a
   different angle; and a number nobody chose cannot be tuned,
   which means the "organic" version could never be made
   better or worse on purpose. These five columns were picked
   by eye and they are the same five every time. */

(function () {
  "use strict";

  /* ── one spring, for everything that settles ───────────────
     Frames, not milliseconds. `dt` is expressed in sixtieths of
     a second and the damping is RAISED to it rather than
     multiplied by it, so a dropped frame decays the same amount
     of energy as the two frames it replaced. Multiplying is the
     version that makes a spring behave differently on a busy
     page, which is the hardest kind of bug to see.

     The loop parks itself the moment the value has settled. */

  /* 0..100 into the two numbers a spring actually has.

     The pair is chosen by DAMPING RATIO and then written back
     as stiffness and decay:

       zeta = -ln(d) / (2 * sqrt(k))

       0   → zeta ~0.85, heavy, arrives without a ring
       50  → zeta ~0.41
       100 → zeta ~0.20, lively, two visible rebounds

     Both ends shippable, which is the constraint that fixed the
     numbers rather than taste. */
  var springOf = function (tune) {
    return {
      /* stiffness: how hard it is pulled toward the target */
      k: 0.08 + (tune / 100) * 0.16,
      /* decay, per frame: how much of the velocity survives */
      d: 0.62 + (tune / 100) * 0.2,
    };
  };

  /* Read once. A preference, not a live input. */
  var stillness = function () {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  };

  var clamp = function (v, lo, hi) { return Math.min(hi, Math.max(lo, v)); };
  var mix = function (a, b, t) { return a + (b - a) * t; };
  var rad = function (deg) { return (deg * Math.PI) / 180; };

  /* Units matter. The snap threshold is absolute, so a caller
     works in pixels or in 0..100 — a spring driven over 0..1
     would be "settled" before it had visibly moved.

     `go` restarts from where the value IS (cur and vel live
     outside it), so a target changed mid-flight continues
     rather than snapping. */
  function createSpring(onFrame) {
    var cur = 0;
    var vel = 0;
    var raf = 0;

    function go(target, tune, instant) {
      cancelAnimationFrame(raf);
      raf = 0;
      if (instant) {
        cur = target;
        vel = 0;
        onFrame(cur);
        return;
      }
      var s = springOf(tune);
      var prev = 0;
      var tick = function (t) {
        var dt = prev ? clamp((t - prev) / 16.67, 0, 2.5) : 1;
        prev = t;
        vel += (target - cur) * s.k * dt;
        vel *= Math.pow(s.d, dt);
        cur += vel * dt;
        if (Math.abs(target - cur) < 0.02 && Math.abs(vel) < 0.02) {
          cur = target;
          vel = 0;
          raf = 0;
          onFrame(cur);
          return;
        }
        onFrame(cur);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }

    return {
      go: go,
      stop: function () { cancelAnimationFrame(raf); raf = 0; },
    };
  }

  /* ── the card, and everything is measured off it ───────────
     A 3:4 rectangle, which is the proportion of nearly every
     card anybody has held. Change these two and the stage, the
     pivot's reach and the block's own box all follow.
     (Bencho's own are 156×208; these are exactly double, with
     PIVOT, LIFT, DEEP and SHUT_OFF doubled to match.) */
  var CARD_W;
  var CARD_H;

  /* ── how far below the pile the hand is ────────────────────
     The whole geometry of the fan is this one distance. Short,
     and the cards swing wide for very little rotation — they
     read as sliding sideways. Long, and they rotate on the spot
     without ever separating.

     A little over a card and a quarter, which is where the two
     effects are about equal. It scales with the card, so the
     fan keeps its shape. */
  var PIVOT;

  /* the widest the fan ever opens, corner to corner in degrees.
     Spread is a window on this, never the whole of it — see
     `arc` below. */
  var ARC;

  /* ── the loosest the pile ever sits ────────────────────────
     Scatter at 100. A card can be five degrees off square and
     a little off centre, which is a deck somebody put down
     in a hurry rather than a deck somebody dropped. Past that it
     stops being a stack and becomes a mess, and the block is
     about a stack. */
  var SHUT_ROT = 5;
  var SHUT_OFF;

  /* ── and the same disagreement in the OPEN fan ─────────────
     A SHARE OF THE STEP, not a number of degrees, and that
     correction is worth the line. It was a flat 2.2deg, which is
     a quarter of the step at the widest spread and nearly half
     of it at the tightest — so at Spread 0 with Scatter at 100
     two adjacent cards could land within half a degree of each
     other and one of them simply disappeared behind the other.

     As a share, the disorder is the same disorder at every
     spread and the cards cannot cross: the worst case is two
     neighbours leaning at each other by this much each, which
     still leaves more than half a step between them. */
  var RAGGED = 0.22;

  /* how much of the fan the SHUT pile already shows. A share of
     the open angle, so the resting pile is the same fan held
     partly closed — every card's edge peeks out on its own side
     — and opening is that fan carrying on rather than a squared
     pile changing into one. It sits inside
     the open fan's own reach, so the stage does not grow for it. */
  var REST;

  /* how far each card behind the front one peeks out of the
     top of the pile, and how much smaller it is drawn. The
     recession is what makes cards in nearly the same place
     read as cards rather than as one thick one. */
  var DEEP;
  var SINK = 0.016;

  /* how far the card under the pointer slides out of the fan,
     along its own axis — so it leaves the fan radially, the way
     a card is drawn from a hand, rather than simply moving up.

     It is load-bearing rather than decorative: the card
     stays where it is in the stacking order, so this distance is
     the whole of what makes it legible. */
  var LIFT;

  /* the beat between one card and the next, so the cards read as
     one motion travelling along the fan. */
  var BEAT = 55;

  /* the most cards the fan is ever asked to hold. */
  var MAX = 6;

  /* ── the disagreement, written down ────────────────────────
     Five columns per card, all in -1..1, all multiplied by
     Scatter before they reach anything: how far off square it
     sits in the pile, how far off centre in each axis, how late
     it is out of the pile, and how much livelier or heavier its
     own spring is than the knob says.

     The last one is the one that does the most work. Six
     springs at identical stiffness arrive together however they
     are staggered, and a fan whose cards all stop on the same
     frame is the mechanical version of this no matter how
     uneven the angles are. */
  var SEED = [
    { rot: -0.62, dx: 0.41, dy: -0.28, beat: 0.34, tune: -0.22 },
    { rot: 0.83, dx: -0.55, dy: 0.36, beat: -0.47, tune: 0.31 },
    { rot: -0.24, dx: 0.68, dy: 0.52, beat: 0.71, tune: -0.44 },
    { rot: 0.47, dx: -0.31, dy: -0.63, beat: -0.18, tune: 0.58 },
    { rot: -0.91, dx: -0.72, dy: 0.19, beat: 0.52, tune: -0.36 },
    { rot: 0.36, dx: 0.24, dy: -0.47, beat: -0.66, tune: 0.27 },
  ];

  /* ── the room the block keeps, and it is ARITHMETIC ────────
     The stage clips on a wall that measures and scales a block
     — so a fan that opened past the block's own box would be cut
     off square. The box has to contain the widest thing this
     block can ever draw.

     `MOST` is that: half the widest arc, plus the raggedness
     that sits on top of it — and the raggedness is worst at
     THREE cards, where one step is the whole half-arc.
     Everything below falls out of it and out of the card's own
     size, so changing a constant above moves the box with it
     rather than leaving a number here that used to be right. */
  var MOST, SWING, DROP, EXT_X, EXT_Y, JIT, PILE, STAGE_W, ABOVE, BELOW, STAGE_H, VIEW_H, VIEW_W;

  /* ── two sizes: a desktop fan and a phone fan ───────────────
     The fan is drawn at a scale `k` of Bencho's 156×208 card.
     Desktop is 2×. On a phone the same 2× fan is ~940px wide and
     shrinking it to fit left cards a third of their size, so the
     phone gets its own fan: cards 240px wide and a narrower arc,
     drawn at full size and left to run slightly off the edges of
     a 390px screen rather than shrunk to fit. Everything is a ratio of the card,
     so the fan keeps its shape at either. */
  function geometry(phone) {
    var k = phone ? 240 / 156 : 2;
    CARD_W = Math.round(156 * k);
    CARD_H = Math.round(208 * k);
    /* ── a spread, not a tilt ─────────────────────────────────
       The sideways travel of a card is PIVOT * sin(its angle), so
       the same spread can be had from a big angle on a short
       pivot (the deck fans and tilts) or from a small angle on a
       long one (the deck slides apart and stays upright). This is
       the second: the pivot is ~4x Bencho's and the arc a quarter
       of what it was, so the end cards swing out about as far as
       before but turn only a few degrees, and the arc that drops
       the outer cards lower all but disappears. The deck opens
       evenly from the middle instead of leaning to one side. */
    PIVOT = phone ? 1050 : 2100;
    SHUT_OFF = 7 * k;
    /* the peek above the pile is small now: the sideways spread is
       what separates the cards */
    DEEP = (phone ? 3 : 3) * k;
    /* how loose the resting pile is: Bencho's is 0.4; looser here so
       the cards read as separate cards rather than one stack */
    REST = phone ? 1 : 0.95;
    LIFT = Math.round(20 * k);
    ARC = phone ? 12 : 14;
    MOST = (ARC / 2) * (1 + RAGGED);
    /* how far the end card's centre swings, and how far the arc
       carries it down */
    SWING = PIVOT * Math.sin(rad(MOST));
    DROP = PIVOT * (1 - Math.cos(rad(MOST)));
    /* a turned rectangle is wider and taller than a square one */
    EXT_X = (CARD_W * Math.cos(rad(MOST)) + CARD_H * Math.sin(rad(MOST))) / 2;
    EXT_Y = (CARD_W * Math.sin(rad(MOST)) + CARD_H * Math.cos(rad(MOST))) / 2;
    /* what the loosest pile adds on every side */
    JIT =
      SHUT_OFF + (CARD_W * Math.sin(rad(SHUT_ROT)) + CARD_H * (1 - Math.cos(rad(SHUT_ROT)))) / 2;
    /* and how far the back of a full pile reaches above the front
       card's own top edge */
    PILE = (MAX - 1) * DEEP;

    STAGE_W = Math.ceil((SWING + EXT_X + JIT) * 2);
    /* The scatter margin is counted on both sides and the lift is
       counted once, above — and the two never happen at the same
       moment, because the pile only scatters when it is shut and
       a card is only drawn when the fan is open. The margin is
       shared on purpose rather than added twice. */
    ABOVE = Math.max(CARD_H / 2 + PILE, EXT_Y - DROP) + LIFT + JIT;
    BELOW = Math.max(CARD_H / 2, EXT_Y + DROP) + JIT;
    STAGE_H = Math.ceil(ABOVE + BELOW);
    VIEW_H = STAGE_H - 24;
    VIEW_W = Math.round((VIEW_H * CARD_W) / CARD_H);
  }



  /* a mockup on each card, counted from the TOP of the pile, so the
     first is the front card at every count */
  /* bg: a light tint of each screen's main colour, shown behind the phone
     only when a photo is enlarged on a phone (the images are transparent around it) */
  var PHOTOS = [
    { src: "images/rln.webp", bg: "#f5ede6", alt: "Mobile stories feed with a create-new sheet", title: "RealPlayer from RealNetworks" },
    { src: "images/kwi.webp", bg: "#e5f5f3", alt: "Mobile flight search screen on kiwi.com", title: "Kiwi.com" },
    { src: "images/gmbld.webp", bg: "#f3e7ed", alt: "Mobile app screen with a greeting, daily check-in and goal cards", title: "In progress" },
    { src: "images/kwi-1.webp", bg: "#e3f4f7", alt: "Mobile activity screen with a ring chart of hours by category", title: "Cleverest" },
    { src: "images/clvrlst.webp", bg: "#e3f3f7", alt: "Mobile mood picker screen with a smiling bowl", title: "Cleverest" },
    { src: "images/opl.webp", bg: "#f7f4e3", alt: "Mobile car financing offer screen", title: "Opel Autobörse" },
  ];

  /* ── a card taken out to look at ───────────────────────────
     Click one and it leaves the deck, turns over once on its way
     and lands face up in the middle, as large as the block's own
     box allows; a click anywhere else (or Esc) sends it back to
     the place in the fan it came from — wherever that place is by
     then, since the fan may have folded meanwhile.

     It is ONE element flying, not the card restyled. The card
     stays where it is, hidden, so the fan's springs and the lift
     never meet the flight; the flyer starts on the card's own
     centre, angle and size and ends square in the middle. A face
     on each side, both the photograph, so the turn reads as a
     card being flipped over rather than a picture spinning.

     Sized to the stage, never past it. */
  var VIEW_IN = 920;
  var VIEW_OUT = 660;
  /* the most the card in view leans under the pointer, at its edge */
  var TILT = 6;
  /* the pose at rest in the middle: turned over once, full size */
  var VIEW_AT = "perspective(2000px) translate(0px, 0px) rotate(0deg) rotateY(180deg) scale(1)";

  function el(tag, cls) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    return e;
  }

  /* tinted: the phone's enlarged view puts the screen's own colour behind the phone */
  function image(photo, tinted) {
    var img = el("img", "stk-img");
    img.src = photo.src;
    img.alt = "";
    if (tinted && photo.bg) img.style.backgroundColor = photo.bg;
    img.draggable = false;
    img.decoding = "async";
    return img;
  }

  /* host: an empty block element. It is given a height and the
     stage is scaled down inside it when the viewport is narrower
     than the stage, so the fan never overflows a phone. */
  function build(host, opts, phone) {
    opts = opts || {};
    geometry(phone);
    var spread = opts.spread == null ? 85 : opts.spread; /* how wide the fan opens, 0..100 */
    var bounce = opts.bounce == null ? 5 : opts.bounce; /* the spring, 0..100 */
    var scatter = opts.scatter == null ? 0 : opts.scatter; /* how much the pile and the fan disagree with themselves */
    var count = opts.count == null ? MAX : opts.count; /* how many cards, 3..6 */
    var corner = opts.corner == null ? 14 : opts.corner; /* the card's corner, px */

    var n = clamp(Math.round(count), 3, MAX);
    var sc = clamp(scatter, 0, 100) / 100;
    var still = stillness();

    /* `hover` is the pointer. `lit` is what each spring is aiming
       at, which is the same thing a moment later — and the
       moment is the cascade. */
    var hover = false;
    var lit = [];
    var at = [];
    /* which card the pointer is actually over, by slot. Null
       rather than -1 so "none" cannot be confused with a card. */
    var near = null;
    var timers = [];
    var lastOn = false;

    /* the card being looked at — by its id, not its slot, since it
       comes back to a different slot — and the pose it left from */
    var view = null;
    /* the order of the deck, top first, as card ids (a photo each).
       A card looked at goes back on TOP, so this changes; slot i
       shows deck[n - 1 - i] */
    var deck = [];
    var closing = false;
    var flyer = null;
    var tilt = null;
    var cards = [];
    var faces = [];
    /* a copy of each card that sits above the whole fan and takes no
       pointer events. It is shown over the card under the pointer so
       the whole photograph is legible, while hit-testing still runs
       against the real cards and the fan keeps its order. */
    var ghosts = [];
    /* a soft blur-and-fade behind the raised card, over the page text
       around the fan, so the card does not sit hard against it. It is
       painted over the page, not laid out in it: nothing moves. */
    var veil = null;
    /* the project's name, upright under the card that is raised */
    var cap = null;
    /* a small round button in the corner of the card in view */
    var closeBtn = null;
    var gfaces = [];
    /* each card's angle and recession as last drawn, so the flight
       can start from exactly where the card is */
    var poses = [];

    for (var k = 0; k < n; k += 1) {
      deck.push(k);
      lit.push(false);
      at.push(0);
    }

    /* the fan stays out while a card is in view, wherever the
       pointer goes; it folds once the card is home and nobody is
       over the deck */
    var isOn = function () { return hover || !!view; };

    /* ── the fan is a WIDTH, not a gap between cards ───────────
       Spread sets the whole arc and the cards divide it, so
       turning Cards up packs more into the same fan instead of
       growing the block.

       And the floor is 10 degrees rather than 0. A Spread knob
       whose bottom end is a stack that does not open is a knob
       with a broken setting on it. */
    var arc = 10 + (clamp(spread, 0, 100) / 100) * (ARC - 10);
    var step = arc / (n - 1);

    /* ── the open fan's own footprint, and a little air ────────
       The fan as it is drawn: the end cards' outer corners, the
       lifted card's top, the arc's drop below, plus PAD all
       round. Cards overlap, so there is no gap inside it to fall
       through. */
    var PAD = 14;
    var half = rad((arc / 2) * (1 + RAGGED * sc));
    var fanX = PIVOT * Math.sin(half) + (CARD_W * Math.cos(half) + CARD_H * Math.sin(half)) / 2;
    var fanTop = ABOVE - CARD_H / 2 - LIFT;
    var fanBottom =
      ABOVE + (CARD_W * Math.sin(half) + CARD_H * Math.cos(half)) / 2 + PIVOT * (1 - Math.cos(half));
    var fanPad = {
      left: STAGE_W / 2 - fanX - PAD,
      top: fanTop - PAD,
      width: (fanX + PAD) * 2,
      height: fanBottom - fanTop + PAD * 2,
    };

    /* ── the DOM ─────────────────────────────────────────────── */
    host.classList.add("stk-fit");
    var root = el("div", "stk");
    root.style.width = STAGE_W + "px";
    root.style.height = STAGE_H + "px";
    root.style.setProperty("--stk-w", STAGE_W + "px");
    root.style.setProperty("--stk-lift", LIFT + "px");
    var r = clamp(corner, 0, CARD_W / 2);
    root.style.setProperty("--stk-r", r + "px");
    root.style.setProperty("--stk-vr", ((r * VIEW_W) / CARD_W).toFixed(2) + "px");
    /* the lift rides a CSS transition rather than a spring of its
       own: a rule on the same element as a spring is two
       animations arguing over one property. It is a separate
       element and a separate property — `translate`, not
       `transform` — so the two cannot meet. */
    root.style.setProperty("--stk-ease", still ? "linear" : "cubic-bezier(0.4, 0, 0.2, 1)");

    /* ── what you have to be touching ─────────────────────
       Shut, it is the pile and a little air round it, so
       the block opens when you reach the cards rather than
       when you enter the tile. Open, it is the whole fan, so
       crossing it never falls through a gap between two cards
       and folds the thing away under your cursor.

       Behind the cards, so a card is always the thing you
       are over when you are over one. */
    var hit = el("span", "stk-hit");
    hit.setAttribute("aria-hidden", "true");
    /* ── and it is what says NO card is being drawn ─────
       A card raises itself on its own pointerenter, and
       nothing in that tells it when the pointer has moved
       off onto bare stage — leave/enter pairs between two
       cards race, and the one that loses leaves a card
       standing out of a fan nobody is pointing at. The pad
       is behind every card, so being over it is the
       definition of not being over one. */
    hit.addEventListener("pointerover", function () { setNear(null); });
    hit.addEventListener("pointerdown", function (e) {
      if (e.pointerType !== "mouse" && !hover) setHover(true);
    });
    root.appendChild(hit);

    function sizeHit() {
      var o = isOn()
        ? fanPad
        : {
            left: (STAGE_W - CARD_W) / 2 - 10,
            top: ABOVE - CARD_H / 2 - PILE - 10,
            width: CARD_W + 20,
            height: CARD_H + PILE + 20,
          };
      hit.style.left = o.left + "px";
      hit.style.top = o.top + "px";
      hit.style.width = o.width + "px";
      hit.style.height = o.height + "px";
    }

    /* one element per card id; the slot it sits in is whatever the
       deck says, so a card keeps its element when it changes place */
    deck.forEach(function (id) {
      var card = el("span", "stk-card");
      card.style.left = (STAGE_W - CARD_W) / 2 + "px";
      card.style.top = ABOVE - CARD_H / 2 + "px";
      card.style.width = CARD_W + "px";
      card.style.height = CARD_H + "px";
      /* the hand, PIVOT below the card's middle. Every card turns
         about the same point, which is what makes this a fan
         rather than six cards that happen to be rotated. */
      card.style.transformOrigin = "50% " + (CARD_H / 2 + PIVOT) + "px";

      var face = el("span", "stk-face");
      var img = image(PHOTOS[id % PHOTOS.length]);
      img.alt = PHOTOS[id % PHOTOS.length].alt;
      face.appendChild(img);
      card.appendChild(face);
      root.appendChild(card);
      cards[id] = card;
      faces[id] = face;

      var ghost = el("span", "stk-card stk-ghost");
      ghost.setAttribute("aria-hidden", "true");
      ghost.style.left = card.style.left;
      ghost.style.top = card.style.top;
      ghost.style.width = card.style.width;
      ghost.style.height = card.style.height;
      ghost.style.transformOrigin = card.style.transformOrigin;
      var gface = el("span", "stk-face");
      gface.appendChild(image(PHOTOS[id % PHOTOS.length]));
      ghost.appendChild(gface);
      root.appendChild(ghost);
      ghosts[id] = ghost;
      gfaces[id] = gface;

      card.addEventListener("pointerenter", function (e) {
        if (e.pointerType !== "mouse") return;
        var slot = n - 1 - deck.indexOf(id);
        if (near === slot) return;
        setNear(slot);
      });
      /* on the press, not the click: a first press often
         lands while the fan is still opening, the card turns
         out from under the pointer before the release, and
         a click needs both on the same element */
      card.addEventListener("pointerdown", function (e) {
        if (e.button !== 0) return;
        /* ── a finger has no hover ─────────────────────────────
           The first tap on a closed pile only fans it out, so you
           can see the cards; a tap on a card in the open fan then
           takes it out to look at. A mouse does both in one go,
           because it has already opened the fan by arriving. */
        if (e.pointerType !== "mouse" && !hover) {
          setHover(true);
          return;
        }
        open(n - 1 - deck.indexOf(id));
      });
    });

    veil = el("span", "stk-veil");
    veil.setAttribute("aria-hidden", "true");
    /* a sibling of the fan, not inside it: the fan is raised above it,
       so it blurs the page text around the fan and never the cards */
    host.appendChild(veil);
    cap = el("span", "stk-cap");
    cap.setAttribute("aria-hidden", "true");
    root.appendChild(cap);

    host.appendChild(root);

    /* The stage may be wider than the text column — its corners are
       empty — so it only shrinks once the VIEWPORT is too narrow.
       Everything inside is measured through getBoundingClientRect and
       divided by this scale, so the flight keeps working. */
    function fit() {
      var w = Math.min(document.documentElement.clientWidth - 32, STAGE_W);
      /* on a phone the fan is NOT shrunk to fit: the cards are drawn big
       and the end of the open fan runs a little past the screen edge
       (the page clips it), which beats small cards that fit */
    var s = phone ? 1 : w > 0 ? Math.min(1, w / STAGE_W) : 1;
      root.style.transform = s < 1 ? "scale(" + s.toFixed(4) + ")" : "";
      host.style.height = Math.ceil(STAGE_H * s) + "px";
    }
    fit();
    var ro = null;
    if (window.ResizeObserver) { ro = new ResizeObserver(fit); ro.observe(host); }
    else window.addEventListener("resize", fit);

    /* ── draw ────────────────────────────────────────────────────
       Each card's transform from its spring, its slot and the seed. */
    function render() {
      var anyLift = false;
      var capOn = false;
      for (var i = 0; i < n; i += 1) {
        var u = at[i] / 100;
        /* 0 at the back of the pile, n-1 on top */
        var back = n - 1 - i;
        var c = i - (n - 1) / 2;
        var id = deck[back];

        /* where it sits shut, and where it sits open. One
           number each, and the card is somewhere between them
           on its own spring. */
        var openRot = c * step + SEED[i].rot * sc * RAGGED * step;
        var shutRot = c * step * REST + SEED[i].rot * sc * SHUT_ROT * 0.6;
        var shutX = SEED[i].dx * sc * SHUT_OFF;
        var shutY = -back * DEEP + SEED[i].dy * sc * SHUT_OFF;

        var lift = isOn() && near === i && !view;
        var rot = mix(shutRot, openRot, u);
        var recede = 1 - back * SINK * (1 - u);
        poses[i] = { rot: rot, scale: recede };

        var card = cards[id];
        /* rotate about that point, then nudge — so the
           scatter is a real offset in the block's own
           axes and not a second, tinier rotation */
        card.style.transform =
          "translate(" + mix(shutX, 0, u).toFixed(2) + "px, " + mix(shutY, 0, u).toFixed(2) + "px) " +
          "rotate(" + rot.toFixed(3) + "deg)";
        /* out of the deck while it is in view; it is still
           measured, so the flight home finds its place */
        card.style.visibility = view && view.id === id ? "hidden" : "";
        /* ── AND THE LIFTED CARD DOES NOT COME FORWARD ─
           Raising the card under the pointer to the front of
           the stack looks correct on the card at the right-hand
           end and is a disaster on any other: in a fan every
           card overlaps the one to its right, so bringing the
           leftmost one forward drew it over the three beside it
           and the fan became two cards and a hidden pile.

           The lift is enough on its own, and it is also the
           truthful version. The card slides out along its own
           axis, so it clears the top edges of its neighbours by
           exactly the distance it travelled — a card being drawn
           up out of a hand. */
        card.style.zIndex = i;

        var face = faces[id];
        /* the recession, and it is on the FACE rather
           than on the card: every transform in one
           declaration shares one origin, and this
           card's origin is far below it — a scale
           about that point would fling the card across
           the block instead of shrinking it.

           `scale` is its own property, so it can sit
           beside a transitioned `translate` without
           either touching the other. */
        face.style.scale = recede;
        if (lift) face.setAttribute("data-lift", "");
        else face.removeAttribute("data-lift");

        /* the copy on top follows the card exactly, and is only
           visible while the card is the one being pointed at */
        var ghost = ghosts[id];
        var gface = gfaces[id];
        ghost.style.transform = card.style.transform;
        gface.style.scale = recede;
        if (lift) gface.setAttribute("data-lift", "");
        else gface.removeAttribute("data-lift");
        ghost.style.opacity = lift ? "1" : "0";
      }
      /* the name and the blur are for the big preview only, not the hover */
      if (view && !closing) {
        var vt = PHOTOS[view.id % PHOTOS.length].title || "";
        cap.textContent = vt;
        cap.style.left = (STAGE_W - VIEW_W) / 2 + 4 + "px";
        cap.style.top = ((STAGE_H + VIEW_H) / 2 + 18).toFixed(1) + "px";
        capOn = vt !== "";
        anyLift = true;
      }
      /* fades in after the card has landed, like the close button (see .stk-cap[data-on]) */
      if (capOn) cap.setAttribute("data-on", "");
      else cap.removeAttribute("data-on");
      veil.style.opacity = anyLift ? "1" : "0";
    }

    /* Six springs, one per slot, each a little livelier or heavier
       than the knob asks for — see SEED — which is what stops six
       cards arriving on the same frame. */
    var tune = function (i) { return clamp(bounce * (1 + SEED[i].tune * sc * 0.45), 0, 100); };
    var springs = [];
    for (var s = 0; s < n; s += 1) {
      (function (i) {
        springs[i] = createSpring(function (v) {
          at[i] = v;
          render();
        });
      })(s);
    }

    function setLit(i, v) {
      if (lit[i] === v) return;
      lit[i] = v;
      springs[i].go(v ? 100 : 0, tune(i), still);
    }

    function setNear(v) {
      if (near === v) return;
      near = v;
      render();
    }

    /* the cascade, which runs whenever the fan's wanted state flips */
    function sync() {
      var on = isOn();
      sizeHit();
      root.toggleAttribute("data-viewing", !!view);
      if (on === lastOn) return;
      lastOn = on;
      timers.forEach(clearTimeout);
      timers = [];
      var gap = still ? 0 : BEAT;
      for (var i = 0; i < n; i += 1) {
        /* ── out in front, home last ──────────────────────────
           Opening runs from the top of the pile down, so the
           card you can actually see is the one that leads; and
           closing runs the other way, so that same card is the
           last thing to land. Which is what a pile IS: the top
           card is on top because it arrived last. Reversing the
           order is the same mechanism read backwards, not a
           second one. */
        var place = on ? n - 1 - i : i;
        var delay = Math.max(0, gap * (place + SEED[i].beat * sc * 0.6));
        (function (i, delay) {
          if (delay <= 0) setLit(i, on);
          else timers.push(setTimeout(function () { setLit(i, on); }, delay));
        })(i, delay);
      }
    }

    function setHover(v) {
      if (hover === v) return;
      hover = v;
      sync();
    }

    /* ── `over`/`out`, not `enter`/`leave` ────────────────
       The wrapper is wider than the pile, so most of this box is
       air the fan has not reached yet. Air must not open anything
       — the block would spread from a cursor that was on its way
       somewhere else — so the wrapper takes no pointer events
       at all and the two things inside it that are real, the hit
       pad and the cards, take them back.

       Which means the handlers have to be on an event that
       BUBBLES from those children, and enter/leave do not.
       The containment test is what turns `out` back into
       `leave`. */
    root.addEventListener("pointerover", function (e) {
      if (e.pointerType === "mouse") setHover(true);
    });
    root.addEventListener("pointerout", function (e) {
      if (e.pointerType !== "mouse") return;
      var to = e.relatedTarget;
      if (to && root.contains(to)) return;
      setHover(false);
      setNear(null);
    });
    root.addEventListener("pointercancel", function () {
      setHover(false);
      setNear(null);
    });

    /* where card i is now, as a transform on the flyer: its centre
       read off the screen (a rotated box keeps its centre), divided
       by whatever scale the page draws the block at */
    function poseOf(i) {
      var rr = root.getBoundingClientRect();
      var f = faces[deck[n - 1 - i]].getBoundingClientRect();
      var p = poses[i] || { rot: 0, scale: 1 };
      if (!rr.width) return VIEW_AT;
      var kk = rr.width / STAGE_W;
      var dx = (f.left + f.width / 2 - (rr.left + rr.width / 2)) / kk;
      var dy = (f.top + f.height / 2 - (rr.top + rr.height / 2)) / kk;
      var sz = (CARD_W / VIEW_W) * p.scale;
      return (
        "perspective(2000px) translate(" + dx.toFixed(2) + "px, " + dy.toFixed(2) + "px) rotate(" +
        p.rot.toFixed(3) + "deg) rotateY(0deg) scale(" + sz.toFixed(4) + ")"
      );
    }

    function open(i) {
      if (view) return;
      closing = false;
      view = { id: deck[n - 1 - i], from: poseOf(i) };
      sync();
      render();
      mountFlyer();
      document.addEventListener("pointerdown", onDown, true);
      document.addEventListener("keydown", onKey);
    }

    function mountFlyer() {
      var photo = PHOTOS[view.id % PHOTOS.length];
      flyer = el("span", "stk-view");
      flyer.setAttribute("role", "img");
      flyer.setAttribute("aria-label", photo.alt + ". Click outside or press Escape to put it back");
      flyer.style.left = (STAGE_W - VIEW_W) / 2 + "px";
      flyer.style.top = (STAGE_H - VIEW_H) / 2 + "px";
      flyer.style.width = VIEW_W + "px";
      flyer.style.height = VIEW_H + "px";
      flyer.style.transform = view.from;

      tilt = el("span", "stk-view-tilt");
      /* a face each side, both the photograph */
      var front = el("span", "stk-view-face");
      front.appendChild(image(photo));
      var back = el("span", "stk-view-face");
      back.setAttribute("data-back", "");
      back.appendChild(image(photo));
      tilt.appendChild(front);
      tilt.appendChild(back);
      flyer.appendChild(tilt);
      root.appendChild(flyer);

      /* a sibling of the flyer, not inside it: the flyer ends turned
         over, which would mirror anything drawn on it */
      closeBtn = el("button", "stk-x");
      closeBtn.type = "button";
      closeBtn.setAttribute("aria-label", "Close");
      closeBtn.innerHTML =
        '<svg viewBox="0 0 10 10" width="9" height="9" aria-hidden="true"><path d="M1 1l8 8M9 1L1 9" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>';
      closeBtn.style.left = (STAGE_W + VIEW_W) / 2 - 16 - 24 + "px";
      closeBtn.style.top = (STAGE_H - VIEW_H) / 2 + 16 + "px";
      closeBtn.addEventListener("click", close);
      root.appendChild(closeBtn);
      requestAnimationFrame(function () {
        if (closeBtn && !closing) closeBtn.setAttribute("data-on", "");
      });

      /* ── a slight tilt under the pointer ──────────────────
         The point you are over sinks away and the far side
         comes up (TILT degrees at the very edge). It is on an
         inner layer: the flyer's own transform belongs to the
         flight. Inside a card turned over (rotateY 180) the X
         axis runs backwards, so rotateX takes +ny; rotateY is
         unaffected */
      flyer.addEventListener("pointermove", function (e) {
        if (!tilt || closing || still) return;
        var b = flyer.getBoundingClientRect();
        var nx = clamp(((e.clientX - b.left) / b.width) * 2 - 1, -1, 1);
        var ny = clamp(((e.clientY - b.top) / b.height) * 2 - 1, -1, 1);
        tilt.style.transform =
          "rotateX(" + (ny * TILT).toFixed(2) + "deg) rotateY(" + (nx * TILT).toFixed(2) + "deg)";
      });
      flyer.addEventListener("pointerleave", function () {
        if (tilt) tilt.style.transform = "";
      });

      /* the flight in, the moment the flyer exists */
      flyer.animate([{ transform: view.from }, { transform: VIEW_AT }], {
        duration: still ? 1 : VIEW_IN,
        easing: still ? "linear" : "cubic-bezier(0.25, 0.8, 0.25, 1)",
        fill: "both",
      });
    }

    /* home is the TOP of the deck: the front slot's pose is read
       before the deck reorders (that slot is at rest — the fan is
       held open and nothing is lifted), then the card goes on top
       and the ones it passed slide down a slot while it flies in */
    function close() {
      if (!view || closing) return;
      closing = true;
      if (closeBtn) closeBtn.removeAttribute("data-on");
      /* level again on the way home */
      if (tilt) tilt.style.transform = "";
      var home = poseOf(n - 1);
      var id = view.id;
      var moved = deck[0] !== id;
      deck = [id].concat(deck.filter(function (d) { return d !== id; }));
      /* while the others shift down a slot, their transforms glide
         rather than jump (see .stk[data-shuffle]) */
      if (moved) root.setAttribute("data-shuffle", "");
      render();
      var done = function () {
        document.removeEventListener("pointerdown", onDown, true);
        document.removeEventListener("keydown", onKey);
        if (flyer) flyer.remove();
        if (closeBtn) closeBtn.remove();
        closeBtn = null;
        flyer = null;
        tilt = null;
        view = null;
        root.removeAttribute("data-shuffle");
        root.removeAttribute("data-viewing");
        render();
        sync();
      };
      if (!flyer || still) {
        done();
        return;
      }
      var anim = flyer.animate([{ transform: VIEW_AT }, { transform: home }], {
        duration: VIEW_OUT,
        easing: "cubic-bezier(0.4, 0, 0.2, 1)",
        fill: "forwards",
      });
      anim.onfinish = done;
    }

    /* a press anywhere but the card in view puts it back. Trusted
       presses only: a card's rehearsal drives scripted pointers at
       the page, and a rehearsal elsewhere must not shut this one */
    function onDown(e) {
      if (!e.isTrusted) return;
      if (flyer && flyer.contains(e.target)) return;
      close();
    }
    function onKey(e) {
      if (e.key === "Escape") close();
    }

    /* a tap anywhere else puts the fan away again, since a finger
       leaving never says so */
    function away(e) {
      if (e.pointerType === "mouse" || !hover || view) return;
      if (root.contains(e.target)) return;
      setHover(false);
      setNear(null);
    }
    document.addEventListener("pointerdown", away);

    sizeHit();
    render();

    return function destroy() {
      timers.forEach(clearTimeout);
      springs.forEach(function (sp) { sp.stop(); });
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
      if (ro) ro.disconnect();
      else window.removeEventListener("resize", fit);
      root.remove();
    };
  }

  /* ── phone: a plain carousel ────────────────────────────────
     No fan on a phone. The six photographs sit side by side in a
     row that scrolls sideways and snaps, each one a little narrower
     than the screen so the next peeks in from the right. */
  function carousel(host) {
    var arc = !/[?&]classic\b/.test(location.search); /* overlapping cards on a curve; ?classic gives the plain row */
    var track = el("div", arc ? "car car-arc" : "car");
    PHOTOS.forEach(function (p) {
      var item = el("div", "car-item");
      var img = image(p);
      img.alt = p.alt;
      img.loading = "lazy";
      if (arc) {
        var tilt = el("div", "car-tilt");
        tilt.appendChild(img);
        item.appendChild(tilt);
      } else item.appendChild(img);
      item.setAttribute("role", "button");
      item.setAttribute("tabindex", "0");
      item.setAttribute("aria-label", p.alt + ". Tap to enlarge");
      /* click, not pointerdown: a swipe that scrolls the row fires no click */
      item.addEventListener("click", function () { enlarge(item, p); });
      item.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); enlarge(item, p); }
      });
      track.appendChild(item);
    });
    host.appendChild(track);

    /* ── a photo tapped to look at ─────────────────────────────
       It grows from where it sits in the row to as large as the
       screen allows, over a veil of the page colour. A tap
       anywhere, the × or Esc sends it back to its place. */
    var shown = null;
    /* ── the flight between the row and the enlarged card ──────
       A stand-in flies between the two. It moves only by transform
       and opacity, and its outline is a clip-path, so the browser
       never re-lays out the page mid-flight and the whole thing
       runs on the compositor.
       The photos are square. In the row a photo fills a square up to 380px wide.
       In the tall card it fills the card's height (cover, so the
       sides are cropped) and is drawn MOCK times larger again (CSS).
       So the stand-in is one square the size of the photo at the big
       pose. At the row pose it is scaled down to the row square and
       left unclipped. At the big pose it is clipped to the card and
       the photo inside is scaled by MOCK. Both ends match their real
       element pixel for pixel, so swapping them shows no jump.
       Each end's shadow is its own layer, and the two cross-fade. */
    var MOCK = 1.1;
    function centreOf(r) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
    function flight(photo, from, to) {
      var S = Math.max(to.width, to.height);
      var c = centreOf(to), f = centreOf(from);
      var wrap = el("div", "car-fly");
      var shA = el("div", "car-fly-sh car-fly-sh-row");
      var shB = el("div", "car-fly-sh car-fly-sh-big");
      var card = el("div", "car-fly-card");
      var tint = el("div", "car-fly-tint");
      if (photo.bg) tint.style.backgroundColor = photo.bg;
      var img = image(photo);
      img.className = "stk-img car-fly-img";
      card.appendChild(tint);
      card.appendChild(img);
      wrap.appendChild(shA);
      wrap.appendChild(shB);
      wrap.appendChild(card);
      function box(e, r) {
        e.style.left = r.left + "px"; e.style.top = r.top + "px";
        e.style.width = r.width + "px"; e.style.height = r.height + "px";
      }
      box(card, { left: c.x - S / 2, top: c.y - S / 2, width: S, height: S });
      box(shA, from);
      box(shB, to);
      var k = from.width / S;
      var toRow = "translate(" + (f.x - c.x) + "px," + (f.y - c.y) + "px) scale(" + k + ")";
      var toBig = "translate(" + (c.x - f.x) + "px," + (c.y - f.y) + "px) scale(" +
        to.width / from.width + "," + to.height / from.height + ")";
      var clipBig = "inset(" + (S - to.height) / 2 + "px " + (S - to.width) / 2 + "px round 18px)";
      var clipRow = "inset(0px 0px round " + 14 / k + "px)";
      function pose(big) {
        card.style.transform = big ? "none" : toRow;
        card.style.clipPath = card.style.webkitClipPath = big ? clipBig : clipRow;
        img.style.transform = big ? "scale(" + MOCK + ")" : "none";
        tint.style.opacity = big ? 1 : 0;
        shA.style.transform = big ? toBig : "none";
        shA.style.opacity = big ? 0 : 1;
        shB.style.transform = big ? "none" : toRow.replace(/scale\(.*\)/, "scale(" + from.width / to.width + "," + from.height / to.height + ")");
        shB.style.opacity = big ? 1 : 0;
      }
      document.body.appendChild(wrap);
      return { el: wrap, card: card, pose: pose };
    }
    function enlarge(item, photo) {
      if (shown) return;
      var veil = el("div", "car-veil");
      var dim = el("div", "car-dim");
      var big = el("div", "car-big");
      big.setAttribute("role", "img");
      big.setAttribute("aria-label", photo.alt);
      big.appendChild(image(photo, true));
      var x = el("button", "car-x");
      x.type = "button";
      x.textContent = "Close";
      /* the project's name under the photo, as on desktop */
      var stage = el("div", "car-stage");
      var cap = el("div", "car-cap");
      cap.textContent = photo.title || "";
      cap.setAttribute("aria-hidden", "true");
      stage.appendChild(big);
      var bar = el("div", "car-bar");
      bar.appendChild(cap);
      bar.appendChild(x);
      stage.appendChild(bar);
      veil.appendChild(dim);
      veil.appendChild(stage);
      document.body.appendChild(veil);

      /* the big card waits hidden in its place while the stand-in flies there */
      var to = big.getBoundingClientRect();
      var fly = flight(photo, item.getBoundingClientRect(), to);
      big.style.visibility = "hidden";
      item.style.visibility = "hidden";
      fly.pose(false);
      fly.el.offsetWidth; /* commit the start pose before animating */
      requestAnimationFrame(function () {
        if (!fly) return;
        fly.el.setAttribute("data-on", "");
        fly.pose(true);
        veil.setAttribute("data-on", "");
        x.setAttribute("data-on", "");
        if (cap.textContent) cap.setAttribute("data-on", "");
      });
      var landed = setTimeout(land, 460);
      function land() {
        if (!fly || !shown) return;
        big.style.visibility = "";
        fly.el.remove();
        fly = null;
      }

      function onKey(e) { if (e.key === "Escape") close(); }
      function close() {
        if (!shown) return;
        shown = null;
        clearTimeout(landed);
        document.removeEventListener("keydown", onKey);
        /* still on its way in: turn the same flight around, from wherever it is */
        if (!fly) {
          fly = flight(photo, item.getBoundingClientRect(), big.getBoundingClientRect());
          fly.pose(true);
          fly.el.setAttribute("data-on", "");
          big.style.visibility = "hidden";
          fly.el.offsetWidth;
        }
        fly.el.setAttribute("data-back", "");
        fly.pose(false);
        veil.removeAttribute("data-on");
        x.removeAttribute("data-on");
        cap.removeAttribute("data-on");
        setTimeout(function () {
          item.style.visibility = "";
          veil.remove();
          fly.el.remove();
          item.focus({ preventScroll: true });
        }, 400);
      }
      shown = close;
      veil.addEventListener("click", close);
      document.addEventListener("keydown", onKey);
      x.focus({ preventScroll: true });
    }
    /* start on a middle photograph, not the first */
    function centre() {
      var item = track.children[Math.floor(PHOTOS.length / 2)];
      var t = track.getBoundingClientRect(), r = item.getBoundingClientRect();
      track.scrollLeft += r.left - t.left - (t.width - r.width) / 2;
    }
    centre();
    requestAnimationFrame(centre);

    /* arc: each card is tilted, dropped and shrunk by its distance from the
       middle, and the nearest card sits on top. Transforms only. */
    var arcOff = null;
    if (arc) {
      var tilts = [].slice.call(track.querySelectorAll(".car-tilt"));
      var items = [].slice.call(track.children);
      var queued = false;
      var arcLayout = function () {
        queued = false;
        var half = track.clientWidth / 2;
        var mid = track.scrollLeft + half;
        for (var i = 0; i < items.length; i++) {
          var it = items[i];
          var d = (it.offsetLeft + it.offsetWidth / 2 - mid) / half;
          if (d > 1.4) d = 1.4; else if (d < -1.4) d = -1.4;
          var a = Math.abs(d);
          tilts[i].style.transform = "translateY(" + (d * d * 16).toFixed(1) + "px) rotate(" +
            (d * 9).toFixed(2) + "deg) scale(" + (1 - Math.min(a, 1.2) * 0.1).toFixed(3) + ")";
          it.style.zIndex = String(100 - Math.round(a * 10));
        }
      };
      var queue = function () { if (!queued) { queued = true; requestAnimationFrame(arcLayout); } };
      track.addEventListener("scroll", queue, { passive: true });
      window.addEventListener("resize", queue);
      requestAnimationFrame(function () { requestAnimationFrame(arcLayout); });
      arcOff = function () { window.removeEventListener("resize", queue); };
    }
    return function () { if (shown) shown(); if (arcOff) arcOff(); track.remove(); };
  }

  /* host: an empty block element. A phone gets a smaller fan (see
     `geometry`), and it is rebuilt if the window crosses the line,
     e.g. turning the phone sideways. */
  function CardStack(host, opts) {
    var mq = window.matchMedia("(max-width: 640px)");
    var destroy = null;
    function mount() {
      if (destroy) destroy();
      host.textContent = "";
      host.style.height = "";
      destroy = mq.matches ? carousel(host) : build(host, opts, false);
    }
    mount();
    if (mq.addEventListener) mq.addEventListener("change", mount);
    else mq.addListener(mount);
  }

  window.CardStack = CardStack;
})();
