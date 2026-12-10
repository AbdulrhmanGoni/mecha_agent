import type { Redis } from "@upstash/redis";
import type { MailsSender } from "../runtime/contracts.ts";
import { loginTriesKey, otpKey, verifiedEmailKey } from "../runtime/kvKeys.ts";
import { UsersService } from "./UsersService.ts";
import { PasswordHasher } from "../helpers/passwordHasher.ts";
import generateOTP from "../helpers/generateOTP.ts";
import createOneTimePasswordMail from "../helpers/createOneTimePasswordMail.ts";
import randomString from "../helpers/randomString.ts";

export class AuthService {
    constructor(
        private readonly usersService: UsersService,
        private readonly mailsSenderService: MailsSender,
        private readonly redis: Redis,
    ) { }

    protected otpVerificationPeriodInMs = 60000 * 3; // 3 minutes
    protected maxLoginTries = 10;
    protected loginTriesPeriodInMs = 60000 * 30; // 30 minutes

    async signUpUser(userInput: SignUpUserInput) {
        if (userInput.signingMethod === "credentials") {
            const verifiedEmail = await this.redis.get<boolean>(verifiedEmailKey(userInput.email, "sign-up"))
            if (!verifiedEmail) {
                return {
                    notVerifiedEmail: true
                }
            }
        }

        const user = await this.usersService.getByEmail(userInput.email);

        if (user) {
            return {
                userExists: true,
                notSameSigningMethod: user.signingMethod != userInput.signingMethod
            }
        }

        const newUser = await this.usersService.create(userInput);

        return {
            newUser
        }
    }

    async checkEmailExistance(email: string) {
        const userExists = await this.usersService.checkUserExistance(email);

        return userExists
    }

    async signInUser(userInput: SignInUserInput) {
        const triesKey = loginTriesKey(userInput.email);
        const tries = await this.redis.get<number>(triesKey);

        if (tries && tries >= this.maxLoginTries) {
            return {
                success: false,
                tooManyTries: true
            }
        }

        const user = await this.usersService.getByEmail(userInput.email);
        if (user) {
            if (user.signingMethod !== userInput.signingMethod) {
                await this.incrementLoginTries(userInput.email);
                return {
                    success: false,
                    wrongSigningMethod: true
                }
            }

            const isMatched = await PasswordHasher.verify(
                userInput.password,
                user.password,
            );

            if (isMatched) {
                await this.redis.del(triesKey);
                await this.usersService.update(userInput.email, { lastSignIn: new Date() })
                    .then(() => true)
                    .catch(() => false)

                return {
                    success: true,
                    user: {
                        name: user.username,
                        email: user.email,
                        avatar: user.avatar
                    }
                }
            }
        }

        await this.incrementLoginTries(userInput.email);

        return {
            success: false,
            noUser: !user
        }
    }

    private async incrementLoginTries(email: string) {
        const key = loginTriesKey(email);

        await this.redis
            .multi()
            .incr(key)
            .pexpire(key, this.loginTriesPeriodInMs)
            .exec();
    }

    async generateAndSendOTP(email: string) {
        const otp = generateOTP()
        const mailSent = await this.mailsSenderService.send({
            subject: "Email Verification",
            text: "Hi, Here is your one time password (OTP) to verify your email with Mecha Agent platform: " + otp,
            to: [email],
            html: createOneTimePasswordMail(otp),
        });

        if (mailSent) {
            const signature = randomString(10);
            await this.redis.set(
                otpKey(email),
                { otp, signature },
                { px: this.otpVerificationPeriodInMs },
            )

            return {
                otpSent: mailSent,
                otp,
                signature,
            }
        }

        return { otpSent: mailSent }
    }

    async verifyOTP({ email, otp, signature, purpose }: VerifyEmailResponseInput) {
        const recordKey = otpKey(email);
        const value = await this.redis.get<OneTimePasswordRecord>(recordKey);

        if (otp === value?.otp && signature === value?.signature) {
            const results = await this.redis
                .multi()
                .set(
                    verifiedEmailKey(email, purpose),
                    true,
                    { px: this.otpVerificationPeriodInMs },
                )
                .del(recordKey)
                .exec({ keepErrors: true })

            return results.every((result) => !result.error)
        }

        return false
    }

    async changePassword(userEmail: string, changePasswordInput: ChangePasswordInput) {
        const user = await this.usersService.getByEmail(userEmail);

        if (user) {
            if (user.signingMethod !== "credentials") {
                return {
                    success: false,
                    wrongSigningMethod: true
                }
            }

            const isMatched = await PasswordHasher.verify(
                changePasswordInput.currentPassword,
                user.password,
            );

            if (isMatched) {
                const passwordChanged = await this.usersService.changePassword(userEmail, changePasswordInput.newPassword)

                return { success: passwordChanged }
            } else {
                return {
                    success: false,
                    wrongPassword: true,
                }
            }
        }

        return { success: false }
    }

    async resetPassword(userEmail: string, newPassword: string) {
        const verifiedEmail = await this.redis.get<boolean>(verifiedEmailKey(userEmail, "reset-password"))
        if (!verifiedEmail) {
            return {
                success: false,
                notVerifiedEmail: true
            }
        }

        const user = await this.usersService.getByEmail(userEmail);

        if (user) {
            if (user.signingMethod !== "credentials") {
                return {
                    success: false,
                    wrongSigningMethod: true
                }
            }

            const passwordReset = await this.usersService.changePassword(userEmail, newPassword)
            return { success: passwordReset }
        }

        return { success: false }
    }
}