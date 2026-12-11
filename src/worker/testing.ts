import { MockEmbeddingClient } from "../../tests/mock/configs/mockEmbeddingClient.ts";
import { MockLLMClient } from "../../tests/mock/configs/mockLLMClient.ts";
import { setTestingClientFactory } from "../configurations/testingClients.ts";
import worker from "../worker.ts";

setTestingClientFactory({
    createLLMClient: (onStreamCompletion) =>
        new MockLLMClient(onStreamCompletion),
    createEmbeddingClient: () => new MockEmbeddingClient(),
});

export default worker;
