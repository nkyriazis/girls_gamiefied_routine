import type { Device } from '@shared/types';

// What a device is, in words (Ρυθμίσεις → Συσκευές & PIN, #181): its kind and what it runs on (the server's `label`).
export const DEVICE_LABELS: Record<string, string> = {
  android: 'Android', iphone: 'iPhone', ipad: 'iPad', computer: 'Υπολογιστής', other: 'Άλλη συσκευή',
};
export const deviceWhat = (d: Pick<Device, 'label'>) => DEVICE_LABELS[d.label] ?? DEVICE_LABELS.other;

/** Whose it is: the kid's name (her device), «Όλα τα παιδιά» (a shared screen) or «Γονιός». */
export function deviceWho(d: Pick<Device, 'kind' | 'userId'>, names: Record<string, string>): string {
  if (d.kind === 'kid') return names[d.userId ?? ''] ?? 'Παιδί που λείπει';
  return d.kind === 'shared' ? 'Όλα τα παιδιά' : 'Γονιός';
}

/** A PIN is four digits. */
export const isPin = (text: string) => /^[0-9]{4}$/.test(text);
