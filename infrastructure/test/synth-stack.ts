import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { Code } from 'aws-cdk-lib/aws-lambda';

const INFRA_DIR = resolve(__dirname, '..');

export interface SynthesizedStack {
  template: Template;
  tags: Record<string, string>;
}

/**
 * Sintetiza el stack para un ambiente. `config` se resuelve al importar, así que se recarga la
 * biblioteca en cada llamada. El código de la Lambda se sustituye para no depender de `pnpm run build`.
 */
export const synthStack = async (stage: string, jwtSecret?: string): Promise<SynthesizedStack> => {
  Object.keys(require.cache)
    .filter((file) => file.startsWith(resolve(INFRA_DIR, 'lib')))
    .forEach((file) => delete require.cache[file]);
  process.env.STAGE = stage;
  delete process.env.JWT_SECRET;
  if (jwtSecret !== undefined) {
    process.env.JWT_SECRET = jwtSecret;
  }
  delete process.env.ENABLE_CLOUDFRONT;

  const originalFromAsset = Code.fromAsset;
  Code.fromAsset = (() => Code.fromInline('exports.handler = () => {};')) as unknown as typeof Code.fromAsset;
  try {
    const { InfrastructureStack } = await import('../lib/infrastructure.stack');
    const { config } = await import('../lib/common/config');
    const { context } = JSON.parse(readFileSync(resolve(INFRA_DIR, 'cdk.json'), 'utf-8'));
    const stack = new InfrastructureStack(new App({ context }), `TestStack-${stage}`);
    return { template: Template.fromStack(stack), tags: config.service.tags };
  } finally {
    Code.fromAsset = originalFromAsset;
  }
};
