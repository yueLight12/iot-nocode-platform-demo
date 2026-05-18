import os

import joblib
import pandas as pd
from sklearn.cluster import KMeans, AgglomerativeClustering, DBSCAN
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor, GradientBoostingClassifier
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    mean_squared_error,
    r2_score,
    silhouette_score,
)
from sklearn.model_selection import train_test_split
from sklearn.neighbors import KNeighborsClassifier
from sklearn.svm import SVC, SVR
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor

from app.ml.preprocessing import preprocess

MODELS_DIR = os.path.join(os.path.dirname(__file__), '..', '..', 'models')
if not os.path.exists(MODELS_DIR):
    os.makedirs(MODELS_DIR, exist_ok=True)


def _default_algorithm(task: str) -> str:
    return {
        'classification': 'random_forest',
        'regression': 'random_forest_regressor',
        'clustering': 'kmeans',
    }.get(task, 'random_forest')


def _build_model(task: str, algorithm: str, params: dict):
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

    raise ValueError('Unknown task')


def train_and_persist(
    df: pd.DataFrame,
    task: str,
    target: str | None,
    test_size: float = 0.3,
    params: dict | None = None,
    preprocess_params: dict | None = None,
    algorithm: str | None = None,
):
    params = params or {}
    preprocess_params = preprocess_params or {}
    algorithm = algorithm or _default_algorithm(task)

    X, y = preprocess(
        df,
        strategy=preprocess_params.get('strategy', 'mean'),
        normalize=preprocess_params.get('normalize', 'standard'),
        select_k=preprocess_params.get('select_k'),
        task=task,
        target=target,
    )
    model_input_columns = list(X.columns) if hasattr(X, "columns") else None

    timestamp = int(pd.Timestamp.now().timestamp())

    if task == 'clustering':
        model = _build_model(task, algorithm, params)
        labels = model.fit_predict(X) if hasattr(model, 'fit_predict') else model.fit(X).labels_

        unique_labels = set(labels)
        unique_no_noise = {lbl for lbl in unique_labels if lbl != -1}
        silhouette = None
        if len(unique_no_noise) > 1 and len(X) > len(unique_no_noise):
            try:
                silhouette = float(silhouette_score(X, labels))
            except Exception:
                silhouette = None

        metrics = {
            'algorithm': algorithm,
            'n_clusters': int(len(unique_no_noise)),
            'silhouette': silhouette,
        }
    elif task == 'classification':
        X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=test_size)
        model = _build_model(task, algorithm, params)
        model.fit(X_train, y_train)
        preds = model.predict(X_test)
        metrics = {
            'algorithm': algorithm,
            'accuracy': float(accuracy_score(y_test, preds)),
            'precision': float(precision_score(y_test, preds, average='weighted', zero_division=0)),
            'recall': float(recall_score(y_test, preds, average='weighted', zero_division=0)),
            'f1': float(f1_score(y_test, preds, average='weighted', zero_division=0)),
        }
    elif task == 'regression':
        X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=test_size)
        model = _build_model(task, algorithm, params)
        model.fit(X_train, y_train)
        preds = model.predict(X_test)
        mse = mean_squared_error(y_test, preds)
        metrics = {
            'algorithm': algorithm,
            'rmse': float(mse ** 0.5),
            'r2': float(r2_score(y_test, preds)),
        }
    else:
        raise ValueError('Unknown task')

    fname = f'model_{task}_{algorithm}_{timestamp}.joblib'
    path = os.path.join(MODELS_DIR, fname)
    joblib.dump(model, path)
    metadata = {
        "model_input_columns": model_input_columns,
        "supports_prediction": model_input_columns is not None,
    }
    return metrics, path, metadata
