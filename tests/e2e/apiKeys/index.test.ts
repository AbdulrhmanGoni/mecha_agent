import { describe } from "vitest";
import type { TestDatabase } from "../../helpers/testDatabase.ts";
import createApiKeyTests from "./createApiKey.test.ts";
import getAllApiKeysTests from "./getAllApiKeys.test.ts";
import deleteApiKeysTests from "./deleteApiKeys.test.ts";
import deactivateApiKeyTests from "./deactivateApiKeys.test.ts";
import activateApiKeyTests from "./activateApiKeys.test.ts";

export default function apiKeysRouteTests({ db }: { db: TestDatabase }) {
    describe("Testing api-keys API route", () => {
        createApiKeyTests({ db });

        getAllApiKeysTests({ db });

        deleteApiKeysTests({ db });

        deactivateApiKeyTests({ db });

        activateApiKeyTests({ db });
    })
};
