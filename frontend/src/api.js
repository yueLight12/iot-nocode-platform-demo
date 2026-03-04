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

export async function uploadDataset(formData) {
  const r = await api.post('/datasets/upload', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
  return r.data;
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

export async function previewDataset(id) {
  const r = await api.get(`/datasets/${id}/preview`);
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

export async function generateCpp(payload) {
  const r = await api.post('/iot/generate', payload);
  return r.data;
}

export async function sendToOrion(payload) {
  const r = await api.post('/iot/send', payload);
  return r.data;
}

export default api;
