/** Player settings, saved in this browser. */
export type Quality = 'high' | 'medium' | 'low';
export type Settings = {
  master: number; music: number; ambience: number; footsteps: number;
  sensitivity: number; invertY: boolean; fov: number; quality: Quality;
};

export const DEFAULTS: Settings = {
  master: .9, music: .6, ambience: .8, footsteps: .5,
  sensitivity: 1, invertY: false, fov: 68, quality: 'high',
};

const KEY = 'nether-fortress-settings';

export function loadSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    const merged = { ...DEFAULTS, ...saved } as Settings;
    // Ignore anything malformed rather than breaking the game.
    for (const key of Object.keys(DEFAULTS) as (keyof Settings)[]) {
      if (typeof merged[key] !== typeof DEFAULTS[key]) (merged as Record<string, unknown>)[key] = DEFAULTS[key];
    }
    if (!['high', 'medium', 'low'].includes(merged.quality)) merged.quality = DEFAULTS.quality;
    return merged;
  } catch { return { ...DEFAULTS }; }
}

function saveSettings(settings: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private mode: keep in memory */ }
}

/**
 * Binds the settings panel: every input with data-setting="<key>" edits that setting.
 * Changes apply immediately through `apply` and are saved.
 */
export function bindSettingsPanel(panel: HTMLElement, settings: Settings, apply: (s: Settings) => void) {
  const inputs = [...panel.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-setting]')];
  const sync = () => {
    for (const input of inputs) {
      const key = input.dataset.setting as keyof Settings;
      const value = settings[key];
      if (input instanceof HTMLInputElement && input.type === 'checkbox') input.checked = value as boolean;
      else if (input instanceof HTMLInputElement && input.type === 'range') {
        input.value = String(key === 'fov' ? value : Math.round((value as number) * 100));
      } else input.value = String(value);
      const output = panel.querySelector<HTMLOutputElement>(`output[for="${input.id}"]`);
      if (output) output.textContent = key === 'fov' ? `${value}°` : key === 'sensitivity' ? `${(value as number).toFixed(2)}×` : `${input.value}%`;
    }
  };
  for (const input of inputs) {
    input.addEventListener('input', () => {
      const key = input.dataset.setting as keyof Settings;
      const record = settings as Record<string, unknown>;
      if (input instanceof HTMLInputElement && input.type === 'checkbox') record[key] = input.checked;
      else if (input instanceof HTMLInputElement && input.type === 'range') record[key] = key === 'fov' ? Number(input.value) : Number(input.value) / 100;
      else record[key] = input.value;
      sync(); saveSettings(settings); apply(settings);
    });
  }
  panel.querySelector('[data-reset]')?.addEventListener('click', () => {
    Object.assign(settings, DEFAULTS);
    sync(); saveSettings(settings); apply(settings);
  });
  sync();
  apply(settings);
}
