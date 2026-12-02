import { getRandomValues } from 'expo-crypto';

/** A fresh u32 match seed from the OS random source (spec 0004, Value sourcing: seed). */
export function randomSeed(): number {
  return (getRandomValues(new Uint32Array(1))[0] ?? 0) >>> 0;
}
