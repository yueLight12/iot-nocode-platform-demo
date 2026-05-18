import React, { useEffect, useMemo, useState } from 'react';
import {
  listDatasets,
  listModels,
  listPublicModels,
  setModelVisibility,
  copyModel,
  renameModel,
  deleteModel,
  runModel,
  previewDataset,
  deployModelArduino,
  importModel,
  downloadModelFile,
  downloadModelMetadataFile,
} from '../api';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';

function safeParseMetrics(metrics) {
  if (!metrics) return null;
  if (typeof metrics === 'object') return metrics;
  try {
    return JSON.parse(metrics);
  } catch {
    return null;
  }
}

export default function Validate() {
  const [datasets, setDatasets] = useState([]);
  const [models, setModels] = useState([]);
  const [publicModels, setPublicModels] = useState([]);
  const [modelView, setModelView] = useState('mine');
  const [myModelSearch, setMyModelSearch] = useState('');
  const [publicModelSearch, setPublicModelSearch] = useState('');

  const [runModelId, setRunModelId] = useState('');
  const [runDatasetId, setRunDatasetId] = useState('');
  const [runTargetColumn, setRunTargetColumn] = useState('');
  const [runDatasetColumns, setRunDatasetColumns] = useState([]);
  const [runResult, setRunResult] = useState(null);
  const [runLoading, setRunLoading] = useState(false);
  const [importModelFile, setImportModelFile] = useState(null);
  const [importModelName, setImportModelName] = useState('');
  const [importModelType, setImportModelType] = useState('classification');
  const [importModelMeta, setImportModelMeta] = useState('');
  const [importLoading, setImportLoading] = useState(false);

  async function loadData() {
    try {
      const [mineDatasets, mineModels, pubModels] = await Promise.all([listDatasets(), listModels(), listPublicModels()]);
      setDatasets(mineDatasets);
      setModels(mineModels);
      setPublicModels(pubModels);
    } catch (e) {
      console.error(e);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    setRunTargetColumn('');
    setRunDatasetColumns([]);
    if (!runDatasetId) return;
    async function loadRunCols() {
      try {
        const preview = await previewDataset(Number(runDatasetId));
        if (preview.head?.length) setRunDatasetColumns(Object.keys(preview.head[0]));
      } catch (e) {
        console.error(e);
      }
    }
    loadRunCols();
  }, [runDatasetId]);

  async function handleToggleModelVisibility(id, nextValue) {
    try {
      await setModelVisibility(id, nextValue);
      await loadData();
    } catch (err) {
      alert('Visibility update failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  async function handleCopyModel(id) {
    const newName = window.prompt('Optional new model name (leave empty for default):', '');
    try {
      await copyModel(id, newName || null);
      await loadData();
      setModelView('mine');
      alert('Model copied to your workspace');
    } catch (err) {
      alert('Model copy failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  async function handleDeleteModel(id) {
    if (!window.confirm('Delete this model permanently?')) return;
    try {
      await deleteModel(id);
      await loadData();
    } catch (err) {
      alert('Model delete failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  async function handleRenameModel(item) {
    const nextName = window.prompt('New model name:', item.name || '');
    if (nextName === null) return;
    const trimmed = nextName.trim();
    if (!trimmed) return alert('Model name cannot be empty');
    try {
      await renameModel(item.id, trimmed);
      await loadData();
    } catch (err) {
      alert('Model rename failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  async function handleRunSharedModel() {
    if (!runModelId) return alert('Select a model to run');
    if (!runDatasetId) return alert('Select your dataset');
    setRunLoading(true);
    try {
      const res = await runModel(Number(runModelId), {
        dataset_id: Number(runDatasetId),
        target_column: runTargetColumn || null,
      });
      setRunResult(res);
    } catch (err) {
      alert('Run model error: ' + (err.response?.data?.detail || err.message));
    } finally {
      setRunLoading(false);
    }
  }

  async function handleImportModel(e) {
    e.preventDefault();
    if (!importModelFile) return;
    setImportLoading(true);
    try {
      const fd = new FormData();
      fd.append('file', importModelFile);
      fd.append('name', importModelName);
      fd.append('model_type', importModelType);
      if ((importModelMeta || '').trim()) {
        fd.append('metadata_json', importModelMeta);
      }
      await importModel(fd);
      setImportModelFile(null);
      setImportModelName('');
      setImportModelType('classification');
      setImportModelMeta('');
      await loadData();
      setModelView('mine');
      alert('Model imported');
    } catch (err) {
      alert('Model import failed: ' + (err.response?.data?.detail || err.message));
    } finally {
      setImportLoading(false);
    }
  }

  async function handleDownloadModel(id) {
    try {
      await downloadModelFile(id);
    } catch (err) {
      alert('Model export failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  async function handleDownloadModelMetadata(id) {
    try {
      await downloadModelMetadataFile(id);
    } catch (err) {
      alert('Metadata export failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  async function handleDeployArduino(model) {
    const board = window.prompt('Board target (esp32, nano_33_ble, portenta_h7):', 'esp32');
    if (!board) return;
    const entityId = window.prompt('FIWARE entity ID to use on device:', 'device-1');
    if (!entityId) return;
    const predictedAttr = window.prompt('Predicted attribute name:', 'prediction');
    if (!predictedAttr) return;
    const orionUrl = window.prompt('Orion URL (empty = backend default):', '') || null;
    const fiwareService = window.prompt('Fiware-Service (optional):', '') || null;
    const fiwareServicePath = window.prompt('Fiware-ServicePath (optional):', '/') || null;

    try {
      const res = await deployModelArduino(model.id, {
        board,
        entity_id: entityId,
        predicted_attr: predictedAttr,
        orion_url: orionUrl,
        fiware_service: fiwareService,
        fiware_servicepath: fiwareServicePath,
      });
      const blob = new Blob([res.code || ''], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename || `${model.name || 'model'}_${board}.ino`;
      a.click();
      URL.revokeObjectURL(url);
      alert('Arduino sketch generated and downloaded');
    } catch (err) {
      alert('Arduino deploy export failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  const filteredMyModels = useMemo(() => {
    const q = myModelSearch.trim().toLowerCase();
    return models.filter(m => !q || `${m.name || ''} ${m.metrics || ''}`.toLowerCase().includes(q));
  }, [models, myModelSearch]);

  const filteredPublicModels = useMemo(() => {
    const q = publicModelSearch.trim().toLowerCase();
    return publicModels.filter(m => !q || `${m.name || ''} ${m.model_type || ''} ${m.owner_id || ''}`.toLowerCase().includes(q));
  }, [publicModels, publicModelSearch]);

  const runDistribution = runResult?.prediction_distribution || [];
  const runEvaluation = runResult?.evaluation || null;

  return (
    <div>
      <h2>Validate Models</h2>

      <div className="btn-group mb-3" role="group" aria-label="Model views">
        <button type="button" className={`btn ${modelView === 'mine' ? 'btn-primary' : 'btn-outline-primary'}`} onClick={() => setModelView('mine')}>My Models</button>
        <button type="button" className={`btn ${modelView === 'public' ? 'btn-primary' : 'btn-outline-primary'}`} onClick={() => setModelView('public')}>Public Models</button>
      </div>

      {modelView === 'mine' && (
        <>
          <h3>Your Models</h3>
          <div className="card mb-3">
            <div className="card-body">
              <h5 className="card-title">Import Model (from another instance)</h5>
              <form onSubmit={handleImportModel}>
                <div className="form-row">
                  <div className="col-md-4 form-group">
                    <label>Name (optional)</label>
                    <input className="form-control" value={importModelName} onChange={e => setImportModelName(e.target.value)} />
                  </div>
                  <div className="col-md-3 form-group">
                    <label>Model Type</label>
                    <select className="form-control" value={importModelType} onChange={e => setImportModelType(e.target.value)}>
                      <option value="classification">classification</option>
                      <option value="regression">regression</option>
                      <option value="clustering">clustering</option>
                    </select>
                  </div>
                  <div className="col-md-5 form-group">
                    <label>Model file (.joblib)</label>
                    <input className="form-control-file" type="file" onChange={e => setImportModelFile(e.target.files[0])} />
                  </div>
                </div>
                <div className="form-group">
                  <label>Metadata JSON (optional)</label>
                  <textarea className="form-control" rows={4} value={importModelMeta} onChange={e => setImportModelMeta(e.target.value)} placeholder='{"task":"classification","feature_columns":["age","income"]}' />
                </div>
                <button className="btn btn-outline-primary" type="submit" disabled={!importModelFile || importLoading}>
                  {importLoading ? 'Importing...' : 'Import Model'}
                </button>
              </form>
            </div>
          </div>
          <div className="form-group">
            <input className="form-control" placeholder="Search by name or metrics" value={myModelSearch} onChange={e => setMyModelSearch(e.target.value)} />
          </div>
          <table className="table table-sm">
            <thead><tr><th>Name</th><th>Created At</th><th>Public</th><th>Metrics</th><th>Actions</th></tr></thead>
            <tbody>
              {filteredMyModels.map(m => (
                <tr key={m.id}>
                  <td>{m.name}</td>
                  <td>{m.created_at ? new Date(m.created_at).toLocaleString() : '-'}</td>
                  <td>{m.public ? 'Yes' : 'No'}</td>
                  <td style={{ maxWidth: 360, wordBreak: 'break-word' }}>
                    <pre style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{JSON.stringify(safeParseMetrics(m.metrics) || m.metrics, null, 2)}</pre>
                  </td>
                  <td>
                    <button className="btn btn-sm btn-outline-primary" onClick={() => handleToggleModelVisibility(m.id, !m.public)}>
                      {m.public ? 'Make Private' : 'Make Public'}
                    </button>
                    <button className="btn btn-sm btn-outline-dark ml-2" onClick={() => handleRenameModel(m)}>
                      Rename
                    </button>
                    <button className="btn btn-sm btn-outline-success ml-2" onClick={() => handleDownloadModel(m.id)}>
                      Export
                    </button>
                    <button className="btn btn-sm btn-outline-secondary ml-2" onClick={() => handleDownloadModelMetadata(m.id)}>
                      Export Meta
                    </button>
                    <button className="btn btn-sm btn-outline-info ml-2" onClick={() => handleDeployArduino(m)}>
                      Deploy Arduino
                    </button>
                    <button className="btn btn-sm btn-outline-danger ml-2" onClick={() => handleDeleteModel(m.id)}>
                      Delete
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
            <input className="form-control" placeholder="Search by name, type, or owner" value={publicModelSearch} onChange={e => setPublicModelSearch(e.target.value)} />
          </div>
          <table className="table table-sm">
            <thead><tr><th>Name</th><th>Type</th><th>Created At</th><th>Owner ID</th><th>Action</th></tr></thead>
            <tbody>
              {filteredPublicModels.map(m => (
                <tr key={m.id}>
                  <td>{m.name}</td>
                  <td>{m.model_type}</td>
                  <td>{m.created_at ? new Date(m.created_at).toLocaleString() : '-'}</td>
                  <td>{m.owner_id}</td>
                  <td>
                    <button className="btn btn-sm btn-outline-success" onClick={() => handleCopyModel(m.id)}>Copy to My Workspace</button>
                    <button className="btn btn-sm btn-outline-primary ml-2" onClick={() => setRunModelId(String(m.id))}>Run with My Data</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="card mt-3">
            <div className="card-body">
              <h5 className="card-title">Run Shared/Public Model on My Dataset</h5>
              <div className="form-group">
                <label>Model</label>
                <select className="form-control" value={runModelId} onChange={e => setRunModelId(e.target.value)}>
                  <option value="">-- select public model --</option>
                  {filteredPublicModels.map(m => (
                    <option key={m.id} value={m.id}>{m.name} (id: {m.id})</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>Your Dataset</label>
                <select className="form-control" value={runDatasetId} onChange={e => setRunDatasetId(e.target.value)}>
                  <option value="">-- select your dataset --</option>
                  {datasets.map(d => (
                    <option key={d.id} value={d.id}>{d.name || d.filename}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>Optional evaluation target column</label>
                <select className="form-control" value={runTargetColumn} onChange={e => setRunTargetColumn(e.target.value)}>
                  <option value="">-- no evaluation target --</option>
                  {runDatasetColumns.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <button className="btn btn-primary" onClick={handleRunSharedModel} disabled={runLoading}>
                {runLoading ? 'Running...' : 'Run Model'}
              </button>

              {runResult && (
                <div className="mt-3">
                  <h6 className="mb-3">Run Results</h6>
                  <div className="row">
                    <div className="col-md-4 mb-3">
                      <div className="card h-100">
                        <div className="card-body">
                          <div className="text-muted">Total Predictions</div>
                          <div style={{ fontSize: '1.6rem', fontWeight: 700 }}>{runResult.prediction_count ?? 0}</div>
                        </div>
                      </div>
                    </div>
                    {runEvaluation && (
                      <div className="col-md-8 mb-3">
                        <div className="card h-100">
                          <div className="card-body">
                            <div style={{ fontWeight: 600, marginBottom: 8 }}>Evaluation Metrics</div>
                            <table className="table table-sm mb-0">
                              <thead>
                                <tr><th>Metric</th><th>Value</th></tr>
                              </thead>
                              <tbody>
                                {Object.entries(runEvaluation).map(([k, v]) => (
                                  <tr key={k}>
                                    <td>{k}</td>
                                    <td>{typeof v === 'number' ? v.toFixed(4) : String(v)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {runDistribution.length > 0 && (
                    <div className="card mb-3">
                      <div className="card-body">
                        <div style={{ fontWeight: 600, marginBottom: 8 }}>Prediction Distribution</div>
                        <div className="row">
                          <div className="col-md-7 mb-3">
                            <div style={{ width: '100%', height: 260 }}>
                              <ResponsiveContainer>
                                <BarChart data={runDistribution}>
                                  <CartesianGrid strokeDasharray="3 3" />
                                  <XAxis dataKey="label" />
                                  <YAxis />
                                  <Tooltip formatter={(value, name) => [value, name === 'ratio' ? 'Share' : 'Count']} />
                                  <Bar dataKey="count" fill="#2563eb" />
                                </BarChart>
                              </ResponsiveContainer>
                            </div>
                          </div>
                          <div className="col-md-5">
                            <table className="table table-sm mb-0">
                              <thead>
                                <tr><th>Label</th><th>Count</th><th>Share</th></tr>
                              </thead>
                              <tbody>
                                {runDistribution.map(row => (
                                  <tr key={row.label}>
                                    <td>{row.label}</td>
                                    <td>{row.count}</td>
                                    <td>{(row.ratio * 100).toFixed(1)}%</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {(runResult.predictions_sample || []).length > 0 && (
                    <div className="card">
                      <div className="card-body">
                        <div style={{ fontWeight: 600, marginBottom: 8 }}>Sample Predictions (first 25 rows)</div>
                        <div style={{ maxHeight: 260, overflow: 'auto' }}>
                          <table className="table table-sm mb-0">
                            <thead>
                              <tr><th>Row</th><th>Prediction</th></tr>
                            </thead>
                            <tbody>
                              {runResult.predictions_sample.map((r, idx) => (
                                <tr key={`${r.row}-${idx}`}>
                                  <td>{r.row}</td>
                                  <td>{r.prediction}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
