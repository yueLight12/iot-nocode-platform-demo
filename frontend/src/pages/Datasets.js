import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LineChart,
  Line,
} from 'recharts';
import {
  uploadDataset,
  listDatasets,
  listPublicDatasets,
  previewDataset,
  getDatasetProfile,
  getDatasetPreprocessPreset,
  previewPreprocess,
  saveDatasetPreprocessPreset,
  setDatasetVisibility,
  copyDataset,
} from '../api';

export default function Datasets() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [file, setFile] = useState(null);
  const [items, setItems] = useState([]);
  const [publicItems, setPublicItems] = useState([]);
  const [preview, setPreview] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [preprocessLoading, setPreprocessLoading] = useState(false);
  const [view, setView] = useState('mine');
  const [mySearch, setMySearch] = useState('');
  const [publicSearch, setPublicSearch] = useState('');
  const [selectedNumeric, setSelectedNumeric] = useState('');
  const [selectedCategorical, setSelectedCategorical] = useState('');
  const [inspectedDatasetId, setInspectedDatasetId] = useState(null);
  const [ppStrategy, setPpStrategy] = useState('mean');
  const [ppNormalize, setPpNormalize] = useState('standard');
  const [ppSelectK, setPpSelectK] = useState('');
  const [ppTask, setPpTask] = useState('classification');
  const [ppTarget, setPpTarget] = useState('');
  const [ppTestSize, setPpTestSize] = useState('0.3');
  const [ppResult, setPpResult] = useState(null);
  const [ppPresetSavedAt, setPpPresetSavedAt] = useState('');

  async function fetchLists() {
    try {
      const [mine, pub] = await Promise.all([listDatasets(), listPublicDatasets()]);
      setItems(mine);
      setPublicItems(pub);
    } catch (err) {
      alert('Error loading datasets: ' + (err.response?.data?.detail || err.message));
    }
  }

  useEffect(() => {
    fetchLists();
  }, []);

  useEffect(() => {
    const numeric = profile?.numeric_columns || [];
    const categorical = profile?.categorical_columns || [];

    if (numeric.length > 0 && !numeric.includes(selectedNumeric)) {
      setSelectedNumeric(numeric[0]);
    }
    if (categorical.length > 0 && !categorical.includes(selectedCategorical)) {
      setSelectedCategorical(categorical[0]);
    }
    if (profile?.columns?.length > 0 && !profile.columns.includes(ppTarget)) {
      setPpTarget('');
    }
  }, [profile, selectedNumeric, selectedCategorical, ppTarget]);

  async function handleUpload(e) {
    e.preventDefault();
    if (!file) return;
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('name', name);
      await uploadDataset(fd);
      setName('');
      setFile(null);
      await fetchLists();
      setView('mine');
    } catch (err) {
      alert('Upload error: ' + (err.response?.data?.detail || err.message));
    } finally {
      setLoading(false);
    }
  }

  async function handleInspect(id) {
    setProfileLoading(true);
    try {
      const [p, prof] = await Promise.all([previewDataset(id), getDatasetProfile(id)]);
      setInspectedDatasetId(id);
      setPreview(p);
      setProfile(prof);
      setPpResult(null);
      setPpPresetSavedAt('');
      try {
        const presetRes = await getDatasetPreprocessPreset(id);
        const preset = presetRes?.preset;
        if (preset) {
          if (preset.task) setPpTask(preset.task);
          if (preset.target) setPpTarget(preset.target);
          if (preset.test_size) setPpTestSize(String(preset.test_size));
          if (preset.preprocess?.strategy) setPpStrategy(preset.preprocess.strategy);
          setPpNormalize(preset.preprocess?.normalize ?? 'none');
          setPpSelectK(preset.preprocess?.select_k ? String(preset.preprocess.select_k) : '');
          setPpPresetSavedAt(preset.saved_at || '');
        }
      } catch (presetErr) {
        console.error('could not load preset metadata', presetErr);
      }
    } catch (err) {
      alert('Inspect error: ' + (err.response?.data?.detail || err.message));
    } finally {
      setProfileLoading(false);
    }
  }

  async function handlePreprocessPreview() {
    if (!inspectedDatasetId) {
      alert('Inspect a dataset first');
      return;
    }
    if ((ppTask === 'classification' || ppTask === 'regression') && !ppTarget) {
      alert('Please select a target column for supervised tasks');
      return;
    }

    setPreprocessLoading(true);
    try {
      const res = await previewPreprocess({
        dataset_id: inspectedDatasetId,
        strategy: ppStrategy,
        normalize: ppNormalize === 'none' ? null : ppNormalize,
        select_k: ppSelectK ? Number(ppSelectK) : null,
        task: ppTask,
        target: ppTask === 'clustering' ? null : (ppTarget || null),
      });
      setPpResult(res);
    } catch (err) {
      alert('Preprocess preview failed: ' + (err.response?.data?.detail || err.message));
    } finally {
      setPreprocessLoading(false);
    }
  }

  async function handleUseForTraining() {
    if (!inspectedDatasetId) {
      alert('Inspect a dataset first');
      return;
    }
    if ((ppTask === 'classification' || ppTask === 'regression') && !ppTarget) {
      alert('Select target for supervised tasks before saving');
      return;
    }

    try {
      const saveRes = await saveDatasetPreprocessPreset(inspectedDatasetId, {
        task: ppTask,
        target: ppTask === 'clustering' ? null : (ppTarget || null),
        test_size: Number(ppTestSize || 0.3),
        preprocess: {
          strategy: ppStrategy,
          normalize: ppNormalize === 'none' ? null : ppNormalize,
          select_k: ppSelectK ? Number(ppSelectK) : null,
        },
      });
      setPpPresetSavedAt(saveRes?.preset?.saved_at || new Date().toISOString());
      navigate('/train');
    } catch (err) {
      alert('Failed to save preset: ' + (err.response?.data?.detail || err.message));
    }
  }

  async function handleToggleVisibility(id, nextValue) {
    try {
      await setDatasetVisibility(id, nextValue);
      await fetchLists();
    } catch (err) {
      alert('Visibility update failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  async function handleCopyDataset(id) {
    const newName = window.prompt('Optional new dataset name (leave empty for default):', '');
    try {
      await copyDataset(id, newName || null);
      await fetchLists();
      setView('mine');
      alert('Dataset copied to your workspace');
    } catch (err) {
      alert('Copy failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  const myQuery = mySearch.trim().toLowerCase();
  const publicQuery = publicSearch.trim().toLowerCase();
  const filteredMine = items.filter(it => !myQuery || `${it.name || ''} ${it.filename || ''}`.toLowerCase().includes(myQuery));
  const filteredPublic = publicItems.filter(it => !publicQuery || `${it.name || ''} ${it.owner_id || ''}`.toLowerCase().includes(publicQuery));

  const missingChartData = profile
    ? Object.keys(profile.missing?.count || {}).map(col => ({
        column: col,
        missing: profile.missing.count[col] || 0,
        missing_pct: profile.missing.percent?.[col] || 0,
      }))
    : [];

  const histogramData = selectedNumeric
    ? (profile?.numeric_histograms?.[selectedNumeric] || []).map(bin => ({
        range: `${bin.bin_start.toFixed(2)} - ${bin.bin_end.toFixed(2)}`,
        count: bin.count,
      }))
    : [];

  const correlationData = (profile?.top_correlations || []).slice(0, 12).map(c => ({
    pair: `${c.col_a} vs ${c.col_b}`,
    corr: c.correlation,
    abs: Math.abs(c.correlation),
  }));

  const categoricalData = selectedCategorical
    ? (profile?.categorical_summary?.[selectedCategorical] || []).map(item => ({
        value: item.value,
        count: item.count,
      }))
    : [];

  return (
    <div>
      <h2>Datasets</h2>
      <form onSubmit={handleUpload} className="mb-3">
        <div className="form-group">
          <input className="form-control" placeholder="dataset name" value={name} onChange={e => setName(e.target.value)} />
        </div>
        <div className="form-group">
          <input className="form-control-file" type="file" onChange={e => setFile(e.target.files[0])} />
        </div>
        <button type="submit" className="btn btn-primary" disabled={loading}>
          {loading ? 'Uploading...' : 'Upload'}
        </button>
      </form>

      <div className="btn-group mb-3" role="group" aria-label="Dataset views">
        <button
          type="button"
          className={`btn ${view === 'mine' ? 'btn-primary' : 'btn-outline-primary'}`}
          onClick={() => setView('mine')}
        >
          My Datasets
        </button>
        <button
          type="button"
          className={`btn ${view === 'public' ? 'btn-primary' : 'btn-outline-primary'}`}
          onClick={() => setView('public')}
        >
          Public Datasets
        </button>
      </div>

      {view === 'mine' && (
        <>
          <h3>Your Datasets</h3>
          <div className="form-group">
            <input
              className="form-control"
              placeholder="Search by name or filename"
              value={mySearch}
              onChange={e => setMySearch(e.target.value)}
            />
          </div>
          <table className="table table-sm">
            <thead>
              <tr>
                <th>Name</th>
                <th>Filename</th>
                <th>Public</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredMine.map(it => (
                <tr key={it.id}>
                  <td>{it.name}</td>
                  <td>{it.filename}</td>
                  <td>{it.public ? 'Yes' : 'No'}</td>
                  <td>
                    <button className="btn btn-sm btn-outline-secondary mr-2" onClick={() => handleInspect(it.id)}>Inspect</button>
                    <button
                      className="btn btn-sm btn-outline-primary"
                      onClick={() => handleToggleVisibility(it.id, !it.public)}
                    >
                      {it.public ? 'Make Private' : 'Make Public'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {view === 'public' && (
        <>
          <h3>Public Datasets</h3>
          <div className="form-group">
            <input
              className="form-control"
              placeholder="Search by name or owner"
              value={publicSearch}
              onChange={e => setPublicSearch(e.target.value)}
            />
          </div>
          <table className="table table-sm">
            <thead>
              <tr>
                <th>Name</th>
                <th>Owner ID</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredPublic.map(it => (
                <tr key={it.id}>
                  <td>{it.name}</td>
                  <td>{it.owner_id}</td>
                  <td>
                    <button className="btn btn-sm btn-outline-success" onClick={() => handleCopyDataset(it.id)}>Copy to My Workspace</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {profileLoading && <div className="alert alert-info">Loading dataset profile...</div>}

      {preview && (
        <div className="mt-4">
          <h4>Preview (head)</h4>
          <pre style={{ maxHeight: 220, overflow: 'auto' }}>{JSON.stringify(preview.head, null, 2)}</pre>
          <div>Shape: {preview.shape[0]} x {preview.shape[1]}</div>
        </div>
      )}

      {profile && (
        <div className="mt-4">
          <h4>Dataset Profile</h4>
          <div className="mb-2">
            <strong>Rows:</strong> {profile.shape?.[0] ?? 0} | <strong>Columns:</strong> {profile.shape?.[1] ?? 0}
          </div>

          <div className="row">
            <div className="col-md-6 mb-4">
              <h5>Missing Values</h5>
              <div style={{ width: '100%', height: 280 }}>
                <ResponsiveContainer>
                  <BarChart data={missingChartData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="column" hide />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="missing" fill="#0d6efd" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="col-md-6 mb-4">
              <h5>Top Correlations</h5>
              <div style={{ width: '100%', height: 280 }}>
                <ResponsiveContainer>
                  <BarChart data={correlationData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="pair" hide />
                    <YAxis domain={[-1, 1]} />
                    <Tooltip />
                    <Bar dataKey="corr" fill="#198754" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="row">
            <div className="col-md-6 mb-4">
              <h5>Numeric Distribution</h5>
              <div className="form-group">
                <select className="form-control" value={selectedNumeric} onChange={e => setSelectedNumeric(e.target.value)}>
                  {(profile.numeric_columns || []).map(col => (
                    <option key={col} value={col}>{col}</option>
                  ))}
                </select>
              </div>
              <div style={{ width: '100%', height: 280 }}>
                <ResponsiveContainer>
                  <LineChart data={histogramData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="range" hide />
                    <YAxis />
                    <Tooltip />
                    <Line type="monotone" dataKey="count" stroke="#dc3545" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="col-md-6 mb-4">
              <h5>Categorical Distribution</h5>
              <div className="form-group">
                <select className="form-control" value={selectedCategorical} onChange={e => setSelectedCategorical(e.target.value)}>
                  {(profile.categorical_columns || []).map(col => (
                    <option key={col} value={col}>{col}</option>
                  ))}
                </select>
              </div>
              <div style={{ width: '100%', height: 280 }}>
                <ResponsiveContainer>
                  <BarChart data={categoricalData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="value" hide />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="count" fill="#6f42c1" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="card mb-4">
            <div className="card-body">
              <h5 className="card-title">Preprocessing Preview</h5>
              {ppPresetSavedAt && (
                <div className="alert alert-success py-2">
                  Preset saved at {new Date(ppPresetSavedAt).toLocaleString()}.
                </div>
              )}
              <div className="row">
                <div className="col-md-3 form-group">
                  <label>Imputation</label>
                  <select className="form-control" value={ppStrategy} onChange={e => setPpStrategy(e.target.value)}>
                    <option value="mean">mean</option>
                    <option value="median">median</option>
                    <option value="most_frequent">most_frequent</option>
                  </select>
                </div>
                <div className="col-md-3 form-group">
                  <label>Normalization</label>
                  <select className="form-control" value={ppNormalize} onChange={e => setPpNormalize(e.target.value)}>
                    <option value="standard">standard</option>
                    <option value="minmax">minmax</option>
                    <option value="none">none</option>
                  </select>
                </div>
                <div className="col-md-3 form-group">
                  <label>Task</label>
                  <select className="form-control" value={ppTask} onChange={e => setPpTask(e.target.value)}>
                    <option value="classification">classification</option>
                    <option value="regression">regression</option>
                    <option value="clustering">clustering</option>
                  </select>
                </div>
                <div className="col-md-3 form-group">
                  <label>Select K features</label>
                  <input
                    className="form-control"
                    type="number"
                    min="1"
                    placeholder="optional"
                    value={ppSelectK}
                    onChange={e => setPpSelectK(e.target.value)}
                  />
                </div>
              </div>
              <div className="form-group">
                <label>Train/Test Split (test size)</label>
                <input
                  className="form-control"
                  type="number"
                  min="0.1"
                  max="0.5"
                  step="0.1"
                  value={ppTestSize}
                  onChange={e => setPpTestSize(e.target.value)}
                />
                <small className="form-text text-muted">Examples: 0.3 (70/30), 0.2 (80/20), 0.1 (90/10)</small>
              </div>

              {(ppTask === 'classification' || ppTask === 'regression') && (
                <div className="form-group">
                  <label>Target Column</label>
                  <select className="form-control" value={ppTarget} onChange={e => setPpTarget(e.target.value)}>
                    <option value="">-- select target --</option>
                    {(profile.columns || []).map(col => (
                      <option key={col} value={col}>{col}</option>
                    ))}
                  </select>
                </div>
              )}

              <button className="btn btn-primary" onClick={handlePreprocessPreview} disabled={preprocessLoading}>
                {preprocessLoading ? 'Running preview...' : 'Run Preprocess Preview'}
              </button>
              <button className="btn btn-outline-success ml-2" onClick={handleUseForTraining}>
                Use for Training
              </button>

              {ppResult && (
                <div className="mt-3">
                  <div>
                    <strong>Output shape:</strong> {ppResult.shape?.[0] ?? 0} x {ppResult.shape?.[1] ?? 0}
                  </div>
                  <pre style={{ maxHeight: 220, overflow: 'auto' }}>{JSON.stringify(ppResult.sample, null, 2)}</pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
