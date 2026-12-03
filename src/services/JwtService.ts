import { SignJWT, jwtVerify } from "jose";
import parsedEnvVariables from "../configurations/parseEnvironmentVariables.ts";
import genDateAfterNDays from "../helpers/genDateAfterNDays.ts";

export class JwtService {
    private JWT_SECRET_CRYPTO_KEY: CryptoKey | null = null;

    constructor() { }

    async init() {
        const encoder = new TextEncoder();
        const keyBuf = encoder.encode(parsedEnvVariables.JWT_SECRET_KEY);
        this.JWT_SECRET_CRYPTO_KEY = await crypto.subtle.importKey(
            "raw",
            keyBuf,
            { name: "HMAC", hash: "SHA-512" },
            true,
            ["sign", "verify"],
        )
    }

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

        const jwt = await jwtBuilder.sign(this.getKey());

        return {
            jwt,
            expirationDate
        }
    }

    async verifyJwt(token: string): Promise<VerifyJwtResponse> {
        try {
            const { payload } = await jwtVerify(token, this.getKey(), {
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

    private getKey(): CryptoKey {
        if (!this.JWT_SECRET_CRYPTO_KEY) {
            throw new Error("JwtService has not been initialized");
        }

        return this.JWT_SECRET_CRYPTO_KEY;
    }
}
