// Number formatting shared by every chart and readout.
export const fmtInt = (v: number) => Math.round(v).toLocaleString('en-US');
export const fmtMs = (v: number) => (v >= 100 ? `${v.toFixed(0)} ms` : v >= 10 ? `${v.toFixed(1)} ms` : `${v.toFixed(2)} ms`);
export const fmtX = (v: number) => `${v >= 10 ? v.toFixed(0) : v.toFixed(1)}x`;

const KiB = 1024,
    MiB = KiB * 1024,
    GiB = MiB * 1024;
export const GIB = GiB;
export const fmtBytes = (b: number) =>
    b >= GiB
        ? `${(b / GiB).toFixed(b >= 10 * GiB ? 1 : 2)} GiB`
        : b >= MiB
          ? `${(b / MiB).toFixed(1)} MiB`
          : b >= KiB
            ? `${Math.round(b / KiB)} KiB`
            : `${Math.round(b)} B`;
export const fmtParams = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1)}B` : `${Math.round(n / 1e6)}M`);
export const fmtTokS = (v: number) =>
    v >= 1e4 ? `${(v / 1000).toFixed(0)}k tok/s` : v >= 1000 ? `${(v / 1000).toFixed(1)}k tok/s` : `${v.toFixed(0)} tok/s`;
