import { expect } from "@std/expect";
import { it } from "@std/testing/bdd";
import { DenoKvStore } from "../../src/runtime/denoKv.ts";

export default function denoKvAdapter_test() {
    it("round-trips U64 counters through the shared bigint contract", async () => {
        const kv = await Deno.openKv(":memory:");
        const store = new DenoKvStore(kv);
        const key = ["inferences", "adapter-test"] as const;

        try {
            await store.atomic().sum(key, 1n).commit();
            expect((await store.get<bigint>(key)).value).toBe(1n);

            await store.set(key, 0n);
            await store.atomic().sum(key, 3n).commit();

            expect((await store.get<bigint>(key)).value).toBe(3n);
            expect((await store.getMany<bigint>([key]))[0].value).toBe(3n);

            const values: bigint[] = [];
            for await (
                const entry of store.list<bigint>({ prefix: ["inferences"] })
            ) {
                values.push(entry.value);
            }
            expect(values).toEqual([3n]);
        } finally {
            await kv.close();
        }
    });
}
