const authResponsesMessages = {
    wrongCredentials: "Wrong username or password",
    noUser: "The user does not exist",
    userSignedUpWithAnotherMethod: "The user already had signed up with another signing method",
    userAlreadyExisting: "The user is already existing, Just sign in !",
    notVerifiedEmail: "Your email is not verified, Ask for an OTP to verify your email",
    failedToSendOTP: "We couldn't send the OTP to your email, Are you sure this is a valid email?",
    failedToVerifyOTP: "The OTP you entered is invalid or expired, Double check and try again or request another OTP",

    passwordChangedSuccessfully: "Your password has been  changed successfully",
    wrongCurrentPassword: "Your current password doesn't match the one you entered",
    passwordCantBeChanged: "You can't change your password because you didn't signed up with email and password",
    unexpectedChangePasswordError: "Unexpected error during 'Change Password' process",

    passwordResetSuccessfully: "Your password has been reset successfully, You can now sign in.",
    resetPasswordFailed: "We couldn't reset your password",
    tooManyTries: "Too many login attempts. Please try again after 30 minutes.",
}

// Paired with the messages above; keep in sync with the client's authErrors.ts.
export const authErrorCodes = {
    wrongCredentials: "wrong_credentials",
    noUser: "no_user",
    userSignedUpWithAnotherMethod: "wrong_signing_method",
    userAlreadyExisting: "user_already_exists",
    notVerifiedEmail: "not_verified_email",
    failedToSendOTP: "failed_to_send_otp",
    failedToVerifyOTP: "failed_to_verify_otp",

    wrongCurrentPassword: "wrong_current_password",
    passwordCantBeChanged: "password_cant_be_changed",
    unexpectedChangePasswordError: "unexpected_error",

    resetPasswordFailed: "unexpected_error",
    tooManyTries: "too_many_tries",

    validationFailed: "validation_failed",
} as const;

export type AuthErrorCode = typeof authErrorCodes[keyof typeof authErrorCodes];

export default authResponsesMessages