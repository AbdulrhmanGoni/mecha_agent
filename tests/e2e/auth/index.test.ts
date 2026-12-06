import { describe } from "vitest";
import type { TestDatabase } from "../../helpers/testDatabase.ts";
import signUpTests from "./signUp.test.ts";
import signInTests from "./signIn.test.ts";

export default function authRouteTests({ db }: { db: TestDatabase }) {
    describe("Testing auth API route", () => {
        signUpTests({ db });

        signInTests({ db });
    })
};
