from fastapi import APIRouter, Depends, UploadFile, File, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from app.db import get_db
from app.db_models import Dataset, User
from app.api.auth import get_current_user
import os
import shutil
import aiofiles
import pandas as pd

router = APIRouter(redirect_slashes=False)
STORAGE = os.path.join(os.path.dirname(__file__), '..', '..', 'storage')
os.makedirs(STORAGE, exist_ok=True)


class VisibilityIn(BaseModel):
    public: bool


class CopyDatasetIn(BaseModel):
    new_name: str | None = None


def _get_owned_dataset(db: Session, dataset_id: int, owner_id: int) -> Dataset | None:
    return db.query(Dataset).filter(Dataset.id == dataset_id, Dataset.owner_id == owner_id).first()


@router.post('/upload')
async def upload_dataset(
    name: str = '',
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    filename = f"{current_user.id}_{int(pd.Timestamp.now().timestamp())}_{file.filename}"
    dest = os.path.join(STORAGE, filename)
    async with aiofiles.open(dest, 'wb') as out_file:
        content = await file.read()
        await out_file.write(content)

    dataset = Dataset(owner_id=current_user.id, name=name, filename=filename)
    db.add(dataset)
    db.commit()
    db.refresh(dataset)
    return {'id': dataset.id, 'name': dataset.name}


@router.get('/')
def list_datasets(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    items = db.query(Dataset).filter(Dataset.owner_id == current_user.id).all()
    return [{'id': i.id, 'name': i.name, 'filename': i.filename, 'public': i.public} for i in items]


@router.get('/public')
def list_public_datasets(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    items = db.query(Dataset).filter(Dataset.public.is_(True)).all()
    return [{'id': i.id, 'name': i.name, 'owner_id': i.owner_id, 'public': i.public} for i in items]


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
        name=payload.new_name or f"{source.name}_copy",
        filename=copied_filename,
        public=False,
        metadata_json=source.metadata_json,
    )
    db.add(cloned)
    db.commit()
    db.refresh(cloned)
    return {'id': cloned.id, 'name': cloned.name, 'source_dataset_id': source.id}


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


@router.get('/{dataset_id}/preview')
def preview(dataset_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    ds = _get_owned_dataset(db, dataset_id, current_user.id)
    if not ds:
        raise HTTPException(status_code=404, detail='Dataset not found')

    path = os.path.join(STORAGE, ds.filename)
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail='file missing')

    try:
        df = pd.read_csv(path)
    except Exception:
        df = pd.read_excel(path)

    return {'head': df.head(10).to_dict(orient='records'), 'shape': df.shape, 'isnull': df.isnull().sum().to_dict()}
