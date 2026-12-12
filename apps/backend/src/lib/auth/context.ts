import { GraphQLError } from 'graphql';
import { verifySupabaseJwt } from './verify-jwt.js';
import { getOrCreateUser } from './user-provisioning.js';
import { loadBackendEnv } from '../../env.js';
import { resolveClientIp, type ClientIp } from '../client-ip/resolve-client-ip.js';
import { reportProxyTrustProblem } from '../client-ip/report-proxy-trust-problem.js';

// Exposed for testing to allow dependency injection
export const __deps = {
  verifySupabaseJwt,
  getOrCreateUser,
  reportProxyTrustProblem,
  resolveClientIp,
};

export type AuthenticatedUser = {
  userId: string;
  role: 'user' | 'moderator';
};

export type GraphQLContext = {
  user: AuthenticatedUser | null;
  /** The visitor IP, resolved once here (AD-7): trusted from the web proxy only with the right secret, else the API Gateway source IP. Resolvers never read the headers. */
  clientIp: ClientIp;
};

type LambdaEventLike = { requestContext?: { identity?: { sourceIp?: string } } };

export async function createContext({ request, event }: { request: Request; event?: LambdaEventLike }): Promise<GraphQLContext> {
  const { clientIp, trustProblem } = __deps.resolveClientIp({
    headers: request.headers,
    sourceIp: event?.requestContext?.identity?.sourceIp,
    proxySecret: loadBackendEnv().graphqlProxySecret,
  });
  if (trustProblem) await __deps.reportProxyTrustProblem(trustProblem);

  const header = request.headers.get('authorization');
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return { user: null, clientIp };
  }

  const payload = await __deps.verifySupabaseJwt(token);
  if (!payload) {
    return { user: null, clientIp };
  }

  const user = await __deps.getOrCreateUser(payload);

  return {
    user: {
      userId: user.id,
      role: user.role,
    },
    clientIp,
  };
}

export function requireAuth(context: GraphQLContext): AuthenticatedUser {
  if (!context.user) {
    throw new GraphQLError('You must be logged in to perform this action.', {
      extensions: { code: 'UNAUTHENTICATED' },
    });
  }
  return context.user;
}

export function requireModerator(context: GraphQLContext): AuthenticatedUser {
  const user = requireAuth(context);
  if (user.role !== 'moderator') {
    throw new GraphQLError('You must be a moderator to perform this action.', {
      extensions: { code: 'FORBIDDEN' },
    });
  }
  return user;
}
