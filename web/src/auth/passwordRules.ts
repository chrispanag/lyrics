import type { Messages } from "@/i18n/messages";
export type PasswordRule = { criteria: string; expected: number };
/**
 * Turns a failed compliancy check into a sentence. Criteria are configured per
 * application, so unknown ones get a generic phrasing.
 */
export function describeCompliancy(t: Messages, result: PasswordRule): string {
  const { criteria, expected } = result;
  const rules = t.passwordRules;
  if (criteria !== "unknown" && Object.hasOwn(rules, criteria))
    return rules[criteria as Exclude<keyof typeof rules, "unknown">](expected);
  return rules.unknown(criteria.replace(/_/g, " "));
}
