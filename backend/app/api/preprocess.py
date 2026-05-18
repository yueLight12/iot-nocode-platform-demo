from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
import pandas as pd
import os
import json
from sqlalchemy.orm import Session
from app.db import get_db
from app.db_models import Dataset, User
from app.ml.preprocessing import analyze, preprocess
from app.api.auth import get_current_user
from app.utils.json_safe import to_json_safe

router = APIRouter(redirect_slashes=False)
STORAGE = os.path.join(os.path.dirname(__file__), '..', '..', 'storage')


class PreprocessPreviewIn(BaseModel):
    dataset_id: int
    strategy: str = 'mean'
    normalize: str | None = 'standard'  # 'standard' or 'minmax' or None
    select_k: int | None = None
    task: str = 'classification'
    target: str | None = None
    new_name: str | None = None


def _get_owned_dataset(db: Session, dataset_id: int, owner_id: int) -> Dataset | None:
    return db.query(Dataset).filter(Dataset.id == dataset_id, Dataset.owner_id == owner_id).first()


@router.get('/{dataset_id}/analyze')
def analyze_dataset(
    dataset_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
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

    return to_json_safe(analyze(df))


@router.post('/preview')
def preview_preprocess(
    payload: PreprocessPreviewIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ds = _get_owned_dataset(db, payload.dataset_id, current_user.id)
    if not ds:
        raise HTTPException(status_code=404, detail='Dataset not found')

    path = os.path.join(STORAGE, ds.filename)
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail='file missing')

    try:
        df = pd.read_csv(path)
    except Exception:
        df = pd.read_excel(path)

    X, y = preprocess(
        df,
        strategy=payload.strategy,
        normalize=payload.normalize,
        select_k=payload.select_k,
        task=payload.task,
        target=payload.target,
    )

    try:
        import numpy as np

        if isinstance(X, np.ndarray):
            sample = X[:10].tolist()
            shape = X.shape
        else:
            sample = X.head(10).to_dict(orient='records')
            shape = X.shape
    except Exception:
        sample = None
        shape = None

    return to_json_safe({'sample': sample, 'shape': shape})


@router.post('/apply')
def apply_preprocess(
    payload: PreprocessPreviewIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ds = _get_owned_dataset(db, payload.dataset_id, current_user.id)
    if not ds:
        raise HTTPException(status_code=404, detail='Dataset not found')

    path = os.path.join(STORAGE, ds.filename)
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail='file missing')

    try:
        df = pd.read_csv(path)
    except Exception:
        df = pd.read_excel(path)

    X, y = preprocess(
        df,
        strategy=payload.strategy,
        normalize=payload.normalize,
        select_k=payload.select_k,
        task=payload.task,
        target=payload.target,
    )

    try:
        import numpy as np
        if isinstance(X, np.ndarray):
            processed_df = pd.DataFrame(X, columns=[f'feature_{i + 1}' for i in range(X.shape[1])])
        else:
            processed_df = X.copy()
    except Exception:
        if hasattr(X, 'copy'):
            processed_df = X.copy()
        else:
            processed_df = pd.DataFrame(X)

    if payload.target and y is not None and payload.task in ('classification', 'regression'):
        processed_df[payload.target] = y.values if hasattr(y, 'values') else y

    ts = int(pd.Timestamp.now().timestamp())
    out_filename = f"{current_user.id}_{ts}_{(ds.name or 'dataset')}_preprocessed.csv".replace(' ', '_')
    out_path = os.path.join(STORAGE, out_filename)
    processed_df.to_csv(out_path, index=False)

    metadata = {
        'derived_from_dataset_id': ds.id,
        'preprocess': {
            'strategy': payload.strategy,
            'normalize': payload.normalize,
            'select_k': payload.select_k,
            'task': payload.task,
            'target': payload.target,
        },
    }
    new_dataset = Dataset(
        owner_id=current_user.id,
        name=payload.new_name or f"{(ds.name or ds.filename)}_preprocessed",
        filename=out_filename,
        public=False,
        metadata_json=json.dumps(metadata),
    )
    db.add(new_dataset)
    db.commit()
    db.refresh(new_dataset)

    return {
        'id': new_dataset.id,
        'name': new_dataset.name,
        'filename': new_dataset.filename,
        'shape': [int(processed_df.shape[0]), int(processed_df.shape[1])],
    }
