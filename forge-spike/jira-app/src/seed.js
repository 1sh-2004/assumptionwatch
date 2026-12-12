// Sample data, loaded ONLY through the explicit "Load sample data" action
// (actions.seedSample, triggered from the Jira page). A fresh installation
// starts empty and works without any pre-existing Jira issue: the samples
// deliberately carry NO linked issues or hardcoded issue keys — link real work
// by registering assumptions through the page, which validates issue keys
// against your Jira site.
//
// The evaluation set (eval/model.mjs) also uses these definitions, so the
// sample watch terms match what is evaluated.

function entityBase(id, title, tags) {
  return { id, title, date: '2026-12-09', tags: tags || [], body: '', filePath: '' };
}

function assumption(id, title, status) {
  return { ...entityBase(id, title, ['payments']), type: 'assumption', status };
}

function decision(id, title, drivenBy) {
  return {
    ...entityBase(id, title),
    type: 'decision',
    status: 'accepted',
    driven_by: drivenBy,
    enables: [],
    depends_on: [],
    affects: [],
  };
}

export const SEED_ENTITIES = [
  assumption('A-001', 'The Payments API maintains backward compatibility with v1 clients.', 'validated'),
  assumption('A-002', 'order_id remains the stable primary identifier for orders across services.', 'unvalidated'),
  assumption('A-003', 'Access tokens stay valid for 24 hours, so clients do not need to refresh mid-session.', 'unvalidated'),
  decision('D-001', 'Keep the v1 payments response contract for existing clients', ['A-001']),
  decision('D-002', 'Key all order lookups by order_id', ['A-002']),
];

export const SEED_META = {
  'A-001': {
    owner: 'unassigned',
    source: { type: 'manual', ref: '' },
    version: 1,
    verificationCondition: {
      description: 'Fields in the v1 payments response must not be removed.',
      watchTerms: ['customer_email'],
      paths: ['payments/'],
    },
    linkedIssues: [],
  },
  'A-002': {
    owner: 'unassigned',
    source: { type: 'manual', ref: '' },
    version: 1,
    verificationCondition: {
      description: 'order_id must not be removed or renamed in order schemas.',
      watchTerms: ['order_id'],
    },
    linkedIssues: [],
  },
  'A-003': {
    owner: 'unassigned',
    source: { type: 'manual', ref: '' },
    version: 1,
    verificationCondition: {
      description: 'Token lifetime setting must not be reduced or removed.',
      watchTerms: ['token_ttl'],
    },
    linkedIssues: [],
  },
  'D-001': { linkedIssues: [] },
  'D-002': { linkedIssues: [] },
};
