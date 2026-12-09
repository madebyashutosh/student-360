import { JourneyIllustration } from "./journey-illustration";

/** Oversized, very low-contrast network watermark: concentric rings and fine connecting lines. */
function Watermark() {
  return (
    <svg
      data-j="bg"
      aria-hidden
      viewBox="0 0 800 800"
      fill="none"
      strokeWidth="1"
      className="pointer-events-none absolute -right-[22%] -bottom-[28%] h-[130%] w-auto max-w-none stroke-foreground opacity-[0.06]"
    >
      {[360, 280, 200, 120].map((r) => (
        <circle
          key={r}
          data-j="bg-ring"
          cx="400"
          cy="400"
          r={r}
          vectorEffect="non-scaling-stroke"
        />
      ))}
      <g data-j="bg-spin">
        <path
          d="M400 40 L660 150 L760 400 L660 650 L400 760 L140 650 L40 400 L140 150 Z"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d="M400 40 L400 760 M40 400 L760 400 M140 150 L660 650 M660 150 L140 650"
          vectorEffect="non-scaling-stroke"
        />
        {[
          [400, 40],
          [660, 150],
          [760, 400],
          [660, 650],
          [400, 760],
          [140, 650],
          [40, 400],
          [140, 150],
        ].map(([x, y]) => (
          <circle
            key={`${x}-${y}`}
            data-j="bg-node"
            cx={x}
            cy={y}
            r="5"
            className="fill-foreground"
            stroke="none"
          />
        ))}
      </g>
      {[
        [210, 250],
        [590, 210],
        [300, 560],
        [640, 520],
        [470, 90],
        [120, 430],
      ].map(([x, y]) => (
        <circle
          key={`m${x}-${y}`}
          data-j="mote"
          cx={x}
          cy={y}
          r="2.5"
          className="fill-foreground"
          stroke="none"
        />
      ))}
    </svg>
  );
}

/** Right-hand showcase for the sign-in screens (large screens only). */
export function BrandingPanel() {
  return (
    <aside
      data-journey-scope
      className="relative hidden overflow-hidden border-l bg-sidebar lg:flex"
    >
      <Watermark />
      <div className="relative z-10 flex w-full flex-col justify-center gap-8 p-10 xl:p-14">
        <div className="max-w-lg space-y-3">
          <h1 className="text-3xl font-bold tracking-tight text-balance xl:text-4xl">
            One student. One unified profile. One connected journey.
          </h1>
          <p className="text-muted-foreground">
            Academics, attendance, mentoring, achievements and placements,
            verified and kept together from admission to graduation.
          </p>
        </div>
        <JourneyIllustration />
      </div>
    </aside>
  );
}
