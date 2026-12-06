import { afterAll, beforeAll, describe } from "vitest";
import { createTestDatabase } from "../helpers/testDatabase.ts";
import authRouteTests from "./auth/index.test.ts";
import usersRouteTests from "./users/index.test.ts";
import agentsRouteTests from "./agents/index.test.ts";
import apiKeysRouteTests from "./apiKeys/index.test.ts";
import datasetsRouteTests from "./datasets/index.test.ts";

const db = createTestDatabase();

beforeAll(async () => {
    await db.connect();
});

afterAll(async () => {
    await db.end();
});

describe("End to end (e2e) tests", () => {
    authRouteTests({ db });

    usersRouteTests({ db });

    agentsRouteTests({ db });

    apiKeysRouteTests({ db });

    datasetsRouteTests({ db });
});
