import type { TestDatabase } from "./testDatabase.ts";
import { testingUserCredentials } from "../mock/data/mockUsers.ts";

export default async function createTestingDataset(db: TestDatabase) {
    const newDataset = {
        title: "New Dataset",
        description: "New Dataset description",
    }

    const { rows: [dataset] } = await db.queryObject<Dataset>({
        text: 'INSERT INTO datasets (title, description, user_email) VALUES ($1, $2, $3) RETURNING *',
        args: [
            newDataset.title,
            newDataset.description,
            testingUserCredentials.email
        ],
    });

    return dataset
};
