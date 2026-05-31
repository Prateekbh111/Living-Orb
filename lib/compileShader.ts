import * as THREE from "three";

const FORBIDDEN = [
  /\bdocument\b/, /\bwindow\b/, /\bfetch\b/, /\bXMLHttpRequest\b/,
  /\bWebSocket\b/, /\beval\b/, /\bFunction\s*\(/, /\bimport\s*\(/,
  /\brequire\s*\(/, /\bprocess\b/, /__proto__/, /\.prototype\b/,
  /\bglobalThis\b/, /\bself\b/, /\blocation\b/, /\bnavigator\b/,
  /\blocalStorage\b/, /\bsessionStorage\b/, /\bindexedDB\b/, /\bcrypto\b/,
  /\bsetTimeout\b/, /\bsetInterval\b/, /\balert\s*\(/, /\bconfirm\s*\(/,
  /\bprompt\s*\(/,
];

export type ParticleFn = (
  i: number,
  count: number,
  target: THREE.Vector3,
  color: THREE.Color,
  time: number,
  THREE_: typeof THREE,
  addControl: (id: string, label: string, min: number, max: number, init: number) => number,
  setInfo: (title: string, desc: string) => void,
  annotate: (id: string, pos: THREE.Vector3, label: string) => void,
) => void;

export function compileShader(code: string): { fn: ParticleFn | null; error?: string } {
  for (const re of FORBIDDEN) {
    if (re.test(code)) return { fn: null, error: `forbidden pattern: ${re}` };
  }
  try {
    const fn = new Function(
      "i", "count", "target", "color", "time", "THREE",
      "addControl", "setInfo", "annotate",
      `"use strict";\n${code}`,
    ) as ParticleFn;

    // Dry-run with i=0 to catch ReferenceError early.
    const t = new THREE.Vector3();
    const c = new THREE.Color();
    const noop = () => 0;
    const noopV = () => {};
    fn(0, 100, t, c, 0, THREE, noop, noopV, noopV);
    if (!Number.isFinite(t.x) || !Number.isFinite(t.y) || !Number.isFinite(t.z)) {
      return { fn: null, error: "non-finite target on dry-run" };
    }
    return { fn };
  } catch (e) {
    return { fn: null, error: e instanceof Error ? e.message : String(e) };
  }
}
