/**
 * Debug mode (?debug in the URL, also on the live site): a panel of places to jump to, fly mode, and
 * shortcuts for checking how things look. The panel shows only while playing; everything is on keys.
 */
export type Place = { name: string; at: [number, number, number]; yaw: number };

/** [x, z, y] floor positions (y = 0 bridge and hall, 7 court level, 10.5 gallery, 4 crypt, -14 the Vigil, -120 the dojo) and the way to face. */
export const PLACES: Place[] = [
  { name: 'Passage (start)', at: [0, 103, 0], yaw: 0 },
  { name: 'Bridge', at: [0, 50, 0], yaw: 0 },
  { name: 'Sealed gate', at: [0, -18, 0], yaw: 0 },
  { name: 'Hall of arrival', at: [0, -27, 0], yaw: 0 },
  { name: 'Inner court', at: [0, -48.5, 7], yaw: 0 },
  { name: 'Scriptorium', at: [-18.4, -50.9, 7], yaw: Math.PI / 2 },
  { name: 'Scriptorium gallery', at: [-25.9, -50.5, 10.5], yaw: Math.PI },
  { name: 'Undercroft', at: [-12, -34, 0], yaw: Math.PI / 2 },
  { name: 'Ossuary chapel', at: [17.8, -47.6, 7], yaw: -Math.PI / 2 },
  { name: 'Crypt', at: [26.4, -45.3, 4], yaw: Math.PI / 2 },
  { name: 'Keep door', at: [0, -52.5, 7], yaw: 0 },
  { name: 'The Vigil', at: [0, -60.5, -14], yaw: 0 },
  { name: 'Descent (top)', at: [-14, -35.9, 0], yaw: 0 },
];

export type DebugActions = {
  teleport(place: Place): void;
  toggleFly(): boolean;
  openGate(): void;
  strike(): void;
  status(): string;
  /** Keys that belong to wherever you are (the dojo's scenarios); checked first. True if used. */
  local?(code: string): boolean;
};

export function installDebug(actions: DebugActions) {
  const panel = document.createElement('aside');
  panel.id = 'debug';
  const keyFor = (i: number) => (i < 9 ? String(i + 1) : i === 9 ? '0' : i === 10 ? 'K' : i === 11 ? 'V' : '');
  panel.innerHTML = `<strong>DEBUG</strong>
    <div class="debug-places">${PLACES.map((p, i) => `<button data-place="${i}"><kbd>${keyFor(i) || '·'}</kbd>${p.name}</button>`).join('')}</div>
    <div class="debug-keys">
      <div><kbd>F</kbd>fly: <span id="debug-fly">off</span> (Space up, C down)</div>
      <div><kbd>G</kbd>open the gate</div>
      <div><kbd>L</kbd>lightning now</div>
      <div><kbd>R</kbd>restart</div>
      <div><kbd>T</kbd>the dojo (and back)</div>
    </div>
    <div class="debug-keys" id="debug-local"></div>
    <pre id="debug-status"></pre>`;
  document.body.appendChild(panel);
  // On the title and pause screens the panel is hidden; a badge says debug mode is on.
  const badge = document.createElement('div');
  badge.id = 'debug-badge';
  badge.innerHTML = '<strong>DEBUG MODE</strong> · <kbd>1</kbd>–<kbd>0</kbd> <kbd>K</kbd> places · <kbd>V</kbd> the Vigil · <kbd>T</kbd> dojo · <kbd>F</kbd> fly · <kbd>G</kbd> gate · <kbd>L</kbd> lightning';
  document.body.appendChild(badge);
  const fly = panel.querySelector<HTMLElement>('#debug-fly')!;
  const status = panel.querySelector<HTMLElement>('#debug-status')!;
  panel.querySelectorAll<HTMLButtonElement>('[data-place]').forEach((b) =>
    b.addEventListener('click', () => actions.teleport(PLACES[Number(b.dataset.place)])));
  setInterval(() => { status.textContent = actions.status(); }, 250);
  /** Returns true if the key was a debug key. */
  return (code: string) => {
    if (actions.local?.(code)) return true;
    const digit = /^Digit(\d)$/.exec(code);
    if (digit) {
      const index = digit[1] === '0' ? 9 : Number(digit[1]) - 1;
      if (PLACES[index]) actions.teleport(PLACES[index]);
      return true;
    }
    if (code === 'KeyK' && PLACES[10]) { actions.teleport(PLACES[10]); return true; }
    if (code === 'KeyV' && PLACES[11]) { actions.teleport(PLACES[11]); return true; }
    if (code === 'KeyF') { fly.textContent = actions.toggleFly() ? 'ON' : 'off'; return true; }
    if (code === 'KeyG') { actions.openGate(); return true; }
    if (code === 'KeyL') { actions.strike(); return true; }
    return false;
  };
}
