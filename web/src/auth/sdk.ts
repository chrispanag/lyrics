import { PrldSessionClient } from "@prelude.so/js-sdk/session";

export { PrldSessionClient };

export async function openStepUp(
  sdk: PrldSessionClient,
  scope: string,
  challenges: { current: Record<string, string | null> },
) {
  const opened: { id: string | null } = { id: null };

  const { status } = await sdk.requestStepUp({
    scope,
    onChallenge: (info) => {
      opened.id = info.challengeId;
    },
  });

  if (status === "continue") {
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
