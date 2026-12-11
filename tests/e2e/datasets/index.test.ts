import { describe } from "vitest";
import type { TestDatabase } from "../../helpers/testDatabase.ts";
import createDatasetTests from "./createDataset.test.ts";
import updateDatasetTests from "./updateDataset.test.ts";
import deleteDatasetTests from "./deleteDataset.test.ts";

export default function datasetsRouteTests({ db }: { db: TestDatabase }) {
    describe("Testing datasets API route", () => {
        createDatasetTests({ db });

        updateDatasetTests({ db });

        deleteDatasetTests({ db });
    })
};
