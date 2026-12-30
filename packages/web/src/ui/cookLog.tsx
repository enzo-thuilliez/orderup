/** The Terminal and Changes tabs of the cook panel (ADR-017 point 4). Read-only. */
import type { CookChangesError, CookLogEntry } from 'orderup-shared';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { CookDesk, CookRef } from '../net/cookDesk';
import { Icon, toolIcon } from './icons';
import './cookLog.css';

export function Terminal({ desk, cook }: { desk: CookDesk; cook: CookRef }) {
  const { sessionId, subagentId } = cook;
  const root = useRef<HTMLDivElement>(null);
  /** Follow the end, unless the reader scrolled up. */
  const atEnd = useRef(true);
  useEffect(() => desk.read({ sessionId, subagentId }), [desk, sessionId, subagentId]);
  const log = desk.log.value;
  useLayoutEffect(() => {
    const el = root.current;
    if (el && atEnd.current) el.scrollTop = el.scrollHeight;
  }, [log]);
  return (
    <div
      class="terminal"
      ref={root}
      role="log"
      aria-label="Terminal"
      tabIndex={0}
      onScroll={(e) => {
        const el = e.currentTarget;
        atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
      }}
    >
      {log.state === 'loading' && <p class="terminal-note">Reading…</p>}
      {log.state === 'failed' && <p class="terminal-note">{log.error}</p>}
      {log.state === 'open' && log.entries.length === 0 && (
        <p class="terminal-note">Nothing yet. What this cook does next shows here.</p>
      )}
      {log.state === 'open' && log.entries.map((entry) => <Entry key={entry.seq} entry={entry} />)}
    </div>
  );
}

function Entry({ entry }: { entry: CookLogEntry }) {
  switch (entry.kind) {
    case 'text':
      return <p>{entry.text}</p>;
    case 'prompt':
      return entry.text === null ? (
        <p class="entry-prompt terminal-note">Prompt hidden. OrderUp shows prompts with --crew.</p>
      ) : (
        <p class="entry-prompt">{entry.text}</p>
      );
    case 'tool':
      return (
        <div class="entry-tool">
          <Icon name={toolIcon(entry.tool)} />
          <span class="entry-name">{entry.tool}</span> {entry.target}
          {entry.diff && <Diff text={entry.diff} />}
        </div>
      );
    case 'result': {
      const text = entry.text.trim();
      const [first = '', ...rest] = text.split('\n');
      const tone = entry.isError ? 'entry-result entry-error' : 'entry-result';
      if (!text) return <div class={tone}>{entry.isError ? 'Failed' : 'Done'}</div>;
      if (rest.length === 0) return <div class={tone}>{first}</div>;
      return (
        <details class={tone}>
          <summary>
            {first} <small>+{rest.length} lines</small>
          </summary>
          <pre>{rest.join('\n')}</pre>
        </details>
      );
    }
  }
}

/** Lines keep their `+` and `-`: colour is never alone. */
function Diff({ text }: { text: string }) {
  return (
    <pre class="diff">
      {text.split('\n').map((line, i) => (
        <span key={i} class={lineClass(line)}>
          {line}
          {'\n'}
        </span>
      ))}
    </pre>
  );
}

function lineClass(line: string): string | undefined {
  if (/^(\+\+\+|---|diff) /.test(line)) return 'diff-file';
  if (line.startsWith('@@')) return 'diff-place';
  if (line.startsWith('+')) return 'diff-in';
  if (line.startsWith('-')) return 'diff-out';
  return undefined;
}

const CHANGES_ERRORS: Record<CookChangesError, string> = {
  invalid: 'OrderUp could not read this cook.',
  unknown_cook: 'This cook left the kitchen.',
  no_worktree: 'This cook has no copy of the repo of its own: look at the chef’s changes.',
  gone: 'The directory of this cook is no longer there.',
  not_a_repo: 'This cook does not work in a git repo.',
  busy: 'Still reading the last answer. Try again.',
  failed: 'Git could not list the changes.',
};

export function Changes({ desk, cook }: { desk: CookDesk; cook: CookRef }) {
  const { sessionId, subagentId } = cook;
  const ask = () => desk.askChanges({ sessionId, subagentId });
  useEffect(ask, [desk, sessionId, subagentId]);
  const reply = desk.changes.value;
  return (
    <div class="changes" tabIndex={0} role="region" aria-label="Changes">
      <div class="changes-head">
        <span role="status">{summary(reply)}</span>
        <button type="button" class="btn" disabled={!reply} onClick={ask}>
          <Icon name="refresh" />
          Refresh
        </button>
      </div>
      {reply?.ok && (
        <>
          <ul>
            {reply.changes.files.map((file) => (
              <li key={file.path}>
                <span>{file.path}</span>
                <small>
                  {file.untracked
                    ? 'new'
                    : file.added === null
                      ? 'binary'
                      : `+${file.added} −${file.deleted ?? 0}`}
                </small>
              </li>
            ))}
          </ul>
          {reply.changes.diff && <Diff text={reply.changes.diff} />}
          {reply.changes.truncated && <p>The rest is too long to show here.</p>}
        </>
      )}
    </div>
  );
}

function summary(reply: CookDesk['changes']['value']): string {
  if (!reply) return 'Reading…';
  if (!reply.ok) return CHANGES_ERRORS[reply.error];
  const { files, base } = reply.changes;
  if (files.length === 0) return `No change since ${base}`;
  return `${files.length} ${files.length === 1 ? 'file' : 'files'} changed since ${base}`;
}
