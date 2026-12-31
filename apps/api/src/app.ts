import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import secureSession from '@fastify/secure-session';
import { secretNames } from '@kraken/shared';
import { z } from 'zod';
import type { AppConfig } from './config.ts';
import { SecretRepository } from './security/secret-repository.ts';
import { verifyPassword } from './security/password.ts';
import { GeminiAnalysisError } from './analysis/gemini.ts';
import { isValidNewsFeedConfiguration } from './news/rss-provider.ts';
import type { NewsFeedRepository } from './news/types.ts';
import { WorkflowError } from './recommendations/service.ts';
import type { PaperTradingService, RecommendationService } from './recommendations/service.ts';

const loginSchema = z.object({
  password: z.string().min(1).max(1024),
});

const secretSchema = z.object({
  name: z.enum(secretNames),
  value: z.string().min(1).max(16_384),
});
const geminiConnectionSchema = z
  .object({
    model: z.string().regex(/^[a-zA-Z0-9._-]{1,128}$/),
  })
  .strict();
const newsFeedsSchema = z
  .object({
    feeds: z
      .array(
        z
          .object({
            id: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/),
            url: z.string().max(2_048).url(),
          })
          .strict(),
      )
      .max(10),
  })
  .strict();
const decimalAmountSchema = z.string().regex(/^\d{1,20}(?:\.\d{1,18})?$/);
const paperPortfolioSchema = z
  .object({
    initialCashEur: decimalAmountSchema,
    takerFeeRate: z.string().regex(/^(?:0|0?\.\d{1,12})$/),
  })
  .strict();
const recommendationDecisionSchema = z
  .object({ decision: z.enum(['approve', 'refuse']) })
  .strict();
const paperSimulationSchema = z
  .object({
    amountEur: decimalAmountSchema.optional(),
    idempotencyKey: z.uuid(),
  })
  .strict();
const recommendationIdSchema = z.uuid();

export interface AppDependencies {
  config: AppConfig;
  checkDatabase: () => Promise<void>;
  secretRepository: Pick<SecretRepository, 'save' | 'statuses'>;
  newsFeedRepository: Pick<NewsFeedRepository, 'list' | 'replace'>;
  checkGeminiConnection: (model: string) => Promise<void>;
  recommendationService: Pick<RecommendationService, 'list' | 'refuse' | 'approve'>;
  paperTradingService: Pick<PaperTradingService, 'initialize' | 'getPortfolio' | 'simulate'>;
}

function hasAuthenticatedSession(request: FastifyRequest): boolean {
  return request.session.get('authenticated') === true;
}

function requireSameOrigin(
  request: FastifyRequest,
  reply: FastifyReply,
  expectedOrigin: string,
): boolean {
  if (request.headers.origin !== expectedOrigin) {
    void reply.code(403).send({ error: 'Origine de requête refusée.' });
    return false;
  }
  return true;
}

function geminiConnectionErrorStatus(error: GeminiAnalysisError): number {
  switch (error.kind) {
    case 'missing_api_key':
    case 'authentication':
      return 424;
    case 'model_not_found':
    case 'unsupported_model':
    case 'invalid_context':
      return 400;
    case 'rate_limited':
      return 429;
    case 'timeout':
      return 504;
    case 'unavailable':
      return 503;
    default:
      return 502;
  }
}

function workflowErrorStatus(error: WorkflowError): number {
  switch (error.kind) {
    case 'not_found':
      return 404;
    case 'already_decided':
    case 'expired':
    case 'insufficient_funds':
    case 'insufficient_position':
    case 'recommendation_limit_reached':
    case 'already_initialized':
    case 'real_execution_disabled':
      return 409;
    case 'paper_not_initialized':
      return 424;
    case 'price_unavailable':
      return 503;
    case 'invalid_quote':
      return 502;
    case 'invalid_amount':
    case 'invalid_recommendation':
    case 'idempotency_conflict':
      return 400;
  }
}

export async function createApp({
  config,
  checkDatabase,
  secretRepository,
  newsFeedRepository,
  checkGeminiConnection,
  recommendationService,
  paperTradingService,
}: AppDependencies): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      redact: {
        paths: [
          'req.headers.cookie',
          'req.headers.authorization',
          'req.body.password',
          'req.body.value',
          'req.body.feeds',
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

  app.setErrorHandler((error: unknown, request, reply) => {
    const errorName = error instanceof Error ? error.name : 'UnknownError';
    const errorCode =
      error instanceof Error && 'code' in error && typeof error.code === 'string'
        ? error.code
        : 'UNKNOWN';
    const candidateStatus =
      typeof error === 'object' && error !== null && 'statusCode' in error
        ? error.statusCode
        : undefined;
    const statusCode =
      typeof candidateStatus === 'number' && candidateStatus >= 400 ? candidateStatus : 500;
    request.log.error({ errorName, errorCode }, 'Request failed');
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

  app.get('/api/news/feeds', async (request, reply) => {
    if (!hasAuthenticatedSession(request)) {
      return reply.code(401).send({ error: 'Authentification requise.' });
    }
    return { feeds: await newsFeedRepository.list() };
  });

  app.put('/api/news/feeds', async (request, reply) => {
    if (!requireSameOrigin(request, reply, config.allowedOrigin)) {
      return;
    }
    if (!hasAuthenticatedSession(request)) {
      return reply.code(401).send({ error: 'Authentification requise.' });
    }

    const parsed = newsFeedsSchema.safeParse(request.body);
    if (!parsed.success || !isValidNewsFeedConfiguration(parsed.data.feeds)) {
      return reply.code(400).send({
        error: 'Configuration RSS invalide. Utilisez des identifiants uniques et des URLs HTTPS publiques sans identifiants.',
      });
    }

    await newsFeedRepository.replace(parsed.data.feeds);
    return reply.code(204).send();
  });

  app.post(
    '/api/gemini/test',
    { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
    async (request, reply) => {
      if (!requireSameOrigin(request, reply, config.allowedOrigin)) {
        return;
      }
      if (!hasAuthenticatedSession(request)) {
        return reply.code(401).send({ error: 'Authentification requise.' });
      }

      const parsed = geminiConnectionSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Modele Gemini invalide.' });
      }

      try {
        await checkGeminiConnection(parsed.data.model);
      } catch (error) {
        if (error instanceof GeminiAnalysisError) {
          return reply
            .code(geminiConnectionErrorStatus(error))
            .send({ error: error.kind });
        }
        throw error;
      }

      return { status: 'connected', model: parsed.data.model };
    },
  );

  app.get('/api/recommendations', async (request, reply) => {
    if (!hasAuthenticatedSession(request)) {
      return reply.code(401).send({ error: 'Authentification requise.' });
    }
    return { recommendations: await recommendationService.list() };
  });

  app.post(
    '/api/recommendations/:id/decision',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request, reply) => {
      if (!requireSameOrigin(request, reply, config.allowedOrigin)) {
        return;
      }
      if (!hasAuthenticatedSession(request)) {
        return reply.code(401).send({ error: 'Authentification requise.' });
      }
      const id = recommendationIdSchema.safeParse(
        (request.params as { id?: unknown }).id,
      );
      const parsed = recommendationDecisionSchema.safeParse(request.body);
      if (!id.success || !parsed.success) {
        return reply.code(400).send({ error: 'Décision de recommandation invalide.' });
      }
      try {
        if (parsed.data.decision === 'approve') {
          await recommendationService.approve(id.data);
        }
        return { result: await recommendationService.refuse(id.data) };
      } catch (error) {
        if (error instanceof WorkflowError) {
          return reply.code(workflowErrorStatus(error)).send({ error: error.kind });
        }
        throw error;
      }
    },
  );

  app.get('/api/paper/portfolio', async (request, reply) => {
    if (!hasAuthenticatedSession(request)) {
      return reply.code(401).send({ error: 'Authentification requise.' });
    }
    try {
      return await paperTradingService.getPortfolio();
    } catch (error) {
      if (error instanceof WorkflowError) {
        return reply.code(workflowErrorStatus(error)).send({ error: error.kind });
      }
      throw error;
    }
  });

  app.post('/api/paper/portfolio', async (request, reply) => {
    if (!requireSameOrigin(request, reply, config.allowedOrigin)) {
      return;
    }
    if (!hasAuthenticatedSession(request)) {
      return reply.code(401).send({ error: 'Authentification requise.' });
    }
    const parsed = paperPortfolioSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Configuration Paper invalide.' });
    }
    try {
      const portfolio = await paperTradingService.initialize(parsed.data);
      return reply.code(201).send(portfolio);
    } catch (error) {
      if (error instanceof WorkflowError) {
        return reply.code(workflowErrorStatus(error)).send({ error: error.kind });
      }
      throw error;
    }
  });

  app.post(
    '/api/recommendations/:id/simulate',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (request, reply) => {
      if (!requireSameOrigin(request, reply, config.allowedOrigin)) {
        return;
      }
      if (!hasAuthenticatedSession(request)) {
        return reply.code(401).send({ error: 'Authentification requise.' });
      }
      const id = recommendationIdSchema.safeParse(
        (request.params as { id?: unknown }).id,
      );
      const parsed = paperSimulationSchema.safeParse(request.body);
      if (!id.success || !parsed.success) {
        return reply.code(400).send({ error: 'Simulation Paper invalide.' });
      }
      try {
        const result = await paperTradingService.simulate({
          ...parsed.data,
          recommendationId: id.data,
        });
        if (result.status === 'expired') {
          return reply.code(409).send({ error: 'expired' });
        }
        return reply.code(201).send(result);
      } catch (error) {
        if (error instanceof WorkflowError) {
          return reply.code(workflowErrorStatus(error)).send({ error: error.kind });
        }
        throw error;
      }
    },
  );

  return app;
}
