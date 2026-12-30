import { Icon } from './icons';

export function CloseButton({ keys, onClose }: { keys: string; onClose: () => void }) {
  return (
    <button
      type="button"
      class="btn-icon panel-close"
      title={`Close (${keys})`}
      aria-label="Close"
      onClick={onClose}
    >
      <Icon name="close" />
    </button>
  );
}
