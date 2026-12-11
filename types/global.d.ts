type WithOptionalFields<Obj, Keys extends keyof Obj> = Omit<Obj, Keys> & Partial<Pick<Obj, Keys>>;

type Permission = import("../src/constant/permissions.ts").Permission

type CreateJWTParams = {
    maxAgeInDays?: number;
    permissions: Permission[];
    userEmail: User["email"];
}

type JWTPayload = import("jose").JWTPayload

type VerifyJwtResponse = {
    payload?: JWTPayload & Omit<CreateJWTParams, "maxAgeInDays"> & { apiKeyId?: string }
    errorMessage?: string;
}

type BackgroundTaskMessage =
    { task: "delete_expired_anonymous_chats" }
    |
    {
        task: "delete_dataset_instructions";
        payload: { userEmail: string, datasetId: string }
    }
    |
    { task: "delete_avatars_from_object_storage" }
    |
    {
        task: "delete_user_legacy";
        payload: { userEmail: string }
    }
