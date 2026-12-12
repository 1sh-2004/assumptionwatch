import Resolver from '@forge/resolver';
import { approveFinding, dismissFinding, createAssumption, recordOutcome, loadState, seedSample } from './actions';

const resolver = new Resolver();
const who = (context) => (context && context.accountId) || 'unknown';
const wrap = (r) => (r.ok ? r : { ok: false, error: r.error });

resolver.define('state', async () => ({ ok: true, ...(await loadState()) }));
resolver.define('seedSample', async ({ context }) => wrap(await seedSample(who(context))));
resolver.define('approve', async ({ payload, context }) =>
  wrap(await approveFinding(payload.id, { createTask: !!payload.createTask, actor: who(context) })));
resolver.define('dismiss', async ({ payload, context }) =>
  wrap(await dismissFinding(payload.id, { reason: payload.reason, actor: who(context) })));
resolver.define('createAssumption', async ({ payload, context }) => wrap(await createAssumption(payload, who(context))));
resolver.define('recordOutcome', async ({ payload, context }) => wrap(await recordOutcome(payload, who(context))));

export const handler = resolver.getDefinitions();
