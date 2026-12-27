/** The shell command that reopens a session in its directory. Pure. */

/** `C:\…` or `\\server\…`: the session runs on Windows, so the command is for PowerShell. */
function isWindowsPath(cwd: string): boolean {
  return /^([a-z]:[\\/]|\\\\)/i.test(cwd);
}

/** Single quotes keep everything literal but the quote itself: close, escape, reopen. */
export function quotePosix(s: string): string {
  return `'${s.replaceAll("'", `'\\''`)}'`;
}

/** PowerShell doubles quotes, and reads typographic ones as quotes too. */
export function quotePowerShell(s: string): string {
  return `'${s.replace(/['\u2018\u2019\u201a\u201b]/g, '$&$&')}'`;
}

export function resumeCommand(cwd: string, sessionId: string): string {
  const windows = isWindowsPath(cwd);
  const quote = windows ? quotePowerShell : quotePosix;
  const id = /^[\w-]+$/.test(sessionId) ? sessionId : quote(sessionId);
  // Windows PowerShell 5.1 has no `&&`.
  return windows
    ? `cd -LiteralPath ${quote(cwd)}; if ($?) { claude --resume ${id} }`
    : `cd ${quote(cwd)} && claude --resume ${id}`;
}
