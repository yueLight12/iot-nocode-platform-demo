import React, { useState, useEffect } from 'react';
import { trainModel, tuneModel, listDatasets, previewDataset, getDatasetPreprocessPreset, deleteDatasetPreprocessPreset } from '../api';

const ALGORITHM_OPTIONS = {
  classification: [
    { value: 'random_forest', label: 'Random Forest' },
    { value: 'decision_tree', label: 'Decision Tree' },
    { value: 'knn', label: 'K-Nearest Neighbors (KNN)' },
    { value: 'svm', label: 'Support Vector Machine (SVM)' },
    { value: 'gradient_boosting', label: 'Gradient Boosting' },
  ],
  regression: [
    { value: 'random_forest_regressor', label: 'Random Forest Regressor' },
    { value: 'linear_regression', label: 'Linear Regression' },
    { value: 'ridge_regression', label: 'Ridge Regression' },
    { value: 'decision_tree_regressor', label: 'Decision Tree Regressor' },
    { value: 'svm_regressor', label: 'Support Vector Regressor (SVR)' },
  ],
  clustering: [
    { value: 'kmeans', label: 'K-Means' },
    { value: 'agglomerative', label: 'Agglomerative Clustering' },
    { value: 'dbscan', label: 'DBSCAN' },
  ],
};

const DEFAULT_PARAM_GRIDS = {
  classification: {
    random_forest: { n_estimators: [50, 100], max_depth: [null, 10] },
    decision_tree: { max_depth: [null, 10, 20], min_samples_split: [2, 5] },
    knn: { n_neighbors: [3, 5, 7], weights: ['uniform', 'distance'] },
    svm: { C: [0.1, 1.0, 10.0], kernel: ['linear', 'rbf'] },
    gradient_boosting: { n_estimators: [50, 100], learning_rate: [0.05, 0.1], max_depth: [2, 3] },
  },
  regression: {
    random_forest_regressor: { n_estimators: [50, 100], max_depth: [null, 10] },
    linear_regression: { fit_intercept: [true, false] },
    ridge_regression: { alpha: [0.1, 1.0, 10.0], fit_intercept: [true, false] },
    decision_tree_regressor: { max_depth: [null, 10, 20], min_samples_split: [2, 5] },
    svm_regressor: { C: [0.1, 1.0, 10.0], kernel: ['linear', 'rbf'] },
  },
  clustering: {
    kmeans: { n_clusters: [2, 3, 4, 5], n_init: [10] },
    agglomerative: { n_clusters: [2, 3, 4, 5], linkage: ['ward', 'average', 'complete'] },
    dbscan: { eps: [0.3, 0.5, 0.8], min_samples: [3, 5, 8] },
  },
};

function prettyJson(value) {
  return JSON.stringify(value, null, 2);
}

function parseJson(text, fallback = {}) {
  const trimmed = (text || '').trim();
  if (!trimmed) return fallback;
  return JSON.parse(trimmed);
}

export default function Train() {
  const [datasetId, setDatasetId] = useState('');
  const [modelName, setModelName] = useState('');
  const [datasets, setDatasets] = useState([]);
  const [columns, setColumns] = useState([]);
  const [selectedFeatures, setSelectedFeatures] = useState([]);
  const [task, setTask] = useState('classification');
  const [algorithm, setAlgorithm] = useState(ALGORITHM_OPTIONS.classification[0].value);
  const [target, setTarget] = useState('');
  const [testSize, setTestSize] = useState(0.3);
  const [metrics, setMetrics] = useState(null);
  const [lastModelInfo, setLastModelInfo] = useState(null);
  const [loading, setLoading] = useState(false);
  const [tuningLoading, setTuningLoading] = useState(false);
  const [tuningResult, setTuningResult] = useState(null);
  const [modelParamsText, setModelParamsText] = useState('{}');
  const [paramGridText, setParamGridText] = useState(prettyJson(DEFAULT_PARAM_GRIDS.classification.random_forest));
  const [ppStrategy, setPpStrategy] = useState('mean');
  const [ppNormalize, setPpNormalize] = useState('standard');
  const [ppSelectK, setPpSelectK] = useState('');
  const [presetLoadedAt, setPresetLoadedAt] = useState('');
  const [showPreprocess, setShowPreprocess] = useState(false);
  const [showTuning, setShowTuning] = useState(false);
  const [showParamsEditor, setShowParamsEditor] = useState(false);

  useEffect(() => {
    async function loadDatasets() {
      try {
        setDatasets(await listDatasets());
      } catch (e) {
        console.error(e);
      }
    }
    loadDatasets();
  }, []);

  useEffect(() => {
    const defaultAlgo = ALGORITHM_OPTIONS[task][0].value;
    setAlgorithm(defaultAlgo);
    setParamGridText(prettyJson(DEFAULT_PARAM_GRIDS[task][defaultAlgo] || {}));
    setModelParamsText('{}');
    setTuningResult(null);
  }, [task]);

  useEffect(() => {
    setParamGridText(prettyJson(DEFAULT_PARAM_GRIDS[task]?.[algorithm] || {}));
    setModelParamsText('{}');
    setTuningResult(null);
  }, [algorithm, task]);

  useEffect(() => {
    setColumns([]);
    setTarget('');
    setSelectedFeatures([]);
    if (!datasetId) return;

    async function loadColumnsAndPreset() {
      try {
        const preview = await previewDataset(Number(datasetId));
        if (preview.head && preview.head.length > 0) {
          const cols = Object.keys(preview.head[0]);
          setColumns(cols);
          setSelectedFeatures(cols);
        }
      } catch (e) {
        console.error('error loading columns:', e);
      }

      try {
        const res = await getDatasetPreprocessPreset(Number(datasetId));
        const preset = res?.preset;
        if (!preset) {
          setPresetLoadedAt('');
          return;
        }
        if (preset.task) setTask(preset.task);
        if (preset.target) setTarget(preset.target);
        if (preset.test_size) setTestSize(String(preset.test_size));
        if (preset.preprocess?.strategy) setPpStrategy(preset.preprocess.strategy);
        setPpNormalize(preset.preprocess?.normalize ?? 'none');
        setPpSelectK(preset.preprocess?.select_k ? String(preset.preprocess.select_k) : '');
        setPresetLoadedAt(preset.saved_at || '');
      } catch (e) {
        console.error('failed to load preset', e);
        setPresetLoadedAt('');
      }
    }
    loadColumnsAndPreset();
  }, [datasetId]);

  useEffect(() => {
    if (!target) return;
    setSelectedFeatures(prev => prev.filter(col => col !== target));
  }, [target]);

  function toggleFeature(column) {
    setSelectedFeatures(prev => (prev.includes(column) ? prev.filter(c => c !== column) : [...prev, column]));
  }

  function selectAllFeatures() {
    setSelectedFeatures(columns.filter(c => c !== target));
  }

  function clearFeatures() {
    setSelectedFeatures([]);
  }

  async function handleTune() {
    if (!datasetId) return alert('Please select a dataset');
    if ((task === 'classification' || task === 'regression') && !target) return alert('Please select a target column');
    if (selectedFeatures.length === 0) return alert('Please select at least one independent variable');

    let paramGrid;
    try {
      paramGrid = parseJson(paramGridText, {});
    } catch {
      return alert('Param grid JSON is invalid');
    }

    setTuningLoading(true);
    try {
      const res = await tuneModel({
        dataset_id: Number(datasetId),
        feature_columns: selectedFeatures,
        task,
        algorithm,
        target: task === 'clustering' ? null : (target || null),
        param_grid: paramGrid,
        preprocess: {
          strategy: ppStrategy,
          normalize: ppNormalize === 'none' ? null : ppNormalize,
          select_k: ppSelectK ? Number(ppSelectK) : null,
        },
      });
      setTuningResult(res);
      if (res.best_params) setModelParamsText(prettyJson(res.best_params));
    } catch (err) {
      alert('Tuning error: ' + (err.response?.data?.detail || err.message));
    } finally {
      setTuningLoading(false);
    }
  }

  async function handleTrain(e) {
    e.preventDefault();
    if (!datasetId) return alert('Please select a dataset');
    if ((task === 'classification' || task === 'regression') && !target) return alert('Please select a target column');
    if (selectedFeatures.length === 0) return alert('Please select at least one independent variable');

    let params;
    try {
      params = parseJson(modelParamsText, {});
    } catch {
      return alert('Model params JSON is invalid');
    }

    setLoading(true);
    try {
      const res = await trainModel({
        dataset_id: Number(datasetId),
        model_name: modelName || null,
        feature_columns: selectedFeatures,
        task,
        algorithm,
        target: target || null,
        test_size: Number(testSize),
        params,
        preprocess: {
          strategy: ppStrategy,
          normalize: ppNormalize === 'none' ? null : ppNormalize,
          select_k: ppSelectK ? Number(ppSelectK) : null,
        },
      });
      setMetrics(res.metrics || res);
      setLastModelInfo({ model_name: res.model_name, created_at: res.created_at, model_id: res.model_id });
      alert('Training completed successfully');
    } catch (err) {
      alert('Training error: ' + (err.response?.data?.detail || err.message));
    } finally {
      setLoading(false);
    }
  }

  async function handleClearPreset() {
    if (!datasetId) return alert('Select a dataset first');
    try {
      await deleteDatasetPreprocessPreset(Number(datasetId));
      setPpStrategy('mean');
      setPpNormalize('standard');
      setPpSelectK('');
      setTestSize(0.3);
      setPresetLoadedAt('');
      alert('Preset cleared for selected dataset');
    } catch (err) {
      alert('Failed to clear preset: ' + (err.response?.data?.detail || err.message));
    }
  }

  return (
    <div>
      <h2>Train Models</h2>
      <form onSubmit={handleTrain} className="mb-3">
        <div className="form-group">
          <label><strong>Dataset</strong></label>
          <select className="form-control" value={datasetId} onChange={e => setDatasetId(e.target.value)}>
            <option value="">-- select a dataset --</option>
            {datasets.map(d => <option key={d.id} value={d.id}>{d.name || d.filename}</option>)}
          </select>
        </div>

        <div className="form-group">
          <label><strong>Model Name</strong></label>
          <input className="form-control" placeholder="e.g. income_rf_v1 (optional)" value={modelName} onChange={e => setModelName(e.target.value)} />
          <small className="form-text text-muted">If empty, an automatic name with timestamp is generated.</small>
        </div>

        <div className="form-group">
          <label><strong>Task Type</strong></label>
          <select className="form-control" value={task} onChange={e => setTask(e.target.value)}>
            <option value="classification">Classification</option>
            <option value="regression">Regression</option>
            <option value="clustering">Clustering</option>
          </select>
        </div>

        {datasetId && (
          <>
            <div className="card mb-3">
              <div className="card-body">
                <h5 className="card-title">Model Setup</h5>
                <div className="form-group">
                  <label><strong>Algorithm</strong></label>
                  <select className="form-control" value={algorithm} onChange={e => setAlgorithm(e.target.value)}>
                    {ALGORITHM_OPTIONS[task].map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                  </select>
                </div>

                {(task === 'classification' || task === 'regression') && (
                  <div className="form-group">
                    <label><strong>Dependent Variable (Target)</strong></label>
                    {columns.length > 0 ? (
                      <select className="form-control" value={target} onChange={e => setTarget(e.target.value)}>
                        <option value="">-- select target column --</option>
                        {columns.map(col => <option key={col} value={col}>{col}</option>)}
                      </select>
                    ) : (
                      <div className="alert alert-info">Dataset has no previewable columns yet.</div>
                    )}
                  </div>
                )}

                <div className="card">
                  <div className="card-body">
                    <h6 className="card-title">Independent Variables (Features)</h6>
                    <div className="mb-2">
                      <button type="button" className="btn btn-sm btn-outline-primary mr-2" onClick={selectAllFeatures}>Select All</button>
                      <button type="button" className="btn btn-sm btn-outline-secondary" onClick={clearFeatures}>Clear</button>
                    </div>
                    <div style={{ maxHeight: 180, overflow: 'auto', border: '1px solid #e5e7eb', borderRadius: 8, padding: 10, background: '#fff' }}>
                      {columns.filter(c => c !== target).map(col => (
                        <div key={col} className="form-check">
                          <input
                            className="form-check-input"
                            type="checkbox"
                            id={`feature-${col}`}
                            checked={selectedFeatures.includes(col)}
                            onChange={() => toggleFeature(col)}
                          />
                          <label className="form-check-label" htmlFor={`feature-${col}`}>{col}</label>
                        </div>
                      ))}
                    </div>
                    <small className="form-text text-muted">Selected: {selectedFeatures.length}</small>
                  </div>
                </div>

                <div className="form-group mt-3 mb-0">
                  <label><strong>Test Size</strong></label>
                  <input className="form-control" type="number" min="0.1" max="0.5" step="0.1" value={testSize} onChange={e => setTestSize(e.target.value)} />
                  <small className="form-text text-muted">Examples: 0.3 (70/30), 0.2 (80/20), 0.1 (90/10)</small>
                </div>
              </div>
            </div>

            <div className="mb-3">
              <button type="button" className="btn btn-outline-secondary mr-2" onClick={() => setShowPreprocess(v => !v)}>
                {showPreprocess ? 'Hide Preprocessing' : 'Show Preprocessing'}
              </button>
              <button type="button" className="btn btn-outline-secondary mr-2" onClick={() => setShowTuning(v => !v)}>
                {showTuning ? 'Hide Hyperparameter Optimization' : 'Show Hyperparameter Optimization'}
              </button>
              <button type="button" className="btn btn-outline-secondary" onClick={() => setShowParamsEditor(v => !v)}>
                {showParamsEditor ? 'Hide Params Editor' : 'Show Params Editor'}
              </button>
            </div>

            {showPreprocess && (
              <div className="card mb-3">
                <div className="card-body">
                  <h5 className="card-title">Preprocessing for Training</h5>
                  {presetLoadedAt && <div className="alert alert-info py-2">Preset loaded ({new Date(presetLoadedAt).toLocaleString()}).</div>}
                  <div className="row">
                    <div className="col-md-4 form-group">
                      <label>Imputation</label>
                      <select className="form-control" value={ppStrategy} onChange={e => setPpStrategy(e.target.value)}>
                        <option value="mean">mean</option>
                        <option value="median">median</option>
                        <option value="most_frequent">most_frequent</option>
                      </select>
                    </div>
                    <div className="col-md-4 form-group">
                      <label>Normalization</label>
                      <select className="form-control" value={ppNormalize} onChange={e => setPpNormalize(e.target.value)}>
                        <option value="standard">standard</option>
                        <option value="minmax">minmax</option>
                        <option value="none">none</option>
                      </select>
                    </div>
                    <div className="col-md-4 form-group">
                      <label>Select K features</label>
                      <input className="form-control" type="number" min="1" placeholder="optional" value={ppSelectK} onChange={e => setPpSelectK(e.target.value)} />
                    </div>
                  </div>
                  <button type="button" className="btn btn-outline-secondary btn-sm" onClick={handleClearPreset}>Clear preset</button>
                </div>
              </div>
            )}

            {showTuning && (
              <div className="card mb-3">
                <div className="card-body">
                  <h5 className="card-title">Hyperparameter Optimization</h5>
                  <div className="form-group">
                    <label>Parameter Grid (JSON)</label>
                    <textarea className="form-control" rows={7} value={paramGridText} onChange={e => setParamGridText(e.target.value)} />
                  </div>
                  <button type="button" className="btn btn-outline-primary" onClick={handleTune} disabled={tuningLoading}>
                    {tuningLoading ? 'Optimizing...' : 'Optimize Hyperparameters'}
                  </button>
                  {tuningResult && (
                    <div className="mt-3">
                      <div><strong>Best Score:</strong> {tuningResult.best_score ?? 'N/A'}</div>
                      <div><strong>Best Params:</strong></div>
                      <pre style={{ maxHeight: 220, overflow: 'auto' }}>{prettyJson(tuningResult.best_params)}</pre>
                    </div>
                  )}
                </div>
              </div>
            )}

            {showParamsEditor && (
              <div className="card mb-3">
                <div className="card-body">
                  <h5 className="card-title">Model Hyperparameters (Editable JSON)</h5>
                  <textarea className="form-control" rows={6} value={modelParamsText} onChange={e => setModelParamsText(e.target.value)} />
                </div>
              </div>
            )}
          </>
        )}

        <button type="submit" className="btn btn-primary" disabled={loading}>{loading ? 'Training...' : 'Train'}</button>
      </form>

      {lastModelInfo && (
        <div className="alert alert-success mt-3">
          <div><strong>Saved Model:</strong> {lastModelInfo.model_name}</div>
          <div><strong>Created At:</strong> {lastModelInfo.created_at ? new Date(lastModelInfo.created_at).toLocaleString() : '-'}</div>
          <div><strong>Model ID:</strong> {lastModelInfo.model_id}</div>
        </div>
      )}

      {metrics && (
        <div className="alert alert-success mt-3">
          <h4>Training Metrics</h4>
          <pre style={{ maxHeight: 220, overflow: 'auto' }}>{prettyJson(metrics)}</pre>
        </div>
      )}
    </div>
  );
}
