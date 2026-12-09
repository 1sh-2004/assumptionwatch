// ../../../../../../home/claude/forge-spike/jira-app/arc-core-src/entities/assumption.ts
var assumptionDescriptor = {
  type: "assumption",
  prefix: "A",
  folder: "assumptions",
  statuses: ["unvalidated", "validated", "invalidated"],
  defaultStatus: "unvalidated",
  ansiColor: "\x1B[33m",
  // yellow
  template: (title) => [
    `# Assumption: ${title}`,
    "",
    "## Description",
    "",
    "(Describe the assumption)",
    "",
    "## Validation",
    "",
    "(How could this be validated? What evidence would prove/disprove it?)"
  ].join("\n"),
  parse: (meta, base) => ({
    ...base,
    type: "assumption",
    status: meta.status ?? "unvalidated",
    promoted_to: meta.promoted_to
  }),
  serialize: (entity) => {
    const e = entity;
    const lines = [];
    if (e.promoted_to) lines.push(`promoted_to: ${e.promoted_to}`);
    return lines;
  },
  edges: (entity) => {
    const e = entity;
    if (e.promoted_to) {
      return [{ to: e.promoted_to, type: "promoted_to" }];
    }
    return [];
  },
  relFields: () => [
    { field: "promoted_to", edgeType: "promoted_to", isArray: false }
  ],
  detailRelations: (entity) => {
    const e = entity;
    if (e.promoted_to) {
      return [{ label: "promoted to", ids: e.promoted_to }];
    }
    return [];
  },
  jsonFields: (entity) => {
    const e = entity;
    return { promoted_to: e.promoted_to };
  }
};

// ../../../../../../home/claude/forge-spike/jira-app/arc-core-src/entities/decision.ts
var decisionDescriptor = {
  type: "decision",
  prefix: "D",
  folder: "decisions",
  statuses: ["proposed", "accepted", "deprecated", "superseded"],
  defaultStatus: "proposed",
  ansiColor: "\x1B[32m",
  // green
  template: (title) => [
    `# Decision: ${title}`,
    "",
    "## Context",
    "",
    "(What is the issue motivating this decision?)",
    "",
    "## Decision",
    "",
    "(What is the change being proposed or made?)",
    "",
    "## Consequences",
    "",
    "(What becomes easier or harder because of this change?)"
  ].join("\n"),
  parse: (meta, base) => ({
    ...base,
    type: "decision",
    status: meta.status ?? "proposed",
    driven_by: meta.driven_by ?? [],
    enables: meta.enables ?? [],
    supersedes: meta.supersedes,
    depends_on: meta.depends_on ?? [],
    affects: meta.affects ?? []
  }),
  serialize: (entity) => {
    const e = entity;
    const lines = [];
    if (e.driven_by.length > 0)
      lines.push(`driven_by: [${e.driven_by.join(", ")}]`);
    if (e.enables.length > 0) lines.push(`enables: [${e.enables.join(", ")}]`);
    if (e.supersedes) lines.push(`supersedes: ${e.supersedes}`);
    if (e.depends_on && e.depends_on.length > 0)
      lines.push(`depends_on: [${e.depends_on.join(", ")}]`);
    if (e.affects.length > 0) lines.push(`affects: [${e.affects.join(", ")}]`);
    return lines;
  },
  edges: (entity) => {
    const e = entity;
    const result = [];
    for (const drivenById of e.driven_by) {
      result.push({ to: drivenById, type: "driven_by" });
    }
    for (const enablesId of e.enables) {
      result.push({ to: enablesId, type: "enables" });
    }
    if (e.supersedes) {
      result.push({ to: e.supersedes, type: "supersedes" });
    }
    for (const stakeholderId of e.affects) {
      result.push({ to: stakeholderId, type: "affects" });
    }
    for (const depId of e.depends_on ?? []) {
      result.push({ to: depId, type: "depends_on" });
    }
    return result;
  },
  relFields: () => [
    { field: "driven_by", edgeType: "driven_by", isArray: true },
    { field: "enables", edgeType: "enables", isArray: true },
    { field: "supersedes", edgeType: "supersedes", isArray: false },
    { field: "depends_on", edgeType: "depends_on", isArray: true },
    { field: "affects", edgeType: "affects", isArray: true }
  ],
  detailRelations: (entity) => {
    const e = entity;
    const rels = [];
    if (e.driven_by.length > 0)
      rels.push({ label: "driven by", ids: e.driven_by });
    if (e.enables.length > 0) rels.push({ label: "enables", ids: e.enables });
    if (e.supersedes) rels.push({ label: "supersedes", ids: e.supersedes });
    if (e.depends_on && e.depends_on.length > 0)
      rels.push({ label: "depends on", ids: e.depends_on });
    return rels;
  },
  jsonFields: (entity) => {
    const e = entity;
    return {
      driven_by: e.driven_by,
      enables: e.enables,
      supersedes: e.supersedes,
      depends_on: e.depends_on ?? [],
      affects: e.affects
    };
  }
};

// ../../../../../../home/claude/forge-spike/jira-app/arc-core-src/entities/idea.ts
var ideaDescriptor = {
  type: "idea",
  prefix: "I",
  folder: "ideas",
  statuses: ["explore", "parked", "rejected", "promoted"],
  defaultStatus: "explore",
  ansiColor: "\x1B[35m",
  // magenta
  template: (title) => [
    `# Idea: ${title}`,
    "",
    "## What if...",
    "",
    "(Describe the idea)",
    "",
    "## Why interesting",
    "",
    "(What makes this worth exploring?)",
    "",
    "## Open questions",
    "",
    "(What needs to be answered before this can become a decision/requirement?)"
  ].join("\n"),
  parse: (meta, base) => ({
    ...base,
    type: "idea",
    status: meta.status ?? "explore",
    inspired_by: meta.inspired_by ?? [],
    promoted_to: meta.promoted_to
  }),
  serialize: (entity) => {
    const e = entity;
    const lines = [];
    if (e.inspired_by.length > 0)
      lines.push(`inspired_by: [${e.inspired_by.join(", ")}]`);
    if (e.promoted_to) lines.push(`promoted_to: ${e.promoted_to}`);
    return lines;
  },
  edges: (entity) => {
    const e = entity;
    const result = [];
    for (const inspiredById of e.inspired_by) {
      result.push({ to: inspiredById, type: "inspired_by" });
    }
    if (e.promoted_to) {
      result.push({ to: e.promoted_to, type: "promoted_to" });
    }
    return result;
  },
  relFields: () => [
    { field: "inspired_by", edgeType: "inspired_by", isArray: true },
    { field: "promoted_to", edgeType: "promoted_to", isArray: false }
  ],
  detailRelations: (entity) => {
    const e = entity;
    const rels = [];
    if (e.inspired_by.length > 0)
      rels.push({ label: "inspired by", ids: e.inspired_by });
    if (e.promoted_to)
      rels.push({ label: "promoted to", ids: e.promoted_to });
    return rels;
  },
  jsonFields: (entity) => {
    const e = entity;
    return {
      inspired_by: e.inspired_by,
      promoted_to: e.promoted_to
    };
  }
};

// ../../../../../../home/claude/forge-spike/jira-app/arc-core-src/entities/requirement.ts
var requirementDescriptor = {
  type: "requirement",
  prefix: "R",
  folder: "requirements",
  statuses: ["draft", "accepted", "deprecated", "rejected"],
  defaultStatus: "draft",
  ansiColor: "\x1B[36m",
  // cyan
  template: (title) => [
    `# Requirement: ${title}`,
    "",
    "## Description",
    "",
    "(Describe the requirement)",
    "",
    "## Acceptance Criteria",
    "",
    "(How do we know this is satisfied?)"
  ].join("\n"),
  parse: (meta, base) => ({
    ...base,
    type: "requirement",
    status: meta.status ?? "draft",
    derived_from: meta.derived_from ?? [],
    conflicts_with: meta.conflicts_with ?? [],
    requested_by: meta.requested_by ?? []
  }),
  serialize: (entity) => {
    const e = entity;
    const lines = [];
    if (e.derived_from.length > 0)
      lines.push(`derived_from: [${e.derived_from.join(", ")}]`);
    if (e.conflicts_with.length > 0)
      lines.push(`conflicts_with: [${e.conflicts_with.join(", ")}]`);
    if (e.requested_by.length > 0)
      lines.push(`requested_by: [${e.requested_by.join(", ")}]`);
    return lines;
  },
  edges: (entity) => {
    const e = entity;
    const result = [];
    for (const parentId of e.derived_from) {
      result.push({ to: parentId, type: "derived_from" });
    }
    for (const conflictId of e.conflicts_with) {
      result.push({ to: conflictId, type: "conflicts_with" });
    }
    for (const stakeholderId of e.requested_by) {
      result.push({ to: stakeholderId, type: "requested_by" });
    }
    return result;
  },
  relFields: () => [
    { field: "derived_from", edgeType: "derived_from", isArray: true },
    { field: "conflicts_with", edgeType: "conflicts_with", isArray: true },
    { field: "requested_by", edgeType: "requested_by", isArray: true }
  ],
  detailRelations: (entity) => {
    const e = entity;
    const rels = [];
    if (e.derived_from.length > 0)
      rels.push({ label: "derived from", ids: e.derived_from });
    if (e.conflicts_with.length > 0)
      rels.push({ label: "conflicts with", ids: e.conflicts_with, style: "red" });
    return rels;
  },
  jsonFields: (entity) => {
    const e = entity;
    return {
      derived_from: e.derived_from,
      conflicts_with: e.conflicts_with,
      requested_by: e.requested_by
    };
  }
};

// ../../../../../../home/claude/forge-spike/jira-app/arc-core-src/entities/risk.ts
var riskDescriptor = {
  type: "risk",
  prefix: "K",
  folder: "risks",
  statuses: ["identified", "mitigated", "accepted", "materialized", "closed"],
  defaultStatus: "identified",
  ansiColor: "\x1B[31m",
  // red
  template: (title) => [
    `# Risk: ${title}`,
    "",
    "## Description",
    "",
    "(Describe the risk)",
    "",
    "## Likelihood",
    "",
    "(How likely is this to occur? High/Medium/Low)",
    "",
    "## Impact",
    "",
    "(What happens if this materializes?)",
    "",
    "## Mitigation",
    "",
    "(How can this risk be reduced or managed?)"
  ].join("\n"),
  parse: (meta, base) => ({
    ...base,
    type: "risk",
    status: meta.status ?? "identified",
    mitigated_by: meta.mitigated_by ?? []
  }),
  serialize: (entity) => {
    const e = entity;
    const lines = [];
    if (e.mitigated_by.length > 0)
      lines.push(`mitigated_by: [${e.mitigated_by.join(", ")}]`);
    return lines;
  },
  edges: (entity) => {
    const e = entity;
    const result = [];
    for (const decisionId of e.mitigated_by) {
      result.push({ to: decisionId, type: "mitigated_by" });
    }
    return result;
  },
  relFields: () => [
    { field: "mitigated_by", edgeType: "mitigated_by", isArray: true }
  ],
  detailRelations: () => [],
  jsonFields: (entity) => {
    const e = entity;
    return { mitigated_by: e.mitigated_by };
  }
};

// ../../../../../../home/claude/forge-spike/jira-app/arc-core-src/entities/stakeholder.ts
var stakeholderDescriptor = {
  type: "stakeholder",
  prefix: "S",
  folder: "stakeholders",
  statuses: ["active", "inactive"],
  defaultStatus: "active",
  ansiColor: "\x1B[34m",
  // blue
  template: (title) => [
    `# Stakeholder: ${title}`,
    "",
    "## Description",
    "",
    "(Who is this stakeholder? Team, role, or group)",
    "",
    "## Responsibilities",
    "",
    "(What do they care about? What decisions affect them?)"
  ].join("\n"),
  parse: (meta, base) => ({
    ...base,
    type: "stakeholder",
    status: meta.status ?? "active"
  }),
  serialize: () => [],
  edges: () => [],
  relFields: () => [],
  detailRelations: () => [],
  jsonFields: () => ({})
};

// ../../../../../../home/claude/forge-spike/jira-app/arc-core-src/entities/term.ts
var termDescriptor = {
  type: "term",
  prefix: "T",
  folder: "terms",
  statuses: ["draft", "accepted", "deprecated"],
  defaultStatus: "draft",
  ansiColor: "\x1B[36m",
  // cyan
  template: (title) => [
    `# Term: ${title}`,
    "",
    "## Definition",
    "",
    "(What does this term mean in this project's context?)",
    "",
    "## Examples",
    "",
    "(Examples of usage)",
    "",
    "## Disambiguation",
    "",
    "(How does this differ from related terms?)"
  ].join("\n"),
  parse: (meta, base) => ({
    ...base,
    type: "term",
    status: meta.status ?? "draft"
  }),
  serialize: () => [],
  edges: () => [],
  relFields: () => [],
  detailRelations: () => [],
  jsonFields: () => ({})
};

// ../../../../../../home/claude/forge-spike/jira-app/arc-core-src/entities/usecase.ts
var useCaseDescriptor = {
  type: "use_case",
  prefix: "UC",
  folder: "use_cases",
  statuses: ["draft", "accepted", "deprecated"],
  defaultStatus: "draft",
  ansiColor: "\x1B[35m",
  // magenta
  template: (title) => [
    `# Use Case: ${title}`,
    "",
    "## Description",
    "",
    "(Describe the use case)",
    "",
    "## Main Flow",
    "",
    "(Describe the main success scenario)",
    "",
    "## Acceptance Criteria",
    "",
    "(How do we know this is working?)"
  ].join("\n"),
  parse: (meta, base) => ({
    ...base,
    type: "use_case",
    status: meta.status ?? "draft",
    actors: meta.actors ?? [],
    preconditions: meta.preconditions ?? [],
    main_flow: meta.main_flow ?? [],
    acceptance_criteria: meta.acceptance_criteria ?? [],
    derived_from: meta.derived_from ?? [],
    requested_by: meta.requested_by ?? []
  }),
  serialize: (entity) => {
    const e = entity;
    const lines = [];
    if (e.actors.length > 0) {
      const quoted = e.actors.map((a) => `"${a}"`).join(", ");
      lines.push(`actors: [${quoted}]`);
    }
    if (e.preconditions.length > 0) {
      const quoted = e.preconditions.map((p) => `"${p}"`).join(", ");
      lines.push(`preconditions: [${quoted}]`);
    }
    if (e.main_flow.length > 0) {
      const steps = e.main_flow.map(
        (s) => `{step: ${s.step}, actor: "${s.actor}", action: "${s.action}"}`
      ).join(", ");
      lines.push(`main_flow: [${steps}]`);
    }
    if (e.acceptance_criteria.length > 0) {
      const quoted = e.acceptance_criteria.map((a) => `"${a}"`).join(", ");
      lines.push(`acceptance_criteria: [${quoted}]`);
    }
    if (e.derived_from.length > 0)
      lines.push(`derived_from: [${e.derived_from.join(", ")}]`);
    if (e.requested_by.length > 0)
      lines.push(`requested_by: [${e.requested_by.join(", ")}]`);
    return lines;
  },
  edges: (entity) => {
    const e = entity;
    const result = [];
    for (const parentId of e.derived_from ?? []) {
      result.push({ to: parentId, type: "derived_from" });
    }
    for (const stakeholderId of e.requested_by ?? []) {
      result.push({ to: stakeholderId, type: "requested_by" });
    }
    return result;
  },
  relFields: () => [
    { field: "derived_from", edgeType: "derived_from", isArray: true },
    { field: "requested_by", edgeType: "requested_by", isArray: true }
  ],
  detailRelations: () => [],
  jsonFields: (entity) => {
    const e = entity;
    return {
      actors: e.actors,
      preconditions: e.preconditions,
      main_flow: e.main_flow,
      acceptance_criteria: e.acceptance_criteria,
      derived_from: e.derived_from,
      requested_by: e.requested_by
    };
  }
};

// ../../../../../../home/claude/forge-spike/jira-app/arc-core-src/entities/entity-model.ts
var entityModelDescriptor = {
  type: "entity_model",
  prefix: "EM",
  folder: "entity_models",
  statuses: ["draft", "accepted", "deprecated"],
  defaultStatus: "draft",
  ansiColor: "\x1B[33m",
  // yellow
  template: (title) => [
    `# Entity Model: ${title}`,
    "",
    "## Entities",
    "",
    "(Describe the entities and their relationships)",
    "",
    "## Context",
    "",
    "(What domain does this model belong to?)"
  ].join("\n"),
  parse: (meta, base) => ({
    ...base,
    type: "entity_model",
    status: meta.status ?? "draft",
    entities: meta.entities ?? [],
    derived_from: meta.derived_from ?? []
  }),
  serialize: (entity) => {
    const e = entity;
    const lines = [];
    if (e.entities.length > 0) {
      const serialized = e.entities.map((ent) => {
        const attrs = ent.attributes.map((attr) => {
          const parts2 = [
            `name: ${attr.name}`,
            `type: ${attr.type}`,
            `required: ${attr.required}`
          ];
          if (attr.length !== void 0)
            parts2.push(`length: ${attr.length}`);
          if (attr.unique) parts2.push(`unique: true`);
          return `{${parts2.join(", ")}}`;
        }).join(", ");
        const rels = ent.relationships.map((rel) => `{target: ${rel.target}, type: ${rel.type}}`).join(", ");
        const parts = [`name: ${ent.name}`, `attributes: [${attrs}]`];
        if (ent.relationships.length > 0)
          parts.push(`relationships: [${rels}]`);
        return `{${parts.join(", ")}}`;
      }).join(", ");
      lines.push(`entities: [${serialized}]`);
    }
    if (e.derived_from.length > 0)
      lines.push(`derived_from: [${e.derived_from.join(", ")}]`);
    return lines;
  },
  edges: (entity) => {
    const e = entity;
    const result = [];
    for (const parentId of e.derived_from ?? []) {
      result.push({ to: parentId, type: "derived_from" });
    }
    return result;
  },
  relFields: () => [
    { field: "derived_from", edgeType: "derived_from", isArray: true }
  ],
  detailRelations: () => [],
  jsonFields: (entity) => {
    const e = entity;
    return {
      entities: e.entities,
      derived_from: e.derived_from
    };
  }
};

// ../../../../../../home/claude/forge-spike/jira-app/arc-core-src/entities/vision.ts
var visionDescriptor = {
  type: "vision",
  prefix: "V",
  folder: "visions",
  statuses: ["active", "retired"],
  defaultStatus: "active",
  ansiColor: "\x1B[38;5;208m",
  template: (title) => [
    `# Vision: ${title}`,
    "",
    "## Purpose",
    "",
    "(What is this project trying to achieve?)",
    "",
    "## Success Criteria",
    "",
    "(How do we know we've succeeded?)",
    "",
    "## Direction",
    "",
    "(Where is this project heading?)"
  ].join("\n"),
  parse: (meta, base) => ({
    ...base,
    type: "vision",
    status: meta.status ?? "active"
  }),
  serialize: () => [],
  edges: () => [],
  relFields: () => [],
  detailRelations: () => [],
  jsonFields: () => ({})
};

// ../../../../../../home/claude/forge-spike/jira-app/arc-core-src/entities/registry.ts
var _registry = {
  requirement: requirementDescriptor,
  assumption: assumptionDescriptor,
  decision: decisionDescriptor,
  idea: ideaDescriptor,
  stakeholder: stakeholderDescriptor,
  risk: riskDescriptor,
  term: termDescriptor,
  use_case: useCaseDescriptor,
  entity_model: entityModelDescriptor,
  vision: visionDescriptor
};
function getDescriptor(type) {
  const d = _registry[type];
  if (!d) throw new Error(`Unknown entity type: ${type}`);
  return d;
}
function allDescriptors() {
  return Object.values(_registry);
}
var ENTITY_CONFIG = Object.fromEntries(
  allDescriptors().map((d) => [
    d.type,
    {
      prefix: d.prefix,
      folder: d.folder,
      statuses: d.statuses,
      template: d.template
    }
  ])
);

// ../../../../../../home/claude/forge-spike/jira-app/arc-core-src/graph/graph.ts
var DEPENDENCY_EDGE_TYPES = /* @__PURE__ */ new Set([
  "driven_by",
  "derived_from",
  "enables",
  "depends_on",
  "inspired_by",
  "requested_by",
  "affects",
  "mitigated_by"
]);
function buildGraph(entities) {
  const g = {
    entities: /* @__PURE__ */ new Map(),
    edges: [],
    outgoing: /* @__PURE__ */ new Map(),
    incoming: /* @__PURE__ */ new Map(),
    byContext: /* @__PURE__ */ new Map()
  };
  for (const entity of entities) {
    g.entities.set(entity.id, entity);
    const ctx = entity.context ?? "";
    if (!g.byContext.has(ctx)) g.byContext.set(ctx, []);
    g.byContext.get(ctx).push(entity);
  }
  for (const entity of entities) {
    const desc = getDescriptor(entity.type);
    for (const edge of desc.edges(entity)) {
      addEdge(g, entity.id, edge.to, edge.type);
    }
  }
  return g;
}
function addEdge(g, from, to, type) {
  const edge = { from, to, type };
  g.edges.push(edge);
  if (!g.outgoing.has(from)) g.outgoing.set(from, []);
  g.outgoing.get(from).push(edge);
  if (!g.incoming.has(to)) g.incoming.set(to, []);
  g.incoming.get(to).push(edge);
}
function getDependents(g, id) {
  const result = [];
  const incoming = g.incoming.get(id) ?? [];
  for (const edge of incoming) {
    if (DEPENDENCY_EDGE_TYPES.has(edge.type)) {
      const entity = g.entities.get(edge.from);
      if (entity) result.push(entity);
    }
  }
  return result;
}
function getDependencies(g, id) {
  const result = [];
  const outgoing = g.outgoing.get(id) ?? [];
  for (const edge of outgoing) {
    if (DEPENDENCY_EDGE_TYPES.has(edge.type)) {
      const entity = g.entities.get(edge.to);
      if (entity) result.push(entity);
    }
  }
  return result;
}
function findContradictions(g) {
  const seen = /* @__PURE__ */ new Set();
  const pairs = [];
  for (const edge of g.edges) {
    if (edge.type === "conflicts_with") {
      const key = [edge.from, edge.to].sort().join("::");
      if (!seen.has(key)) {
        seen.add(key);
        const e1 = g.entities.get(edge.from);
        const e2 = g.entities.get(edge.to);
        if (e1 && e2) pairs.push([e1, e2]);
      }
    }
  }
  return pairs;
}

// ../../../../../../home/claude/forge-spike/jira-app/arc-core-src/graph/analysis.ts
function findUnvalidatedAssumptions(g) {
  const result = [];
  for (const [, entity] of g.entities) {
    if (entity.type === "assumption" && entity.status === "unvalidated") {
      result.push(entity);
    }
  }
  return result;
}
export {
  buildGraph,
  findContradictions,
  findUnvalidatedAssumptions,
  getDependencies,
  getDependents
};
