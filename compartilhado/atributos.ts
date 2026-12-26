export function valorFinalDe(base: number, multiplo: number, ajuste: number): number {
  return base <= 0 ? 0 : base * multiplo + ajuste;
}

export function bonusDe(final: number): number {
  return Math.trunc(final / 5);
}
