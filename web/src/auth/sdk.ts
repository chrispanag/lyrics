import { PrldSessionClient } from "@prelude.so/js-sdk/session";

export { PrldSessionClient };

/**
 * Requests a step-up for a scope and has Prelude send the code it asks for.
 *
 * Remembers the challenge under its scope. `continue` (granted outright,
 * nothing emailed) is returned for each caller to interpret; `block` throws.
 */
export async function openStepUp(
  sdk: PrldSessionClient,
  scope: string,
  challenges: { current: Record<string, string | null> },
) {
  // Local to this call, so a leftover id in the record cannot stand in for a
  // challenge this call never got. An object, since TypeScript infers a `let`
  // assigned only in a callback as `never`.
  const opened: { id: string | null } = { id: null };

  const { status } = await sdk.requestStepUp({
    scope,
    onChallenge: (info) => {
      opened.id = info.challengeId;
    },
  });

  if (status === "continue") {
    // Nothing to answer, so nothing may be left claiming otherwise.
    challenges.current[scope] = null;
    return status;
  }
  if (status === "block") {
    throw new Error(`Prelude refused the "${scope}" step-up.`);
  }
  if (!opened.id) {
    throw new Error(`Prelude opened no "${scope}" challenge.`);
  }

  challenges.current[scope] = opened.id;
  await sdk.startOTP({ challengeId: opened.id });
  return status;
}
