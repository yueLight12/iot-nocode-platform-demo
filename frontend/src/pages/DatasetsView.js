import React, { useState, useEffect } from 'react';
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
  importDataset,
  downloadDatasetFile,
  listDatasets,
  listPublicDatasets,
  deleteDataset,
  previewDataset,
  getDatasetProfile,
  setDatasetVisibility,
  copyDataset,
  renameDataset,
} from '../api';

export default function DatasetsView() {
  const [name, setName] = useState('');
  const [file, setFile] = useState(null);
  const [importFile, setImportFile] = useState(null);
  const [importName, setImportName] = useState('');
  const [items, setItems] = useState([]);
  const [publicItems, setPublicItems] = useState([]);
  const [preview, setPreview] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [view, setView] = useState('mine');
  const [mySearch, setMySearch] = useState('');
  const [publicSearch, setPublicSearch] = useState('');
  const [selectedNumeric, setSelectedNumeric] = useState('');
  const [selectedCategorical, setSelectedCategorical] = useState('');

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
    if (numeric.length > 0 && !numeric.includes(selectedNumeric)) setSelectedNumeric(numeric[0]);
    if (categorical.length > 0 && !categorical.includes(selectedCategorical)) setSelectedCategorical(categorical[0]);
  }, [profile, selectedNumeric, selectedCategorical]);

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

  async function handleImport(e) {
    e.preventDefault();
    if (!importFile) return;
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append('file', importFile);
      fd.append('name', importName);
      await importDataset(fd);
      setImportFile(null);
      setImportName('');
      await fetchLists();
      setView('mine');
      alert('Dataset imported');
    } catch (err) {
      alert('Import error: ' + (err.response?.data?.detail || err.message));
    } finally {
      setLoading(false);
    }
  }

  async function handleInspect(id) {
    setProfileLoading(true);
    try {
      const [p, prof] = await Promise.all([previewDataset(id), getDatasetProfile(id)]);
      setPreview(p);
      setProfile(prof);
    } catch (err) {
      alert('Inspect error: ' + (err.response?.data?.detail || err.message));
    } finally {
      setProfileLoading(false);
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

  async function handleDeleteDataset(id) {
    const ok = window.confirm('Delete this dataset permanently?');
    if (!ok) return;
    try {
      await deleteDataset(id);
      if (preview && profile) {
        setPreview(null);
        setProfile(null);
      }
      await fetchLists();
    } catch (err) {
      alert('Delete failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  async function handleRenameDataset(item) {
    const nextName = window.prompt('New dataset name:', item.name || '');
    if (nextName === null) return;
    const trimmed = nextName.trim();
    if (!trimmed) return alert('Dataset name cannot be empty');
    try {
      await renameDataset(item.id, trimmed);
      await fetchLists();
    } catch (err) {
      alert('Rename failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  async function handleDownloadDataset(id) {
    try {
      await downloadDatasetFile(id);
    } catch (err) {
      alert('Download failed: ' + (err.response?.data?.detail || err.message));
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
  }));

  const categoricalData = selectedCategorical
    ? (profile?.categorical_summary?.[selectedCategorical] || []).map(item => ({ value: item.value, count: item.count }))
    : [];
  const previewColumns = preview?.head?.length ? Object.keys(preview.head[0]) : [];

  return (
    <div className="datasets-dashboard">
      <div className="datasets-dashboard-header">
        <h2>Dataset Observatory</h2>
        <p>Upload, inspect and monitor datasets with a panel-based view.</p>
      </div>

      <div className="dash-panel mb-3">
        <div className="dash-panel-title">Upload Dataset</div>
        <form onSubmit={handleUpload}>
          <div className="form-row">
            <div className="col-md-5 mb-2">
              <input className="form-control" placeholder="Dataset name" value={name} onChange={e => setName(e.target.value)} />
            </div>
            <div className="col-md-5 mb-2">
              <input className="form-control-file" type="file" onChange={e => setFile(e.target.files[0])} />
            </div>
            <div className="col-md-2 mb-2">
              <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
                {loading ? 'Uploading...' : 'Upload'}
              </button>
            </div>
          </div>
        </form>
        <hr />
        <div className="dash-panel-title mb-2">Import Dataset (from another instance)</div>
        <form onSubmit={handleImport}>
          <div className="form-row">
            <div className="col-md-5 mb-2">
              <input className="form-control" placeholder="Imported dataset name (optional)" value={importName} onChange={e => setImportName(e.target.value)} />
            </div>
            <div className="col-md-5 mb-2">
              <input className="form-control-file" type="file" onChange={e => setImportFile(e.target.files[0])} />
            </div>
            <div className="col-md-2 mb-2">
              <button type="submit" className="btn btn-outline-primary btn-block" disabled={loading || !importFile}>
                Import
              </button>
            </div>
          </div>
        </form>
      </div>

      <div className="dash-toolbar mb-3">
        <div className="btn-group" role="group" aria-label="Dataset views">
          <button type="button" className={`btn ${view === 'mine' ? 'btn-primary' : 'btn-outline-primary'}`} onClick={() => setView('mine')}>My Datasets</button>
          <button type="button" className={`btn ${view === 'public' ? 'btn-primary' : 'btn-outline-primary'}`} onClick={() => setView('public')}>Public Datasets</button>
        </div>
        {view === 'mine' ? (
          <input className="form-control dashboard-search" placeholder="Search by name or filename" value={mySearch} onChange={e => setMySearch(e.target.value)} />
        ) : (
          <input className="form-control dashboard-search" placeholder="Search by name or owner" value={publicSearch} onChange={e => setPublicSearch(e.target.value)} />
        )}
      </div>

      {view === 'mine' && (
        <div className="dash-panel mb-3">
          <div className="dash-panel-title">Your Datasets</div>
          <div className="table-responsive">
            <table className="table table-sm dashboard-table mb-0">
              <thead><tr><th>Name</th><th>Filename</th><th>Public</th><th>Actions</th></tr></thead>
              <tbody>
                {filteredMine.map(it => (
                  <tr key={it.id}>
                    <td>{it.name}</td>
                    <td>{it.filename}</td>
                    <td>{it.public ? 'Yes' : 'No'}</td>
                    <td>
                      <button className="btn btn-sm btn-outline-secondary mr-2" onClick={() => handleInspect(it.id)}>Inspect</button>
                      <button className="btn btn-sm btn-outline-primary" onClick={() => handleToggleVisibility(it.id, !it.public)}>
                        {it.public ? 'Make Private' : 'Make Public'}
                      </button>
                      <button className="btn btn-sm btn-outline-dark ml-2" onClick={() => handleRenameDataset(it)}>
                        Rename
                      </button>
                      <button className="btn btn-sm btn-outline-success ml-2" onClick={() => handleDownloadDataset(it.id)}>
                        Export
                      </button>
                      <button className="btn btn-sm btn-outline-danger ml-2" onClick={() => handleDeleteDataset(it.id)}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {view === 'public' && (
        <div className="dash-panel mb-3">
          <div className="dash-panel-title">Public Datasets</div>
          <div className="table-responsive">
            <table className="table table-sm dashboard-table mb-0">
              <thead><tr><th>Name</th><th>Owner ID</th><th>Action</th></tr></thead>
              <tbody>
                {filteredPublic.map(it => (
                  <tr key={it.id}>
                    <td>{it.name}</td>
                    <td>{it.owner_id}</td>
                    <td><button className="btn btn-sm btn-outline-success" onClick={() => handleCopyDataset(it.id)}>Copy to My Workspace</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {profileLoading && <div className="alert alert-info">Loading dataset profile...</div>}

      {preview && (
        <div className="row">
          <div className="col-md-4 mb-3">
            <div className="dash-panel h-100">
              <div className="dash-panel-title">Quick Stats</div>
              <div className="stats-grid">
                <div className="stat-box">
                  <div className="stat-label">Rows</div>
                  <div className="stat-value">{preview.shape?.[0] ?? '-'}</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Columns</div>
                  <div className="stat-value">{preview.shape?.[1] ?? '-'}</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Numeric</div>
                  <div className="stat-value">{profile?.numeric_columns?.length ?? 0}</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Categorical</div>
                  <div className="stat-value">{profile?.categorical_columns?.length ?? 0}</div>
                </div>
              </div>
            </div>
          </div>

          <div className="col-md-8 mb-3">
            <div className="dash-panel h-100">
              <div className="dash-panel-title">Table Preview (head)</div>
              <div className="sheet-preview-wrap">
                <table className="table table-sm sheet-preview-table mb-0">
                  <thead>
                    <tr>
                      <th>#</th>
                      {previewColumns.map(col => <th key={col}>{col}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {(preview.head || []).map((row, rowIdx) => (
                      <tr key={rowIdx}>
                        <td className="sheet-row-index">{rowIdx + 1}</td>
                        {previewColumns.map(col => (
                          <td key={`${rowIdx}-${col}`} title={row[col] == null ? '' : String(row[col])}>
                            {row[col] == null ? '' : String(row[col])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {profile && (
        <div className="row">
          <div className="col-lg-6 mb-3">
            <div className="dash-panel">
              <div className="dash-panel-title">Missing Values</div>
              <div className="dashboard-chart-wrap">
                <ResponsiveContainer>
                  <BarChart data={missingChartData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="column" hide />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="missing" fill="#ff9830" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="col-lg-6 mb-3">
            <div className="dash-panel">
              <div className="dash-panel-title">Top Correlations</div>
              <div className="dashboard-chart-wrap">
                <ResponsiveContainer>
                  <BarChart data={correlationData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="pair" hide />
                    <YAxis domain={[-1, 1]} />
                    <Tooltip />
                    <Bar dataKey="corr" fill="#47b881" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="col-lg-6 mb-3">
            <div className="dash-panel">
              <div className="dash-panel-title">Numeric Distribution</div>
              <div className="form-group">
                <select className="form-control" value={selectedNumeric} onChange={e => setSelectedNumeric(e.target.value)}>
                  {(profile.numeric_columns || []).map(col => <option key={col} value={col}>{col}</option>)}
                </select>
              </div>
              <div className="dashboard-chart-wrap">
                <ResponsiveContainer>
                  <LineChart data={histogramData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="range" hide />
                    <YAxis />
                    <Tooltip />
                    <Line type="monotone" dataKey="count" stroke="#4f8cff" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="col-lg-6 mb-3">
            <div className="dash-panel">
              <div className="dash-panel-title">Categorical Distribution</div>
              <div className="form-group">
                <select className="form-control" value={selectedCategorical} onChange={e => setSelectedCategorical(e.target.value)}>
                  {(profile.categorical_columns || []).map(col => <option key={col} value={col}>{col}</option>)}
                </select>
              </div>
              <div className="dashboard-chart-wrap">
                <ResponsiveContainer>
                  <BarChart data={categoricalData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="value" hide />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="count" fill="#7b6cff" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
