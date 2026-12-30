/** Consent is valid through the whole day `consentExpiresOn` (`YYYY-MM-DD`), in UTC. */
export function isConsentValid(consentExpiresOn: string, now: Date): boolean {
  const today = now.toISOString().slice(0, 'YYYY-MM-DD'.length);
  return today <= consentExpiresOn;
}
