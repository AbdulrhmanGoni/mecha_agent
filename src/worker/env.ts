export type HyperdriveBinding = {
  connectionString: string;
};

export type WorkerEnv = {
  HYPERDRIVE?: HyperdriveBinding;
  ENVIRONMENT?: string;
  SENTRY_DSN?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL_NAME?: string;
  VECTOR_DB_HOST?: string;
  VECTOR_DB_PORT?: string;
  VECTOR_DB_API_KEY?: string;
  OBJECT_STORAGE_ACCESS_TOKEN?: string;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
  PHASE0_SPIKE_TOKEN?: string;
};
