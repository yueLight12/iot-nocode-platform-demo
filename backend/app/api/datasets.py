from fastapi import APIRouter, Depends, UploadFile, File, Form, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session
from app.db import get_db
from app.db_models import Dataset, User
from app.api.auth import get_current_user
from app.ml.preprocessing import analyze
from app.core.config import settings
from app.utils.json_safe import to_json_safe
import os
import shutil
import json
import aiofiles
import pandas as pd

router = APIRouter(redirect_slashes=False)
STORAGE = os.path.join(os.path.dirname(__file__), '..', '..', 'storage')
os.makedirs(STORAGE, exist_ok=True)


class VisibilityIn(BaseModel):
    public: bool


class CopyDatasetIn(BaseModel):
    new_name: str | None = None


class RenameDatasetIn(BaseModel):
    name: str


class PreprocessPresetIn(BaseModel):
    task: str
    target: str | None = None
    test_size: float = 0.3
    preprocess: dict


def _get_owned_dataset(db: Session, dataset_id: int, owner_id: int) -> Dataset | None:
    return db.query(Dataset).filter(Dataset.id == dataset_id, Dataset.owner_id == owner_id).first()


def _load_dataset_dataframe(filename: str) -> pd.DataFrame:
    path = os.path.join(STORAGE, filename)
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail='file missing')

    try:
        return pd.read_csv(path)
    except Exception:
        return pd.read_excel(path)


def _load_metadata(ds: Dataset) -> dict:
    if not ds.metadata_json:
        return {}
    try:
        meta = json.loads(ds.metadata_json)
        return meta if isinstance(meta, dict) else {}
    except Exception:
        return {}


def _save_metadata(ds: Dataset, meta: dict):
    ds.metadata_json = json.dumps(meta)


@router.post('/upload')
async def upload_dataset(
    name: str = Form(''),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    safe_name = (name or '').strip() or file.filename
    filename = f"{current_user.id}_{int(pd.Timestamp.now().timestamp())}_{file.filename}"
    dest = os.path.join(STORAGE, filename)
    max_bytes = settings.MAX_UPLOAD_MB * 1024 * 1024
    chunk_size = 1024 * 1024
    total_bytes = 0
    async with aiofiles.open(dest, 'wb') as out_file:
        while True:
            chunk = await file.read(chunk_size)
            if not chunk:
                break
            total_bytes += len(chunk)
            if total_bytes > max_bytes:
                await out_file.close()
                if os.path.exists(dest):
                    os.remove(dest)
                raise HTTPException(status_code=413, detail=f'File too large. Max size is {settings.MAX_UPLOAD_MB} MB')
            await out_file.write(chunk)

    dataset = Dataset(owner_id=current_user.id, name=safe_name, filename=filename)
    db.add(dataset)
    db.commit()
    db.refresh(dataset)
    return {'id': dataset.id, 'name': dataset.name}


@router.post('/import')
async def import_dataset(
    name: str = Form(''),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await upload_dataset(name=name, file=file, db=db, current_user=current_user)


@router.get('/')
def list_datasets(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    items = db.query(Dataset).filter(Dataset.owner_id == current_user.id).all()
    return [{'id': i.id, 'name': i.name or i.filename, 'filename': i.filename, 'public': i.public} for i in items]


@router.get('/public')
def list_public_datasets(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    items = db.query(Dataset).filter(Dataset.public.is_(True)).all()
    return [{'id': i.id, 'name': i.name or i.filename, 'owner_id': i.owner_id, 'public': i.public} for i in items]


@router.patch('/{dataset_id}/visibility')
def set_dataset_visibility(
    dataset_id: int,
    payload: VisibilityIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ds = _get_owned_dataset(db, dataset_id, current_user.id)
    if not ds:
        raise HTTPException(status_code=404, detail='Dataset not found')

    ds.public = payload.public
    db.commit()
    db.refresh(ds)
    return {'id': ds.id, 'public': ds.public}


@router.post('/{dataset_id}/copy')
def copy_dataset(
    dataset_id: int,
    payload: CopyDatasetIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    source = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not source:
        raise HTTPException(status_code=404, detail='Dataset not found')
    if source.owner_id != current_user.id and not source.public:
        raise HTTPException(status_code=403, detail='You can only copy your own or public datasets')

    source_path = os.path.join(STORAGE, source.filename)
    if not os.path.exists(source_path):
        raise HTTPException(status_code=404, detail='source dataset file missing')

    copied_filename = f"{current_user.id}_{int(pd.Timestamp.now().timestamp())}_copy_{source.filename}"
    copied_path = os.path.join(STORAGE, copied_filename)
    shutil.copy2(source_path, copied_path)

    cloned = Dataset(
        owner_id=current_user.id,
        name=payload.new_name or f"{(source.name or source.filename)}_copy",
        filename=copied_filename,
        public=False,
        metadata_json=source.metadata_json,
    )
    db.add(cloned)
    db.commit()
    db.refresh(cloned)
    return {'id': cloned.id, 'name': cloned.name, 'source_dataset_id': source.id}


@router.patch('/{dataset_id}/rename')
def rename_dataset(
    dataset_id: int,
    payload: RenameDatasetIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ds = _get_owned_dataset(db, dataset_id, current_user.id)
    if not ds:
        raise HTTPException(status_code=404, detail='Dataset not found')

    new_name = (payload.name or '').strip()
    if not new_name:
        raise HTTPException(status_code=400, detail='dataset name cannot be empty')

    ds.name = new_name
    db.commit()
    db.refresh(ds)
    return {'id': ds.id, 'name': ds.name}


@router.get('/{dataset_id}/preprocess-preset')
def get_preprocess_preset(dataset_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    ds = _get_owned_dataset(db, dataset_id, current_user.id)
    if not ds:
        raise HTTPException(status_code=404, detail='Dataset not found')
    meta = _load_metadata(ds)
    return {'preset': meta.get('preprocess_preset')}


@router.put('/{dataset_id}/preprocess-preset')
def save_preprocess_preset(
    dataset_id: int,
    payload: PreprocessPresetIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ds = _get_owned_dataset(db, dataset_id, current_user.id)
    if not ds:
        raise HTTPException(status_code=404, detail='Dataset not found')
    meta = _load_metadata(ds)
    meta['preprocess_preset'] = {
        'dataset_id': dataset_id,
        'task': payload.task,
        'target': payload.target,
        'test_size': payload.test_size,
        'preprocess': payload.preprocess,
        'saved_at': pd.Timestamp.now().isoformat(),
    }
    _save_metadata(ds, meta)
    db.commit()
    return {'ok': True, 'preset': meta['preprocess_preset']}


@router.delete('/{dataset_id}/preprocess-preset')
def delete_preprocess_preset(dataset_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    ds = _get_owned_dataset(db, dataset_id, current_user.id)
    if not ds:
        raise HTTPException(status_code=404, detail='Dataset not found')
    meta = _load_metadata(ds)
    if 'preprocess_preset' in meta:
        del meta['preprocess_preset']
        _save_metadata(ds, meta)
        db.commit()
    return {'ok': True}


@router.delete('/{dataset_id}')
def delete_dataset(dataset_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    ds = _get_owned_dataset(db, dataset_id, current_user.id)
    if not ds:
        raise HTTPException(status_code=404, detail='Dataset not found')

    path = os.path.join(STORAGE, ds.filename)
    if os.path.exists(path):
        os.remove(path)

    db.delete(ds)
    db.commit()
    return {'ok': True}


@router.get('/{dataset_id}/profile')
def profile_dataset(
    dataset_id: int,
    max_categories: int = Query(20, ge=1, le=100),
    max_correlations: int = Query(30, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ds = _get_owned_dataset(db, dataset_id, current_user.id)
    if not ds:
        raise HTTPException(status_code=404, detail='Dataset not found')

    df = _load_dataset_dataframe(ds.filename)
    return to_json_safe(analyze(df, max_categories=max_categories, max_correlations=max_correlations))


@router.get('/{dataset_id}/preview')
def preview(dataset_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    ds = _get_owned_dataset(db, dataset_id, current_user.id)
    if not ds:
        raise HTTPException(status_code=404, detail='Dataset not found')

    df = _load_dataset_dataframe(ds.filename)
    payload = {
        'head': df.head(10).replace([float('inf'), float('-inf')], pd.NA).where(df.head(10).notna(), None).to_dict(orient='records'),
        'shape': df.shape,
        'isnull': df.isnull().sum().to_dict(),
    }
    return to_json_safe(payload)


@router.get('/{dataset_id}/download')
def download_dataset(dataset_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    ds = _get_owned_dataset(db, dataset_id, current_user.id)
    if not ds:
        raise HTTPException(status_code=404, detail='Dataset not found')

    path = os.path.join(STORAGE, ds.filename)
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail='Dataset file missing')

    download_name = ds.name or ds.filename
    return FileResponse(path=path, filename=download_name, media_type='application/octet-stream')
