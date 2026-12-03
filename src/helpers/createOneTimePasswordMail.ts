import template from "../constant/html-mails-templates/oneTimePasswordMailTemplate.min.ts";

export default function createOneTimePasswordMail(otp: string) {
    return template.replace("${OTP}", otp)
};
