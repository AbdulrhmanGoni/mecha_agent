import type { TestDatabase } from "./testDatabase.ts";
import { PasswordHasher } from "../../src/helpers/passwordHasher.ts";

export default async function insertUserIntoDB({ db, user }: { db: TestDatabase, user: SignUpUserInput }) {
    const hashedPassword = await PasswordHasher.hash(user.password);

    return db.queryObject({
        text: `
        INSERT INTO users(username, email, password, signing_method) 
        VALUES($1, $2, $3, $4)
    `,
        args: [
            user.username,
            user.email,
            hashedPassword,
            user.signingMethod,
        ]
    })
};
