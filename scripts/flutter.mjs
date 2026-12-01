import { execFileSync } from "node:child_process";

/**
 * Finds the PID of a running `flutter run` process, returning it ONLY when
 * exactly one instance is active on this machine.
 *
 * Caveat: `flutter run` supports `SIGUSR1` for hot reload, but it is
 * fire-and-forget (no compile/error feedback) and does not always include
 * `-d <device-id>` in its command-line arguments. When multiple `flutter run`
 * sessions are active simultaneously, we cannot reliably determine which
 * process owns a given preview tab, so we hide the button instead of risking
 * reloading the wrong app.
 */
export function findSingleFlutterRunPid() {
  try {
    const out = execFileSync("/bin/ps", ["-axo", "pid=,command="], {
      encoding: "utf8",
      timeout: 3000,
      stdio: ["ignore", "pipe", "ignore"]
    });
    const pids = [];
    for (const line of out.split("\n")) {
      const match = line.trim().match(/^(\d+)\s+(.+)$/);
      if (!match) continue;
      const pid = Number(match[1]);
      const cmd = match[2];
      if (pid > 0 && /flutter_tools\.snapshot\b.*\brun\b/.test(cmd)) {
        pids.push(pid);
      }
    }
    return pids.length === 1 ? pids[0] : null;
  } catch {
    return null;
  }
}

export function hotReloadFlutter() {
  const pid = findSingleFlutterRunPid();
  if (!pid) return { ok: false, available: false };
  try {
    process.kill(pid, "SIGUSR1");
    return { ok: true, available: true };
  } catch {
    return { ok: false, available: false };
  }
}
