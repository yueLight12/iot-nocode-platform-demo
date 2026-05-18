import axios from 'axios';

const api = axios.create({
  baseURL: process.env.NODE_ENV === 'development' ? '' : (process.env.REACT_APP_API_URL || ''),
});

api.interceptors.request.use(cfg => {
  const token = localStorage.getItem('token');
  if (token) cfg.headers.Authorization = `Bearer ${token}`;
  return cfg;
});

export async function register(email, password) {
  const r = await api.post('/auth/register', { email, password });
  return r.data;
}

export async function login(email, password) {
  const r = await api.post('/auth/login', { email, password });
  return r.data;
}

export async function me() {
  const r = await api.get('/auth/me');
  return r.data;
}

export async function uploadDataset(formData) {
  const r = await api.post('/datasets/upload', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
  return r.data;
}

export async function importDataset(formData) {
  const r = await api.post('/datasets/import', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
  return r.data;
}

export async function downloadDatasetFile(datasetId) {
  const r = await api.get(`/datasets/${datasetId}/download`, { responseType: 'blob' });
  const blob = new Blob([r.data], { type: r.headers['content-type'] || 'application/octet-stream' });
  const cd = r.headers['content-disposition'] || '';
  const nameMatch = cd.match(/filename="?([^"]+)"?/i);
  const filename = nameMatch?.[1] || `dataset_${datasetId}`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function listDatasets() {
  const r = await api.get('/datasets/');
  return r.data;
}

export async function listPublicDatasets() {
  const r = await api.get('/datasets/public');
  return r.data;
}

export async function setDatasetVisibility(datasetId, isPublic) {
  const r = await api.patch(`/datasets/${datasetId}/visibility`, { public: isPublic });
  return r.data;
}

export async function copyDataset(datasetId, newName = null) {
  const r = await api.post(`/datasets/${datasetId}/copy`, { new_name: newName });
  return r.data;
}

export async function renameDataset(datasetId, name) {
  const r = await api.patch(`/datasets/${datasetId}/rename`, { name });
  return r.data;
}

export async function deleteDataset(datasetId) {
  const r = await api.delete(`/datasets/${datasetId}`);
  return r.data;
}

export async function previewDataset(id) {
  const r = await api.get(`/datasets/${id}/preview`);
  return r.data;
}

export async function getDatasetProfile(id) {
  const r = await api.get(`/datasets/${id}/profile`);
  return r.data;
}

export async function getDatasetPreprocessPreset(id) {
  const r = await api.get(`/datasets/${id}/preprocess-preset`);
  return r.data;
}

export async function saveDatasetPreprocessPreset(id, payload) {
  const r = await api.put(`/datasets/${id}/preprocess-preset`, payload);
  return r.data;
}

export async function deleteDatasetPreprocessPreset(id) {
  const r = await api.delete(`/datasets/${id}/preprocess-preset`);
  return r.data;
}

export async function previewPreprocess(payload) {
  const r = await api.post('/preprocess/preview', payload);
  return r.data;
}

export async function applyPreprocess(payload) {
  const r = await api.post('/preprocess/apply', payload);
  return r.data;
}

export async function trainModel(payload) {
  const r = await api.post('/models/train', payload);
  return r.data;
}

export async function tuneModel(payload) {
  const r = await api.post('/models/tune', payload);
  return r.data;
}

export async function listModels() {
  const r = await api.get('/models/');
  return r.data;
}

export async function listPublicModels() {
  const r = await api.get('/models/public');
  return r.data;
}

export async function setModelVisibility(modelId, isPublic) {
  const r = await api.patch(`/models/${modelId}/visibility`, { public: isPublic });
  return r.data;
}

export async function copyModel(modelId, newName = null) {
  const r = await api.post(`/models/${modelId}/copy`, { new_name: newName });
  return r.data;
}

export async function renameModel(modelId, name) {
  const r = await api.patch(`/models/${modelId}/rename`, { name });
  return r.data;
}

export async function deleteModel(modelId) {
  const r = await api.delete(`/models/${modelId}`);
  return r.data;
}

export async function importModel(formData) {
  const r = await api.post('/models/import', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
  return r.data;
}

export async function downloadModelFile(modelId) {
  const r = await api.get(`/models/${modelId}/download`, { responseType: 'blob' });
  const blob = new Blob([r.data], { type: r.headers['content-type'] || 'application/octet-stream' });
  const cd = r.headers['content-disposition'] || '';
  const nameMatch = cd.match(/filename="?([^"]+)"?/i);
  const filename = nameMatch?.[1] || `model_${modelId}.joblib`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function downloadModelMetadataFile(modelId) {
  const r = await api.get(`/models/${modelId}/export-metadata`);
  const content = JSON.stringify(r.data?.metadata ?? null, null, 2);
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `model_${modelId}.meta.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function runModel(modelId, payload) {
  const r = await api.post(`/models/${modelId}/run`, payload);
  return r.data;
}

export async function deployModelArduino(modelId, payload) {
  const r = await api.post(`/models/${modelId}/deploy/arduino`, payload);
  return r.data;
}

export async function generateCpp(payload) {
  const r = await api.post('/iot/generate', payload);
  return r.data;
}

export async function getIoTConfig() {
  const r = await api.get('/iot/config');
  return r.data;
}

export async function updateIoTConfig(payload) {
  const r = await api.put('/iot/config', payload);
  return r.data;
}

export async function sendToOrion(payload) {
  const r = await api.post('/iot/send', payload);
  return r.data;
}

export async function ingestIoTEvent(payload) {
  const r = await api.post('/iot/ingest', payload);
  return r.data;
}

export async function listIoTStreamEntities() {
  const r = await api.get('/iot/stream/entities');
  return r.data;
}

export async function getIoTStreamEvents(entityId, limit = 100) {
  const r = await api.get(`/iot/stream/${encodeURIComponent(entityId)}?limit=${limit}`);
  return r.data;
}

export async function createDatasetFromIoTStream(entityId, payload) {
  const r = await api.post(`/iot/stream/${encodeURIComponent(entityId)}/dataset`, payload);
  return r.data;
}

export async function getAutoTrainConfig(entityId) {
  const r = await api.get(`/iot/autotrain/${encodeURIComponent(entityId)}`);
  return r.data;
}

export async function upsertAutoTrainConfig(entityId, payload) {
  const r = await api.put(`/iot/autotrain/${encodeURIComponent(entityId)}`, payload);
  return r.data;
}

export async function runAutoTrainNow(entityId) {
  const r = await api.post(`/iot/autotrain/${encodeURIComponent(entityId)}/run`);
  return r.data;
}

export async function listIoTSubscriptions() {
  const r = await api.get('/iot/subscriptions');
  return r.data;
}

export async function createIoTSubscription(payload) {
  const r = await api.post('/iot/subscriptions', payload);
  return r.data;
}

export async function deleteIoTSubscription(subscriptionId) {
  const r = await api.delete(`/iot/subscriptions/${encodeURIComponent(subscriptionId)}`);
  return r.data;
}

export default api;
