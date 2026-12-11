const encoder = new TextEncoder();

type ChatResponseStreamHandlerParams<T> = {
    llmResponse: ReadableStream<T>;
    extractChunkData: (chunk: T) => string;
    onResponseComplete?: ChatRequestOptions["onResponseComplete"];
    onStreamCompletion?: (completion: Promise<void>) => void;
}

export default function chatResponseHandler<T>({
    extractChunkData,
    onResponseComplete,
    onStreamCompletion,
    llmResponse,
}: ChatResponseStreamHandlerParams<T>): ReadableStream {
    const { readable, writable } = new TransformStream();

    const completion = (async () => {
        const writer = writable.getWriter();
        let responseText = "";

        try {
            for await (const llmResponsePart of llmResponse) {
                const chunk = extractChunkData(llmResponsePart);
                await writer.write(encoder.encode(chunk));
                responseText += chunk;
            }

            await writer.close();
            await onResponseComplete?.(responseText);
        } catch (error) {
            await writer.abort(error).catch(() => undefined);
            throw error;
        } finally {
            writer.releaseLock();
        }
    })();

    onStreamCompletion?.(completion);
    // Keep runtimes that do not provide a completion tracker from producing
    // an unhandled rejection. The original promise remains observable by the
    // Worker lifecycle.
    void completion.catch((error) =>
        console.error("Chat response stream failed:", error)
    );

    return readable;
};
