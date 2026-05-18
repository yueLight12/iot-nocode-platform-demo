import React, { useEffect, useState } from 'react';
import {
  listDatasets,
  listModels,
  downloadDatasetFile,
  importDataset,
  downloadModelFile,
  downloadModelMetadataFile,
  importModel,
} from '../api';

export default function WorkspaceTransfer() {
  const [datasets, setDatasets] = useState([]);
  const [models, setModels] = useState([]);
  const [loading, setLoading] = useState(false);

  const [datasetImportFile, setDatasetImportFile] = useState(null);
  const [datasetImportName, setDatasetImportName] = useState('');

  const [modelImportFile, setModelImportFile] = useState(null);
  const [modelImportName, setModelImportName] = useState('');
  const [modelImportType, setModelImportType] = useState('classification');
  const [modelMetaText, setModelMetaText] = useState('');

  async function loadData() {
    try {
      const [ds, ms] = await Promise.all([listDatasets(), listModels()]);
      setDatasets(ds);
      setModels(ms);
    } catch (err) {
      alert('Load transfer data failed: ' + (err.response?.data?.detail || err.message));
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function handleImportDataset(e) {
    e.preventDefault();
    if (!datasetImportFile) return;
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append('file', datasetImportFile);
      fd.append('name', datasetImportName);
      await importDataset(fd);
      setDatasetImportFile(null);
      setDatasetImportName('');
      await loadData();
      alert('Dataset imported');
    } catch (err) {
      alert('Dataset import failed: ' + (err.response?.data?.detail || err.message));
    } finally {
      setLoading(false);
    }
  }

  async function handleImportModel(e) {
    e.preventDefault();
    if (!modelImportFile) return;
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append('file', modelImportFile);
      fd.append('name', modelImportName);
      fd.append('model_type', modelImportType);
      if ((modelMetaText || '').trim()) fd.append('metadata_json', modelMetaText);
      await importModel(fd);
      setModelImportFile(null);
      setModelImportName('');
      setModelImportType('classification');
      setModelMetaText('');
      await loadData();
      alert('Model imported');
    } catch (err) {
      alert('Model import failed: ' + (err.response?.data?.detail || err.message));
    } finally {
      setLoading(false);
    }
  }

  function onMetaFileSelected(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setModelMetaText(String(reader.result || ''));
    reader.readAsText(file);
  }

  return (
    <div>
      <h2>Workspace Transfer</h2>
      <p className="text-muted">Move datasets and models between local and cloud instances.</p>

      <div className="card mb-3">
        <div className="card-body">
          <h5 className="card-title">Export Datasets</h5>
          <table className="table table-sm mb-0">
            <thead><tr><th>Name</th><th>Filename</th><th>Action</th></tr></thead>
            <tbody>
              {datasets.map(d => (
                <tr key={d.id}>
                  <td>{d.name || '-'}</td>
                  <td>{d.filename || '-'}</td>
                  <td>
                    <button className="btn btn-sm btn-outline-success" onClick={() => downloadDatasetFile(d.id)}>
                      Export
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card mb-3">
        <div className="card-body">
          <h5 className="card-title">Import Dataset</h5>
          <form onSubmit={handleImportDataset}>
            <div className="form-row">
              <div className="col-md-4 form-group">
                <label>Name (optional)</label>
                <input className="form-control" value={datasetImportName} onChange={e => setDatasetImportName(e.target.value)} />
              </div>
              <div className="col-md-6 form-group">
                <label>Dataset file</label>
                <input className="form-control-file" type="file" onChange={e => setDatasetImportFile(e.target.files[0])} />
              </div>
              <div className="col-md-2 form-group d-flex align-items-end">
                <button className="btn btn-outline-primary btn-block" disabled={loading || !datasetImportFile}>Import</button>
              </div>
            </div>
          </form>
        </div>
      </div>

      <div className="card mb-3">
        <div className="card-body">
          <h5 className="card-title">Export Models</h5>
          <table className="table table-sm mb-0">
            <thead><tr><th>Name</th><th>Type</th><th>Action</th></tr></thead>
            <tbody>
              {models.map(m => (
                <tr key={m.id}>
                  <td>{m.name || '-'}</td>
                  <td>{m.model_type || '-'}</td>
                  <td>
                    <button className="btn btn-sm btn-outline-success mr-2" onClick={() => downloadModelFile(m.id)}>
                      Export
                    </button>
                    <button className="btn btn-sm btn-outline-secondary" onClick={() => downloadModelMetadataFile(m.id)}>
                      Export Meta
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div className="card-body">
          <h5 className="card-title">Import Model</h5>
          <form onSubmit={handleImportModel}>
            <div className="form-row">
              <div className="col-md-4 form-group">
                <label>Name (optional)</label>
                <input className="form-control" value={modelImportName} onChange={e => setModelImportName(e.target.value)} />
              </div>
              <div className="col-md-3 form-group">
                <label>Type</label>
                <select className="form-control" value={modelImportType} onChange={e => setModelImportType(e.target.value)}>
                  <option value="classification">classification</option>
                  <option value="regression">regression</option>
                  <option value="clustering">clustering</option>
                </select>
              </div>
              <div className="col-md-5 form-group">
                <label>Model file (.joblib)</label>
                <input className="form-control-file" type="file" onChange={e => setModelImportFile(e.target.files[0])} />
              </div>
            </div>
            <div className="form-group">
              <label>Metadata JSON (optional)</label>
              <textarea className="form-control" rows={5} value={modelMetaText} onChange={e => setModelMetaText(e.target.value)} />
            </div>
            <div className="form-group">
              <label>Load metadata from file (optional)</label>
              <input className="form-control-file" type="file" accept=".json,application/json" onChange={e => onMetaFileSelected(e.target.files[0])} />
            </div>
            <button className="btn btn-outline-primary" disabled={loading || !modelImportFile}>Import Model</button>
          </form>
        </div>
      </div>
    </div>
  );
}
