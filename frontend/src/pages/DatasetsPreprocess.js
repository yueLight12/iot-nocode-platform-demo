import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  listDatasets,
  previewDataset,
  getDatasetProfile,
  getDatasetPreprocessPreset,
  previewPreprocess,
  applyPreprocess,
  saveDatasetPreprocessPreset,
} from '../api';

export default function DatasetsPreprocess() {
  const navigate = useNavigate();
  const [datasets, setDatasets] = useState([]);
  const [datasetId, setDatasetId] = useState('');
  const [preview, setPreview] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loadingInspect, setLoadingInspect] = useState(false);
  const [preprocessLoading, setPreprocessLoading] = useState(false);

  const [ppStrategy, setPpStrategy] = useState('mean');
  const [ppNormalize, setPpNormalize] = useState('standard');
  const [ppSelectK, setPpSelectK] = useState('');
  const [ppTask, setPpTask] = useState('classification');
  const [ppTarget, setPpTarget] = useState('');
  const [ppTestSize, setPpTestSize] = useState('0.3');
  const [ppResult, setPpResult] = useState(null);
  const [ppPresetSavedAt, setPpPresetSavedAt] = useState('');
  const [applyLoading, setApplyLoading] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const mine = await listDatasets();
        setDatasets(mine);
      } catch (err) {
        alert('Failed to load datasets: ' + (err.response?.data?.detail || err.message));
      }
    }
    load();
  }, []);

  async function handleInspect() {
    if (!datasetId) {
      alert('Select a dataset first');
      return;
    }
    setLoadingInspect(true);
    try {
      const id = Number(datasetId);
      const [p, prof, presetRes] = await Promise.all([
        previewDataset(id),
        getDatasetProfile(id),
        getDatasetPreprocessPreset(id),
      ]);
      setPreview(p);
      setProfile(prof);
      setPpResult(null);

      const preset = presetRes?.preset;
      if (preset) {
        if (preset.task) setPpTask(preset.task);
        if (preset.target) setPpTarget(preset.target);
        if (preset.test_size) setPpTestSize(String(preset.test_size));
        if (preset.preprocess?.strategy) setPpStrategy(preset.preprocess.strategy);
        setPpNormalize(preset.preprocess?.normalize ?? 'none');
        setPpSelectK(preset.preprocess?.select_k ? String(preset.preprocess.select_k) : '');
        setPpPresetSavedAt(preset.saved_at || '');
      } else {
        setPpPresetSavedAt('');
      }
    } catch (err) {
      alert('Inspect error: ' + (err.response?.data?.detail || err.message));
    } finally {
      setLoadingInspect(false);
    }
  }

  async function handlePreprocessPreview() {
    if (!datasetId) {
      alert('Select a dataset first');
      return;
    }
    if ((ppTask === 'classification' || ppTask === 'regression') && !ppTarget) {
      alert('Please select a target column for supervised tasks');
      return;
    }

    setPreprocessLoading(true);
    try {
      const res = await previewPreprocess({
        dataset_id: Number(datasetId),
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
    if (!datasetId) {
      alert('Select a dataset first');
      return;
    }
    if ((ppTask === 'classification' || ppTask === 'regression') && !ppTarget) {
      alert('Select target for supervised tasks before saving');
      return;
    }

    try {
      const saveRes = await saveDatasetPreprocessPreset(Number(datasetId), {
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

  async function handleApplyPreprocess() {
    if (!datasetId) {
      alert('Select a dataset first');
      return;
    }
    if ((ppTask === 'classification' || ppTask === 'regression') && !ppTarget) {
      alert('Select target for supervised tasks before applying');
      return;
    }
    const suggested = datasets.find(d => String(d.id) === String(datasetId))?.name || 'dataset';
    const newName = window.prompt('Name for preprocessed dataset:', `${suggested}_preprocessed`);
    if (!newName) return;

    setApplyLoading(true);
    try {
      const res = await applyPreprocess({
        dataset_id: Number(datasetId),
        strategy: ppStrategy,
        normalize: ppNormalize === 'none' ? null : ppNormalize,
        select_k: ppSelectK ? Number(ppSelectK) : null,
        task: ppTask,
        target: ppTask === 'clustering' ? null : (ppTarget || null),
        new_name: newName,
      });
      const mine = await listDatasets();
      setDatasets(mine);
      alert(`Preprocessed dataset created: ${res.name}`);
    } catch (err) {
      alert('Failed to create preprocessed dataset: ' + (err.response?.data?.detail || err.message));
    } finally {
      setApplyLoading(false);
    }
  }

  const cols = profile?.columns || [];

  return (
    <div>
      <h2>Preprocess Datasets</h2>
      <div className="card mb-3">
        <div className="card-body">
          <div className="form-group">
            <label><strong>Dataset</strong></label>
            <select className="form-control" value={datasetId} onChange={e => setDatasetId(e.target.value)}>
              <option value="">-- select dataset --</option>
              {datasets.map(d => <option key={d.id} value={d.id}>{d.name || d.filename}</option>)}
            </select>
          </div>
          <button className="btn btn-outline-primary" onClick={handleInspect} disabled={loadingInspect}>
            {loadingInspect ? 'Loading...' : 'Load Dataset Context'}
          </button>
        </div>
      </div>

      {preview && (
        <div className="mb-3">
          <h5>Dataset Head</h5>
          <pre style={{ maxHeight: 220, overflow: 'auto' }}>{JSON.stringify(preview.head, null, 2)}</pre>
          <div>Shape: {preview.shape[0]} x {preview.shape[1]}</div>
        </div>
      )}

      {profile && (
        <div className="card mb-4">
          <div className="card-body">
            <h5 className="card-title">Preprocessing Configuration</h5>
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
                <input className="form-control" type="number" min="1" placeholder="optional" value={ppSelectK} onChange={e => setPpSelectK(e.target.value)} />
              </div>
            </div>

            <div className="form-group">
              <label>Train/Test Split (test size)</label>
              <input className="form-control" type="number" min="0.1" max="0.5" step="0.1" value={ppTestSize} onChange={e => setPpTestSize(e.target.value)} />
            </div>

            {(ppTask === 'classification' || ppTask === 'regression') && (
              <div className="form-group">
                <label>Target Column</label>
                <select className="form-control" value={ppTarget} onChange={e => setPpTarget(e.target.value)}>
                  <option value="">-- select target --</option>
                  {cols.map(col => <option key={col} value={col}>{col}</option>)}
                </select>
              </div>
            )}

            <button className="btn btn-primary" onClick={handlePreprocessPreview} disabled={preprocessLoading}>
              {preprocessLoading ? 'Running preview...' : 'Run Preprocess Preview'}
            </button>
            <button className="btn btn-outline-success ml-2" onClick={handleUseForTraining}>Use for Training</button>
            <button className="btn btn-outline-primary ml-2" onClick={handleApplyPreprocess} disabled={applyLoading}>
              {applyLoading ? 'Creating...' : 'Create Preprocessed Dataset'}
            </button>

            {ppResult && (
              <div className="mt-3">
                <div><strong>Output shape:</strong> {ppResult.shape?.[0] ?? 0} x {ppResult.shape?.[1] ?? 0}</div>
                <pre style={{ maxHeight: 220, overflow: 'auto' }}>{JSON.stringify(ppResult.sample, null, 2)}</pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
