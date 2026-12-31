export const secretNames = [
  'KRAKEN_API_KEY',
  'KRAKEN_API_SECRET',
  'GEMINI_API_KEY',
] as const;

export type SecretName = (typeof secretNames)[number];

export const secretLabels: Record<SecretName, string> = {
  KRAKEN_API_KEY: 'Clé API Kraken',
  KRAKEN_API_SECRET: 'Secret API Kraken',
  GEMINI_API_KEY: 'Clé API Gemini',
};

export interface SecretStatus {
  name: SecretName;
  configured: boolean;
}
