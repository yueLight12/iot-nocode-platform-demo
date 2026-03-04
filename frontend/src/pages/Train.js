import React, { useState, useEffect } from 'react';
import {
  trainModel,
  listDatasets,
  previewDataset,
  listModels,
  listPublicModels,
  setModelVisibility,
  copyModel,
} from '../api';

export default function Train() {
  const [datasetId, setDatasetId] = useState('');
  const [datasets, setDatasets] = useState([]);
  const [columns, setColumns] = useState([]);
  const [task, setTask] = useState('classification');
  const [target, setTarget] = useState('');
  const [testSize, setTestSize] = useState(0.3);
  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(false);
  const [models, setModels] = useState([]);
  const [publicModels, setPublicModels] = useState([]);
  const [modelView, setModelView] = useState('mine');
  const [myModelSearch, setMyModelSearch] = useState('');
  const [publicModelSearch, setPublicModelSearch] = useState('');

  async function loadDatasets() {
    try {
      const list = await listDatasets();
      setDatasets(list);
    } catch (e) {
      console.error(e);
    }
  }

  async function loadModels() {
    try {
      const [mine, pub] = await Promise.all([listModels(), listPublicModels()]);
      setModels(mine);
      setPublicModels(pub);
    } catch (e) {
      console.error(e);
    }
  }

  useEffect(() => {
    loadDatasets();
    loadModels();
  }, []);

  useEffect(() => {
    setColumns([]);
    setTarget('');
    if (!datasetId) return;

    async function loadColumns() {
      try {
        const preview = await previewDataset(Number(datasetId));
        if (preview.head && preview.head.length > 0) {
          const cols = Object.keys(preview.head[0]);
          setColumns(cols);
        }
      } catch (e) {
        console.error('error loading columns:', e);
      }
    }

    loadColumns();
  }, [datasetId]);

  async function handleTrain(e) {
    e.preventDefault();
    if (!datasetId) {
      alert('Please select a dataset');
      return;
    }
    if ((task === 'classification' || task === 'regression') && !target) {
      alert('Please select a target column for supervised tasks');
      return;
    }

    setLoading(true);
    const payload = { dataset_id: Number(datasetId), task, target: target || null, test_size: Number(testSize) };
    try {
      const res = await trainModel(payload);
      setMetrics(res.metrics || res);
      await loadModels();
      setModelView('mine');
      alert('Training completed successfully');
    } catch (err) {
      console.error('train failed', err);
      alert('Training error: ' + (err.response?.data?.detail || err.message));
    } finally {
      setLoading(false);
    }
  }

  async function handleToggleModelVisibility(id, nextValue) {
    try {
      await setModelVisibility(id, nextValue);
      await loadModels();
    } catch (err) {
      alert('Visibility update failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  async function handleCopyModel(id) {
    const newName = window.prompt('Optional new model name (leave empty for default):', '');
    try {
      await copyModel(id, newName || null);
      await loadModels();
      setModelView('mine');
      alert('Model copied to your workspace');
    } catch (err) {
      alert('Model copy failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  const myModelQuery = myModelSearch.trim().toLowerCase();
  const publicModelQuery = publicModelSearch.trim().toLowerCase();
  const filteredMyModels = models.filter(m => !myModelQuery || `${m.name || ''} ${m.metrics || ''}`.toLowerCase().includes(myModelQuery));
  const filteredPublicModels = publicModels.filter(m => !publicModelQuery || `${m.name || ''} ${m.model_type || ''} ${m.owner_id || ''}`.toLowerCase().includes(publicModelQuery));

  return (
    <div>
      <h2>Train Model</h2>
      <form onSubmit={handleTrain} className="mb-3">
        <div className="form-group">
          <label><strong>Dataset</strong></label>
          <select className="form-control" value={datasetId} onChange={e => setDatasetId(e.target.value)}>
            <option value="">-- select a dataset --</option>
            {datasets.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>

        <div className="form-group">
          <label><strong>Task Type</strong></label>
          <select className="form-control" value={task} onChange={e => setTask(e.target.value)}>
            <option value="classification">Classification</option>
            <option value="regression">Regression</option>
            <option value="clustering">Clustering</option>
          </select>
        </div>

        {(task === 'classification' || task === 'regression') && (
          <div className="form-group">
            <label><strong>Target Column</strong></label>
            {columns.length > 0 ? (
              <select className="form-control" value={target} onChange={e => setTarget(e.target.value)}>
                <option value="">-- select target column --</option>
                {columns.map(col => <option key={col} value={col}>{col}</option>)}
              </select>
            ) : (
              <div className="alert alert-info">Select a dataset first to see available columns</div>
            )}
          </div>
        )}

        <div className="form-group">
          <label><strong>Test Size</strong></label>
          <input className="form-control" type="number" min="0.1" max="0.5" step="0.1" value={testSize} onChange={e => setTestSize(e.target.value)} />
          <small className="form-text text-muted">Examples: 0.3 (70/30), 0.2 (80/20), 0.1 (90/10)</small>
        </div>

        <button type="submit" className="btn btn-primary" disabled={loading}>
          {loading ? 'Training...' : 'Train'}
        </button>
      </form>

      {metrics && (
        <div className="alert alert-success mt-3">
          <h3>Training Completed</h3>
          <h5>Metrics</h5>
          <pre>{JSON.stringify(metrics, null, 2)}</pre>
        </div>
      )}

      <div className="btn-group mb-3" role="group" aria-label="Model views">
        <button
          type="button"
          className={`btn ${modelView === 'mine' ? 'btn-primary' : 'btn-outline-primary'}`}
          onClick={() => setModelView('mine')}
        >
          My Models
        </button>
        <button
          type="button"
          className={`btn ${modelView === 'public' ? 'btn-primary' : 'btn-outline-primary'}`}
          onClick={() => setModelView('public')}
        >
          Public Models
        </button>
      </div>

      {modelView === 'mine' && (
        <>
          <h3>Your Models</h3>
          <div className="form-group">
            <input
              className="form-control"
              placeholder="Search by name or metrics"
              value={myModelSearch}
              onChange={e => setMyModelSearch(e.target.value)}
            />
          </div>
          <table className="table table-sm">
            <thead>
              <tr>
                <th>Name</th>
                <th>Public</th>
                <th>Metrics</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredMyModels.map(m => (
                <tr key={m.id}>
                  <td>{m.name}</td>
                  <td>{m.public ? 'Yes' : 'No'}</td>
                  <td style={{ maxWidth: 280, wordBreak: 'break-word' }}>{m.metrics}</td>
                  <td>
                    <button
                      className="btn btn-sm btn-outline-primary"
                      onClick={() => handleToggleModelVisibility(m.id, !m.public)}
                    >
                      {m.public ? 'Make Private' : 'Make Public'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {modelView === 'public' && (
        <>
          <h3>Public Models</h3>
          <div className="form-group">
            <input
              className="form-control"
              placeholder="Search by name, type, or owner"
              value={publicModelSearch}
              onChange={e => setPublicModelSearch(e.target.value)}
            />
          </div>
          <table className="table table-sm">
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Owner ID</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredPublicModels.map(m => (
                <tr key={m.id}>
                  <td>{m.name}</td>
                  <td>{m.model_type}</td>
                  <td>{m.owner_id}</td>
                  <td>
                    <button className="btn btn-sm btn-outline-success" onClick={() => handleCopyModel(m.id)}>
                      Copy to My Workspace
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
