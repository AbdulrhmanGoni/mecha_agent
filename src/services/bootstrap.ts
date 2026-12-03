import { QdrantClient } from "qdrant";
import { EmbeddingService } from "./EmbeddingService.ts";
import { VectorDatabaseService } from "./VectorDatabaseService.ts";
import { InstructionsService } from "./InstructionsService.ts";
import { LLMService } from "./LLMService.ts";
import type {
    DatabaseClient,
    KVStore,
    MailsSender,
} from "../runtime/contracts.ts";
import { ApiKeysService } from "./ApiKeysService.ts";
import { JwtService } from "./JwtService.ts";
import { AuthService } from "./AuthService.ts";
import { GuardService } from "./GuardService.ts";
import { AgentsService } from "./AgentsService.ts";
import { ObjectStorageService } from "./ObjectStorageService.ts";
import { ChatsService } from "./ChatsService.ts";
import { DatasetsService } from "./DatasetsService.ts";
import { UsersService } from "./UsersService.ts";
import { SubscriptionsService } from "./SubscriptionsService.ts";
import { BackgroundTasksService } from "./BackgroundTasksService.ts";
import { StripePaymentGatewayClient } from "../configurations/stripePaymentGatewayClient.ts";
import { UTApi } from "uploadthing/server";
import { QStashClient } from "../configurations/qStashClient.ts";

type ServicesDependencies = {
    vectorDatabaseClient: QdrantClient;
    databaseClient: DatabaseClient;
    embeddingClient: EmbeddingClientInterface;
    llmClient: LLMClientInterface;
    utApi: UTApi;
    kvStoreClient: KVStore;
    stripePaymentGatewayClient: StripePaymentGatewayClient;
    qStashClient: QStashClient;
    mailsSender: MailsSender;
}

export async function bootstrapServices(dependencies: ServicesDependencies) {
    const embeddingService = new EmbeddingService(dependencies.embeddingClient);

    const vectorDatabaseService = new VectorDatabaseService(dependencies.vectorDatabaseClient, embeddingService);

    const objectStorageService = new ObjectStorageService(dependencies.utApi);

    const instructionsService = new InstructionsService(vectorDatabaseService);

    const llmService = new LLMService(dependencies.llmClient);

    const subscriptionsService = new SubscriptionsService(
        dependencies.stripePaymentGatewayClient,
        dependencies.kvStoreClient,
    );

    const jwtService = new JwtService();
    await jwtService.init();

    const usersService = new UsersService(
        dependencies.databaseClient,
        objectStorageService,
        dependencies.kvStoreClient,
        subscriptionsService,
        dependencies.qStashClient,
    );

    const chatsService = new ChatsService(dependencies.databaseClient, vectorDatabaseService, llmService);

    const apiKeysService = new ApiKeysService(dependencies.databaseClient);

    const authService = new AuthService(usersService, dependencies.mailsSender, dependencies.kvStoreClient);

    const guardService = new GuardService(jwtService, dependencies.kvStoreClient, apiKeysService);

    const agentsService = new AgentsService(
        dependencies.databaseClient,
        objectStorageService,
        dependencies.kvStoreClient,
        subscriptionsService,
        dependencies.qStashClient,
    );

    const datasetsService = new DatasetsService(
        dependencies.databaseClient,
        instructionsService,
        dependencies.kvStoreClient,
        dependencies.qStashClient,
    );

    const backgroundTasksService = new BackgroundTasksService(
        dependencies.kvStoreClient,
        dependencies.databaseClient,
        instructionsService,
        objectStorageService,
    )

    return {
        usersService,
        instructionsService,
        agentsService,
        apiKeysService,
        chatsService,
        objectStorageService,
        authService,
        guardService,
        datasetsService,
        subscriptionsService,
        mailsSender: dependencies.mailsSender,
        backgroundTasksService,
    }
};
