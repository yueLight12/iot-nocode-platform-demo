from fastapi import APIRouter, HTTPException, Depends, UploadFile, File, Form
from fastapi.responses import FileResponse
from pydantic import BaseModel
import pandas as pd
import os
import shutil
import json
import joblib
from sqlalchemy.orm import Session
from app.db import get_db
from app.db_models import Dataset, Model, User
from app.api.auth import get_current_user
from app.core.config import settings
from app.ml.preprocessing import preprocess as preprocess_df
from app.ml.trainer import train_and_persist
from app.ml.arduino_export import generate_arduino_sketch
from app.utils.json_safe import to_json_safe
from sklearn.model_selection import GridSearchCV, ParameterGrid
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor, GradientBoostingClassifier
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor
from sklearn.neighbors import KNeighborsClassifier
from sklearn.svm import SVC, SVR
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.cluster import KMeans, AgglomerativeClustering, DBSCAN
from sklearn.metrics import silhouette_score
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score, mean_squared_error, r2_score

router = APIRouter(redirect_slashes=False)
STORAGE = os.path.join(os.path.dirname(__file__), '..', '..', 'storage')

DEFAULT_ALGORITHMS = {
    'classification': 'random_forest',
    'regression': 'random_forest_regressor',
    'clustering': 'kmeans',
}

DEFAULT_PARAM_GRIDS = {
    'classification': {
        'random_forest': {'n_estimators': [50, 100], 'max_depth': [None, 10]},
        'decision_tree': {'max_depth': [None, 10, 20], 'min_samples_split': [2, 5]},
        'knn': {'n_neighbors': [3, 5, 7], 'weights': ['uniform', 'distance']},
        'svm': {'C': [0.1, 1.0, 10.0], 'kernel': ['linear', 'rbf']},
        'gradient_boosting': {'n_estimators': [50, 100], 'learning_rate': [0.05, 0.1], 'max_depth': [2, 3]},
    },
    'regression': {
        'linear_regression': {'fit_intercept': [True, False]},
        'ridge_regression': {'alpha': [0.1, 1.0, 10.0], 'fit_intercept': [True, False]},
        'decision_tree_regressor': {'max_depth': [None, 10, 20], 'min_samples_split': [2, 5]},
        'random_forest_regressor': {'n_estimators': [50, 100], 'max_depth': [None, 10]},
        'svm_regressor': {'C': [0.1, 1.0, 10.0], 'kernel': ['linear', 'rbf']},
    },
    'clustering': {
        'kmeans': {'n_clusters': [2, 3, 4, 5], 'n_init': [10]},
        'agglomerative': {'n_clusters': [2, 3, 4, 5], 'linkage': ['ward', 'average', 'complete']},
        'dbscan': {'eps': [0.3, 0.5, 0.8], 'min_samples': [3, 5, 8]},
    },
}


class TrainIn(BaseModel):
    owner_email: str | None = None
    dataset_id: int
    model_name: str | None = None
    feature_columns: list[str] | None = None
    target: str | None = None
    task: str  # classification, regression, clustering
    algorithm: str | None = None
    test_size: float = 0.3
    params: dict | None = None
    preprocess: dict | None = None


class TuneIn(BaseModel):
    owner_email: str | None = None
    dataset_id: int
    feature_columns: list[str] | None = None
    target: str | None = None
    task: str  # classification, regression, clustering
    algorithm: str | None = None
    param_grid: dict | None = None
    preprocess: dict | None = None
    cv: int = 3


class RunModelIn(BaseModel):
    dataset_id: int
    target_column: str | None = None


class DeployArduinoIn(BaseModel):
    board: str = 'esp32'
    entity_id: str = 'device-1'
    predicted_attr: str = 'prediction'
    orion_url: str | None = None
    fiware_service: str | None = None
    fiware_servicepath: str | None = None
    auth_token: str | None = None
    wifi_ssid: str = '<YOUR_SSID>'
    wifi_password: str = '<YOUR_PASS>'


class VisibilityIn(BaseModel):
    public: bool


class CopyModelIn(BaseModel):
    new_name: str | None = None


class RenameModelIn(BaseModel):
    name: str


def _normalize_algorithm(task: str, algorithm: str | None) -> str:
    return algorithm or DEFAULT_ALGORITHMS.get(task, 'random_forest')


def _build_estimator(task: str, algorithm: str, params: dict):
    if task == 'classification':
        if algorithm == 'decision_tree':
            return DecisionTreeClassifier(**params)
        if algorithm == 'knn':
            return KNeighborsClassifier(**params)
        if algorithm == 'svm':
            return SVC(**params)
        if algorithm == 'gradient_boosting':
            return GradientBoostingClassifier(**params)
        return RandomForestClassifier(**params)

    if task == 'regression':
        if algorithm == 'linear_regression':
            return LinearRegression(**params)
        if algorithm == 'ridge_regression':
            return Ridge(**params)
        if algorithm == 'decision_tree_regressor':
            return DecisionTreeRegressor(**params)
        if algorithm == 'svm_regressor':
            return SVR(**params)
        return RandomForestRegressor(**params)

    if task == 'clustering':
        if algorithm == 'agglomerative':
            return AgglomerativeClustering(**params)
        if algorithm == 'dbscan':
            return DBSCAN(**params)
        return KMeans(**params)

    raise HTTPException(status_code=400, detail='Unknown task')


def _filter_df_for_training(df: pd.DataFrame, task: str, target: str | None, feature_columns: list[str] | None) -> pd.DataFrame:
    if not feature_columns:
        return df

    unique_features = list(dict.fromkeys(feature_columns))
    missing = [c for c in unique_features if c not in df.columns]
    if missing:
        raise HTTPException(status_code=400, detail=f'unknown feature columns: {missing}')

    if task in ('classification', 'regression'):
        if not target:
            raise HTTPException(status_code=400, detail='target required for supervised tasks')
        if target not in df.columns:
            raise HTTPException(status_code=400, detail='target column not found in dataset')
        selected_features = [c for c in unique_features if c != target]
        if not selected_features:
            raise HTTPException(status_code=400, detail='select at least one independent variable')
        return df[selected_features + [target]]

    if not unique_features:
        raise HTTPException(status_code=400, detail='select at least one feature column')
    return df[unique_features]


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

    algorithm = _normalize_algorithm(payload.task, payload.algorithm)
    df_for_train = _filter_df_for_training(df, payload.task, payload.target, payload.feature_columns)

    try:
        metrics, model_path, train_meta = train_and_persist(
            df_for_train,
            payload.task,
            payload.target,
            payload.test_size,
            payload.params,
            payload.preprocess,
            algorithm,
        )
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f'training error: {e}')

    default_name = f"{payload.task}_{algorithm}_model_{ds.id}_{pd.Timestamp.now().strftime('%Y%m%d_%H%M%S')}"
    model_record = Model(
        owner_id=ds.owner_id,
        name=(payload.model_name or '').strip() or default_name,
        dataset_id=ds.id,
        model_type=payload.task,
        path=model_path,
        metrics=str(metrics),
    )
    db.add(model_record)
    db.commit()
    db.refresh(model_record)

    meta_payload = {
        'task': payload.task,
        'algorithm': algorithm,
        'target': payload.target,
        'feature_columns': payload.feature_columns or [],
        'preprocess': payload.preprocess or {},
        'train_meta': train_meta,
    }
    try:
        with open(model_path + '.meta.json', 'w', encoding='utf-8') as f:
            json.dump(meta_payload, f)
    except Exception:
        pass

    return to_json_safe({
        'metrics': metrics,
        'model_id': model_record.id,
        'model_name': model_record.name,
        'model_path': model_path,
        'algorithm': algorithm,
        'created_at': model_record.created_at.isoformat() if model_record.created_at else None,
    })


@router.get('/')
def list_models(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    items = db.query(Model).filter(Model.owner_id == current_user.id).all()
    return [{
        'id': m.id,
        'name': m.name,
        'public': m.public,
        'metrics': m.metrics,
        'created_at': m.created_at.isoformat() if m.created_at else None,
    } for m in items]


@router.get('/public')
def list_public_models(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    items = db.query(Model).filter(Model.public.is_(True)).all()
    return [{
        'id': m.id,
        'name': m.name,
        'owner_id': m.owner_id,
        'model_type': m.model_type,
        'metrics': m.metrics,
        'created_at': m.created_at.isoformat() if m.created_at else None,
    } for m in items]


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
        if os.path.exists(source.path + '.meta.json'):
            try:
                shutil.copy2(source.path + '.meta.json', copied_path + '.meta.json')
            except Exception:
                pass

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


@router.post('/import')
async def import_model(
    file: UploadFile = File(...),
    name: str = Form(''),
    model_type: str = Form('classification'),
    metadata_json: str | None = Form(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    models_dir = os.path.join(os.path.dirname(__file__), '..', '..', 'models')
    os.makedirs(models_dir, exist_ok=True)
    safe_name = (name or '').strip() or f"imported_model_{int(pd.Timestamp.now().timestamp())}"
    ext = os.path.splitext(file.filename or '')[1] or '.joblib'
    stored_name = f"imported_{current_user.id}_{int(pd.Timestamp.now().timestamp())}{ext}"
    stored_path = os.path.join(models_dir, stored_name)

    with open(stored_path, 'wb') as out_file:
        while True:
            chunk = await file.read(1024 * 1024)
            if not chunk:
                break
            out_file.write(chunk)

    if metadata_json:
        try:
            parsed = json.loads(metadata_json)
            with open(stored_path + '.meta.json', 'w', encoding='utf-8') as f:
                json.dump(parsed, f)
        except Exception as e:
            raise HTTPException(status_code=400, detail=f'invalid metadata_json: {e}')

    model_row = Model(
        owner_id=current_user.id,
        name=safe_name,
        dataset_id=None,
        model_type=model_type,
        path=stored_path,
        public=False,
        metrics=None,
    )
    db.add(model_row)
    db.commit()
    db.refresh(model_row)
    return {'id': model_row.id, 'name': model_row.name, 'model_type': model_row.model_type}


@router.get('/{model_id}/download')
def download_model(model_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    model = db.query(Model).filter(Model.id == model_id).first()
    if not model:
        raise HTTPException(status_code=404, detail='Model not found')
    if model.owner_id != current_user.id and not model.public:
        raise HTTPException(status_code=403, detail='Model is not accessible')
    if not model.path or not os.path.exists(model.path):
        raise HTTPException(status_code=404, detail='Model artifact missing')
    filename = os.path.basename(model.path)
    return FileResponse(path=model.path, filename=filename, media_type='application/octet-stream')


@router.get('/{model_id}/export-metadata')
def export_model_metadata(model_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    model = db.query(Model).filter(Model.id == model_id).first()
    if not model:
        raise HTTPException(status_code=404, detail='Model not found')
    if model.owner_id != current_user.id and not model.public:
        raise HTTPException(status_code=403, detail='Model is not accessible')
    meta_path = (model.path or '') + '.meta.json'
    if not model.path or not os.path.exists(meta_path):
        return {'metadata': None}
    with open(meta_path, 'r', encoding='utf-8') as f:
        return {'metadata': json.load(f)}


@router.patch('/{model_id}/rename')
def rename_model(
    model_id: int,
    payload: RenameModelIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    model = db.query(Model).filter(Model.id == model_id, Model.owner_id == current_user.id).first()
    if not model:
        raise HTTPException(status_code=404, detail='Model not found')

    new_name = (payload.name or '').strip()
    if not new_name:
        raise HTTPException(status_code=400, detail='model name cannot be empty')

    model.name = new_name
    db.commit()
    db.refresh(model)
    return {'id': model.id, 'name': model.name}


@router.delete('/{model_id}')
def delete_model(model_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    model = db.query(Model).filter(Model.id == model_id, Model.owner_id == current_user.id).first()
    if not model:
        raise HTTPException(status_code=404, detail='Model not found')

    if model.path and os.path.exists(model.path):
        try:
            os.remove(model.path)
        except Exception:
            pass
    if model.path and os.path.exists(model.path + '.meta.json'):
        try:
            os.remove(model.path + '.meta.json')
        except Exception:
            pass

    db.delete(model)
    db.commit()
    return {'ok': True}


@router.post('/{model_id}/run')
def run_model(
    model_id: int,
    payload: RunModelIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    model_row = db.query(Model).filter(Model.id == model_id).first()
    if not model_row:
        raise HTTPException(status_code=404, detail='Model not found')
    if model_row.owner_id != current_user.id and not model_row.public:
        raise HTTPException(status_code=403, detail='Model is not accessible')
    if not model_row.path or not os.path.exists(model_row.path):
        raise HTTPException(status_code=404, detail='Model artifact missing')

    ds = db.query(Dataset).filter(Dataset.id == payload.dataset_id, Dataset.owner_id == current_user.id).first()
    if not ds:
        raise HTTPException(status_code=404, detail='Dataset not found')
    ds_path = os.path.join(STORAGE, ds.filename)
    if not os.path.exists(ds_path):
        raise HTTPException(status_code=404, detail='Dataset file missing')

    try:
        df = pd.read_csv(ds_path)
    except Exception:
        df = pd.read_excel(ds_path)

    meta_path = model_row.path + '.meta.json'
    if not os.path.exists(meta_path):
        raise HTTPException(status_code=400, detail='Model metadata missing; retrain model to enable run-on-new-data')

    with open(meta_path, 'r', encoding='utf-8') as f:
        meta = json.load(f)

    if not meta.get('train_meta', {}).get('supports_prediction', False):
        raise HTTPException(status_code=400, detail='Model was trained with unsupported feature selection mode for prediction')

    task = meta.get('task')
    preprocess_params = meta.get('preprocess') or {}
    feature_columns = meta.get('feature_columns') or []
    target = meta.get('target')

    if feature_columns:
        missing = [c for c in feature_columns if c not in df.columns]
        if missing:
            raise HTTPException(status_code=400, detail=f'Dataset is missing required feature columns: {missing}')
        df_run = df[feature_columns].copy()
    else:
        df_run = df.copy()

    X_pred, _ = preprocess_df(
        df_run,
        strategy=preprocess_params.get('strategy', 'mean'),
        normalize=preprocess_params.get('normalize', 'standard'),
        select_k=None,
        task=task,
        target=None,
    )

    trained_cols = meta.get('train_meta', {}).get('model_input_columns') or []
    if trained_cols:
        for c in trained_cols:
            if c not in X_pred.columns:
                X_pred[c] = 0
        extra_cols = [c for c in X_pred.columns if c not in trained_cols]
        if extra_cols:
            X_pred = X_pred.drop(columns=extra_cols)
        X_pred = X_pred[trained_cols]

    model_obj = joblib.load(model_row.path)
    predictions = model_obj.predict(X_pred)
    pred_series = pd.Series(predictions).astype(str)
    prediction_count = int(len(pred_series))
    distribution_counts = pred_series.value_counts(dropna=False)
    prediction_distribution = [
        {
            'label': str(label),
            'count': int(count),
            'ratio': float(count / prediction_count) if prediction_count > 0 else 0.0,
        }
        for label, count in distribution_counts.items()
    ]
    predictions_sample = [
        {'row': int(idx), 'prediction': str(pred)}
        for idx, pred in enumerate(pred_series.head(25).tolist())
    ]

    result = {
        'model_id': model_id,
        'dataset_id': payload.dataset_id,
        'prediction_count': prediction_count,
        'prediction_distribution': prediction_distribution,
        'predictions_sample': predictions_sample,
        'predictions_head': [str(p) for p in list(predictions[:20])],
    }

    eval_col = payload.target_column
    if eval_col and eval_col in df.columns and task in ('classification', 'regression'):
        y_true = df[eval_col]
        if task == 'classification':
            result['evaluation'] = {
                'accuracy': float(accuracy_score(y_true, predictions)),
                'precision': float(precision_score(y_true, predictions, average='weighted', zero_division=0)),
                'recall': float(recall_score(y_true, predictions, average='weighted', zero_division=0)),
                'f1': float(f1_score(y_true, predictions, average='weighted', zero_division=0)),
            }
        else:
            y_num = pd.to_numeric(y_true, errors='coerce')
            preds_num = pd.to_numeric(pd.Series(predictions), errors='coerce')
            mask = ~(y_num.isna() | preds_num.isna())
            if mask.any():
                mse = mean_squared_error(y_num[mask], preds_num[mask])
                result['evaluation'] = {
                    'rmse': float(mse ** 0.5),
                    'r2': float(r2_score(y_num[mask], preds_num[mask])),
                }

    return to_json_safe(result)


@router.post('/{model_id}/deploy/arduino')
def deploy_model_arduino(
    model_id: int,
    payload: DeployArduinoIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    model_row = db.query(Model).filter(Model.id == model_id, Model.owner_id == current_user.id).first()
    if not model_row:
        raise HTTPException(status_code=404, detail='Model not found')
    if not model_row.path or not os.path.exists(model_row.path):
        raise HTTPException(status_code=404, detail='Model artifact missing')

    meta = {}
    meta_path = model_row.path + '.meta.json'
    if os.path.exists(meta_path):
        try:
            with open(meta_path, 'r', encoding='utf-8') as f:
                meta = json.load(f) or {}
        except Exception:
            meta = {}

    feature_names = meta.get('train_meta', {}).get('model_input_columns') or []
    task = meta.get('task') or model_row.model_type or 'classification'
    orion_url = (payload.orion_url or settings.ORION_URL or 'http://localhost:1026/v2/entities').strip()

    try:
        model_obj = joblib.load(model_row.path)
        sketch = generate_arduino_sketch(
            model=model_obj,
            task=task,
            feature_names=feature_names,
            board=payload.board,
            entity_id=payload.entity_id,
            predicted_attr=payload.predicted_attr,
            orion_url=orion_url,
            fiware_service=payload.fiware_service,
            fiware_servicepath=payload.fiware_servicepath,
            auth_token=payload.auth_token,
            wifi_ssid=payload.wifi_ssid,
            wifi_password=payload.wifi_password,
        )
    except Exception as e:
        raise HTTPException(status_code=400, detail=f'Could not export model for Arduino: {e}')

    base_name = (model_row.name or f'model_{model_row.id}').replace(' ', '_')
    filename = f'{base_name}_{payload.board}_deploy.ino'
    return {'model_id': model_id, 'filename': filename, 'code': sketch}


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

    algorithm = _normalize_algorithm(payload.task, payload.algorithm)
    df_for_tune = _filter_df_for_training(df, payload.task, payload.target, payload.feature_columns)

    preprocess_params = payload.preprocess or {}
    X, y = preprocess_df(
        df_for_tune,
        strategy=preprocess_params.get('strategy', 'mean'),
        normalize=preprocess_params.get('normalize', 'standard'),
        select_k=preprocess_params.get('select_k'),
        task=payload.task,
        target=payload.target,
    )

    grid = payload.param_grid or DEFAULT_PARAM_GRIDS.get(payload.task, {}).get(algorithm, {})
    if not grid:
        raise HTTPException(status_code=400, detail='No param grid available for selected task/algorithm')

    if payload.task in ('classification', 'regression'):
        estimator = _build_estimator(payload.task, algorithm, {})
        gs = GridSearchCV(estimator, grid, cv=payload.cv, n_jobs=1)
        gs.fit(X, y)
        return to_json_safe({
            'algorithm': algorithm,
            'best_params': gs.best_params_,
            'best_score': float(gs.best_score_),
            'cv': payload.cv,
        })

    # clustering: manual search because there is no target-based GridSearch scoring.
    results = []
    for params in ParameterGrid(grid):
        try:
            model = _build_estimator('clustering', algorithm, params)
            labels = model.fit_predict(X) if hasattr(model, 'fit_predict') else model.fit(X).labels_
            unique = set(labels)
            unique_no_noise = {lbl for lbl in unique if lbl != -1}
            score = None
            if len(unique_no_noise) > 1 and len(X) > len(unique_no_noise):
                try:
                    score = float(silhouette_score(X, labels))
                except Exception:
                    score = None
            results.append({
                'params': params,
                'n_clusters': int(len(unique_no_noise)),
                'silhouette': score,
            })
        except Exception as e:
            results.append({'params': params, 'error': str(e)})

    sortable = [r for r in results if r.get('silhouette') is not None]
    best = max(sortable, key=lambda r: r['silhouette']) if sortable else None

    return to_json_safe({
        'algorithm': algorithm,
        'best_params': best.get('params') if best else None,
        'best_score': best.get('silhouette') if best else None,
        'results': results,
    })
