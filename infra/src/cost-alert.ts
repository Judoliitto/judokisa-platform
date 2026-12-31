import { secret } from "@pulumi/pulumi";
import { Budget } from "@pulumi/aws/budgets/budget.js";

/** US dollars a month for the whole AWS account. An environment without a budget can't be deployed. */
const budgets: Record<string, string> = { staging: "20" };

/** Sends an email when the account's costs grow. It only tells: it doesn't stop anything. */
export function createCostAlert(stack: string, receiver: string): Budget {
  const limitAmount = budgets[stack];
  if (!limitAmount) throw new Error(`Choose the monthly budget of ${stack}.`);

  // A secret, so that the address is encrypted in the state.
  const subscriberEmailAddresses = secret([receiver]);
  const alert = (notificationType: string, threshold: number, thresholdType = "PERCENTAGE") => ({
    comparisonOperator: "GREATER_THAN",
    notificationType,
    threshold,
    thresholdType,
    subscriberEmailAddresses,
  });

  return new Budget(
    "cost-alert",
    {
      name: `judokisa-${stack}`,
      budgetType: "COST",
      timeUnit: "MONTHLY",
      limitAmount,
      limitUnit: "USD",
      // What we use, also while AWS credits or refunds pay for it.
      costTypes: { includeCredit: false, includeRefund: false },
      notifications: [
        alert("FORECASTED", 80),
        alert("FORECASTED", 100),
        // AWS can't forecast before it has about five weeks of costs.
        alert("ACTUAL", 80),
        // Temporary: passes at the first cent, to show that the email arrives (#991).
        alert("ACTUAL", 0.01, "ABSOLUTE_VALUE"),
      ],
    },
    { additionalSecretOutputs: ["notifications"] },
  );
}
