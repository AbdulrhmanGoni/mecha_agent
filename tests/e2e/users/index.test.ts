import { describe } from "vitest";
import type { TestDatabase } from "../../helpers/testDatabase.ts";
import getUserDataTests from "./getUserData.test.ts";
import updateUserDataTests from "./updateUserData.test.ts";

export default function usersRouteTests({ db }: { db: TestDatabase }) {
    describe("Testing users API route", () => {
        getUserDataTests({ db });

        updateUserDataTests({ db });
    })
};
