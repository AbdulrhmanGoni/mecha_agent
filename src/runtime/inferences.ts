import type { Redis } from "@upstash/redis";
import { inferenceKey } from "./kvKeys.ts";

/**
 * The dashboard shows today plus the previous seven days, so eight daily
 * fields are retained in each user's inference hash.
 */
export const INFERENCE_RETENTION_DAYS = 8;
export const INFERENCE_RETENTION_SECONDS =
    INFERENCE_RETENTION_DAYS * 24 * 60 * 60;

export function inferenceDateKey(date = new Date()): string {
    return date.toISOString().slice(0, 10);
}

function dateKeyDaysAgo(days: number, now = new Date()): string {
    const date = new Date(now);
    date.setUTCDate(date.getUTCDate() - days);
    return inferenceDateKey(date);
}

/**
 * Returns the date fields shown on the weekly dashboard, newest first.
 * Index 0 is yesterday, index 6 is seven days ago.
 */
export function lastWeekInferenceDates(now = new Date()): string[] {
    return Array.from(
        { length: INFERENCE_RETENTION_DAYS - 1 },
        (_, daysAgo) => dateKeyDaysAgo(daysAgo + 1, now),
    );
}

export async function getTodayInferenceCount(
    redis: Redis,
    email: string,
    now = new Date(),
): Promise<number> {
    const value = await redis.hget<number>(
        inferenceKey(email),
        inferenceDateKey(now),
    );

    return Number(value ?? 0);
}

export async function incrementTodayInference(
    redis: Redis,
    email: string,
    now = new Date(),
): Promise<void> {
    const key = inferenceKey(email);
    const today = inferenceDateKey(now);
    const oldestRetainedDate = dateKeyDaysAgo(
        INFERENCE_RETENTION_DAYS - 1,
        now,
    );
    const counts = (await redis.hgetall<Record<string, number>>(key)) ?? {};
    const staleDates = Object.keys(counts)
        .filter((date) => date < oldestRetainedDate);
    const transaction = redis
        .multi()
        .hincrby(key, today, 1)
        .expire(key, INFERENCE_RETENTION_SECONDS);

    if (staleDates.length > 0) {
        transaction.hdel(key, ...staleDates);
    }

    await transaction.exec();
}

export async function getInferenceSummary(
    redis: Redis,
    email: string,
    now = new Date(),
): Promise<{ current: number; lastWeek: number[] }> {
    const counts = (await redis.hgetall<Record<string, number>>(
        inferenceKey(email),
    )) ?? {};
    const today = inferenceDateKey(now);
    const pastDates = lastWeekInferenceDates(now);
    const hasPastData = pastDates.some((date) => counts[date] !== undefined);

    return {
        current: Number(counts[today] ?? 0),
        lastWeek: hasPastData
            ? pastDates.map((date) => Number(counts[date] ?? 0))
            : [],
    };
}

export async function deleteUserInferenceHistory(
    redis: Redis,
    email: string,
): Promise<void> {
    await redis.del(inferenceKey(email));
}
