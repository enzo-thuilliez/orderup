const COPIED_MS = 1_500;

/** A button that copies `text()` and says so for a moment. */
export function copyButton(label: string, text: () => string): HTMLElement {
  const button = document.createElement('button');
  button.textContent = label;
  button.type = 'button';
  let reset: ReturnType<typeof setTimeout> | undefined;
  button.addEventListener('click', () => {
    const say = (message: string) => {
      button.textContent = message;
      clearTimeout(reset);
      reset = setTimeout(() => (button.textContent = label), COPIED_MS);
    };
    // Also covers a page without clipboard access (`navigator.clipboard` missing).
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(text()))
      .then(
        () => say('Copied'),
        () => say("Couldn't copy"),
      );
  });
  return button;
}
