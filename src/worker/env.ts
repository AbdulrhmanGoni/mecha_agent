export type HyperdriveBinding = {
  connectionString: string;
};

export type WorkerEnv = {
  HYPERDRIVE?: HyperdriveBinding;
  ENVIRONMENT: "development" | "testing" | "production";
  SENTRY_DSN?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL_NAME?: string;
  VECTOR_DB_HOST?: string;
  VECTOR_DB_PORT?: string;
  VECTOR_DB_API_KEY?: string;
  OBJECT_STORAGE_ACCESS_TOKEN?: string;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
  JWT_SECRET_KEY?: string;
  QSTASH_URL?: string;
  QSTASH_TOKEN?: string;
  QSTASH_CURRENT_SIGNING_KEY?: string;
  QSTASH_NEXT_SIGNING_KEY?: string;
  SERVER_URL?: string;
  CLIENT_URL?: string;
  OLLAMA_HOST?: string;
  MODEL_NAME?: string;
  EMBEDDING_MODEL_NAME?: string;
  MAIL_SENDER_HOST?: string;
  MAIL_SENDER_PORT?: string;
  MAIL_SENDER_USER?: string;
  MAIL_SENDER_PASS?: string;
  MAIL_SENDER_KEY?: string;
  PRO_SUBSCRIPTION_PRICE_ID?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  SUCCESSFUL_SUBSCRIPTION_REDIRECT_URL?: string;
  CANCEL_SUBSCRIPTION_REDIRECT_URL?: string;
  METRICS_SCRAPPER_TOKEN?: string;
};
