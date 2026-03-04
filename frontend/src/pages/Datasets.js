import React, { useState, useEffect } from 'react';
import {
  uploadDataset,
  listDatasets,
  listPublicDatasets,
  previewDataset,
  setDatasetVisibility,
  copyDataset,
} from '../api';

export default function Datasets() {
  const [name, setName] = useState('');
  const [file, setFile] = useState(null);
  const [items, setItems] = useState([]);
  const [publicItems, setPublicItems] = useState([]);
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState('mine');
  const [mySearch, setMySearch] = useState('');
  const [publicSearch, setPublicSearch] = useState('');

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

  async function handlePreview(id) {
    try {
      const p = await previewDataset(id);
      setPreview(p);
    } catch (err) {
      alert('Preview error: ' + (err.response?.data?.detail || err.message));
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
                    <button className="btn btn-sm btn-outline-secondary mr-2" onClick={() => handlePreview(it.id)}>Preview</button>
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

      {preview && (
        <div>
          <h4>Preview (head)</h4>
          <pre style={{ maxHeight: 200, overflow: 'auto' }}>{JSON.stringify(preview.head, null, 2)}</pre>
          <div>Shape: {preview.shape[0]} x {preview.shape[1]}</div>
        </div>
      )}
    </div>
  );
}
