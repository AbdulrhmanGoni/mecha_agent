export type TestingClientFactory = {
    createLLMClient(
        onStreamCompletion?: (completion: Promise<void>) => void,
    ): LLMClientInterface;
    createEmbeddingClient(): EmbeddingClientInterface;
};

let testingClientFactory: TestingClientFactory | undefined;

export function setTestingClientFactory(factory: TestingClientFactory): void {
    testingClientFactory = factory;
}

export function getTestingClientFactory(): TestingClientFactory | undefined {
    return testingClientFactory;
}
