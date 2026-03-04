import pandas as pd
import os
import joblib
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.cluster import KMeans
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score, mean_squared_error, r2_score
from app.ml.preprocessing import preprocess

MODELS_DIR = os.path.join(os.path.dirname(__file__), '..', '..', 'models')
if not os.path.exists(MODELS_DIR):
    os.makedirs(MODELS_DIR, exist_ok=True)


def train_and_persist(df: pd.DataFrame, task: str, target: str | None, test_size: float = 0.3, params: dict | None = None):
    X, y = preprocess(df, target=target, task=task)
    params = params or {}
    timestamp = int(pd.Timestamp.now().timestamp())
    if task == 'clustering':
        n_clusters = params.get('n_clusters', 3)
        model = KMeans(n_clusters=n_clusters, **{k: v for k, v in params.items() if k!='n_clusters'})
        model.fit(X)
        metrics = {"n_clusters": int(n_clusters)}
    elif task == 'classification':
        X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=test_size)
        model = RandomForestClassifier(**params)
        model.fit(X_train, y_train)
        preds = model.predict(X_test)
        metrics = {
            "accuracy": float(accuracy_score(y_test, preds)),
            "precision": float(precision_score(y_test, preds, average='weighted', zero_division=0)),
            "recall": float(recall_score(y_test, preds, average='weighted', zero_division=0)),
            "f1": float(f1_score(y_test, preds, average='weighted', zero_division=0))
        }
    elif task == 'regression':
        X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=test_size)
        model = RandomForestRegressor(**params)
        model.fit(X_train, y_train)
        preds = model.predict(X_test)
        metrics = {
            "rmse": float(mean_squared_error(y_test, preds, squared=False)),
            "r2": float(r2_score(y_test, preds))
        }
    else:
        raise ValueError('Unknown task')
    fname = f"model_{task}_{timestamp}.joblib"
    path = os.path.join(MODELS_DIR, fname)
    joblib.dump(model, path)
    return metrics, path
