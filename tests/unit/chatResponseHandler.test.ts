import { describe, expect, it } from "vitest";
import chatResponseHandler from "../../src/helpers/chatResponseHandler.ts";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

describe("chatResponseHandler", () => {
    it("Should read the readable stream and then fire `onResponseComplete` callback with the full text response", async () => {
        const mockResponseAsStream = 'This is a mock response to test chatResponseHandler helper function';

        const mockStream = new ReadableStream({
            start(controller) {
                const chunks = mockResponseAsStream.split(" ");
                for (let i = 0; i < chunks.length; i++) {
                    controller.enqueue(encoder.encode(chunks[i] + (i === chunks.length - 1 ? "" : " ")))
                }
                controller.close()
            },
        })

        let completedResponse = ""
        let completion: Promise<void> | undefined;
        const resultStream = chatResponseHandler<Uint8Array>({
            onResponseComplete(responseText) {
                completedResponse = responseText
            },
            onStreamCompletion(promise) {
                completion = promise
            },
            extractChunkData(chunk) {
                return decoder.decode(chunk)
            },
            llmResponse: mockStream
        })

        let responseText = ""
        for await (const chunk of resultStream) {
            responseText += decoder.decode(chunk)
        }

        await completion;

        expect(responseText).toBe(mockResponseAsStream);
        expect(completedResponse).toBe(mockResponseAsStream);
    });
});
