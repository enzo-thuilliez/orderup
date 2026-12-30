/** A cell of the comb: a state, a count, or how full something is (ADR-021). */
import type { SessionView } from 'orderup-shared';
import type { ComponentChildren } from 'preact';

export function Hex(props: {
  /** Fills the cell with this state's colour; saffron without one. */
  state?: SessionView['state'];
  /** 0 to 1. Default: full. */
  level?: number;
  /** Width in pixels. */
  size?: number;
  children?: ComponentChildren;
}) {
  const { state, level = 1, size = 28, children } = props;
  const share = Math.min(1, Math.max(0, level));
  return (
    <span
      class="hex"
      data-state={state}
      data-full={share > 0.5 || undefined}
      style={{ '--size': `${size}px`, '--level': share }}
    >
      <span class="hex-fill" />
      {children !== undefined && <span>{children}</span>}
    </span>
  );
}
