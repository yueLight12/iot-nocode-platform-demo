import pandas as pd
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import StandardScaler, MinMaxScaler
from sklearn.feature_selection import SelectKBest, f_classif, f_regression


def analyze(df: pd.DataFrame):
    return {"shape": df.shape, "missing": df.isnull().sum().to_dict(), "columns": df.columns.tolist()}


def preprocess(df: pd.DataFrame, strategy: str = 'mean', normalize: str | None = 'standard', select_k: int | None = None, task: str = 'classification', target: str | None = None):
    numeric_cols = df.select_dtypes(include=['number']).columns.tolist()
    if numeric_cols:
        imputer = SimpleImputer(strategy=strategy)
        df[numeric_cols] = imputer.fit_transform(df[numeric_cols])
    X = df.drop(columns=[target]) if target and target in df.columns else df.copy()
    y = df[target] if target and target in df.columns else None
    if normalize and not X.empty:
        scaler = StandardScaler() if normalize == 'standard' else MinMaxScaler()
        # recalculate numeric_cols from X (after dropping target)
        X_numeric_cols = X.select_dtypes(include=['number']).columns.tolist()
        if X_numeric_cols:
            X[X_numeric_cols] = scaler.fit_transform(X[X_numeric_cols])
    if select_k and y is not None:
        score_func = f_classif if task == 'classification' else f_regression
        sel = SelectKBest(score_func=score_func, k=min(select_k, X.shape[1]))
        X_new = sel.fit_transform(X, y)
        return X_new, y
    return X, y
