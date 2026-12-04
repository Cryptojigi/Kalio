export function quadraticScore(probBps: number, outcomeYes: boolean): number {
  const p = Math.max(100, Math.min(9900, Math.round(probBps)));
  return outcomeYes ? 20_000 * p - p * p : 100_000_000 - p * p;
}

export function brierErrorBps(probBps: number, outcomeYes: boolean): number {
  const u = quadraticScore(probBps, outcomeYes);
  return Math.floor((100_000_000 - u) / 10_000);
}

export function brierAccuracyPct(probBps: number, outcomeYes: boolean): number {
  const err = brierErrorBps(probBps, outcomeYes);
  return (10_000 - err) / 100;
}

export function formatChainlinkUsd(raw: bigint, decimals = 8): string {
  const value = Number(raw) / 10 ** decimals;
  if (!Number.isFinite(value)) return "$0.00";
  if (value >= 1000) {
    return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (value >= 1) {
    return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  }
  return `$${value.toFixed(6)}`;
}

/**
 * Standard Normal CDF via Abramowitz & Stegun 7.1.26 approximation.
 */
export function normalCdf(z: number): number {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const erf = 1 - (((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t) * Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

/**
 * Computes baseline Gaussian exceedance probability P(S_T >= K) under zero-drift lognormal diffusion.
 * @param spot Current spot price S_0
 * @param strike Target strike K
 * @param hourlyLogVol Realized 1h log-return standard deviation
 * @param horizonHours Remaining hours until settleTimestamp
 */
export function gaussianExceedanceBps(
  spot: number,
  strike: number,
  hourlyLogVol: number,
  horizonHours: number
): number {
  if (spot <= 0 || strike <= 0 || hourlyLogVol <= 0 || horizonHours <= 0) {
    return 5000;
  }
  const sigmaT = hourlyLogVol * Math.sqrt(horizonHours);
  if (sigmaT <= 1e-9) return spot >= strike ? 9900 : 100;
  const z = (Math.log(spot / strike) - 0.5 * sigmaT * sigmaT) / sigmaT;
  const p = normalCdf(z);
  return Math.max(100, Math.min(9900, Math.round(p * 10_000)));
}

export function computeRealizedHourlyVol(closes: number[]): number {
  if (closes.length < 3) return 0.008;
  const rets: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    if (closes[i] > 0 && closes[i - 1] > 0) {
      rets.push(Math.log(closes[i] / closes[i - 1]));
    }
  }
  if (rets.length < 2) return 0.008;
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const variance =
    rets.reduce((acc, r) => acc + (r - mean) ** 2, 0) / (rets.length - 1);
  return Math.sqrt(Math.max(variance, 1e-10));
}

export function calibrationTier(meanBrierBps: number, scoredForecasts: number): string {
  if (scoredForecasts < 2) return "Unranked";
  if (meanBrierBps <= 1000) return "Apex";
  if (meanBrierBps <= 1800) return "Sharp";
  if (meanBrierBps <= 2500) return "Calibrated";
  return "Noisy";
}

export function friendlyAccuracyScore(meanBrierBps: number): string {
  const clamped = Math.min(10_000, Math.max(0, meanBrierBps));
  return ((10_000 - clamped) / 100).toFixed(1);
}

export function friendlyTierLabel(meanBrierBps: number, scoredForecasts: number): string {
  if (scoredForecasts < 2) return "New";
  if (meanBrierBps <= 1000) return "Master";
  if (meanBrierBps <= 1800) return "Sharp";
  if (meanBrierBps <= 2500) return "Steady";
  return "Learning";
}

export function confidenceLabel(probPct: number): string {
  if (probPct <= 20) return "Strong NO";
  if (probPct <= 44) return "Leaning NO";
  if (probPct <= 55) return "50 / 50 Toss-Up";
  if (probPct <= 79) return "Leaning YES";
  return "Strong YES";
}

export function baseAssetName(symbol: string): string {
  return symbol.replace(/\/USD$/i, "");
}
