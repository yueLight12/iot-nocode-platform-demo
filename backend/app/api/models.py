from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
import pandas as pd
import os
import shutil
from sqlalchemy.orm import Session
from app.db import get_db
from app.db_models import Dataset, Model, User
from app.api.auth import get_current_user
from app.ml.trainer import train_and_persist
from sklearn.model_selection import GridSearchCV
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.metrics import silhouette_score
from sklearn.cluster import KMeans

router = APIRouter(redirect_slashes=False)
STORAGE = os.path.join(os.path.dirname(__file__), '..', '..', 'storage')


class TrainIn(BaseModel):
    owner_email: str | None = None
    dataset_id: int
    target: str | None = None
    task: str  # classification, regression, clustering
    test_size: float = 0.3
    params: dict | None = None


class TuneIn(BaseModel):
    owner_email: str | None = None
    dataset_id: int
    target: str | None = None
    task: str  # classification, regression, clustering
    param_grid: dict | None = None
    cv: int = 3


class VisibilityIn(BaseModel):
    public: bool


class CopyModelIn(BaseModel):
    new_name: str | None = None


@router.post('/train')
def train(payload: TrainIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    ds = db.query(Dataset).filter(Dataset.id == payload.dataset_id).first()
    if not ds:
        raise HTTPException(status_code=404, detail='Dataset not found')
    if payload.owner_email and payload.owner_email != current_user.email:
        raise HTTPException(status_code=403, detail='cannot train on another user dataset')

    owner = db.query(User).filter(User.id == ds.owner_id).first()
    if not owner or owner.email != current_user.email:
        raise HTTPException(status_code=403, detail='dataset does not belong to you')

    path = os.path.join(STORAGE, ds.filename)
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail='file missing')

    try:
        df = pd.read_csv(path)
    except Exception:
        df = pd.read_excel(path)

    if payload.task in ('classification', 'regression') and not payload.target:
        raise HTTPException(status_code=400, detail='target required for supervised tasks')

    try:
        metrics, model_path = train_and_persist(df, payload.task, payload.target, payload.test_size, payload.params)
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f'training error: {e}')

    model_record = Model(
        owner_id=ds.owner_id,
        name=f"{payload.task}_model_{ds.id}",
        dataset_id=ds.id,
        model_type=payload.task,
        path=model_path,
        metrics=str(metrics),
    )
    db.add(model_record)
    db.commit()
    db.refresh(model_record)
    return {'metrics': metrics, 'model_id': model_record.id, 'model_path': model_path}


@router.get('/')
def list_models(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    items = db.query(Model).filter(Model.owner_id == current_user.id).all()
    return [{'id': m.id, 'name': m.name, 'public': m.public, 'metrics': m.metrics} for m in items]


@router.get('/public')
def list_public_models(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    items = db.query(Model).filter(Model.public.is_(True)).all()
    return [{'id': m.id, 'name': m.name, 'owner_id': m.owner_id, 'model_type': m.model_type, 'metrics': m.metrics} for m in items]


@router.patch('/{model_id}/visibility')
def set_model_visibility(
    model_id: int,
    payload: VisibilityIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    model = db.query(Model).filter(Model.id == model_id, Model.owner_id == current_user.id).first()
    if not model:
        raise HTTPException(status_code=404, detail='Model not found')

    model.public = payload.public
    db.commit()
    db.refresh(model)
    return {'id': model.id, 'public': model.public}


@router.post('/{model_id}/copy')
def copy_model(
    model_id: int,
    payload: CopyModelIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    source = db.query(Model).filter(Model.id == model_id).first()
    if not source:
        raise HTTPException(status_code=404, detail='Model not found')
    if source.owner_id != current_user.id and not source.public:
        raise HTTPException(status_code=403, detail='You can only copy your own or public models')

    copied_path = None
    if source.path:
        if not os.path.exists(source.path):
            raise HTTPException(status_code=404, detail='source model artifact missing')
        base_dir, base_name = os.path.split(source.path)
        stem, ext = os.path.splitext(base_name)
        copied_name = f"{stem}_copy_{current_user.id}_{int(pd.Timestamp.now().timestamp())}{ext}"
        copied_path = os.path.join(base_dir, copied_name)
        shutil.copy2(source.path, copied_path)

    cloned = Model(
        owner_id=current_user.id,
        name=payload.new_name or f"{source.name}_copy",
        dataset_id=None,
        model_type=source.model_type,
        path=copied_path,
        public=False,
        metrics=source.metrics,
    )
    db.add(cloned)
    db.commit()
    db.refresh(cloned)
    return {'id': cloned.id, 'name': cloned.name, 'source_model_id': source.id}


@router.post('/tune')
def tune(payload: TuneIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    ds = db.query(Dataset).filter(Dataset.id == payload.dataset_id).first()
    if not ds:
        raise HTTPException(status_code=404, detail='Dataset not found')
    if payload.owner_email and payload.owner_email != current_user.email:
        raise HTTPException(status_code=403, detail='cannot tune another user dataset')

    owner = db.query(User).filter(User.id == ds.owner_id).first()
    if not owner or owner.email != current_user.email:
        raise HTTPException(status_code=403, detail='dataset does not belong to you')

    path = os.path.join(STORAGE, ds.filename)
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail='file missing')

    try:
        df = pd.read_csv(path)
    except Exception:
        df = pd.read_excel(path)

    if payload.task in ('classification', 'regression') and not payload.target:
        raise HTTPException(status_code=400, detail='target required for supervised tasks')

    X = df.drop(columns=[payload.target]) if payload.target else df
    y = df[payload.target] if payload.target else None

    if payload.task == 'clustering':
        results = []
        cluster_grid = (payload.param_grid or {}).get('n_clusters', [2, 3, 4, 5])
        for k in cluster_grid:
            try:
                model = KMeans(n_clusters=int(k))
                labels = model.fit_predict(X)
                score = None
                try:
                    score = float(silhouette_score(X, labels))
                except Exception:
                    score = None
                results.append({'n_clusters': int(k), 'inertia': float(model.inertia_), 'silhouette': score})
            except Exception as e:
                results.append({'n_clusters': k, 'error': str(e)})
        return {'results': results}

    estimator = RandomForestClassifier() if payload.task == 'classification' else RandomForestRegressor()
    grid = payload.param_grid or {'n_estimators': [50, 100], 'max_depth': [None, 10]}
    gs = GridSearchCV(estimator, grid, cv=payload.cv, n_jobs=1)
    gs.fit(X, y)
    best = gs.best_params_
    best_score = float(gs.best_score_)
    return {'best_params': best, 'best_score': best_score}
