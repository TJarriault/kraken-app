import Fastify, { type FastifyInstance } from 'fastify';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import secureSession from '@fastify/secure-session';
import { secretNames } from '@kraken/shared';
import { z } from 'zod';
import type { AppConfig } from './config.js';
import { SecretRepository } from './security/secret-repository.js';
import { verifyPassword } from './security/password.js';

const loginSchema = z.object({
  password: z.string().min(1).max(1024),
});

const secretSchema = z.object({
  name: z.enum(secretNames),
  value: z.string().min(1).max(16_384),
});

export interface AppDependencies {
  config: AppConfig;
  checkDatabase: () => Promise<void>;
  secretRepository: Pick<SecretRepository, 'save' | 'statuses'>;
}

function hasAuthenticatedSession(request: FastifyInstance['request']): boolean {
  return request.session.get('authenticated') === true;
}

function requireSameOrigin(
  request: FastifyInstance['request'],
  reply: FastifyInstance['reply'],
  expectedOrigin: string,
): boolean {
  if (request.headers.origin !== expectedOrigin) {
    void reply.code(403).send({ error: 'Origine de requête refusée.' });
    return false;
  }
  return true;
}

export async function createApp({
  config,
  checkDatabase,
  secretRepository,
}: AppDependencies): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      redact: {
        paths: [
          'req.headers.cookie',
          'req.headers.authorization',
          'req.body.password',
          'req.body.value',
        ],
        censor: '[REDACTED]',
      },
    },
  });

  await app.register(helmet);
  await app.register(rateLimit, { max: 120, timeWindow: '1 minute' });
  await app.register(secureSession, {
    key: config.sessionKey,
    cookieName: 'kraken_session',
    cookie: {
      path: '/',
      httpOnly: true,
      sameSite: 'strict',
      secure: config.cookieSecure,
      maxAge: 8 * 60 * 60,
    },
  });

  app.setErrorHandler((error, request, reply) => {
    request.log.error({ errorName: error.name, errorCode: error.code }, 'Request failed');
    const statusCode = error.statusCode !== undefined && error.statusCode >= 400 ? error.statusCode : 500;
    return reply.code(statusCode).send({
      error: statusCode < 500 ? 'Requête invalide.' : 'Erreur interne.',
    });
  });

  app.get('/health/live', async () => ({ status: 'ok' }));
  app.get('/health/ready', async (_request, reply) => {
    try {
      await checkDatabase();
      return { status: 'ready' };
    } catch {
      return reply.code(503).send({ status: 'unavailable' });
    }
  });

  app.get('/api/auth/me', async (request) => ({
    authenticated: hasAuthenticatedSession(request),
    executionMode: config.executionMode,
  }));

  app.post(
    '/api/auth/login',
    { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
    async (request, reply) => {
      if (!requireSameOrigin(request, reply, config.allowedOrigin)) {
        return;
      }

      const parsed = loginSchema.safeParse(request.body);
      if (!parsed.success || !(await verifyPassword(parsed.data.password, config.passwordHash))) {
        return reply.code(401).send({ error: 'Mot de passe incorrect.' });
      }

      request.session.set('authenticated', true);
      return { authenticated: true };
    },
  );

  app.post('/api/auth/logout', async (request, reply) => {
    if (!requireSameOrigin(request, reply, config.allowedOrigin)) {
      return;
    }
    request.session.delete();
    return reply.code(204).send();
  });

  app.get('/api/secrets', async (request, reply) => {
    if (!hasAuthenticatedSession(request)) {
      return reply.code(401).send({ error: 'Authentification requise.' });
    }
    return { secrets: await secretRepository.statuses() };
  });

  app.put('/api/secrets', async (request, reply) => {
    if (!requireSameOrigin(request, reply, config.allowedOrigin)) {
      return;
    }
    if (!hasAuthenticatedSession(request)) {
      return reply.code(401).send({ error: 'Authentification requise.' });
    }

    const parsed = secretSchema.safeParse(request.body);
    if (!parsed.success || parsed.data.value.trim().length === 0) {
      return reply.code(400).send({ error: 'Nom ou valeur de secret invalide.' });
    }

    await secretRepository.save(parsed.data.name, parsed.data.value);
    return reply.code(204).send();
  });

  return app;
}
