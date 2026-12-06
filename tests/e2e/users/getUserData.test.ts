import { afterAll, describe, it } from "vitest";
import { expect } from "vitest";
import { MechaTester } from "../../helpers/mechaTester.ts";
import type { TestDatabase } from "../../helpers/testDatabase.ts";
import { testingUserCredentials } from "../../mock/data/mockUsers.ts";
import authResponsesMessages from "../../../src/constant/response-messages/authResponsesMessages.ts";
import insertUserIntoDB from "../../helpers/insertUserIntoDB.ts";

export default function getUserDataTests({ db }: { db: TestDatabase }) {
    const endpoint = "/api/users";

    describe(`Testing 'GET ${endpoint}' route`, () => {
        afterAll(async () => {
            await db.queryObject`DELETE FROM users`;
        })

        it("Should return 404 error because of the doesn't exist", async () => {
            const request = new MechaTester(testingUserCredentials.email);
            const response = await request.get(endpoint).send()

            const res = await response.json<{ error: string }>()

            expect(res.error).toBe(authResponsesMessages.noUser);
        });

        it("Should return user's data successfully", async () => {
            await insertUserIntoDB({ db, user: testingUserCredentials });

            const request = new MechaTester(testingUserCredentials.email);
            const response = await request.get(endpoint).send()

            const res = await response.json<{ result: User }>()

            expect(res.result).toMatchObject({
                name: testingUserCredentials.username,
                email: testingUserCredentials.email,
                avatar: null,
                signingMethod: testingUserCredentials.signingMethod,
                lastSignIn: expect.any(String),
                apiKeysCount: 0,
                agentsCount: 0,
                publishedAgents: 0,
                datasetsCount: 0,
                subscription: null,
                todayInference: { current: 0, max: 100 },
                lastWeekInferences: []
            });
        });
    });
};
