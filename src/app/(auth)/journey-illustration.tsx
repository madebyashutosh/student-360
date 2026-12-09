"use client";

import gsap from "gsap";
import { useEffect, useRef } from "react";

/**
 * "Connected student journey": one student record at the centre, linked to the institutional
 * modules that feed it. Drawn with theme tokens only.
 *
 * Animation is one GSAP master timeline per variant (entrance), followed by a single scoped idle
 * context (float, breathing, background drift, travelling light, pointer depth). Everything lives
 * inside `gsap.matchMedia`, so it is reverted on unmount (Strict Mode safe), skipped entirely for
 * reduced motion (the SVG already renders its final state) and only runs for the variant that is
 * actually visible. Elements are addressed by `data-j` tokens, never by index into other markup.
 */

type Variant = "full" | "compact";

const CARD_FROM = [
  { x: -26, y: -18, rotation: -3 },
  { x: 26, y: -18, rotation: 3 },
  { x: -32, y: 6, rotation: -2 },
  { x: 32, y: 6, rotation: 2 },
  { x: 0, y: 32, rotation: 2 },
];

const CONNECTIONS = [
  { d: "M210 215 C150 215 120 190 95 128", from: [210, 215], to: [95, 128] },
  { d: "M430 215 C490 215 520 190 545 128", from: [430, 215], to: [545, 128] },
  { d: "M210 330 C180 330 190 294 160 294", from: [210, 330], to: [160, 294] },
  { d: "M430 330 C460 330 450 294 480 294", from: [430, 330], to: [480, 294] },
  { d: "M380 386 C380 418 415 410 415 442", from: [380, 386], to: [415, 442] },
] as const;

const fmt = (value: number, decimals: number, suffix: string) =>
  `${value.toFixed(decimals)}${suffix}`;

function playFull(
  root: SVGSVGElement,
  scope: HTMLElement,
  pointerDepth: boolean,
): () => void {
  const q = gsap.utils.selector(scope);
  const all = (token: string) => q<Element>(`[data-j~="${token}"]`);
  const paths = all("path").filter(
    (el): el is SVGGeometryElement => el instanceof SVGGeometryElement,
  );
  const counts = all("count").filter(
    (el): el is SVGTextElement => el instanceof SVGTextElement,
  );
  const cores = all("p-core");
  const halos = all("p-halo");
  const particles = all("particle");
  const cards = all("card");
  const nodes = all("node");
  const [center] = all("center");
  const [layer] = all("layer");
  const [bg] = all("bg");
  const lengths = paths.map((p) => p.getTotalLength());
  const finalText = new Map<Element, string | null>();

  gsap.set(
    [
      ...cards,
      ...nodes,
      ...all("glow"),
      center,
      ...all("c-item"),
      ...all("tl-dot"),
      ...all("dot"),
      ...all("tl-label"),
    ],
    { transformOrigin: "50% 50%" },
  );
  gsap.set([...all("bar-col")], { transformOrigin: "50% 100%" });
  gsap.set([...all("bar"), ...all("tl-line")], { transformOrigin: "0% 50%" });

  const endNodes = all("node-end");
  const startNodes = all("node-start");
  const glows = all("glow");
  const hls = all("hl");
  const streaks = all("streak");
  const dotsOf = (i: number) => [cores[i], halos[i]];
  const streakDotsOf = (i: number) => [
    ...streaks[i].querySelectorAll("circle"),
  ];
  gsap.set(
    [
      ...all("cgpa"),
      ...all("sparkle"),
      ...all("scan"),
      ...all("m-ring"),
      ...all("m-dot"),
      ...all("p-pill"),
      ...all("bg-node"),
      ...all("mote"),
      ...all("c-breathe"),
    ],
    { transformOrigin: "50% 50%" },
  );
  gsap.set(all("cgpa"), { transformOrigin: "0% 70%" });

  const place = (i: number, els: Element[], p: number) => {
    const point = paths[i].getPointAtLength(p * lengths[i]);
    for (const el of els) {
      el.setAttribute("cx", String(point.x));
      el.setAttribute("cy", String(point.y));
    }
  };

  /** A light travels along connection `i` (centre to module, or back when `reverse`). */
  const sweep = (
    i: number,
    group: Element,
    els: Element[],
    opts: { duration: number; ease: string; reverse?: boolean; peak?: number },
  ) => {
    const state = { p: opts.reverse ? 1 : 0 };
    const move = () => place(i, els, state.p);
    return gsap
      .timeline()
      .set(group, { opacity: opts.peak ?? 1 })
      .call(move)
      .to(state, {
        p: opts.reverse ? 0 : 1,
        duration: opts.duration,
        ease: opts.ease,
        onUpdate: move,
      })
      .to(group, { opacity: 0, duration: 0.3 }, ">-0.25");
  };
  const fly = (i: number, duration: number, ease: string) =>
    sweep(i, particles[i], dotsOf(i), { duration, ease });

  const countUp = (el: SVGTextElement, duration: number) => {
    const target = Number(el.dataset.count);
    const decimals = Number(el.dataset.decimals ?? 0);
    const suffix = el.dataset.suffix ?? "";
    finalText.set(el, el.textContent);
    el.textContent = fmt(0, decimals, suffix);
    const state = { v: 0 };
    return gsap.to(state, {
      v: target,
      duration,
      ease: "power2.out",
      onUpdate: () => {
        el.textContent = fmt(state.v, decimals, suffix);
      },
    });
  };

  let idle: gsap.Context | undefined;
  let removePointer: (() => void) | undefined;

  const startIdle = () => {
    idle = gsap.context((self) => {
      const rand = gsap.utils.random;
      // Callbacks that fire later run outside the context; routing them through `self.add` keeps
      // every tween they create revertible on unmount.
      const inContext = (fn: () => void) => self.add(fn);

      // Arrival: the destination node flashes and its card is briefly outlined.
      const arriveAt = (i: number) =>
        gsap
          .timeline()
          .fromTo(
            glows[i],
            { scale: 1, opacity: 0.5 },
            {
              scale: 2.6,
              opacity: 0,
              duration: 0.9,
              ease: "power1.out",
              immediateRender: false,
            },
            0,
          )
          .fromTo(
            endNodes[i],
            { scale: 1 },
            {
              scale: 1.5,
              immediateRender: false,
              duration: 0.2,
              ease: "sine.inOut",
              yoyo: true,
              repeat: 1,
            },
            0,
          )
          .to(
            hls[i],
            {
              keyframes: [
                { opacity: 0.45, duration: 0.2 },
                { opacity: 0, duration: 0.8, ease: "power1.out" },
              ],
            },
            0,
          );
      // Return trip landing on the student record.
      const arriveAtCentre = () =>
        gsap.fromTo(
          all("c-glow"),
          { opacity: 0.2 },
          {
            opacity: 0.6,
            immediateRender: false,
            duration: 0.25,
            yoyo: true,
            repeat: 1,
            ease: "sine.inOut",
          },
        );

      // Slow ambient layer: breathing, floating, drifting.
      cards.forEach((card, i) => {
        gsap.to(card, {
          y: i % 2 ? -4 : 4,
          duration: 3.4 + i * 0.5,
          ease: "sine.inOut",
          yoyo: true,
          repeat: -1,
        });
      });
      gsap.to(startNodes, {
        scale: 1.25,
        duration: 2.6,
        ease: "sine.inOut",
        yoyo: true,
        repeat: -1,
        stagger: 0.4,
      });
      gsap.to(endNodes, {
        opacity: 0.65,
        duration: 2.2,
        ease: "sine.inOut",
        yoyo: true,
        repeat: -1,
        stagger: 0.35,
      });
      gsap.to(all("c-breathe"), {
        scale: 1.008,
        duration: 4.6,
        ease: "sine.inOut",
        yoyo: true,
        repeat: -1,
      });
      gsap.to(all("c-glow"), {
        opacity: 0.35,
        duration: 3.6,
        ease: "sine.inOut",
        yoyo: true,
        repeat: -1,
      });
      gsap.fromTo(
        all("scan"),
        { scale: 1, opacity: 0.5 },
        {
          scale: 2,
          immediateRender: false,
          opacity: 0,
          duration: 2.8,
          ease: "power1.out",
          repeat: -1,
          repeatDelay: 2.4,
          delay: 1.5,
        },
      );
      gsap.to(all("ring"), {
        attr: { "stroke-dasharray": "90 100" },
        duration: 4.2,
        ease: "sine.inOut",
        yoyo: true,
        repeat: -1,
      });
      gsap.to(all("m-dot"), {
        scale: 1.1,
        duration: 2.1,
        ease: "sine.inOut",
        yoyo: true,
        repeat: -1,
      });
      gsap.to(all("p-pill"), {
        opacity: 0.6,
        duration: 2.8,
        ease: "sine.inOut",
        yoyo: true,
        repeat: -1,
      });

      gsap.to(all("bg-spin"), {
        rotation: 360,
        svgOrigin: "400 400",
        duration: 240,
        ease: "none",
        repeat: -1,
      });
      gsap.to(all("bg-ring"), {
        scale: 1.02,
        svgOrigin: "400 400",
        duration: 9,
        ease: "sine.inOut",
        yoyo: true,
        repeat: -1,
        stagger: 1.5,
      });
      gsap.to(all("bg-node"), {
        scale: 1.8,
        opacity: 0.4,
        duration: 4,
        ease: "sine.inOut",
        yoyo: true,
        repeat: -1,
        stagger: { each: 0.9, from: "random" },
      });
      all("mote").forEach((mote) => {
        gsap.fromTo(
          mote,
          { opacity: 0.25 },
          {
            opacity: 1,
            immediateRender: false,
            x: rand(-16, 16),
            y: rand(-20, 20),
            duration: rand(6, 10),
            ease: "sine.inOut",
            yoyo: true,
            repeat: -1,
            delay: rand(0, 4),
          },
        );
      });

      // Connection traffic: one independent loop per connection, each with its own pace and rest,
      // so lights go out to a module, return to the record, then pause for a different time.
      const cadence = [
        { delay: 0.2, out: 1.9, back: 2.3, rest: 3.4 },
        { delay: 1.6, out: 2.4, back: 1.8, rest: 4.6 },
        { delay: 2.9, out: 1.6, back: 2.1, rest: 5.2 },
        { delay: 0.9, out: 2.1, back: 2.6, rest: 3.9 },
        { delay: 3.7, out: 1.7, back: 2.0, rest: 4.2 },
      ];
      paths.forEach((_, i) => {
        const c = cadence[i % cadence.length];
        gsap
          .timeline({ repeat: -1, delay: c.delay })
          .add(fly(i, c.out, "sine.inOut"))
          .add(arriveAt(i), `>-0.15`)
          .add(
            sweep(i, particles[i], dotsOf(i), {
              duration: c.back,
              ease: "sine.inOut",
              reverse: true,
              peak: 0.8,
            }),
            ">+1.1",
          )
          .add(arriveAtCentre(), ">-0.2")
          .to({}, { duration: c.rest });
      });

      // Occasional soft streak: a wider, dimmer glow that moves between different connections.
      let lastStreak = -1;
      const scheduleStreak = () => {
        gsap.delayedCall(rand(4.5, 7.5), () =>
          inContext(() => {
            let i = lastStreak;
            while (i === lastStreak) i = Math.floor(rand(0, paths.length));
            lastStreak = i;
            const t = sweep(i, streaks[i], streakDotsOf(i), {
              duration: 2.6,
              ease: "sine.inOut",
              peak: 0.85,
            });
            t.add(arriveAt(i), ">-0.5");
            t.eventCallback("onComplete", scheduleStreak);
          }),
        );
      };
      scheduleStreak();

      // Module moments: one short, distinct highlight every couple of seconds, in shuffled order.
      const pulse = (el: Element | Element[], vars: gsap.TweenVars) =>
        gsap.to(el, {
          duration: 0.4,
          ease: "sine.inOut",
          yoyo: true,
          repeat: 1,
          ...vars,
        });
      const moments: Array<() => gsap.core.Animation> = [
        () =>
          gsap
            .timeline()
            .add(pulse(all("cgpa"), { scale: 1.1 }))
            .add(pulse(all("bar-live"), { scaleY: 1.18, duration: 0.5 }), 0),
        () =>
          gsap
            .timeline()
            .to(all("dot"), {
              opacity: 0.4,
              duration: 0.25,
              yoyo: true,
              repeat: 1,
              stagger: 0.07,
            })
            .add(pulse(all("ring"), { opacity: 0.6 }), 0),
        () =>
          gsap
            .timeline()
            .fromTo(
              all("m-ring"),
              { scale: 1, opacity: 0.7 },
              {
                scale: 1.8,
                opacity: 0,
                duration: 1,
                ease: "power1.out",
                immediateRender: false,
              },
            )
            .to(
              all("m-bar"),
              {
                opacity: 0.35,
                duration: 0.25,
                yoyo: true,
                repeat: 1,
                stagger: 0.18,
              },
              0,
            ),
        () =>
          gsap
            .timeline()
            .fromTo(
              all("sparkle"),
              { scale: 0.3, rotation: -40, opacity: 0 },
              {
                scale: 1.1,
                immediateRender: false,
                rotation: 0,
                opacity: 1,
                duration: 0.45,
                ease: "power2.out",
              },
            )
            .to(all("sparkle"), {
              scale: 0.3,
              opacity: 0,
              rotation: 40,
              duration: 0.55,
              ease: "power2.in",
            }),
        () =>
          gsap
            .timeline()
            .add(pulse(all("p-pill"), { scale: 1.12 }))
            .to(
              hls[4],
              {
                keyframes: [
                  { opacity: 0.5, duration: 0.25 },
                  { opacity: 0, duration: 0.9 },
                ],
              },
              0,
            ),
        () =>
          gsap.timeline().to(all("v-hl"), {
            keyframes: [
              { opacity: 0.85, duration: 0.3 },
              { opacity: 0, duration: 0.9 },
            ],
          }),
      ];
      let queue: number[] = [];
      const scheduleMoment = () => {
        gsap.delayedCall(rand(1.6, 3.2), () =>
          inContext(() => {
            if (!queue.length)
              queue = gsap.utils.shuffle(moments.map((_, i) => i));
            const index = queue.pop() ?? 0;
            moments[index]().eventCallback("onComplete", scheduleMoment);
          }),
        );
      };
      scheduleMoment();

      if (pointerDepth && layer && center && bg) {
        const move = {
          lx: gsap.quickTo(layer, "x", { duration: 0.9, ease: "power3" }),
          ly: gsap.quickTo(layer, "y", { duration: 0.9, ease: "power3" }),
          bx: gsap.quickTo(bg, "x", { duration: 1.4, ease: "power3" }),
          by: gsap.quickTo(bg, "y", { duration: 1.4, ease: "power3" }),
          tilt: gsap.quickTo(center, "skewY", {
            duration: 0.9,
            ease: "power3",
          }),
          squeeze: gsap.quickTo(center, "scaleX", {
            duration: 0.9,
            ease: "power3",
          }),
        };
        const apply = (nx: number, ny: number) => {
          move.lx(nx * 10);
          move.ly(ny * 8);
          move.bx(nx * -18);
          move.by(ny * -14);
          move.tilt(nx * -1.6);
          move.squeeze(1 - Math.abs(nx) * 0.02);
        };
        const onMove = (e: PointerEvent) => {
          if (e.pointerType !== "mouse") return;
          const r = scope.getBoundingClientRect();
          apply(
            (e.clientX - r.left) / r.width - 0.5,
            (e.clientY - r.top) / r.height - 0.5,
          );
        };
        const onLeave = () => apply(0, 0);
        scope.addEventListener("pointermove", onMove, { passive: true });
        scope.addEventListener("pointerleave", onLeave);
        removePointer = () => {
          scope.removeEventListener("pointermove", onMove);
          scope.removeEventListener("pointerleave", onLeave);
        };
      }
    }, scope);
  };

  const tl = gsap.timeline({
    defaults: { ease: "power3.out" },
    onComplete: startIdle,
  });
  tl.set(root, { opacity: 1 }, 0);

  // Background network, then the student record (pseudo-3D: SVG children cannot rotate in 3D).
  tl.from(bg, { opacity: 0, scale: 0.92, duration: 1.8, ease: "power2.out" }, 0)
    .from(
      all("bg-ring"),
      {
        opacity: 0,
        scale: 0.8,
        svgOrigin: "400 400",
        duration: 1.4,
        stagger: 0.12,
        ease: "power2.out",
      },
      0.1,
    )
    .from(
      center,
      {
        opacity: 0,
        scaleX: 0.82,
        scaleY: 0.96,
        skewY: -4,
        y: 18,
        duration: 1.1,
        ease: "expo.out",
      },
      0.25,
    )
    .from(
      all("c-item"),
      { opacity: 0, y: 8, duration: 0.55, stagger: 0.07 },
      0.6,
    );

  // Student data reveal.
  counts.forEach((el) => tl.add(countUp(el, 1.4), 0.95));
  tl.from(all("bar"), { scaleX: 0, duration: 1.3, ease: "power2.out" }, 1)
    .from(
      all("ring"),
      {
        attr: { "stroke-dasharray": "0 100" },
        duration: 1.3,
        ease: "power2.out",
      },
      1.1,
    )
    .from(all("bar-col"), { scaleY: 0, duration: 0.7, stagger: 0.08 }, 1.1)
    .from(
      all("dot"),
      { opacity: 0, scale: 0.4, duration: 0.4, stagger: 0.04 },
      1.3,
    )
    .from(
      all("tl-line"),
      { scaleX: 0, duration: 1.2, ease: "power1.inOut" },
      1.5,
    )
    .from(
      all("tl-dot"),
      { scale: 0, opacity: 0, duration: 0.35, stagger: 0.3 },
      1.6,
    )
    .from(all("tl-label"), { opacity: 0, duration: 0.5, stagger: 1.2 }, 1.7);

  // Module cards arrive from different directions, then each connection lands on its card.
  cards.forEach((card, i) => {
    tl.from(
      card,
      { ...CARD_FROM[i], opacity: 0, duration: 0.95, ease: "expo.out" },
      0.8 + i * 0.14,
    );
  });
  const draw = 1;
  paths.forEach((path, i) => {
    const at = 0.95 + i * 0.14;
    const arrive = at + draw;
    tl.from(all("node-start")[i], { scale: 0, opacity: 0, duration: 0.35 }, at)
      .fromTo(
        path,
        { strokeDashoffset: 1 },
        { strokeDashoffset: 0, duration: draw, ease: "power2.inOut" },
        at,
      )
      .add(fly(i, draw, "power2.inOut"), at)
      .from(
        all("node-end")[i],
        { scale: 0, opacity: 0, duration: 0.35 },
        arrive - 0.1,
      )
      .fromTo(
        all("glow")[i],
        { scale: 1, opacity: 0.7 },
        {
          scale: 3.2,
          opacity: 0,
          duration: 0.9,
          ease: "power1.out",
          immediateRender: false,
        },
        arrive,
      )
      .to(
        all("hl")[i],
        {
          keyframes: [
            { opacity: 0.9, duration: 0.15 },
            { opacity: 0, duration: 0.9, ease: "power1.out" },
          ],
        },
        arrive,
      );
  });

  return () => {
    tl.kill();
    removePointer?.();
    idle?.revert();
    finalText.forEach((text, el) => {
      el.textContent = text;
    });
  };
}

function playCompact(root: SVGSVGElement) {
  const q = gsap.utils.selector(root);
  let idle: gsap.Context | undefined;
  // Light ambient loop only: each node swells in turn, and the profile breathes.
  const startIdle = () => {
    idle = gsap.context(() => {
      gsap.to(q('[data-j~="node"]'), {
        scale: 1.5,
        duration: 0.5,
        ease: "sine.inOut",
        yoyo: true,
        repeat: -1,
        repeatDelay: 3.2,
        stagger: 0.9,
      });
      gsap.to(q('[data-j~="center"]'), {
        scale: 1.02,
        duration: 3.6,
        ease: "sine.inOut",
        yoyo: true,
        repeat: -1,
      });
    }, root);
  };
  const tl = gsap.timeline({
    defaults: { ease: "power3.out" },
    onComplete: startIdle,
  });
  gsap.set(q('[data-j~="node"], [data-j~="center"]'), {
    transformOrigin: "50% 50%",
  });
  tl.set(root, { opacity: 1 }, 0)
    .from(
      q('[data-j~="center"]'),
      { opacity: 0, scale: 0.9, duration: 0.7 },
      0.1,
    )
    .from(
      q('[data-j~="path"]'),
      {
        strokeDashoffset: 1,
        duration: 0.8,
        stagger: 0.1,
        ease: "power2.inOut",
      },
      0.4,
    )
    .from(
      q('[data-j~="card"]'),
      { opacity: 0, y: 6, duration: 0.5, stagger: 0.1 },
      0.5,
    )
    .from(
      q('[data-j~="node"]'),
      { scale: 0, duration: 0.35, stagger: 0.1 },
      0.8,
    );
  return () => {
    tl.kill();
    idle?.revert();
  };
}

function useJourneyAnimation(variant: Variant) {
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const scope = root.closest("[data-journey-scope]") ?? root;
    const mm = gsap.matchMedia(scope);

    mm.add(
      {
        all: "(min-width: 0px)",
        wide: "(min-width: 1024px)",
        reduce: "(prefers-reduced-motion: reduce)",
        fine: "(hover: hover) and (pointer: fine)",
      },
      (ctx) => {
        const { wide, reduce, fine } = ctx.conditions ?? {};
        // Both variants are mounted; only the one that is displayed animates.
        if ((variant === "full") !== !!wide) return;
        if (reduce) {
          gsap.set(root, { opacity: 1 });
          return;
        }
        if (variant === "compact") {
          return playCompact(root);
        }
        // The full variant always lives inside the panel (an HTML element); the guard keeps types honest.
        return scope instanceof HTMLElement
          ? playFull(root, scope, !!fine)
          : undefined;
      },
    );

    return () => mm.revert();
  }, [variant]);

  return ref;
}

/** Connection endpoint: a core dot, plus (at the module end) a one-shot glow ring. */
function Node({ x, y, end }: { x: number; y: number; end?: boolean }) {
  return (
    <g>
      {end && (
        <circle
          data-j="glow"
          cx={x}
          cy={y}
          r="4"
          className="fill-none stroke-informational opacity-0"
          strokeWidth="1"
        />
      )}
      <circle
        data-j={end ? "node node-end" : "node node-start"}
        cx={x}
        cy={y}
        r="3.5"
        className="fill-informational"
      />
    </g>
  );
}

function Path({ d }: { d: string }) {
  return (
    <path
      data-j="path"
      d={d}
      pathLength={1}
      strokeDasharray={1}
      className="fill-none stroke-informational/60"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
  );
}

function ModuleCard({
  x,
  y,
  title,
  children,
  icon,
}: {
  x: number;
  y: number;
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g data-j="card">
        <rect
          width="150"
          height="88"
          rx="4"
          className="fill-card stroke-border"
          strokeWidth="1"
        />
        <rect
          data-j="hl"
          width="150"
          height="88"
          rx="4"
          className="fill-none stroke-informational opacity-0"
          strokeWidth="1.5"
        />
        <rect
          x="10"
          y="9"
          width="16"
          height="16"
          rx="3"
          className="fill-muted"
        />
        <g
          transform="translate(10 9)"
          className="stroke-foreground"
          fill="none"
          strokeWidth="1.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {icon}
        </g>
        <text
          x="32"
          y="21"
          className="fill-foreground text-[10px] font-semibold"
        >
          {title}
        </text>
        {children}
      </g>
    </g>
  );
}

function FullIllustration() {
  const ref = useJourneyAnimation("full");
  return (
    <svg
      ref={ref}
      viewBox="0 0 640 560"
      role="img"
      aria-label="A student profile at the centre, connected to academic records, attendance, mentoring, achievements and placements"
      className="h-auto max-h-[64svh] w-full opacity-0"
    >
      <g data-j="layer">
        {/* Connections sit behind the cards */}
        {CONNECTIONS.map((c) => (
          <Path key={c.d} d={c.d} />
        ))}
        {CONNECTIONS.map((c) => (
          <Node key={`s${c.d}`} x={c.from[0]} y={c.from[1]} />
        ))}
        {CONNECTIONS.map((c) => (
          <Node key={`e${c.d}`} x={c.to[0]} y={c.to[1]} end />
        ))}
        {CONNECTIONS.map((c) => (
          <g key={`p${c.d}`} data-j="particle" className="opacity-0">
            <circle data-j="p-halo" r="7" className="fill-informational/25" />
            <circle data-j="p-core" r="2.5" className="fill-informational" />
          </g>
        ))}
        {CONNECTIONS.map((c) => (
          <g key={`s${c.d}`} data-j="streak" className="opacity-0">
            <circle data-j="s-halo" r="15" className="fill-informational/10" />
            <circle data-j="s-mid" r="8" className="fill-informational/20" />
            <circle data-j="s-core" r="2" className="fill-informational/80" />
          </g>
        ))}

        {/* Student record */}
        <g data-j="center">
          <rect
            x="222"
            y="196"
            width="196"
            height="214"
            rx="4"
            className="fill-muted stroke-border"
          />
          <rect
            x="216"
            y="184"
            width="208"
            height="214"
            rx="4"
            className="fill-muted stroke-border"
          />
          <g data-j="c-breathe">
            <g transform="translate(210 172)">
              <rect
                width="220"
                height="216"
                rx="4"
                className="fill-card stroke-informational/50"
                strokeWidth="1.25"
              />
              <rect
                data-j="c-glow"
                width="220"
                height="216"
                rx="4"
                className="fill-none stroke-informational opacity-0"
                strokeWidth="2"
              />
              <g data-j="c-item">
                <circle cx="44" cy="44" r="24" className="fill-muted" />
                <circle cx="44" cy="38" r="8" className="fill-primary" />
                <path
                  d="M28 64 Q28 51 44 51 Q60 51 60 64 Q52 68 44 68 Q36 68 28 64Z"
                  className="fill-primary"
                />
                <circle
                  data-j="scan"
                  cx="44"
                  cy="44"
                  r="24"
                  className="fill-none stroke-informational opacity-0"
                  strokeWidth="1.5"
                />
              </g>
              <g data-j="c-item">
                <text
                  x="80"
                  y="38"
                  className="fill-foreground text-[13px] font-bold"
                >
                  Ananya Rao
                </text>
                <text
                  x="80"
                  y="53"
                  className="fill-muted-foreground font-mono text-[10px]"
                >
                  STU-2024-001
                </text>
                <rect
                  x="80"
                  y="62"
                  width="54"
                  height="16"
                  rx="3"
                  className="fill-success/15"
                />
                <rect
                  data-j="v-hl"
                  x="80"
                  y="62"
                  width="54"
                  height="16"
                  rx="3"
                  className="fill-none stroke-success opacity-0"
                  strokeWidth="1.25"
                />
                <text
                  x="107"
                  y="73.5"
                  textAnchor="middle"
                  className="fill-success text-[9px] font-semibold"
                >
                  Verified
                </text>
              </g>
              <line
                x1="16"
                x2="204"
                y1="94"
                y2="94"
                className="stroke-border"
              />
              {[
                ["CGPA", "8.7", 16, 1, ""],
                ["Attendance", "92%", 84, 0, "%"],
                ["Credits", "112", 156, 0, ""],
              ].map(([label, value, x, decimals, suffix]) => (
                <g key={label} data-j="c-item">
                  <text
                    x={x}
                    y="113"
                    className="fill-muted-foreground text-[9px]"
                  >
                    {label}
                  </text>
                  <text
                    x={x}
                    y="133"
                    data-j="count"
                    data-count={parseFloat(String(value))}
                    data-decimals={decimals}
                    data-suffix={suffix}
                    className="fill-foreground text-[16px] font-bold"
                  >
                    {value}
                  </text>
                </g>
              ))}
              <g data-j="c-item">
                <text
                  x="16"
                  y="162"
                  className="fill-muted-foreground text-[9px]"
                >
                  Degree progress
                </text>
                <text
                  x="204"
                  y="162"
                  textAnchor="end"
                  data-j="count"
                  data-count="68"
                  data-decimals="0"
                  data-suffix="%"
                  className="fill-foreground text-[9px] font-semibold"
                >
                  68%
                </text>
                <rect
                  x="16"
                  y="169"
                  width="188"
                  height="6"
                  rx="3"
                  className="fill-muted"
                />
                <rect
                  data-j="bar"
                  x="16"
                  y="169"
                  width="128"
                  height="6"
                  rx="3"
                  className="fill-primary"
                />
              </g>
              <line
                data-j="tl-line"
                x1="22"
                x2="198"
                y1="196"
                y2="196"
                className="stroke-border"
              />
              {[22, 80, 138].map((cx) => (
                <circle
                  key={cx}
                  data-j="tl-dot"
                  cx={cx}
                  cy="196"
                  r="4"
                  className="fill-informational"
                />
              ))}
              <circle
                data-j="tl-dot"
                cx="198"
                cy="196"
                r="4"
                className="fill-card stroke-informational"
              />
              <text
                data-j="tl-label"
                x="22"
                y="210"
                textAnchor="middle"
                className="fill-muted-foreground text-[8px]"
              >
                Admission
              </text>
              <text
                data-j="tl-label"
                x="198"
                y="210"
                textAnchor="middle"
                className="fill-muted-foreground text-[8px]"
              >
                Graduation
              </text>
            </g>
          </g>
        </g>

        <ModuleCard
          x={20}
          y={40}
          title="Academic records"
          icon={
            <path d="M2 12 V5 L8 2 L14 5 V12 M5 12 V8 M8 12 V8 M11 12 V8" />
          }
        >
          <text
            x="10"
            y="58"
            data-j="count cgpa"
            data-count="8.7"
            data-decimals="1"
            data-suffix=""
            className="fill-foreground text-[20px] font-bold"
          >
            8.7
          </text>
          <text x="10" y="74" className="fill-muted-foreground text-[9px]">
            SGPA · Sem 5
          </text>
          {[14, 22, 18, 30].map((h, i) => (
            <rect
              data-j={i === 3 ? "bar-col bar-live" : "bar-col"}
              key={h}
              x={92 + i * 14}
              y={76 - h}
              width="9"
              height={h}
              rx="2"
              className={
                i === 3 ? "fill-informational" : "fill-informational/35"
              }
            />
          ))}
        </ModuleCard>

        <ModuleCard
          x={470}
          y={40}
          title="Attendance"
          icon={<path d="M3 4 H13 V13 H3 Z M3 7 H13 M6 2 V5 M10 2 V5" />}
        >
          <circle
            cx="38"
            cy="57"
            r="16"
            fill="none"
            className="stroke-muted"
            strokeWidth="5"
          />
          <circle
            data-j="ring"
            cx="38"
            cy="57"
            r="16"
            fill="none"
            className="stroke-informational"
            strokeWidth="5"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray="92 100"
            transform="rotate(-90 38 57)"
          />
          <text
            x="38"
            y="60"
            textAnchor="middle"
            data-j="count"
            data-count="92"
            data-decimals="0"
            data-suffix="%"
            className="fill-foreground text-[9px] font-bold"
          >
            92%
          </text>
          {Array.from({ length: 10 }, (_, i) => (
            <rect
              data-j="dot"
              key={i}
              x={76 + (i % 5) * 13}
              y={46 + Math.floor(i / 5) * 14}
              width="9"
              height="9"
              rx="2"
              className={i === 7 ? "fill-muted" : "fill-success/60"}
            />
          ))}
        </ModuleCard>

        <ModuleCard
          x={10}
          y={250}
          title="Mentoring"
          icon={<path d="M2 3 H14 V10 H8 L5 13 V10 H2 Z" />}
        >
          <circle cx="24" cy="58" r="10" className="fill-muted" />
          <circle cx="24" cy="55" r="3.5" className="fill-muted-foreground" />
          <path
            d="M17 65 Q17 60 24 60 Q31 60 31 65 Q24 68 17 65Z"
            className="fill-muted-foreground"
          />
          <circle
            data-j="m-ring"
            cx="46"
            cy="58"
            r="10"
            className="fill-none stroke-informational opacity-0"
            strokeWidth="1.5"
          />
          <circle
            data-j="m-dot"
            cx="46"
            cy="58"
            r="10"
            className="fill-primary"
          />
          <rect
            x="74"
            y="44"
            width="66"
            height="30"
            rx="3"
            className="fill-muted"
          />
          <rect
            data-j="m-bar"
            x="81"
            y="51"
            width="52"
            height="4"
            rx="2"
            className="fill-muted-foreground/50"
          />
          <rect
            data-j="m-bar"
            x="81"
            y="60"
            width="34"
            height="4"
            rx="2"
            className="fill-muted-foreground/50"
          />
        </ModuleCard>

        <ModuleCard
          x={480}
          y={250}
          title="Achievements"
          icon={
            <path d="M8 2 L9.8 6 L14 6.4 L10.8 9.2 L11.8 13.5 L8 11.2 L4.2 13.5 L5.2 9.2 L2 6.4 L6.2 6 Z" />
          }
        >
          <path
            d="M20 66 L16 80 L24 76 L32 80 L28 66Z"
            className="fill-informational/40"
          />
          <circle cx="24" cy="56" r="14" className="fill-informational" />
          <g transform="translate(40 40)">
            <path
              data-j="sparkle"
              d="M0 -5 L1.2 -1.2 L5 0 L1.2 1.2 L0 5 L-1.2 1.2 L-5 0 L-1.2 -1.2Z"
              className="fill-informational opacity-0"
            />
          </g>
          <path
            d="M24 49 L26 54 L31 54.5 L27.2 57.8 L28.3 63 L24 60.3 L19.7 63 L20.8 57.8 L17 54.5 L22 54Z"
            className="fill-card"
          />
          <text
            x="46"
            y="54"
            className="fill-foreground text-[10px] font-semibold"
          >
            Dean&apos;s list
          </text>
          <text x="46" y="68" className="fill-muted-foreground text-[9px]">
            3 verified
          </text>
        </ModuleCard>

        <ModuleCard
          x={340}
          y={440}
          title="Placements"
          icon={<path d="M2 6 H14 V13 H2 Z M5.5 6 V3.5 H10.5 V6 M2 9 H14" />}
        >
          <rect
            x="12"
            y="44"
            width="28"
            height="32"
            rx="3"
            className="fill-primary"
          />
          {[0, 1].map((r) =>
            [0, 1].map((c) => (
              <rect
                key={`${r}${c}`}
                x={17 + c * 11}
                y={50 + r * 11}
                width="6"
                height="7"
                rx="1"
                className="fill-primary-foreground/80"
              />
            )),
          )}
          <text
            x="50"
            y="55"
            className="fill-foreground text-[10px] font-semibold"
          >
            Offer received
          </text>
          <rect
            data-j="p-pill"
            x="50"
            y="62"
            width="40"
            height="14"
            rx="3"
            className="fill-success/15"
          />
          <text
            x="70"
            y="72"
            textAnchor="middle"
            className="fill-success text-[9px] font-semibold"
          >
            Placed
          </text>
        </ModuleCard>
      </g>
    </svg>
  );
}

/** Small hub diagram for narrow screens: same story, far fewer elements. */
function CompactIllustration() {
  const ref = useJourneyAnimation("compact");
  const nodes: [number, number, string][] = [
    [40, 34, "Academics"],
    [94, 100, "Attendance"],
    [226, 100, "Mentoring"],
    [280, 34, "Achievements"],
    [160, 16, "Placements"],
  ];
  return (
    <svg
      ref={ref}
      viewBox="0 0 320 136"
      role="img"
      aria-label="A student profile connected to academics, attendance, mentoring, achievements and placements"
      className="mx-auto h-auto w-full max-w-xs opacity-0"
    >
      {nodes.map(([x, y]) => (
        <Path
          key={`${x}`}
          d={`M${x} ${y} C${x} 64 ${x < 160 ? 110 : x > 160 ? 210 : 160} 64 160 66`}
        />
      ))}
      <g data-j="center">
        <circle
          cx="160"
          cy="66"
          r="26"
          className="fill-card stroke-informational/50"
          strokeWidth="1.25"
        />
        <circle cx="160" cy="60" r="8" className="fill-primary" />
        <path
          d="M144 80 Q144 69 160 69 Q176 69 176 80 Q168 85 160 85 Q152 85 144 80Z"
          className="fill-primary"
        />
      </g>
      {nodes.map(([x, y, label]) => (
        <g key={label} data-j="card">
          <circle cx={x} cy={y} r="11" className="fill-card stroke-border" />
          <circle
            data-j="node"
            cx={x}
            cy={y}
            r="4"
            className="fill-informational"
          />
          <text
            x={y < 20 ? x + 18 : x}
            y={y < 20 ? y + 3 : y + 24}
            textAnchor={y < 20 ? "start" : "middle"}
            className="fill-muted-foreground text-[8px] font-medium"
          >
            {label}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function JourneyIllustration({
  compact = false,
}: {
  compact?: boolean;
}) {
  return compact ? <CompactIllustration /> : <FullIllustration />;
}
