import React, { useState, useEffect } from 'react';
import {
  createIoTSubscription,
  deleteIoTSubscription,
  generateCpp,
  sendToOrion,
  previewDataset,
  listDatasets,
  getIoTConfig,
  updateIoTConfig,
  ingestIoTEvent,
  listIoTSubscriptions,
} from '../api';

export default function IoT() {
  const [entityId, setEntityId] = useState('device-1');
  const [datasetId, setDatasetId] = useState('');
  const [datasets, setDatasets] = useState([]);
  const [attrsText, setAttrsText] = useState('{"temperature":25, "status":"ok"}');
  const [mode, setMode] = useState('local');
  const [orionUrl, setOrionUrl] = useState('');
  const [fiwareService, setFiwareService] = useState('');
  const [fiwareServicePath, setFiwareServicePath] = useState('');
  const [authToken, setAuthToken] = useState('');
  const [cpp, setCpp] = useState('');
  const [subscriptions, setSubscriptions] = useState([]);
  const [subscriptionEntityId, setSubscriptionEntityId] = useState('');
  const [subscriptionEntityType, setSubscriptionEntityType] = useState('Device');
  const [subscriptionAttrs, setSubscriptionAttrs] = useState('');

  useEffect(() => {
    async function load() {
      try {
        const list = await listDatasets();
        setDatasets(list);
      } catch (err) {
        console.error(err);
      }
    }
    load();
  }, []);

  useEffect(() => {
    async function loadConfig() {
      try {
        const cfg = await getIoTConfig();
        setMode(cfg.mode || 'local');
        setOrionUrl(cfg.orion_url || '');
        setFiwareService(cfg.fiware_service || '');
        setFiwareServicePath(cfg.fiware_servicepath || '');
        setAuthToken(cfg.auth_token || '');
      } catch (err) {
        console.error(err);
      }
    }
    loadConfig();
  }, []);

  useEffect(() => {
    async function loadSubscriptions() {
      try {
        const rows = await listIoTSubscriptions();
        setSubscriptions(rows || []);
      } catch (err) {
        console.error(err);
      }
    }
    loadSubscriptions();
  }, []);

  async function handleGenerate(e) {
    e.preventDefault();
    let attrs;
    try {
      attrs = JSON.parse(attrsText);
    } catch (err) {
      alert('Invalid JSON in attrs');
      return;
    }
    const res = await generateCpp({
      entity_id: entityId,
      attrs,
      orion_url: orionUrl || null,
      fiware_service: fiwareService || null,
      fiware_servicepath: fiwareServicePath || null,
      auth_token: authToken || null,
    });
    setCpp(res.cpp);
  }

  async function fetchFromDataset(e) {
    e && e.preventDefault();
    if (!datasetId) {
      alert('Provide dataset id');
      return;
    }
    try {
      const p = await previewDataset(Number(datasetId));
      const head = p.head && p.head.length ? p.head[0] : null;
      if (!head) {
        alert('No sample rows available');
        return;
      }
      setAttrsText(JSON.stringify(head, null, 2));
    } catch (err) {
      alert('Error fetching dataset preview: ' + (err.response?.data?.detail || err.message));
    }
  }

  function downloadCpp() {
    const blob = new Blob([cpp], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${entityId}.cpp`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleSend() {
    let attrs;
    try {
      attrs = JSON.parse(attrsText);
    } catch (err) {
      alert('Invalid JSON in attrs');
      return;
    }
    try {
      const res = await sendToOrion({
        entity_id: entityId,
        attrs,
        orion_url: orionUrl || null,
        fiware_service: fiwareService || null,
        fiware_servicepath: fiwareServicePath || null,
        auth_token: authToken || null,
      });
      alert(JSON.stringify(res));
    } catch (err) {
      alert('Send to Orion failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  async function handleIngestOnly() {
    let attrs;
    try {
      attrs = JSON.parse(attrsText);
    } catch (err) {
      alert('Invalid JSON in attrs');
      return;
    }
    try {
      await ingestIoTEvent({
        entity_id: entityId,
        attrs,
        source: 'manual_ingest',
      });
      alert('Event ingested into live stream');
    } catch (err) {
      alert('Ingest failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  async function handleSaveConnectionConfig() {
    try {
      const res = await updateIoTConfig({
        mode,
        orion_url: orionUrl || null,
        fiware_service: fiwareService || null,
        fiware_servicepath: fiwareServicePath || null,
        auth_token: authToken || null,
      });
      alert('IoT connection saved: ' + JSON.stringify(res));
    } catch (err) {
      alert('Save config failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  async function refreshSubscriptions() {
    try {
      const rows = await listIoTSubscriptions();
      setSubscriptions(rows || []);
    } catch (err) {
      alert('Load subscriptions failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  async function handleCreateSubscription() {
    try {
      const attrs = subscriptionAttrs
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
      const res = await createIoTSubscription({
        entity_id: subscriptionEntityId || null,
        entity_type: subscriptionEntityType || 'Device',
        attrs,
      });
      alert('Subscription created: ' + JSON.stringify(res));
      await refreshSubscriptions();
    } catch (err) {
      alert('Create subscription failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  async function handleDeleteSubscription(subscriptionId) {
    try {
      await deleteIoTSubscription(subscriptionId);
      await refreshSubscriptions();
    } catch (err) {
      alert('Delete subscription failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  return (
    <div>
      <h2>IoT / NGSI v2</h2>
      <p className="text-muted">
        Use <strong>Send to FIWARE + Store Event</strong> to publish the reading to Orion and keep the same event in the internal real-time stream for datasets and retraining.
      </p>
      <form onSubmit={handleGenerate}>
        <div className="form-row align-items-center mb-2">
          <div className="col-auto">
            <input className="form-control" value={entityId} onChange={e => setEntityId(e.target.value)} placeholder="Entity ID" />
          </div>
          <div className="col-auto">
            <select className="form-control" value={datasetId} onChange={e => setDatasetId(e.target.value)}>
              <option value="">(optional dataset)</option>
              {datasets.map(d => <option key={d.id} value={d.id}>{d.name} ({d.id})</option>)}
            </select>
          </div>
          <div className="col-auto">
            <button type="button" className="btn btn-secondary" onClick={fetchFromDataset}>Load attrs</button>
          </div>
        </div>
        <div className="form-group">
          <textarea className="form-control" rows={6} value={attrsText} onChange={e => setAttrsText(e.target.value)} />
        </div>
        <div className="form-row mb-2">
          <div className="col">
            <select className="form-control" value={mode} onChange={e => setMode(e.target.value)}>
              <option value="local">local</option>
              <option value="cloud">cloud</option>
            </select>
          </div>
          <div className="col">
            <input className="form-control" placeholder="Orion URL (e.g. http://localhost:1026/v2/entities)" value={orionUrl} onChange={e => setOrionUrl(e.target.value)} />
          </div>
        </div>
        <div className="form-row mb-2">
          <div className="col">
            <input className="form-control" placeholder="Fiware-Service" value={fiwareService} onChange={e => setFiwareService(e.target.value)} />
          </div>
          <div className="col">
            <input className="form-control" placeholder="Fiware-ServicePath" value={fiwareServicePath} onChange={e => setFiwareServicePath(e.target.value)} />
          </div>
        </div>
        <div className="form-group">
          <input className="form-control" placeholder="Auth Token (optional)" value={authToken} onChange={e => setAuthToken(e.target.value)} />
        </div>
        <div>
          <button type="submit" className="btn btn-primary mr-2">Generate C++</button>
          <button type="button" className="btn btn-outline-secondary" onClick={handleSend}>Send to FIWARE + Store Event</button>
          <button type="button" className="btn btn-outline-success ml-2" onClick={handleIngestOnly}>Store Event Only</button>
          <button type="button" className="btn btn-outline-info ml-2" onClick={handleSaveConnectionConfig}>Save Connection</button>
        </div>
      </form>
      {cpp && (
        <div>
          <h3>Generated C++</h3>
          <pre style={{ maxHeight: 300, overflow: 'auto' }}>{cpp}</pre>
          <button className="btn btn-sm btn-success" onClick={downloadCpp}>Download .cpp</button>
        </div>
      )}

      <div className="card mt-4">
        <div className="card-body">
          <h4 className="card-title">FIWARE Subscriptions for Historical Data</h4>
          <p className="text-muted">
            Create Orion subscriptions to notify QuantumLeap, so entity changes are stored historically and become visible in Grafana.
          </p>
          <div className="form-row">
            <div className="col-md-4 form-group">
              <label>Entity ID (optional)</label>
              <input className="form-control" value={subscriptionEntityId} onChange={e => setSubscriptionEntityId(e.target.value)} placeholder="leave empty for all entities" />
            </div>
            <div className="col-md-3 form-group">
              <label>Entity Type</label>
              <input className="form-control" value={subscriptionEntityType} onChange={e => setSubscriptionEntityType(e.target.value)} />
            </div>
            <div className="col-md-5 form-group">
              <label>Attributes (comma separated, optional)</label>
              <input className="form-control" value={subscriptionAttrs} onChange={e => setSubscriptionAttrs(e.target.value)} placeholder="temperature,humidity,accel_x,accel_y,accel_z" />
            </div>
          </div>
          <button type="button" className="btn btn-outline-primary mr-2" onClick={handleCreateSubscription}>Create Subscription</button>
          <button type="button" className="btn btn-outline-secondary" onClick={refreshSubscriptions}>Refresh Subscriptions</button>

          <div className="table-responsive mt-3">
            <table className="table table-sm table-striped">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Description</th>
                  <th>Entities</th>
                  <th>Attrs</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {subscriptions.length === 0 && (
                  <tr>
                    <td colSpan="5" className="text-muted">No subscriptions found.</td>
                  </tr>
                )}
                {subscriptions.map(sub => (
                  <tr key={sub.id}>
                    <td>{sub.id}</td>
                    <td>{sub.description || ''}</td>
                    <td>{JSON.stringify(sub.subject?.entities || [])}</td>
                    <td>{(sub.notification?.attrs || []).join(', ')}</td>
                    <td>
                      <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => handleDeleteSubscription(sub.id)}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
