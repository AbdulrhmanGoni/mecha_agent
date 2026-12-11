import parsedEnvVariables from "../configurations/parseEnvironmentVariables.ts";

export const plans: Plan[] = [
    {
        planName: "Free",
        maxPublishedAgentsCount: 1,
        maxInferencesPerDay: 100,
        subscriptionCostPerMonth: 0,
        priceId: "",
    },
    {
        planName: "Pro",
        maxPublishedAgentsCount: 5,
        maxInferencesPerDay: 500,
        subscriptionCostPerMonth: 4.99,
        get priceId() {
            return parsedEnvVariables.PRO_SUBSCRIPTION_PRICE_ID || "";
        },
    },
];
