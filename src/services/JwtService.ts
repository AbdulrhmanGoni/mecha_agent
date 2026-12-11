import { SignJWT, jwtVerify } from "jose";
import parsedEnvVariables from "../configurations/parseEnvironmentVariables.ts";
import genDateAfterNDays from "../helpers/genDateAfterNDays.ts";

export class JwtService {
    private keyPromise?: Promise<CryptoKey>;

    async generateJwt(options: CreateJWTParams, additionalPayload?: Record<string, string>) {
        const expirationDate = options.maxAgeInDays ? genDateAfterNDays(options.maxAgeInDays) : undefined;
        const payload: JWTPayload = {
            permissions: options.permissions,
            email: options.userEmail,
            ...additionalPayload
        };

        let jwtBuilder = new SignJWT(payload)
            .setProtectedHeader({ alg: "HS512", typ: "JWT" });

        if (expirationDate) {
            jwtBuilder = jwtBuilder.setExpirationTime(
                Math.floor(expirationDate.getTime() / 1000),
            );
        }

        const jwt = await jwtBuilder.sign(await this.getKey());

        return {
            jwt,
            expirationDate
        }
    }

    async verifyJwt(token: string): Promise<VerifyJwtResponse> {
        try {
            const { payload } = await jwtVerify(token, await this.getKey(), {
                algorithms: ["HS512"],
            });

            return {
                payload: payload as Required<VerifyJwtResponse>["payload"],
            };
        } catch (error) {
            const e = error as Error
            return { errorMessage: e.message };
        }
    }

    private getKey(): Promise<CryptoKey> {
        this.keyPromise ??= crypto.subtle.importKey(
            "raw",
            new TextEncoder().encode(parsedEnvVariables.JWT_SECRET_KEY),
            { name: "HMAC", hash: "SHA-512" },
            true,
            ["sign", "verify"],
        );
        return this.keyPromise;
    }
}
