const encoder = new TextEncoder();

export const mockLLMResponse = "Abdulrhman Goni will be a great software engineer"

export class MockLLMClient implements LLMClientInterface {
    constructor(
        private readonly onStreamCompletion?: (completion: Promise<void>) => void,
    ) { }

    async chat(_messages: ChatMessage[], options?: ChatRequestOptions): Promise<ReadableStream> {
        const stream = new ReadableStream({
            start(controller) {
                const chunks = mockLLMResponse.split(" ")

                for (let i = 0; i < chunks.length; i++) {
                    controller.enqueue(encoder.encode(chunks[i] + (chunks.length - 1 === i ? "" : " ")))
                }

                controller.close()
            }
        });

        const completion = Promise.resolve().then(() =>
            options?.onResponseComplete?.(mockLLMResponse)
        ).then(() => undefined);

        this.onStreamCompletion?.(completion);
        void completion.catch((error) =>
            console.error("Mock chat response completion failed:", error)
        );

        return stream;
    }
}
