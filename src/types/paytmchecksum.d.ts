/** Types for Paytm's official checksum library (npm "paytmchecksum", which ships none). */
declare module "paytmchecksum" {
  const PaytmChecksum: {
    /** A JSON body string (signed as-is), or form fields (sorted by name and pipe-joined). */
    generateSignature(params: string | Record<string, string>, key: string): Promise<string>;
    /** Removes CHECKSUMHASH from an object before checking. */
    verifySignature(params: string | Record<string, string>, key: string, checksum: string): boolean;
  };
  export default PaytmChecksum;
}
