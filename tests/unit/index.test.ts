import { describe } from "@std/testing/bdd";
import chatResponseHandler_test from "./chatResponseHandler.test.ts";
import denoKvAdapter_test from "./denoKvAdapter.test.ts";

describe("Unit tests", () => {
    describe("Testing `chatResponseHandler` helper function", () => {
        chatResponseHandler_test()
    })

    describe("Testing Deno KV runtime adapter", () => {
        denoKvAdapter_test()
    })
})
