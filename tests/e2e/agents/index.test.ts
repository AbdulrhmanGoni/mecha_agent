import { describe } from "vitest";
import type { TestDatabase } from "../../helpers/testDatabase.ts";
import createAgentTests from "./createAgent.test.ts";
import getAllAgentsTests from "./getAllAgents.test.ts";
import updateAgentTests from "./updateAgent.test.ts";
import deleteAgentTests from "./deleteAgent.test.ts";
import associatingAgentWithDataset from "./associatingAgentWithDataset.test.ts";
import publishingAgent from "./publishingAgent.test.ts";

export default function agentsRouteTests({ db }: { db: TestDatabase }) {
    describe("Testing agents API route", () => {
        createAgentTests({ db });

        getAllAgentsTests({ db });

        updateAgentTests({ db });

        deleteAgentTests({ db });

        associatingAgentWithDataset({ db });

        publishingAgent({ db })
    })
};
