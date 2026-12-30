/** Resolves only when the device proved the exact message. */
export type VerifyPhoneProof = (key: string, proof: string, message: string) => Promise<void>;
