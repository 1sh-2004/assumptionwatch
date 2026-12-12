import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, ButtonGroup, Code, Inline, Lozenge, SectionMessage, Select, Spinner,
  Stack, Strong, Tab, TabList, TabPanel, Tabs, Text, TextArea, Textfield,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const VERDICT = {
  potentially_contradicts: { text: 'Potential contradiction', appearance: 'removed' },
  insufficient: { text: 'Insufficient evidence', appearance: 'moved' },
  source_changed: { text: 'Source document changed', appearance: 'moved' },
};
const STATUS = { pending: 'inprogress', approved: 'success', dismissed: 'default' };
const OUTCOME_OPTIONS = ['valid', 'invalid', 'revised', 'superseded', 'unresolved'].map((v) => ({ label: v, value: v }));

function Finding({ f, run }) {
  const [reason, setReason] = useState('');
  const v = VERDICT[f.verdict] || { text: f.verdict, appearance: 'default' };
  return (
    <Box padding="space.200">
      <Stack space="space.100">
        <Inline space="space.100">
          <Lozenge appearance={v.appearance}>{v.text}</Lozenge>
          <Lozenge appearance="default">{'confidence: ' + f.confidence}</Lozenge>
          <Lozenge appearance={STATUS[f.status] || 'default'}>{f.status}</Lozenge>
        </Inline>
        <Text><Strong>{f.assumptionId + ' v' + f.assumptionVersion + ': '}</Strong>{f.claim}</Text>
        <Text>{'Condition: ' + f.verificationCondition}</Text>
        <Text>{f.source
          ? 'Evidence: Confluence page "' + f.source.title + '" (version ' + f.source.version + ')'
          : 'Evidence: PR #' + f.pr.id + ' "' + f.pr.title + '" (' + f.pr.source + ' to ' + f.pr.destination + ')'}</Text>
        {f.evidence.removedLines.map((l, i) => <Code key={'r' + i}>{'- ' + l}</Code>)}
        {f.evidence.addedLines.map((l, i) => <Code key={'a' + i}>{'+ ' + l}</Code>)}
        <Text>{'Decisions resting on it: ' + (f.affectedDecisions.map((d) => d.id).join(', ') || 'none')}</Text>
        <Text>{'Linked Jira work: ' + (f.affectedIssues.join(', ') || 'none')}</Text>
        <Text>{(f.source ? 'A document edit' : 'A pull request') + ' is a signal, not proof. It may not change what the system does.'}</Text>
        {f.status === 'pending' ? (
          <Stack space="space.100">
            <ButtonGroup>
              <Button appearance="primary" onClick={() => run('approve', { id: f.id, createTask: true }, 'Approved. Task and comments created.')}>Approve and create task</Button>
              <Button onClick={() => run('approve', { id: f.id, createTask: false }, 'Approved. Comments created.')}>Approve (comment only)</Button>
            </ButtonGroup>
            <Textfield placeholder="Reason for dismissing" value={reason} onChange={(e) => setReason(e.target.value)} />
            <Button appearance="danger" onClick={() => run('dismiss', { id: f.id, reason }, 'Dismissed.')}>Dismiss with reason</Button>
          </Stack>
        ) : (
          <Text>{f.status === 'approved' ? 'Approved' + (f.taskKey ? ', task ' + f.taskKey : '') : 'Dismissed: ' + (f.reason || '')}</Text>
        )}
      </Stack>
    </Box>
  );
}

function Assumption({ a, run }) {
  const [outcome, setOutcome] = useState(null);
  const [rationale, setRationale] = useState('');
  const [newClaim, setNewClaim] = useState('');
  const [newTerms, setNewTerms] = useState('');
  const m = a.meta || {};
  const vc = m.verificationCondition || {};
  return (
    <Box padding="space.200">
      <Stack space="space.100">
        <Inline space="space.100">
          <Lozenge appearance={a.status === 'validated' ? 'success' : a.status === 'invalidated' ? 'removed' : 'default'}>{a.status}</Lozenge>
          <Lozenge appearance="default">{'v' + (m.version || 1)}</Lozenge>
        </Inline>
        <Text><Strong>{a.id + ': '}</Strong>{a.claim}</Text>
        <Text>{'Owner: ' + (m.owner || 'unassigned') + ' | Watching: ' + ((vc.watchTerms || []).join(', ') || 'nothing') + ' | Paths: ' + ((vc.paths || []).join(', ') || 'anywhere') + ' | Source: ' + (m.source && m.source.type === 'confluence' ? 'Confluence page ' + m.source.ref : 'manual')}</Text>
        <Text>{'Condition: ' + (vc.description || '')}</Text>
        <Text>{'Linked work: ' + ((m.linkedIssues || []).join(', ') || 'none') + ' | Decisions: ' + (a.decisions.map((d) => d.id).join(', ') || 'none')}</Text>
        <Select options={OUTCOME_OPTIONS} placeholder="Record an outcome" onChange={(o) => setOutcome(o && o.value)} />
        <TextArea placeholder="Rationale (required)" value={rationale} onChange={(e) => setRationale(e.target.value)} />
        {outcome === 'revised' ? (
          <Stack space="space.100">
            <Textfield placeholder="Revised claim (optional)" value={newClaim} onChange={(e) => setNewClaim(e.target.value)} />
            <Textfield placeholder="New watched terms, comma separated (optional)" value={newTerms} onChange={(e) => setNewTerms(e.target.value)} />
          </Stack>
        ) : null}
        <Button onClick={() => run('recordOutcome', { id: a.id, outcome, rationale, newClaim, newTerms }, 'Outcome recorded.')}>Record outcome</Button>
      </Stack>
    </Box>
  );
}

function NewAssumption({ run }) {
  const [f, setF] = useState({ claim: '', condition: '', terms: '', paths: '', source: '', owner: '', issues: '', decision: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Stack space="space.100">
      <Text>Register a claim, what would count as evidence against it, and the work that depends on it.</Text>
      <Textfield placeholder="Claim, e.g. The Payments API keeps v1 compatibility" value={f.claim} onChange={set('claim')} />
      <Textfield placeholder="Verification condition, e.g. v1 response fields must not be removed" value={f.condition} onChange={set('condition')} />
      <Textfield placeholder="Watched terms, comma separated, e.g. customer_email, order_id" value={f.terms} onChange={set('terms')} />
      <Textfield placeholder="Only look in these paths, comma separated (optional), e.g. payments/" value={f.paths} onChange={set('paths')} />
      <Textfield placeholder="Source Confluence page URL or id (optional)" value={f.source} onChange={set('source')} />
      <Textfield placeholder="Owner" value={f.owner} onChange={set('owner')} />
      <Textfield placeholder="Linked Jira issues, comma separated, e.g. KAN-1" value={f.issues} onChange={set('issues')} />
      <Textfield placeholder="Decision that relies on it (optional)" value={f.decision} onChange={set('decision')} />
      <Button appearance="primary" onClick={() => run('createAssumption', f, 'Assumption created.', () => setF({ claim: '', condition: '', terms: '', paths: '', source: '', owner: '', issues: '', decision: '' }))}>Create assumption</Button>
    </Stack>
  );
}

const App = () => {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = async () => {
    const r = await invoke('state');
    setData(r);
  };
  useEffect(() => { load(); }, []);

  const run = async (fn, payload, okText, after) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await invoke(fn, payload);
      if (r && r.ok) {
        setMsg({ appearance: 'success', text: okText });
        if (after) after();
      } else {
        setMsg({ appearance: 'error', text: (r && r.error) || 'Something went wrong.' });
      }
      await load();
    } catch (e) {
      setMsg({ appearance: 'error', text: String(e && e.message ? e.message : e) });
    }
    setBusy(false);
  };

  if (!data) return <Spinner />;
  const pending = data.findings.filter((f) => f.status === 'pending').length;
  return (
    <Stack space="space.200">
      <Text>Engineering changes are checked against registered assumptions. A human decides what happens next.</Text>
      {busy ? <Spinner /> : null}
      {msg ? <SectionMessage appearance={msg.appearance}><Text>{msg.text}</Text></SectionMessage> : null}
      <Tabs>
        <TabList>
          <Tab>{'Findings (' + pending + ' pending)'}</Tab>
          <Tab>{'Assumptions (' + data.assumptions.length + ')'}</Tab>
          <Tab>New assumption</Tab>
          <Tab>Audit trail</Tab>
        </TabList>
        <TabPanel>
          <Stack space="space.200">
            {data.findings.length === 0 ? <Text>No findings yet. Open a pull request that changes a watched field.</Text> : null}
            {data.findings.map((f) => <Finding key={f.id} f={f} run={run} />)}
          </Stack>
        </TabPanel>
        <TabPanel>
          <Stack space="space.200">
            {data.assumptions.length === 0 ? (
              <Stack space="space.100">
                <Text>No assumptions yet. Register one below, or load the sample assumptions to try the flow.</Text>
                <Button appearance="primary" onClick={() => run('seedSample', {}, 'Sample data loaded.')}>Load sample data</Button>
              </Stack>
            ) : null}
            {data.assumptions.map((a) => <Assumption key={a.id} a={a} run={run} />)}
          </Stack>
        </TabPanel>
        <TabPanel><NewAssumption run={run} /></TabPanel>
        <TabPanel>
          <Stack space="space.100">
            {data.audit.length === 0 ? <Text>No decisions recorded yet.</Text> : null}
            {data.audit.map((a, i) => <Text key={i}>{a.at.slice(0, 19).replace('T', ' ') + '  ' + a.action + '  ' + a.ref + '  ' + (a.detail || '')}</Text>)}
          </Stack>
        </TabPanel>
      </Tabs>
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
