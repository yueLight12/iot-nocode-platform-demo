import React, { useState, useEffect } from 'react';
import { generateCpp, sendToOrion, previewDataset, listDatasets } from '../api';

export default function IoT() {
  const [entityId, setEntityId] = useState('device-1');
  const [datasetId, setDatasetId] = useState('');
  const [datasets, setDatasets] = useState([]);
  const [attrsText, setAttrsText] = useState('{"temperature":25, "status":"ok"}');
  const [fiwareService, setFiwareService] = useState('');
  const [fiwareServicePath, setFiwareServicePath] = useState('');
  const [authToken, setAuthToken] = useState('');
  const [cpp, setCpp] = useState('');

  useEffect(() => {
    async function load() {
      try {
        const list = await listDatasets();
        setDatasets(list);
      } catch (err) {
        console.error(err);
      }
    }
    load();
  }, []);

  async function handleGenerate(e) {
    e.preventDefault();
    let attrs;
    try {
      attrs = JSON.parse(attrsText);
    } catch (err) {
      alert('Invalid JSON in attrs');
      return;
    }
    const res = await generateCpp({
      entity_id: entityId,
      attrs,
      fiware_service: fiwareService || null,
      fiware_servicepath: fiwareServicePath || null,
      auth_token: authToken || null,
    });
    setCpp(res.cpp);
  }

  async function fetchFromDataset(e) {
    e && e.preventDefault();
    if (!datasetId) {
      alert('Provide dataset id');
      return;
    }
    try {
      const p = await previewDataset(Number(datasetId));
      const head = p.head && p.head.length ? p.head[0] : null;
      if (!head) {
        alert('No sample rows available');
        return;
      }
      setAttrsText(JSON.stringify(head, null, 2));
    } catch (err) {
      alert('Error fetching dataset preview: ' + (err.response?.data?.detail || err.message));
    }
  }

  function downloadCpp() {
    const blob = new Blob([cpp], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${entityId}.cpp`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleSend() {
    let attrs;
    try {
      attrs = JSON.parse(attrsText);
    } catch (err) {
      alert('Invalid JSON in attrs');
      return;
    }
    const res = await sendToOrion({
      entity_id: entityId,
      attrs,
      fiware_service: fiwareService || null,
      fiware_servicepath: fiwareServicePath || null,
      auth_token: authToken || null,
    });
    alert(JSON.stringify(res));
  }

  return (
    <div>
      <h2>IoT / NGSI v2</h2>
      <form onSubmit={handleGenerate}>
        <div className="form-row align-items-center mb-2">
          <div className="col-auto">
            <input className="form-control" value={entityId} onChange={e => setEntityId(e.target.value)} placeholder="Entity ID" />
          </div>
          <div className="col-auto">
            <select className="form-control" value={datasetId} onChange={e => setDatasetId(e.target.value)}>
              <option value="">(optional dataset)</option>
              {datasets.map(d => <option key={d.id} value={d.id}>{d.name} ({d.id})</option>)}
            </select>
          </div>
          <div className="col-auto">
            <button type="button" className="btn btn-secondary" onClick={fetchFromDataset}>Load attrs</button>
          </div>
        </div>
        <div className="form-group">
          <textarea className="form-control" rows={6} value={attrsText} onChange={e => setAttrsText(e.target.value)} />
        </div>
        <div className="form-row mb-2">
          <div className="col">
            <input className="form-control" placeholder="Fiware-Service" value={fiwareService} onChange={e => setFiwareService(e.target.value)} />
          </div>
          <div className="col">
            <input className="form-control" placeholder="Fiware-ServicePath" value={fiwareServicePath} onChange={e => setFiwareServicePath(e.target.value)} />
          </div>
        </div>
        <div className="form-group">
          <input className="form-control" placeholder="Auth Token (optional)" value={authToken} onChange={e => setAuthToken(e.target.value)} />
        </div>
        <div>
          <button type="submit" className="btn btn-primary mr-2">Generate C++</button>
          <button type="button" className="btn btn-outline-secondary" onClick={handleSend}>Send to Orion</button>
        </div>
      </form>
      {cpp && (
        <div>
          <h3>Generated C++</h3>
          <pre style={{ maxHeight: 300, overflow: 'auto' }}>{cpp}</pre>
          <button className="btn btn-sm btn-success" onClick={downloadCpp}>Download .cpp</button>
        </div>
      )}
    </div>
  );
}
