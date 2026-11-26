export function hash(text: string): number {
  let value = 2166136261;
  for (const character of text) value = Math.imul(value ^ character.charCodeAt(0), 16777619);
  return value >>> 0;
}

export function rng(seed: string) {
  let value = hash(seed);
  return (n: number) => {
    value = (value + 0x6d2b79f5) | 0;
    let t = Math.imul(value ^ (value >>> 15), value | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor(((t ^ (t >>> 14)) >>> 0) / 4294967296 * n);
  };
}

export function sample<T>(pool: readonly T[], count: number, draw: (n: number) => number): T[] {
  const available = [...pool];
  return Array.from({ length: Math.min(pool.length, count) }, () => available.splice(draw(available.length), 1)[0]);
}
