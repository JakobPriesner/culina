/**
 * Optional native camera barcode scanner bridge registered by the installed app (`nativeShell.ts`).
 * Returns a detected GTIN string, or `null` when the user cancels; throwing lets the caller fall back to the inline viewfinder.
 */
export type NativeBarcodeScanner = () => Promise<string | null>;

let nativeScanner: NativeBarcodeScanner | null = null;

export function useNativeBarcodeScanner(scanner: NativeBarcodeScanner | null): void {
  nativeScanner = scanner;
}

export function getNativeBarcodeScanner(): NativeBarcodeScanner | null {
  return nativeScanner;
}
