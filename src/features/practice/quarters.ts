import type { Fraction } from 'opensheetmusicdisplay';
import type { Quarter } from './model';

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

export function quarter(numerator: number, denominator = 1): Quarter {
  if (
    !Number.isSafeInteger(numerator) ||
    !Number.isSafeInteger(denominator) ||
    denominator <= 0
  ) {
    throw new Error('This score has unsupported timing precision.');
  }
  const divisor = gcd(Math.abs(numerator), denominator);
  return {
    numerator: numerator / divisor,
    denominator: denominator / divisor,
    value: numerator / denominator,
  };
}

export function fromWhole(time: Fraction): Quarter {
  return quarter(4 * time.GetExpandedNumerator(), time.Denominator);
}

export function plus(a: Quarter, b: Quarter): Quarter {
  const common = gcd(a.denominator, b.denominator);
  const scale = b.denominator / common;
  return quarter(
    a.numerator * scale + b.numerator * (a.denominator / common),
    a.denominator * scale,
  );
}

export function equal(a: Quarter, b: Quarter) {
  return a.numerator === b.numerator && a.denominator === b.denominator;
}
