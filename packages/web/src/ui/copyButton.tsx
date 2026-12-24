import { useEffect, useRef, useState } from 'preact/hooks';

const COPIED_MS = 1_500;

/** A button that copies `text()` and says so for a moment. */
export function CopyButton(props: { label: string; text: () => string; title?: string }) {
  const [said, setSaid] = useState<string | null>(null);
  const reset = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(reset.current), []);

  const say = (message: string) => {
    setSaid(message);
    clearTimeout(reset.current);
    reset.current = setTimeout(() => setSaid(null), COPIED_MS);
  };
  const copy = async () => {
    try {
      // Also throws on a page without clipboard access (`navigator.clipboard` missing).
      await navigator.clipboard.writeText(props.text());
      say('Copied');
    } catch {
      say("Couldn't copy");
    }
  };
  return (
    <button type="button" title={props.title} onClick={() => void copy()}>
      {said ?? props.label}
    </button>
  );
}
