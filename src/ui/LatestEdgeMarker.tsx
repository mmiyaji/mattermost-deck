import { useLayoutEffect, useRef, useState } from "react";

/** Keep the end indicator outside the reading area, even with a larger browser font. */
export function LatestEdgeMarker({ label }: { label: string }): React.JSX.Element {
  const markerRef = useRef<HTMLDivElement>(null);
  const textProbeRef = useRef<HTMLSpanElement>(null);
  const [iconOnly, setIconOnly] = useState(false);

  useLayoutEffect(() => {
    const marker = markerRef.current;
    const probe = textProbeRef.current;
    if (!marker || !probe) return;
    const measure = () => {
      const markerBox = marker.getBoundingClientRect();
      const textBox = probe.getBoundingClientRect();
      // The normal line box includes ascenders/descenders outside the ink.
      // A larger browser minimum font grows the probe, but not the pane gutter.
      setIconOnly(textBox.height > markerBox.height + 3 || textBox.width > markerBox.width - 12);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(marker);
    observer.observe(probe);
    return () => observer.disconnect();
  }, [label]);

  return <div ref={markerRef} className="deck-latest-edge">
    <span ref={textProbeRef} className="deck-latest-edge-probe" aria-hidden="true">{label}</span>
    {iconOnly ? <span className="deck-latest-edge-icon" role="img" tabIndex={0} aria-label={label} data-deck-tooltip={label}>
      <svg viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 1.4v5.8m-2-2 2 2 2-2M2.5 9.6h7" />
      </svg>
    </span> : <span className="deck-latest-edge-label">{label}</span>}
  </div>;
}
