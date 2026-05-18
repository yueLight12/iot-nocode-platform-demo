import React, { useEffect, useState } from 'react';
import {
  createDatasetFromIoTStream,
  getAutoTrainConfig,
  getIoTStreamEvents,
  listIoTStreamEntities,
  runAutoTrainNow,
  upsertAutoTrainConfig,
} from '../api';

export default function RealtimeData() {
  const [streamEntities, setStreamEntities] = useState([]);
  const [streamEntityId, setStreamEntityId] = useState('');
  const [streamEvents, setStreamEvents] = useState([]);
  const [streamLimit, setStreamLimit] = useState(100);
  const [streamDatasetName, setStreamDatasetName] = useState('');
  const [autoTask, setAutoTask] = useState('classification');
  const [autoTarget, setAutoTarget] = useState('');
  const [autoAlgorithm, setAutoAlgorithm] = useState('');
  const [autoFeatureColumns, setAutoFeatureColumns] = useState('');
  const [autoMinEvents, setAutoMinEvents] = useState(50);
  const [autoSampleLimit, setAutoSampleLimit] = useState(1000);
  const [autoModelPrefix, setAutoModelPrefix] = useState('');
  const [autoEnabled, setAutoEnabled] = useState(true);

  useEffect(() => {
    async function loadStreamEntities() {
      try {
        const rows = await listIoTStreamEntities();
        setStreamEntities(rows || []);
        if (rows && rows.length > 0) {
          setStreamEntityId(current => current || rows[0].entity_id);
        }
      } catch (err) {
        console.error(err);
      }
    }
    loadStreamEntities();
  }, []);

  async function refreshEntities() {
    const rows = await listIoTStreamEntities();
    setStreamEntities(rows || []);
    if (rows && rows.length > 0 && !rows.find(it => it.entity_id === streamEntityId)) {
      setStreamEntityId(rows[0].entity_id);
    }
  }

  async function handleLoadStreamEvents() {
    if (!streamEntityId) {
      alert('Select an entity first');
      return;
    }
    try {
      const rows = await getIoTStreamEvents(streamEntityId, Number(streamLimit) || 100);
      setStreamEvents(rows || []);
    } catch (err) {
      alert('Load stream events failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  async function handleCreateDatasetFromStream() {
    if (!streamEntityId) {
      alert('Select an entity first');
      return;
    }
    try {
      const res = await createDatasetFromIoTStream(streamEntityId, {
        name: streamDatasetName || null,
        limit: Number(streamLimit) || 1000,
      });
      alert(`Dataset created from stream: ${res.name} (rows: ${res.rows})`);
    } catch (err) {
      alert('Create dataset from stream failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  async function handleLoadAutoTrainConfig() {
    if (!streamEntityId) {
      alert('Select an entity first');
      return;
    }
    try {
      const cfg = await getAutoTrainConfig(streamEntityId);
      setAutoEnabled(Boolean(cfg.enabled));
      setAutoTask(cfg.task || 'classification');
      setAutoTarget(cfg.target || '');
      setAutoAlgorithm(cfg.algorithm || '');
      setAutoFeatureColumns((cfg.feature_columns || []).join(','));
      setAutoMinEvents(cfg.min_new_events || 50);
      setAutoSampleLimit(cfg.sample_limit || 1000);
      setAutoModelPrefix(cfg.model_name_prefix || '');
      if (cfg.last_error) {
        alert('Last auto-train error: ' + cfg.last_error);
      }
    } catch (err) {
      alert('Load auto-train config failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  async function handleSaveAutoTrainConfig() {
    if (!streamEntityId) {
      alert('Select an entity first');
      return;
    }
    try {
      const featureColumns = autoFeatureColumns
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
      const payload = {
        enabled: autoEnabled,
        task: autoTask,
        target: autoTarget || null,
        algorithm: autoAlgorithm || null,
        feature_columns: featureColumns,
        preprocess: {},
        params: {},
        test_size: 0.3,
        min_new_events: Number(autoMinEvents) || 50,
        sample_limit: Number(autoSampleLimit) || 1000,
        model_name_prefix: autoModelPrefix || null,
      };
      await upsertAutoTrainConfig(streamEntityId, payload);
      alert('Auto-train config saved');
    } catch (err) {
      alert('Save auto-train config failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  async function handleRunAutoTrainNow() {
    if (!streamEntityId) {
      alert('Select an entity first');
      return;
    }
    try {
      const res = await runAutoTrainNow(streamEntityId);
      alert(JSON.stringify(res));
      await refreshEntities();
    } catch (err) {
      alert('Run auto-train failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  return (
    <div>
      <h2>Real-Time IoT Data</h2>
      <p className="text-muted">
        Receive IoT events, inspect the live stream, create datasets from those events, and configure automatic retraining.
      </p>

      <div className="card mt-4">
        <div className="card-body">
          <h4 className="card-title">Live Stream to Dataset</h4>
          <div className="row">
            <div className="col-md-4 form-group">
              <label>Entity</label>
              <select className="form-control" value={streamEntityId} onChange={e => setStreamEntityId(e.target.value)}>
                <option value="">-- select entity --</option>
                {streamEntities.map(it => (
                  <option key={it.entity_id} value={it.entity_id}>
                    {it.entity_id} ({it.count} events)
                  </option>
                ))}
              </select>
            </div>
            <div className="col-md-2 form-group">
              <label>Limit</label>
              <input className="form-control" type="number" min="1" max="20000" value={streamLimit} onChange={e => setStreamLimit(e.target.value)} />
            </div>
            <div className="col-md-6 form-group">
              <label>New dataset name (optional)</label>
              <input className="form-control" value={streamDatasetName} onChange={e => setStreamDatasetName(e.target.value)} />
            </div>
          </div>
          <button className="btn btn-outline-secondary mr-2" onClick={refreshEntities}>Refresh Entities</button>
          <button className="btn btn-outline-primary mr-2" onClick={handleLoadStreamEvents}>Load Live Events</button>
          <button className="btn btn-outline-success" onClick={handleCreateDatasetFromStream}>Create Dataset from Stream</button>

          {streamEvents.length > 0 && (
            <div className="mt-3">
              <h5>Latest Events</h5>
              <pre style={{ maxHeight: 260, overflow: 'auto' }}>{JSON.stringify(streamEvents, null, 2)}</pre>
            </div>
          )}
        </div>
      </div>

      <div className="card mt-4">
        <div className="card-body">
          <h4 className="card-title">Auto-Retraining</h4>
          <p className="text-muted mb-2">Train a new model automatically when enough new events arrive for an entity.</p>
          <div className="form-row">
            <div className="col-md-3 form-group">
              <label>Entity</label>
              <select className="form-control" value={streamEntityId} onChange={e => setStreamEntityId(e.target.value)}>
                <option value="">-- select entity --</option>
                {streamEntities.map(it => (
                  <option key={it.entity_id} value={it.entity_id}>{it.entity_id}</option>
                ))}
              </select>
            </div>
            <div className="col-md-3 form-group">
              <label>Task</label>
              <select className="form-control" value={autoTask} onChange={e => setAutoTask(e.target.value)}>
                <option value="classification">classification</option>
                <option value="regression">regression</option>
                <option value="clustering">clustering</option>
              </select>
            </div>
            <div className="col-md-3 form-group">
              <label>Target (for supervised)</label>
              <input className="form-control" value={autoTarget} onChange={e => setAutoTarget(e.target.value)} />
            </div>
            <div className="col-md-3 form-group">
              <label>Algorithm (optional)</label>
              <input className="form-control" value={autoAlgorithm} onChange={e => setAutoAlgorithm(e.target.value)} />
            </div>
          </div>
          <div className="form-row">
            <div className="col-md-4 form-group">
              <label>Feature columns (comma separated, optional)</label>
              <input className="form-control" value={autoFeatureColumns} onChange={e => setAutoFeatureColumns(e.target.value)} />
            </div>
            <div className="col-md-2 form-group">
              <label>Min new events</label>
              <input className="form-control" type="number" min="1" value={autoMinEvents} onChange={e => setAutoMinEvents(e.target.value)} />
            </div>
            <div className="col-md-2 form-group">
              <label>Sample limit</label>
              <input className="form-control" type="number" min="10" max="20000" value={autoSampleLimit} onChange={e => setAutoSampleLimit(e.target.value)} />
            </div>
            <div className="col-md-2 form-group">
              <label>Model name prefix</label>
              <input className="form-control" value={autoModelPrefix} onChange={e => setAutoModelPrefix(e.target.value)} />
            </div>
            <div className="col-md-2 form-group d-flex align-items-end">
              <div className="form-check">
                <input id="autoEnabled" className="form-check-input" type="checkbox" checked={autoEnabled} onChange={e => setAutoEnabled(e.target.checked)} />
                <label className="form-check-label" htmlFor="autoEnabled">Enabled</label>
              </div>
            </div>
          </div>
          <button className="btn btn-outline-secondary mr-2" onClick={handleLoadAutoTrainConfig}>Load Config</button>
          <button className="btn btn-outline-primary mr-2" onClick={handleSaveAutoTrainConfig}>Save Config</button>
          <button className="btn btn-outline-success" onClick={handleRunAutoTrainNow}>Run Auto-Train Now</button>
        </div>
      </div>
    </div>
  );
}
