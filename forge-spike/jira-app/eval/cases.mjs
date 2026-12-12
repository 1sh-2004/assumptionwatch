// Labelled evaluation cases for the evidence rules.
//
// How the labels were decided: by what a careful human reviewer would conclude from the diff and the
// assumption's claim and verification condition, written BEFORE running any rules on them.
// Labels per assumption: 'contradicts' (a reviewer would want this flagged as a likely break),
// 'insufficient' (related and ambiguous: a reviewer should be asked, with low confidence),
// 'none' (nothing to raise). Unlisted assumptions are 'none'.
//
// split: 'dev' cases may be used to design rules; 'holdout' cases are scored only after the rules are frozen.
//
// Limits: written by one author (not independent), synthetic diffs modelled on common shapes, 41 cases.
// Replace or extend with real pull requests from your own repositories before trusting any number.

const hunk = (rm = [], add = [], before = ['{'], after = ['}']) => ({ rm, add, before, after });
function diff(files) {
  return files.map(([path, ...hunks]) => {
    let out = `diff --git a/${path} b/${path}\nindex 1111111..2222222 100644\n--- a/${path}\n+++ b/${path}\n`;
    let line = 10;
    for (const h of hunks) {
      const oldN = h.before.length + h.rm.length + h.after.length;
      const newN = h.before.length + h.add.length + h.after.length;
      out += `@@ -${line},${oldN} +${line},${newN} @@\n`;
      out += h.before.map((l) => ' ' + l).join('\n') + '\n';
      out += h.rm.map((l) => '-' + l).join('\n') + (h.rm.length ? '\n' : '');
      out += h.add.map((l) => '+' + l).join('\n') + (h.add.length ? '\n' : '');
      out += h.after.map((l) => ' ' + l).join('\n') + '\n';
      line += 40;
    }
    return out;
  }).join('');
}

export const CASES = [
  // ---------- DEV ----------
  { id: 'D01', split: 'dev', note: 'field removed from v1 JSON schema',
    expect: { 'A-001': 'contradicts' },
    diff: diff([['payments/schema.json', hunk(['    "amount": "number",', '    "customer_email": "string"'], ['    "amount": "number"'], ['  "response": {'], ['  }'])]]) },
  { id: 'D02', split: 'dev', note: 'property block removed from OpenAPI yaml',
    expect: { 'A-001': 'contradicts' },
    diff: diff([['payments/openapi.yaml', hunk(['        customer_email:', '          type: string', '          format: email'], [], ['      properties:'], ['        amount:'])]]) },
  { id: 'D03', split: 'dev', note: 'field removed from TypeScript response type',
    expect: { 'A-001': 'contradicts' },
    diff: diff([['payments/types.ts', hunk(['  customer_email: string;'], [], ['export interface PaymentResponse {'], ['}'])]]) },
  { id: 'D04', split: 'dev', note: 'order_id column removed from SQL schema',
    expect: { 'A-002': 'contradicts' },
    diff: diff([['db/schema.sql', hunk(['  order_id UUID PRIMARY KEY,'], ['  id UUID PRIMARY KEY,'], ['CREATE TABLE orders ('], ['  total NUMERIC'])]]) },
  { id: 'D05', split: 'dev', note: 'order_id renamed to orderId',
    expect: { 'A-002': 'contradicts' },
    diff: diff([['orders/model.ts', hunk(['  order_id: string;'], ['  orderId: string;'], ['export interface Order {'], ['}'])]]) },
  { id: 'D06', split: 'dev', note: 'field removed from a test fixture only',
    expect: {},
    diff: diff([['tests/fixtures/payment.json', hunk(['  "customer_email": "a@example.com",'], [], ['{'], ['  "amount": 10', '}'])]]) },
  { id: 'D07', split: 'dev', note: 'field mention removed from docs',
    expect: {},
    diff: diff([['docs/api.md', hunk(['- customer_email: the buyer email address'], [], ['## Response fields'], ['- amount: total'])]]) },
  { id: 'D08', split: 'dev', note: 'code comment mentioning the field removed',
    expect: {},
    diff: diff([['payments/handler.ts', hunk(['  // customer_email is returned for v1 clients'], [], ['function respond() {'], ['  return build();'])]]) },
  { id: 'D09', split: 'dev', note: 'different field whose name starts with the watched term',
    expect: {},
    diff: diff([['payments/schema.json', hunk(['    "customer_email_verified": "boolean",'], [], ['    "amount": "number",'], ['    "currency": "string"'])]]) },
  { id: 'D10', split: 'dev', note: 'different identifier ending in the watched term',
    expect: {},
    diff: diff([['inventory/reorder.ts', hunk(['  const reorder_id = next();'], ['  const batch = next();'], ['function plan() {'], ['}'])]]) },
  { id: 'D11', split: 'dev', note: 'field line moved within the same file',
    expect: { 'A-001': 'insufficient' },
    diff: diff([['payments/schema.json', hunk(['    "customer_email": "string",'], [], ['  "response": {'], ['    "amount": "number",']), hunk([], ['    "customer_email": "string",'], ['    "currency": "string",'], ['  }'])]]) },
  { id: 'D12', split: 'dev', note: 'indentation-only reformat of the field line',
    expect: { 'A-001': 'insufficient' },
    diff: diff([['payments/schema.json', hunk(['  "customer_email": "string",'], ['    "customer_email": "string",'], ['  "response": {'], ['  }'])]]) },
  { id: 'D13', split: 'dev', note: 'new field added only',
    expect: {},
    diff: diff([['payments/schema.json', hunk([], ['    "customer_phone": "string",'], ['    "amount": "number",'], ['  }'])]]) },
  { id: 'D14', split: 'dev', note: 'unrelated README edit',
    expect: {},
    diff: diff([['README.md', hunk(['Run the app with npm start.'], ['Run the app with npm run dev.'], ['# Setup'], ['## Notes'])]]) },
  { id: 'D15', split: 'dev', note: 'two watched fields removed in one change',
    expect: { 'A-001': 'contradicts', 'A-002': 'contradicts' },
    diff: diff([['payments/schema.json', hunk(['    "order_id": "string",', '    "customer_email": "string",'], [], ['  "response": {'], ['    "amount": "number"'])]]) },
  { id: 'D16', split: 'dev', note: 'token lifetime reduced (value change)',
    expect: { 'A-003': 'contradicts' },
    diff: diff([['config/auth.yaml', hunk(['token_ttl: 86400'], ['token_ttl: 3600'], ['auth:'], ['  issuer: payments'])]]) },
  { id: 'D17', split: 'dev', note: 'field line annotated as deprecated (changed in place)',
    expect: { 'A-001': 'insufficient' },
    diff: diff([['payments/schema.json', hunk(['    "customer_email": "string",'], ['    "customer_email": "string", "deprecated": true,'], ['  "response": {'], ['  }'])]]) },
  { id: 'D18', split: 'dev', note: 'same field removed in an unrelated service',
    expect: {},
    diff: diff([['billing/schema.json', hunk(['    "customer_email": "string",'], [], ['  "invoice": {'], ['    "total": "number"'])]]) },
  { id: 'D19', split: 'dev', note: 'assertion on the field removed from a unit test',
    expect: {},
    diff: diff([['payments/handler.test.ts', hunk(['  expect(res.customer_email).toBe("a@example.com");'], [], ['it("responds", () => {'], ['});'])]]) },
  { id: 'D20', split: 'dev', note: 'field removed from a serializer inside a larger refactor',
    expect: { 'A-001': 'contradicts' },
    diff: diff([['payments/serializer.py', hunk(['        "customer_email": order.email,'], [], ['    return {', '        "amount": order.total,'], ['        "currency": order.currency,', '    }']), hunk(['def old_helper():', '    pass'], ['def helper():', '    return None'], ['# helpers'], [''])], ['payments/util.py', hunk(['import os'], ['import sys'], [''], ['x = 1'])]]) },

  // ---------- HOLDOUT ----------
  { id: 'H01', split: 'holdout', note: 'protobuf field removed',
    expect: { 'A-001': 'contradicts' },
    diff: diff([['payments/v1/payment.proto', hunk(['  string customer_email = 3;'], [], ['  int64 amount = 2;'], ['  string currency = 4;'])]]) },
  { id: 'H02', split: 'holdout', note: 'Python dataclass attribute removed',
    expect: { 'A-001': 'contradicts' },
    diff: diff([['payments/models.py', hunk(['    customer_email: str'], [], ['class PaymentResponse:', '    amount: int'], ['    currency: str'])]]) },
  { id: 'H03', split: 'holdout', note: 'Go struct field with json tag removed',
    expect: { 'A-001': 'contradicts' },
    diff: diff([['payments/response.go', hunk(['\tCustomerEmail string `json:"customer_email"`'], [], ['type PaymentResponse struct {'], ['}'])]]) },
  { id: 'H04', split: 'holdout', note: 'column dropped by a new migration (evidence is an added line only)',
    expect: { 'A-002': 'contradicts' },
    diff: diff([['migrations/0042_drop_order_id.sql', hunk([], ['ALTER TABLE orders DROP COLUMN order_id;'], ['-- migration 42'], [''])]]) },
  { id: 'H05', split: 'holdout', note: 'order_id key renamed to id in JSON',
    expect: { 'A-002': 'contradicts' },
    diff: diff([['orders/schema.json', hunk(['    "order_id": "string",'], ['    "id": "string",'], ['  "order": {'], ['    "total": "number"'])]]) },
  { id: 'H06', split: 'holdout', note: 'assertion removed from a jest test',
    expect: {},
    diff: diff([['__tests__/orders.test.js', hunk(['  expect(order.order_id).toBeDefined();'], [], ['test("order", () => {'], ['});'])]]) },
  { id: 'H07', split: 'holdout', note: 'changelog line removed',
    expect: {},
    diff: diff([['CHANGELOG.md', hunk(['- Removed customer_email from the legacy export'], [], ['## 1.4.0'], ['## 1.3.0'])]]) },
  { id: 'H08', split: 'holdout', note: 'shell comment removed',
    expect: {},
    diff: diff([['scripts/reindex.sh', hunk(['# order_id lookup index'], [], ['set -e'], ['run_reindex'])]]) },
  { id: 'H09', split: 'holdout', note: 'different field whose name extends the watched term',
    expect: {},
    diff: diff([['payments/schema.json', hunk(['    "customer_email_domain": "string",'], [], ['    "amount": "number",'], ['    "currency": "string"'])]]) },
  { id: 'H10', split: 'holdout', note: 'field moved several lines up',
    expect: { 'A-001': 'insufficient' },
    diff: diff([['payments/schema.json', hunk([], ['    "customer_email": "string",'], ['  "response": {'], ['    "amount": "number",']), hunk(['    "customer_email": "string",'], [], ['    "currency": "string",', '    "status": "string",'], ['  }'])]]) },
  { id: 'H11', split: 'holdout', note: 'field type loosened to nullable',
    expect: { 'A-001': 'insufficient' },
    diff: diff([['payments/types.ts', hunk(['  customer_email: string;'], ['  customer_email: string | null;'], ['export interface PaymentResponse {'], ['}'])]]) },
  { id: 'H12', split: 'holdout', note: 'new field added only',
    expect: {},
    diff: diff([['orders/schema.json', hunk([], ['    "order_status": "string",'], ['    "total": "number",'], ['  }'])]]) },
  { id: 'H13', split: 'holdout', note: 'field removed from the v2 schema (assumption is about v1 compatibility)',
    expect: {},
    diff: diff([['payments/v2/schema.json', hunk(['    "customer_email": "string",'], [], ['  "response": {'], ['    "amount": "number"'])]]) },
  { id: 'H14', split: 'holdout', note: 'order_id column removed in another service (claim says across services)',
    expect: { 'A-002': 'contradicts' },
    diff: diff([['services/warehouse/schema.sql', hunk(['  order_id UUID NOT NULL,'], [], ['CREATE TABLE picks ('], ['  sku TEXT'])]]) },
  { id: 'H15', split: 'holdout', note: 'token lifetime setting removed entirely',
    expect: { 'A-003': 'contradicts' },
    diff: diff([['config/auth.yaml', hunk(['token_ttl: 86400'], [], ['auth:'], ['  issuer: payments'])]]) },
  { id: 'H16', split: 'holdout', note: 'index on order_id dropped, the column itself stays',
    expect: { 'A-002': 'insufficient' },
    diff: diff([['db/indexes.sql', hunk(['CREATE INDEX idx_orders_order_id ON orders(order_id);'], [], ['-- indexes'], ['CREATE INDEX idx_orders_total ON orders(total);'])]]) },
  { id: 'H17', split: 'holdout', note: 'field removed in a Go serializer among several unrelated files',
    expect: { 'A-001': 'contradicts' },
    diff: diff([['payments/serializer.go', hunk(['\t\t"customer_email": o.Email,'], [], ['\treturn map[string]any{', '\t\t"amount": o.Total,'], ['\t}']) ], ['payments/logger.go', hunk(['log.Println("start")'], ['log.Printf("start %s", id)'], ['func f() {'], ['}'])], ['go.mod', hunk(['go 1.21'], ['go 1.22'], ['module payments'], [''])]]) },
  { id: 'H18', split: 'holdout', note: 'field mentioned only in tests and docs',
    expect: {},
    diff: diff([['docs/guide.md', hunk(['Example: customer_email'], [], ['## Example'], ['## End'])], ['tests/e2e/payment.spec.ts', hunk(['  await expect(page.getByText("customer_email")).toBeVisible();'], [], ['test("shows", async () => {'], ['});'])]]) },
  { id: 'H19', split: 'holdout', note: 'order_id key moved to another position in YAML',
    expect: { 'A-002': 'insufficient' },
    diff: diff([['orders/openapi.yaml', hunk(['        order_id:', ], [], ['      properties:'], ['        total:']), hunk([], ['        order_id:'], ['        status:'], ['        total:'])]]) },
  { id: 'H20', split: 'holdout', note: 'SQL comment line removed (diff shows it with a --- prefix)',
    expect: {},
    diff: diff([['db/orders.sql', hunk(['-- order_id is unique per order'], [], ['CREATE TABLE orders ('], ['  total NUMERIC'])]]) },
  { id: 'H21', split: 'holdout', note: 'token lifetime increased (condition only forbids reducing or removing)',
    expect: {},
    diff: diff([['config/auth.yaml', hunk(['token_ttl: 86400'], ['token_ttl: 172800'], ['auth:'], ['  issuer: payments'])]]) },
];
