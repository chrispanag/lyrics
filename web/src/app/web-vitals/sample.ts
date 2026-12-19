// Server-only runtime configuration. Unset or invalid means no collection.
export function sampleRate() {
  const rate = Number(process.env.WEB_VITALS_SAMPLE_RATE);
  return rate > 0 && rate <= 1 ? rate : 0;
}

// Decide once per document on the server, before hydration.
export function sampleDocument() {
  const rate = sampleRate();
  return rate > 0 && Math.random() < rate;
}
